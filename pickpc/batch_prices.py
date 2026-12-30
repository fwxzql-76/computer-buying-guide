"""Bounded, local-only price rounds shared by the web app and verification CLI."""

import json
import threading
import time
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from urllib.parse import urlsplit

import live_prices as live
import public_sources as ps
import store_quotes as stores

PLATFORMS = ("jd", "tb", "pdd")


class Interrupted(Exception):
    pass


class Round:
    """Load each URL once per round, even when several products use it."""

    def __init__(self, stop, fetch):
        self.stop = stop
        self.fetch = fetch
        self.lock = threading.Lock()
        self.pending = {}
        self.pages = {}
        self.last = {}
        self.no_seller = {k: 0 for k in PLATFORMS}
        self.scanned = {k: 0 for k in PLATFORMS}
        self.failed = 0
        self.cached = 0

    def read(self, url, refresh=False):
        with self.lock:
            first = url not in self.pending
            ready = self.pending.setdefault(url, threading.Event())
        if not first:
            ready.wait()
            if self.stop.is_set():
                raise Interrupted
            if not self.pages.get(url):
                raise ValueError("此页未核实")
            return self.pages[url]
        try:
            host = urlsplit(url).hostname
            with self.lock:
                due = max(time.monotonic(), self.last.get(host, 0) + 1)
                self.last[host] = due
            if self.stop.wait(max(0, due - time.monotonic())):
                raise Interrupted
            try:
                block = self.fetch(url, False)
            except (ValueError, OSError):
                with self.lock:
                    self.failed += 1
                raise
            with self.lock:
                self.pages[url] = block
                if block.get("cached"):
                    self.cached += 1
                if not block.get("stale"):
                    for k, n in block.get("scanned", {}).items():
                        self.scanned[k] += n
                        self.no_seller[k] += block.get("noSeller", {}).get(k, 0)
                    if url.startswith(stores.JD):
                        self.scanned["jd"] += len(block.get("items", []))
            return block
        finally:
            ready.set()


def measure(book=None, progress=lambda *args: None, stop=None, fetch=None):
    if book is None:
        book = json.loads((Path(__file__).parent / "data/quotes.json").read_bytes())
    stop = stop or threading.Event()
    group = Round(stop, fetch or live.fetch)
    ids = {r["id"]: r for r in book["items"]}
    report = {"at": live.quality.stamp(), "catalog": book["updated"], "classes": {}, "merchantModels": {}}
    models = report["merchantModels"]
    evidence = {}

    # Compare evidence from independent pages before counting a model. One item URL
    # cannot prove two variants or two concurrent prices for the same platform.
    def reconcile(keys):
        seen = {}
        conflicts = set()

        def identity(v):
            return (v["provider"], v["url"], v["shop"], v["title"] if v["provider"] == "east" else None)

        for key in keys:
            for item in evidence.get(key, []):
                uid = identity(item)
                value = (key, item["price"], item["title"])
                if seen.setdefault(uid, value) != value:
                    conflicts.add(uid)
        if conflicts:
            for key in keys:
                if key not in evidence:
                    continue
                rows = [v for v in evidence[key] if identity(v) not in conflicts]
                if rows:
                    evidence[key] = rows
                    models[key] = list(dict.fromkeys(v["provider"] for v in rows))
                else:
                    del evidence[key]
                    del models[key]
        return len(conflicts)

    def record(key, provider, row, read):
        if provider not in models.setdefault(key, []):
            models[key].append(provider)
        values = evidence.setdefault(key, [])
        datum = dict(
            provider=provider,
            price=row["price"],
            title=row["title"],
            url=row["link"],
            read=read,
            observed=row.get("collected") or row.get("updated"),
            shop=row.get("seller"),
            source=row.get("source"),
        )
        if not any(
            v["url"] == datum["url"]
            and v["shop"] == datum["shop"]
            and v["title"] == datum["title"]
            and v["price"] == datum["price"]
            and v["provider"] == provider
            for v in values
        ):
            values.append(datum)

    for cat in live.START:
        if stop.is_set():
            raise Interrupted
        products = {k: v for k, v in ids.items() if v["cat"] == cat}
        checks = {
            "jd": (live.retailer, cat, ids, None, False, group.read),
            "supplier": (live.supplier, cat, ids, False, group.read),
        }
        for provider in ps.EXTRA:
            url = next((url for k in products if (url := ps.resource(provider, cat, k))), None)
            if url:
                checks[provider] = (group.read, url)
        references = set()
        priced = set()
        summary = {}
        progress(cat, len(report["classes"]), len(group.pages), len(models))
        with ThreadPoolExecutor(max_workers=3) as pool:
            tasks = {s: pool.submit(fn, *args) for s, (fn, *args) in checks.items()}
            for s, f in tasks.items():
                try:
                    block = f.result()
                except (ValueError, OSError):
                    summary[s] = {"status": "unavailable"}
                    continue
                if block.get("unsupported") or block.get("stale"):
                    summary[s] = {"status": "stale" if block.get("stale") else "unsupported"}
                    continue
                rows = block["items"]
                if s in ps.EXTRA:
                    rows = [v for k in products for v in ps.selected(block, ids, k)["items"]]
                valid = [
                    r
                    for r in rows
                    if r.get("candidate") in products and r.get("price") and not r.get("family")
                ]
                found = {r["candidate"] for r in valid}
                if s in ("jd", "east", "supplier"):
                    priced.update(found)
                    for row in valid:
                        record(row["candidate"], s, row, block["checkedAt"])
                else:
                    references.update(found)
                summary[s] = {"status": "ok", "read": block["checkedAt"], "matched": len(found)}
            # Public PDD samples must pass the same reviewed ID, title, seller and freshness tests.
            # Discovery never creates a verified binding by itself.
            categories = {
                "cooler": ["air_cooling", "liquid_cooling"],
                "mb": ["motherboard"],
                "ram": ["memory"],
            }.get(cat, [cat])
            probe = [
                pool.submit(group.read, stores.catalog_url(c, "pdd", p))
                for c in categories
                for p in ([1, 2] if c == "psu" else [1])
            ]
            keys = [k for k in products if stores.active(products[k])]
            named = set()
            linked = set()
            missed = []
            previous = len(priced)
            for key, block in zip(
                keys, pool.map(lambda k: stores.check(ids[k], group.read), keys), strict=True
            ):
                if stop.is_set():
                    raise Interrupted
                if block.get("error") or block.get("partial"):
                    missed.append(key)
                for row in block["items"]:
                    record(key, row["market"], row, row["readAt"])
                    if row.get("seller"):
                        named.add(key)
                    linked.add(key)
                progress(cat, len(report["classes"]), len(group.pages), len(models))
            pdd_scanned = 0
            for task in probe:
                try:
                    result = task.result()
                    if not result.get("stale"):
                        pdd_scanned += result.get("scanned", {}).get("pdd", 0)
                except (ValueError, OSError):
                    pass
            summary["pddSamples"] = pdd_scanned
        conflicts = reconcile(products)
        priced = set(products) & set(evidence)
        hits = references | priced
        named = {key for key in priced if any(v.get("shop") for v in evidence[key])}
        summary["conflicts"] = conflicts
        summary["reviewed"] = {
            "routes": len(keys),
            "matched": len(linked),
            "additional": max(0, len(priced) - previous),
            "unavailable": missed,
        }
        report["classes"][cat] = dict(
            namedShop=len(named),
            catalog=len(products),
            channelSnapshot=sum(bool(x["price"] and not x["ask"]) for x in products.values()),
            external=len(hits),
            shopOrSupply=len(priced),
            checks=summary,
        )
    if stop.is_set():
        raise Interrupted
    report["finished"] = live.quality.stamp()
    report["platforms"] = {
        k: {
            "cards": group.scanned[k],
            "missingShop": group.no_seller[k] if k != "jd" else None,
            "matched": sum(k in v for v in models.values()),
        }
        for k in PLATFORMS
    }
    report["platformUnion"] = sum(bool(set(v) & set(PLATFORMS)) for v in models.values())
    report.update(pages=len(group.pages), failed=group.failed, cached=group.cached)
    return report, evidence


class Batch:
    def __init__(self):
        self.lock = threading.Lock()
        self.status = {"running": False}
        self.stop = threading.Event()
        self.last = -1e10

    def update(self, cat, done, pages, count):
        with self.lock:
            self.status.update(cat=cat, done=done, pages=pages, count=count)

    def run(self, book):
        try:
            report, evidence = measure(book, self.update, self.stop)
            with self.lock:
                if self.stop.is_set():
                    raise Interrupted
                if not evidence:
                    raise ValueError("没有有效报价")
                self.status = dict(running=False, report=report, offers=evidence)
        except Exception as e:
            with self.lock:
                self.status.update(
                    running=False,
                    message="已停止，保留上次完整结果。"
                    if isinstance(e, Interrupted)
                    else "本次未能完成核价，保留上次结果。",
                )

    def request(self, action, book, disabled):
        if disabled:
            raise ValueError("完整批量查价仅在本机联网版开放")
        with self.lock:
            if action not in ("status", "start", "stop"):
                raise ValueError("未知操作")
            if self.status.get("report", {}).get("catalog") not in (None, book["updated"]):
                self.status.pop("report", None)
                self.status.pop("offers", None)
            if action == "start" and not self.status["running"]:
                if time.monotonic() - self.last < 300:
                    raise ValueError("五分钟内复用上一次查询，请稍后重试")
                self.last = time.monotonic()
                self.stop.clear()
                self.status.update(running=True, done=0, pages=0, count=0, cat="", message="")
                threading.Thread(target=self.run, args=(book,), daemon=True).start()
            if action == "stop" and self.status["running"]:
                self.stop.set()
                self.status["message"] = "正在停止"
            return {
                k: v
                for k, v in self.status.items()
                if not self.status["running"] or k not in ("report", "offers")
            }


batch = Batch()
