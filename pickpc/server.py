"""本机单用户版。私有配置和账本存储在 Windows 当前用户的 PickPC 目录。"""

from __future__ import annotations

import argparse
import contextlib
import errno
import gzip
import hashlib
import io
import json
import mimetypes
import os
import re
import secrets
import socket
import sqlite3
import threading
import webbrowser
from datetime import date, datetime, timedelta
from http.client import HTTPConnection, HTTPException
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlparse

import batch_prices
import hardware
import live_prices
import planner
import price_quality as quality
import retail
import sources
import store_quotes
from runner import Runner

ROOT = Path(__file__).resolve().parent
DIST = ROOT / "dist"
USER = Path(os.environ.get("PICKPC_HOME", Path(os.environ.get("LOCALAPPDATA", Path.home())) / "PickPC-Radar"))
CONTAINER = os.environ.get("PICKPC_DEPLOYMENT") == "container"
TOKEN = secrets.token_urlsafe(32)
OFFLINE = os.environ.get("PICKPC_OFFLINE") == "1"
auto_stop = threading.Event()
page_cache = {}


def version_id():
    digest = hashlib.sha256((str(ROOT) + str(USER)).encode())
    for f in [
        DIST / "index.html",
        ROOT / "data/quotes.json",
        ROOT / "data/receipt.json",
        ROOT / "data/rules.json",
        ROOT / "data/history.json",
        *sorted(ROOT.glob("*.py")),
    ]:
        if f.is_file():
            digest.update(f.read_bytes())
    if OFFLINE:
        digest.update(b"offline")
    if os.environ.get("PICKPC_AUTO_SYNC", "1").strip().lower() in ("0", "false", "off"):
        digest.update(b"manual")
    if os.getenv("PICKPC_LIVE_QUOTES") == "0":
        digest.update(b"local-only")
    return digest.hexdigest()[:18]


INSTANCE = version_id()
runner = Runner()
book_lock = threading.Lock()
voice_lock = threading.Lock()
ocr_lock = threading.Lock()
fetch_lock = threading.Lock()
ocr_engine = None
sync = {"state": "idle", "count": 0}
chat_cache = {}


def load(path):
    return json.loads((ROOT / "data" / path).read_text("utf8"))


def encode(v):
    return json.dumps(v, ensure_ascii=False, separators=(",", ":"), allow_nan=False).encode()


@contextlib.contextmanager
def db():
    conn = sqlite3.connect(USER / "pickpc.db", timeout=8)
    try:
        with conn:
            yield conn
    finally:
        conn.close()


def config():
    values = {}
    p = ROOT / ".env"
    if p.is_file():
        for line in p.read_text("utf-8-sig").splitlines():
            k, sep, v = line.partition("=")
            if sep and k.strip().startswith("AI_"):
                values[k.strip()] = v.strip().strip('"').strip("'")
    values.update({k: v for k, v in os.environ.items() if k.startswith("AI_")})
    return values


def initialize():
    global catalog, history, rules, ids, audit
    USER.mkdir(parents=True, exist_ok=True)
    bundled = load("quotes.json")
    bundled_checks = quality.summarize(bundled)
    archive = load("history.json")
    receipt = load("receipt.json") if (ROOT / "data/receipt.json").is_file() else {}
    matched = receipt.get("categories") == bundled_checks and receipt.get("updated") == bundled["updated"]
    catalog = bundled
    warning = ""
    with db() as conn:
        conn.executescript((ROOT / "schema.sql").read_text("utf8"))
        for day, raw in conn.execute(
            "select day,data from feed where day >= ? order by day desc", (bundled["date"],)
        ):
            try:
                candidate = json.loads(raw)
                if candidate["updated"] < bundled["updated"]:
                    continue
                checks = quality.summarize(candidate, bundled)
                quality.require(day == candidate["date"], "缓存日期不一致")
                # A pre-validation legacy cache can be displayed but must not inherit a receipt.
                if not candidate.get("checkedAt") and candidate["updated"] == bundled["updated"]:
                    continue
                catalog = candidate
                break
            except (ValueError, TypeError, KeyError, AttributeError):
                warning = "本机缓存未通过检查，已使用上一个完整版本。"
        checks = quality.summarize(catalog)
        audit = {
            "checkedAt": catalog.get("checkedAt")
            or (
                receipt.get("checkedAt")
                if matched and checks == bundled_checks and catalog["updated"] == bundled["updated"]
                else None
            ),
            "categories": checks,
            "origins": receipt.get("origins", {}),
            "lastHistoryCheck": receipt.get("lastHistoryCheck"),
            "warning": warning,
            "archive": receipt.get("archive")
            if receipt.get("archive", {}).get("sha256") == quality.digest(archive)
            else None,
        }
        if matched and checks == bundled_checks and catalog["updated"] == bundled["updated"]:
            audit["checkedAt"] = max(
                filter(None, [audit.get("checkedAt"), receipt.get("checkedAt")]), default=None
            )
        audit["movement"] = catalog.get(
            "movement", receipt.get("movement") if checks == bundled_checks else None
        )
        load_sync(conn)
        if matched and checks == bundled_checks and catalog["updated"] == bundled["updated"]:
            audit["spotCheck"] = receipt.get("spotCheck")
        history = {}
        base_rows = {r["id"]: r for r in bundled["items"]}
        ids = {r["id"]: r for r in catalog["items"]}
        for key, points in archive.items():
            quality.validate_series(points, bundled["date"], current=base_rows[key])
            if key in ids:
                history[key] = dict(points)
        if matched and audit["archive"]:
            # A local feed supersedes the bundled observation for its entire day.
            # Never revive a sold-out product or overwrite a later local correction.
            conn.execute("BEGIN IMMEDIATE")
            observed_days = {d for (d,) in conn.execute("SELECT day FROM feed")}
            conn.executemany(
                "INSERT OR IGNORE INTO prices(id,day,price) VALUES(?,?,?)",
                (
                    (key, day, value)
                    for key, points in archive.items()
                    for day, value in points
                    if day not in observed_days
                    and key in ids
                    and all(base_rows[key][k] == ids[key][k] for k in ("brand", "cat", "name"))
                ),
            )
            conn.commit()
        for k, d, p in conn.execute("select id,day,price from prices"):
            if k in ids and quality.valid_date(d) and d < catalog["date"] and quality.valid_price(p):
                # Archived observations take priority over unversioned legacy data.
                history.setdefault(k, {}).setdefault(d, p)
    rules = load("rules.json")
    for row in ids.values():
        points = history.setdefault(row["id"], {})
        if not row["ask"]:
            points[catalog["date"]] = row["price"]
        else:
            points.pop(catalog["date"], None)


def index():
    with db() as conn:
        conn.execute("BEGIN")
        row = conn.execute("SELECT rev,content FROM desk WHERE id=1").fetchone()
        personal = retail.read(conn, 1, json.loads(row[1]))
        usage = conn.execute(
            "SELECT count(*),sum(input),sum(output),sum(reserved) FROM usage WHERE day=?",
            (str(date.today()),),
        ).fetchone()
    c = config()
    with book_lock:
        return {
            **catalog,
            "sync": state_view(),
            "merchantAudit": store_quotes.audit(ids),
            "storeLinks": [k for k in store_quotes.links() if k in ids and store_quotes.active(ids[k])],
            "liveDisabled": OFFLINE or os.getenv("PICKPC_LIVE_QUOTES") == "0",
            "rules": rules,
            "audit": audit,
            "history": {k: sorted(v.items()) for k, v in history.items()},
            "rev": row[0],
            "desk": personal,
            "ai": {
                "local": runner.installed(),
                "cloud": not OFFLINE
                and bool(c.get("AI_API_KEY") and c.get("AI_MODEL") and c.get("AI_BASE_URL")),
                "host": urlparse(c.get("AI_BASE_URL", "")).hostname,
                "model": c.get("AI_MODEL", ""),
                "usage": [i or 0 for i in usage],
                "active": runner.active(),
            },
            "ocr": ocr_available(),
            "device": hardware.available() and not CONTAINER,
            "container": CONTAINER,
        }


def ocr_available():
    from importlib.util import find_spec

    return bool(find_spec("rapidocr_onnxruntime"))


def recognize(body):
    global ocr_engine
    with ocr_lock:
        if not ocr_available():
            raise ValueError("当前环境未安装 OCR，请粘贴文字，或运行安装依赖脚本。")
        import numpy as np
        from PIL import Image
        from rapidocr_onnxruntime import RapidOCR

        try:
            im = Image.open(io.BytesIO(body))
            if im.width * im.height > 16000000 or im.format not in (
                "PNG",
                "JPEG",
                "WEBP",
            ):
                raise ValueError()
            im.thumbnail((1900, 2400))
            im = np.asarray(im.convert("RGB"))[:, :, ::-1].copy()
        except Exception as exc:
            raise ValueError("请使用 1600 万像素以内的 PNG、JPG 或 WebP。") from exc
        if ocr_engine is None:
            ocr_engine = RapidOCR(intra_op_num_threads=3, inter_op_num_threads=1)
        output, _ = ocr_engine(im)
        if not output:
            raise ValueError("没有识别到文字，请换一张更清晰的图。")
        lines = []
        for box, s, _score in sorted(output, key=lambda b: sum(z[1] for z in b[0]) / 4):
            y = sum(a[1] for a in box) / 4
            if not lines or abs(lines[-1][0] - y) > max(7, (box[2][1] - box[0][1]) * 0.52):
                lines.append((y, []))
            lines[-1][1].append((box[0][0], s))
        return {"text": "\n".join(" ".join(t[1] for t in sorted(chunks)) for _, chunks in lines)}


def save(payload):
    desk = payload.get("desk")
    if not isinstance(desk, dict) or len(encode(desk)) > 2500000:
        raise ValueError("本机方案过多，请先导出并清理。")
    for section in ("custom", "alerts"):
        values = desk.get(section, {})
        if not isinstance(values, dict) or not all(quality.valid_price(value) for value in values.values()):
            raise ValueError("个人单价和提醒金额须大于 0 且小于 100 万元，最多两位小数。")
    desk = desk.copy()
    offers = desk.pop("stores", None)
    with db() as conn:
        cur = conn.execute(
            "UPDATE desk SET content=?, rev=rev+1 WHERE id=1 AND rev=?",
            (encode(desk), payload.get("rev")),
        )
        if not cur.rowcount:
            raise ValueError("另一窗口已更新数据。请先导出当前清单，再刷新页面。")
        if offers is not None:
            retail.write(conn, 1, offers)
    return {"rev": payload["rev"] + 1}


def detail(k):
    # Serialize feed and detail writes. Never hold book_lock while waiting for the network or SQLite.
    with fetch_lock:
        if k not in ids:
            raise ValueError("编号不在当前硬件库中。")
        day = catalog["date"]
        with db() as conn:
            cached = conn.execute("SELECT 1 FROM looked WHERE day=? AND id=?", (day, k)).fetchone()
        if cached or OFFLINE:
            with book_lock:
                return {"series": sorted(history.get(k, {}).items())}
        series = sources.history(ids[k], day)
        quality.validate_series(series, day, current=ids[k])
        known = history.get(k, {})
        if any(d in known and known[d] != price for d, price in series):
            raise ValueError("详情与已有同日报价不一致，已保留原记录。请先重新核对目录。")
        with db() as conn:
            conn.executemany(
                "INSERT OR REPLACE INTO prices VALUES (?,?,?)",
                [(k, d, p) for d, p in series],
            )
            conn.execute("INSERT OR REPLACE INTO looked VALUES (?,?)", (k, day))
        with book_lock:
            history.setdefault(k, {}).update(series)
            return {"series": sorted(history[k].items())}


def sync_options():
    return not OFFLINE and os.environ.get("PICKPC_AUTO_SYNC", "1").strip().lower() not in (
        "0",
        "false",
        "off",
    )


def load_sync(conn):
    saved = {k: v for k, v in conn.execute("select name,content from price_state")}
    result = {}
    try:
        result = json.loads(saved.get("last", "{}"))
        if (
            not isinstance(result, dict)
            or result.get("batch") != catalog["updated"]
            or result.get("state") not in ("ok", "error")
        ):
            result = {}
        for field in ("checked", "retry", "started", "finished"):
            if result.get(field) and datetime.fromisoformat(result[field]).tzinfo is None:
                raise ValueError("缺少时区")
        if type(result.get("failures", 0)) is not int:
            result = {}
    except (TypeError, ValueError):
        result = {}
    sync.clear()
    sync.update(state="idle", count=0)
    sync.update(result)
    sync.update(enabled=saved.get("auto", "1") != "0")
    page_cache.clear()


def next_check(now, batch, status):
    """Return a timezone-aware Beijing deadline. No request for a confirmed current day."""
    day = now.date().isoformat()
    today = now.replace(hour=11, minute=5, second=0, microsecond=0)
    tomorrow = today + timedelta(days=1)
    if status.get("day") == day:
        if status.get("failures", 0) >= 6:
            return tomorrow
        if status.get("retry"):
            return datetime.fromisoformat(status["retry"])
    if batch >= day:
        return tomorrow
    if now < today and batch >= (now.date() - timedelta(days=1)).isoformat():
        return today
    return now


def state_view():
    now = datetime.now(quality.ZONE)
    auto = sync["enabled"] and sync_options()
    return {
        **sync,
        "auto": auto,
        "offline": OFFLINE,
        "canEnable": sync_options(),
        "batch": catalog["updated"],
        "checkedAt": audit.get("checkedAt"),
        "next": next_check(now, catalog["date"], sync).isoformat(timespec="seconds") if auto else None,
    }


def set_auto(value):
    if type(value) is not bool or not sync_options():
        raise ValueError("当前运行模式不能切换自动核价")
    with db() as conn:
        conn.execute("insert or replace into price_state values ('auto',?)", ("1" if value else "0",))
    with book_lock:
        sync.update(enabled=value)
        return state_view()


def audit_trail():
    with db() as conn:
        rows = conn.execute("SELECT content FROM quote_checks ORDER BY seq DESC LIMIT 30").fetchall()
        record = conn.execute("SELECT content FROM price_state WHERE name='scheduler'").fetchone()
        try:
            status = json.loads(record[0]) if record else None
        except (ValueError, TypeError):
            status = None
    return {
        "events": [json.loads(row[0]) for row in rows],
        "schedule": status if isinstance(status, dict) else None,
    }


def finish_sync(error=None, **fields):
    now = datetime.now(quality.ZONE)
    day = now.date().isoformat()
    with book_lock:
        failures = (sync.get("failures", 0) if sync.get("day") == day else 0) + 1 if error else 0
        retry = None
        if error or catalog["date"] < day:
            target = now + timedelta(minutes=15)
            release = now.replace(hour=11, minute=5, second=0, microsecond=0)
            if now < release and (target >= release or not error):
                target = release
            retry = target.isoformat(timespec="seconds")
        result = dict(sync, **fields)
        result.update(
            state="error" if error else "ok",
            day=day,
            failures=failures,
            retry=retry,
            batch=catalog["updated"],
            message=error or "",
            finished=quality.stamp(),
        )
        result.pop("enabled", None)
    try:
        with db() as conn:
            conn.execute("insert or replace into price_state values ('last',?)", (json.dumps(result),))
            event = {
                k: result.get(k)
                for k in (
                    "batch",
                    "started",
                    "finished",
                    "state",
                    "count",
                    "cat",
                    "page",
                    "attempt",
                    "resumed",
                    "message",
                    "mode",
                )
            }
            if not error:
                event["movement"] = (audit.get("movement") or {}).get("total")
            conn.execute("INSERT INTO quote_checks(content) VALUES (?)", (json.dumps(event),))
            conn.execute(
                "DELETE FROM quote_checks WHERE seq NOT IN (SELECT seq FROM quote_checks ORDER BY seq DESC LIMIT 30)"
            )
    except sqlite3.Error:
        result["message"] = "未能保存同步记录，请检查本机存储空间"
    with book_lock:
        sync.update(result)


def trim_feed(conn, batch):
    # Retain 400 calendar days including the latest validated provider day.
    cutoff = (date.fromisoformat(batch) - timedelta(days=399)).isoformat()
    conn.execute("DELETE FROM feed WHERE day < ?", (cutoff,))


def update():
    global catalog, ids, audit

    def report(**fields):
        with book_lock:
            sync.update(fields)

    def progress(cat, n):
        report(count=n, cat=cat)

    try:
        with fetch_lock:
            new = sources.catalog(progress, cache=page_cache, report=report)
            checks = quality.summarize(new, catalog)
            new_ids = {x["id"]: x for x in new["items"]}
            rows = [(k, new["date"], v["price"]) for k, v in new_ids.items() if not v["ask"]]
            with db() as conn:
                conn.execute("BEGIN IMMEDIATE")
                newest = conn.execute("select day,data from feed order by day desc limit 1").fetchone()
                if newest and newest[0] >= new["date"]:
                    try:
                        concurrent = json.loads(newest[1])
                        quality.summarize(concurrent)
                    except (ValueError, TypeError, KeyError, AttributeError):
                        pass
                    else:
                        quality.require(concurrent["updated"] <= new["updated"], "另一窗口已同步更新的批次")
                if new["date"] > catalog["date"]:
                    new["movement"] = quality.batch_changes(catalog, new)
                    conn.executemany(
                        "INSERT OR IGNORE INTO prices VALUES (?,?,?)",
                        [(x["id"], catalog["date"], x["price"]) for x in catalog["items"] if not x["ask"]],
                    )
                elif checks == audit["categories"]:
                    new["movement"] = audit.get("movement")
                else:
                    new["movement"] = None
                conn.execute("INSERT OR REPLACE INTO feed VALUES (?,?)", (new["date"], encode(new)))
                conn.execute("DELETE FROM prices WHERE day=?", (new["date"],))
                conn.executemany("INSERT OR REPLACE INTO prices VALUES (?,?,?)", rows)
                trim_feed(conn, new["date"])
                if new["updated"] != catalog["updated"]:
                    conn.execute("DELETE FROM looked WHERE day=?", (new["date"],))
            with book_lock:
                for k in list(history):
                    if k not in new_ids:
                        del history[k]
                    else:
                        history[k].pop(new["date"], None)
                for k, d, v in rows:
                    history.setdefault(k, {})[d] = v
                catalog, ids = new, new_ids
                audit = {
                    **audit,
                    "categories": checks,
                    "checkedAt": new.get("checkedAt"),
                    "warning": "",
                    "movement": new.get("movement"),
                    "spotCheck": audit.get("spotCheck")
                    if checks == audit.get("categories")
                    and (audit.get("spotCheck") or {}).get("date") == new["date"]
                    else None,
                }
        finish_sync(count=len(rows), checked=quality.stamp())
    except Exception as exc:
        reason = (
            str(exc)
            if isinstance(exc, quality.FeedError)
            else (
                "本机写入失败，请检查存储空间"
                if isinstance(exc, sqlite3.Error)
                else "未能完整读取报价源，请检查网络与来源格式"
            )
        )
        finish_sync(reason + "，原有快照已保留。")


def sync_status(start=False, automatic=False):
    with book_lock:
        if start and not OFFLINE and sync["state"] != "busy":
            now = datetime.now(quality.ZONE)
            if automatic and (
                not sync_options() or not sync["enabled"] or next_check(now, catalog["date"], sync) > now
            ):
                return state_view()
            # Deduplicate clicks, but permit an explicit recheck after a minute.
            recent = sync.get("checked")
            cached = (
                not automatic
                and sync["state"] == "ok"
                and recent
                and 0 <= (now - datetime.fromisoformat(recent)).total_seconds() < 60
            )
            if not cached:
                sync.update(
                    state="busy",
                    count=0,
                    cat="meta",
                    page=0,
                    attempt=1,
                    resumed=0,
                    message="",
                    mode="auto" if automatic else "manual",
                    started=quality.stamp(),
                )
                threading.Thread(target=update, daemon=True).start()
        return state_view()


def auto_loop():
    if auto_stop.wait(4):
        return
    while not auto_stop.is_set():
        sync_status(start=True, automatic=True)
        auto_stop.wait(30)


def ask(request):
    import requests

    q = str(request.get("question", "")).strip()[:300]
    if not q or request.get("mode") not in ("local", "cloud"):
        raise ValueError("请确认模型和本次问题。")
    cloud = request["mode"] == "cloud"
    if cloud and OFFLINE:
        raise ValueError("离线模式不能调用云端模型。")
    c = config() if cloud else {}
    if cloud and not (
        request.get("consent") is True
        and c.get("AI_API_KEY")
        and c.get("AI_MODEL")
        and c.get("AI_BASE_URL", "").startswith("https://")
    ):
        raise ValueError("未完成本次云授权或缺少 HTTPS 云端配置。")
    key = (cloud, q, c.get("AI_MODEL"), c.get("AI_BASE_URL"))
    messages = [{"role": "system", "content": planner.PROMPT}, {"role": "user", "content": q}]
    with voice_lock:
        if key in chat_cache:
            return dict(chat_cache[key], cached=True, cost=0, tokens=0)
        ticket = None
        reserve = 0
        if cloud:
            ep = c.get("AI_BASE_URL", "").rstrip("/")
            token = c.get("AI_API_KEY", "")
            model = c.get("AI_MODEL", "")
            if not (request.get("consent") is True and token and model and ep.startswith("https://")):
                raise ValueError("未完成本次云授权或缺少 HTTPS 云端配置。")
            if not ep.endswith("/chat/completions"):
                ep += "/chat/completions"
            try:
                budget, inp, out = [
                    float(c.get(field, 0))
                    for field in ("AI_DAILY_BUDGET", "AI_INPUT_PER_M", "AI_OUTPUT_PER_M")
                ]
            except (ValueError, TypeError) as error:
                raise ValueError("云端单价或预算格式无效，请检查 .env。") from error
            if not (0 < budget <= 500 and 0 < inp < 10000 and 0 < out < 10000):
                raise ValueError("请配置当日预算和输入、输出单价。")
            reserve = ((len(encode(messages)) + 512) * inp + planner.MAX_TOKENS * out) / 1e6
            with db() as conn:
                conn.execute("BEGIN IMMEDIATE")
                d = str(date.today())
                spent = conn.execute(
                    "SELECT coalesce(sum(reserved),0) FROM usage WHERE day=?", (d,)
                ).fetchone()[0]
                if reserve + spent > budget:
                    raise ValueError("剩余预算不足，未调用。")
                ticket = conn.execute("INSERT INTO usage(day,reserved) VALUES (?,?)", (d, reserve)).lastrowid
        else:
            ep, token, model = runner.endpoint()
        with requests.Session() as s:
            if not cloud:
                s.trust_env = False
            reply = s.post(
                ep,
                headers={"Authorization": "Bearer " + token},
                json={
                    "model": model,
                    "messages": messages,
                    "max_tokens": planner.MAX_TOKENS,
                    "response_format": {"type": "json_object"}
                    if cloud
                    else {"type": "json_object", "schema": planner.SCHEMA},
                    "temperature": 0,
                },
                timeout=(8, 55),
                allow_redirects=False,
            )
            if reply.status_code != 200:
                raise ValueError("模型请求失败，请检查配置。")
            obj = reply.json()
        usage = obj.get("usage") or {}
        if ticket and usage.get("prompt_tokens") and usage.get("completion_tokens"):
            a, b = int(usage["prompt_tokens"]), int(usage["completion_tokens"])
            with db() as conn:
                conn.execute(
                    "UPDATE usage SET input=?,output=?,reserved=? WHERE id=?",
                    (a, b, (a * inp + b * out) / 1e6, ticket),
                )
            reserve = (a * inp + b * out) / 1e6
        plan = planner.validate(obj["choices"][0]["message"]["content"], q)
        if len(chat_cache) >= 40:
            chat_cache.pop(next(iter(chat_cache)))
        chat_cache[key] = {
            **plan,
            "model": model,
            "tokens": int(
                usage.get("total_tokens")
                or (usage.get("prompt_tokens", 0) + usage.get("completion_tokens", 0))
            ),
            "cost": round(reserve, 7),
            "estimated": bool(ticket and not usage.get("completion_tokens")),
        }
        return chat_cache[key]


def spreadsheet(raw):
    import zipfile

    try:
        import openpyxl
    except ImportError as error:
        raise ValueError("未安装 Excel 依赖，请导入 CSV 或直接粘贴文字。") from error

    with zipfile.ZipFile(io.BytesIO(raw)) as z:
        if len(z.infolist()) > 400 or sum(f.file_size for f in z.infolist()) > 20000000:
            raise ValueError("表格解压后过大，请仅保留清单。")
    book = openpyxl.load_workbook(io.BytesIO(raw), read_only=True, data_only=True, keep_links=False)
    try:
        sheet = book.worksheets[0]
        if (sheet.max_row or 0) > 50:
            raise ValueError("请只保留最多 50 行。")
        table = [
            [
                str(value)[:120].replace("\n", " ").replace("\r", " ") if value is not None else ""
                for value in row
            ]
            for row in sheet.iter_rows(max_row=50, max_col=12, values_only=True)
            if any(value is not None for value in row)
        ]
        return {
            "text": "\n".join(" ".join(v for v in row if v) for row in table).strip(),
            "table": table,
        }
    finally:
        book.close()


class Page(BaseHTTPRequestHandler):
    def handle(self):
        try:
            super().handle()
        except ConnectionError:
            pass

    def log_message(self, *a):
        pass

    def send_data(self, payload, kind="application/json; charset=utf-8", code=200):
        if not isinstance(payload, bytes):
            payload = encode(payload)
        compress = (
            len(payload) > 4096
            and "gzip" in self.headers.get("Accept-Encoding", "")
            and (kind.startswith("text") or "json" in kind or "javascript" in kind)
        )
        if compress:
            payload = gzip.compress(payload, compresslevel=3)
        self.send_response(code)
        self.send_header("Content-Type", kind)
        self.send_header("X-PickPC", INSTANCE)
        self.send_header("Content-Length", str(len(payload)))
        self.send_header(
            "Cache-Control",
            "no-store" if self.path == "/" or self.path.startswith("/api/") else "private, max-age=900",
        )
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header(
            "Content-Security-Policy",
            "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' blob: data:; frame-ancestors 'none'; object-src 'none'; base-uri 'none'",
        )
        if compress:
            self.send_header("Content-Encoding", "gzip")
        self.end_headers()
        self.wfile.write(payload)

    def allowed(self, post=False):
        host = self.headers.get("Host")
        allowed_hosts = {self.server.host, self.server.host.replace("127.0.0.1", "localhost")}
        if self.server.host.endswith(":80"):
            allowed_hosts.update({"127.0.0.1", "localhost"})
        if host not in allowed_hosts or len(self.headers.get_all("Host", [])) != 1:
            return False
        if post and self.headers.get("Origin") != "http://" + host:
            return False
        return (
            self.path == "/api/health"
            or not self.path.startswith("/api/")
            or self.headers.get("X-Desk") == TOKEN
        )

    def do_GET(self):
        if not self.allowed():
            return self.send_data({"error": "请打开正确的本机地址并刷新。"}, code=403)
        if self.path == "/api/health":
            return self.send_data(
                {"status": "ok", "mode": "container" if CONTAINER else "local", "date": catalog["date"]}
            )
        if self.path == "/api/radar":
            try:
                return self.send_data((DIST / "radar-demo.json").read_bytes())
            except OSError:
                return self.send_data({"error": "模拟资料缺失，请重新构建。渠道实价仍可用。"}, code=503)
        if self.path == "/api/data":
            return self.send_data(index())
        if self.path == "/api/sync-log":
            return self.send_data(audit_trail())
        if self.path == "/api/sync":
            return self.send_data(sync_status())
        f = (DIST / (urlparse(self.path).path.lstrip("/") or "index.html")).resolve()
        if not f.is_relative_to(DIST) or not f.is_file():
            return self.send_data({}, code=404)
        content = f.read_bytes()
        if f.name == "index.html":
            content = content.replace(b"__ACCESS__", TOKEN.encode())
        return self.send_data(
            content,
            "text/javascript"
            if f.suffix == ".js"
            else mimetypes.guess_type(str(f))[0] or "application/octet-stream",
        )

    def do_POST(self):
        if not self.path.startswith("/api/") or not self.allowed(True):
            return self.send_data({"error": "本机地址或授权已失效，请刷新页面。"}, code=403)
        try:
            n = int(self.headers.get("Content-Length", 0))
            if not 0 < n <= (9000000 if self.path == "/api/ocr" else 2600000):
                raise ValueError("请求为空或过大，图片限 9 MB。")
            raw = self.rfile.read(n)
            if self.path == "/api/ocr":
                return self.send_data(recognize(raw))
            if self.path == "/api/xlsx":
                return self.send_data(spreadsheet(raw))
            b = json.loads(raw)
            if not isinstance(b, dict):
                raise ValueError("请求格式不正确。")
            if CONTAINER and self.path in ("/api/device", "/api/close"):
                return self.send_data({"error": "容器不支持检测宿主机或从网页关闭服务。"}, code=403)
            if self.path == "/api/device":
                return self.send_data(hardware.detect(b))
            if self.path == "/api/close":
                threading.Thread(target=self.server.shutdown, daemon=True).start()
                return self.send_data({"ok": True})
            if self.path == "/api/notebook-prices":
                if CONTAINER or OFFLINE or os.getenv("PICKPC_LIVE_QUOTES") == "0":
                    return self.send_data({"disabled": True})
                import notebook_prices

                if b == {"action": "recent"}:
                    return self.send_data({"recent": notebook_prices.prices.recent()})
                if set(b) - {"id", "refresh"} or not isinstance(b.get("refresh", False), bool):
                    raise ValueError("仅接受目录编号和刷新开关")
                return self.send_data(notebook_prices.prices.lookup(b.get("id"), b.get("refresh", False)))
            if self.path == "/api/batch-prices":
                disabled = CONTAINER or OFFLINE or os.getenv("PICKPC_LIVE_QUOTES") == "0"
                with book_lock:
                    book = catalog
                return self.send_data(batch_prices.batch.request(b.get("action"), book, disabled))
            if self.path == "/api/live-prices":
                with book_lock:
                    current, batch = ids, catalog["date"]
                result = live_prices.query(
                    b,
                    current,
                    batch,
                    offline=OFFLINE or os.getenv("PICKPC_LIVE_QUOTES") == "0",
                    container=CONTAINER,
                )
                if not b.get("url") and not CONTAINER and ("jd" in result or "supplier" in result):
                    try:
                        with db() as conn:
                            live_prices.remember_public(conn, result)
                            live_prices.restore_public(conn, result)
                    except sqlite3.Error:
                        result["recordWarning"] = "本次记录未能保存"
                return self.send_data(result)
            if self.path == "/api/save":
                return self.send_data(save(b))
            if self.path == "/api/history":
                return self.send_data(detail(b.get("id")))
            if self.path == "/api/ask":
                return self.send_data(ask(b))
            if self.path == "/api/unload":
                with voice_lock:
                    runner.close()
                return self.send_data({"ok": True})
            if self.path == "/api/auto-sync":
                return self.send_data(set_auto(b.get("enabled")))
            if self.path == "/api/sync":
                return self.send_data(sync_status(start=True))
            self.send_data({}, code=404)
        except ConnectionError:
            return
        except Exception as e:
            message = (
                str(e)
                if type(e) is ValueError and re.match(r"[\u4e00-\u9fff]", str(e))
                else "操作未完成，请检查数据或网络，已保留本机记录。"
            )
            self.send_data({"error": message}, code=400)


class LocalServer(ThreadingHTTPServer):
    # On Windows SO_REUSEADDR can make two live listeners share one port.
    allow_reuse_address = os.name != "nt"
    allow_reuse_port = False

    def server_bind(self):
        if os.name == "nt":
            self.socket.setsockopt(socket.SOL_SOCKET, socket.SO_EXCLUSIVEADDRUSE, 1)
        super().server_bind()


def bind_local(port):
    try:
        return LocalServer(("127.0.0.1", port), Page)
    except OSError as exc:
        if not port or exc.errno not in (errno.EADDRINUSE, errno.EACCES, 10048, 10013):
            raise
        # Bind directly to port zero. The OS allocates and reserves it atomically.
        return LocalServer(("127.0.0.1", 0), Page)


def still_running(port):
    # Only probe a previously recorded loopback port. Never follow redirects.
    try:
        with contextlib.closing(HTTPConnection("127.0.0.1", port, timeout=1)) as client:
            client.request("GET", "/api/health")
            response = client.getresponse()
            return response.status == 200 and response.getheader("X-PickPC") == INSTANCE
    except (OSError, HTTPException):
        return False


@contextlib.contextmanager
def launch_record(requested):
    """Serialize concurrent clicks. Closing the file releases the OS lock, even on exit."""
    if not requested:
        yield None
        return
    folder = USER / "ports"
    folder.mkdir(parents=True, exist_ok=True)
    with (folder / f"{INSTANCE}-{requested}.port").open("a+b") as record:
        record.seek(0)
        if os.name == "nt":
            import msvcrt

            msvcrt.locking(record.fileno(), msvcrt.LK_LOCK, 1)
        else:
            import fcntl

            fcntl.flock(record, fcntl.LOCK_EX)
        yield record


def start_local(requested):
    with launch_record(requested) as record:
        if record is not None:
            raw = record.read(6)
            if raw.isdigit() and 0 < int(raw) <= 65535 and still_running(int(raw)):
                return None, int(raw)
        initialize()
        http = bind_local(requested)
        try:
            if record is not None:
                record.seek(0)
                record.truncate()
                record.write(str(http.server_port).encode("ascii"))
                record.flush()
            return http, http.server_port
        except BaseException:
            http.server_close()
            raise


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--no-browser", action="store_true")
    parser.add_argument("--offline", action="store_true")
    parser.add_argument("--port", type=int, default=0)
    a = parser.parse_args()
    if a.offline:
        OFFLINE = True
        INSTANCE = version_id()
    if not (DIST / "index.html").is_file():
        raise SystemExit("请先运行 npm run build。")
    if not 0 <= a.port <= 65535:
        parser.error("端口应在 0 到 65535 之间")
    if CONTAINER:
        # The container must always listen on its fixed internal port.
        initialize()
        instance = ThreadingHTTPServer(("0.0.0.0", a.port), Page)
    else:
        instance, port = start_local(a.port)
        if instance is None:
            site = f"http://127.0.0.1:{port}/"
            print("已在运行 " + site, flush=True)
            if not a.no_browser:
                webbrowser.open(site)
            raise SystemExit(0)
    with instance as http:
        http.host = "127.0.0.1:" + (
            str(int(os.getenv("PICKPC_SITE_PORT", str(http.server_port))))
            if CONTAINER
            else str(http.server_port)
        )
        site = "http://" + http.host + "/"
        label = (
            f"端口 {a.port} 已被占用或不可用，装机雷达已切换到"
            if not CONTAINER and a.port and a.port != http.server_port
            else "装机雷达"
        )
        print(label + "   " + site, flush=True)
        print("关闭时按 Ctrl+C，个人清单位于 " + str(USER), flush=True)
        if sync_options():
            threading.Thread(target=auto_loop, daemon=True).start()
        if not a.no_browser and not CONTAINER:
            threading.Thread(target=webbrowser.open, args=(site,), daemon=True).start()
        try:
            http.serve_forever()
        except KeyboardInterrupt:
            pass
        finally:
            auto_stop.set()
            runner.close()
