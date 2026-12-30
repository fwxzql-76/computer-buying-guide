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
from datetime import date
from http.client import HTTPConnection, HTTPException
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlparse

import hardware
import planner
import price_quality as quality
import retail
import sources
from runner import Runner

ROOT = Path(__file__).resolve().parent
DIST = ROOT / "dist"
USER = Path(os.environ.get("PICKPC_HOME", Path(os.environ.get("LOCALAPPDATA", Path.home())) / "PickPC-Radar"))
CONTAINER = os.environ.get("PICKPC_DEPLOYMENT") == "container"
TOKEN = secrets.token_urlsafe(32)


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
        history = {}
        base_rows = {r["id"]: r for r in bundled["items"]}
        ids = {r["id"]: r for r in catalog["items"]}
        for key, points in archive.items():
            quality.validate_series(points, bundled["date"], current=base_rows[key])
            if key in ids:
                history[key] = dict(points)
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
    with book_lock:
        sync.clear()
        sync.update(state="idle", count=0)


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
            "rules": rules,
            "audit": audit,
            "history": {k: sorted(v.items()) for k, v in history.items()},
            "rev": row[0],
            "desk": personal,
            "ai": {
                "local": runner.installed(),
                "cloud": bool(c.get("AI_API_KEY") and c.get("AI_MODEL") and c.get("AI_BASE_URL")),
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
        if cached:
            with book_lock:
                return {"series": sorted(history.get(k, {}).items())}
        series = sources.history(ids[k], day)
        quality.validate_series(series, day, current=ids[k])
        with db() as conn:
            conn.executemany(
                "INSERT OR REPLACE INTO prices VALUES (?,?,?)",
                [(k, d, p) for d, p in series],
            )
            conn.execute("INSERT OR REPLACE INTO looked VALUES (?,?)", (k, day))
        with book_lock:
            history.setdefault(k, {}).update(series)
            return {"series": sorted(history[k].items())}


def update():
    global catalog, ids, audit

    def progress(cat, n):
        with book_lock:
            sync.update(count=n, cat=cat)

    try:
        with fetch_lock:
            new = sources.catalog(progress)
            checks = quality.summarize(new, catalog)
            new_ids = {x["id"]: x for x in new["items"]}
            rows = [(k, new["date"], v["price"]) for k, v in new_ids.items() if not v["ask"]]
            with db() as conn:
                conn.execute("INSERT OR REPLACE INTO feed VALUES (?,?)", (new["date"], encode(new)))
                conn.execute("DELETE FROM prices WHERE day=?", (new["date"],))
                conn.executemany("INSERT OR REPLACE INTO prices VALUES (?,?,?)", rows)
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
                audit = {**audit, "categories": checks, "checkedAt": new.get("checkedAt"), "warning": ""}
                sync.update(state="ok", count=len(rows), day=quality.stamp()[:10], checked=quality.stamp())
    except Exception as exc:
        reason = str(exc) if isinstance(exc, quality.FeedError) else "未能完整读取报价源"
        with book_lock:
            sync.update(state="error", message=reason + "，原有快照已保留。")


def sync_status(start=False):
    with book_lock:
        if start and sync["state"] != "busy":
            now = quality.stamp()
            # A check before the daily morning publication must not block the afternoon refresh.
            cached = (
                sync["state"] == "ok"
                and sync.get("day") == now[:10]
                and (
                    catalog["date"] == now[:10]
                    or (sync.get("checked", "")[11:13] >= "11") == (now[11:13] >= "11")
                )
            )
            if not cached:
                sync.clear()
                sync.update(state="busy", count=0, day=now[:10])
                threading.Thread(target=update, daemon=True).start()
        return sync.copy()


def ask(request):
    import requests

    q = str(request.get("question", "")).strip()[:300]
    if not q or request.get("mode") not in ("local", "cloud"):
        raise ValueError("请确认模型和本次问题。")
    cloud = request["mode"] == "cloud"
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
    parser.add_argument("--port", type=int, default=0)
    a = parser.parse_args()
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
        if not a.no_browser and not CONTAINER:
            threading.Thread(target=webbrowser.open, args=(site,), daemon=True).start()
        try:
            http.serve_forever()
        except KeyboardInterrupt:
            pass
        finally:
            runner.close()
