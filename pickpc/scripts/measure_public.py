"""Measure actual public matches, one result per product ID. No account or local database."""

import json
import sys
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
import live_prices as live
import public_sources as ps
import store_quotes as stores


def measure():
    book = json.loads((ROOT / "data/quotes.json").read_bytes())
    ids = {r["id"]: r for r in book["items"]}
    report = {"at": live.quality.stamp(), "catalog": book["updated"], "classes": {}}
    report["merchantModels"] = {}
    for cat in live.START:
        products = {k: v for k, v in ids.items() if v["cat"] == cat}
        checks = {"jd": (live.retailer, cat, ids), "supplier": (live.supplier, cat, ids)}
        for provider in ps.EXTRA:
            url = next((url for k in products if (url := ps.resource(provider, cat, k))), None)
            if url:
                checks[provider] = (live.fetch, url)
        hits = set()
        priced = set()
        summary = {}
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
                found = {
                    r["candidate"]
                    for r in rows
                    if r.get("candidate") in products and r.get("price") and not r.get("family")
                }
                hits.update(found)
                if s in ("jd", "east", "supplier"):
                    priced.update(found)
                    for key in sorted(found):
                        report["merchantModels"].setdefault(key, []).append(s)
                summary[s] = {"status": "ok", "read": block["checkedAt"], "matched": len(found)}
        # Recheck only the public pages attached to reviewed products. The catalog
        # remains the denominator, including unpriced and unlinked products.
        keys = [k for k in products if stores.active(products[k])]
        named = set()
        linked = set()
        missed = []
        previous = len(priced)
        with ThreadPoolExecutor(max_workers=2) as pool:
            for key, block in zip(
                keys, pool.map(lambda k: stores.check(ids[k], live.fetch), keys), strict=True
            ):
                if block.get("error") or block.get("partial"):
                    missed.append(key)
                for row in block["items"]:
                    sources = report["merchantModels"].setdefault(key, [])
                    name = "rm" if row["market"] == "tb" else "jd"
                    if name not in sources:
                        sources.append(name)
                    if row.get("seller"):
                        named.add(key)
                    linked.add(key)
        priced.update(linked)
        hits.update(linked)
        summary["reviewed"] = {
            "routes": len(keys),
            "matched": len(linked),
            "additional": len(priced) - previous,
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
    report["finished"] = live.quality.stamp()
    return report


if __name__ == "__main__":
    print(json.dumps(measure(), ensure_ascii=False, indent=2))
