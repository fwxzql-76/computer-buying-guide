"""Offline, reproducible coverage by configuration. Optional comparison against a prior JSON export."""

import argparse
import json
import sys
from collections import Counter
from datetime import datetime
from pathlib import Path
from urllib.parse import urlsplit

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import notebook_prices as p


def verified(model):
    return [x for x in model.get("snapshot", {}).get("offers", []) if x["kind"] in ("dealer", "direct")]


def report(models):
    priced = [m for m in models if verified(m)]
    dates = [m["snapshot"]["checked"] for m in priced]
    return {
        "configurations": len(models),
        "merchants": len(priced),
        "coveragePercent": round(100 * len(priced) / len(models), 1),
        "observed": [min(dates), max(dates)] if dates else [],
        "bySource": dict(Counter(m["provider"] for m in priced)),
        "byBrand": dict(sorted(Counter(m["brand"] for m in priced).items())),
        "totalByBrand": dict(sorted(Counter(m["brand"] for m in models).items())),
        "platformOnly": sum(bool(m.get("snapshot", {}).get("offers")) and not verified(m) for m in models),
        "discountOnly": sum(
            bool(m.get("snapshot", {}).get("conditional")) and not verified(m) for m in models
        ),
        "byMinimumPrice": {
            str(n): sum(n <= min(x["price"] for x in verified(m)) < upper for m in priced)
            for n, upper in zip(
                [0, 4000, 6000, 8000, 10000, 15000, 20000, 30000],
                [4000, 6000, 8000, 10000, 15000, 20000, 30000, 500001],
                strict=True,
            )
        },
    }


def verify(models):
    assert [r["id"] for r in models] == json.loads(p.DATA.with_name("notebook-ids.json").read_text("utf8"))
    assert len(models) == len(p.catalog())
    seen = set()
    for r in models:
        source = p.source_url(r)
        assert source == r.get("url", source)
        for variant in r.get("variants", {}):
            key = (r["provider"], variant)
            assert key not in seen, key
            seen.add(key)
        q = r.get("snapshot")
        if not q:
            continue
        assert q["id"] == r["id"] and not q.get("failed")
        t = datetime.fromisoformat(q["checked"])
        assert t.tzinfo
        for x in q["offers"]:
            assert p.amount(x["price"]) and not x.get("conditional")
            assert x["link"].startswith("https://")
            if x["kind"] == "dealer":
                assert urlsplit(x["link"]).hostname == "s.zol.com.cn"
                assert 0 <= (t - datetime.fromisoformat(x["updated"])).total_seconds() <= 86400
            elif x["kind"] == "direct":
                assert x["link"] == source
                if r["provider"] in p.stores.SHOPS:
                    assert x["variant"] in r["variants"] and x["shop"] == p.stores.SHOPS[r["provider"]]
            else:
                assert x["kind"] == "platform" and urlsplit(x["link"]).hostname == "item.jd.com"
        for x in q.get("conditional", []):
            assert x["conditional"] and x["variant"] in r["variants"] and x["link"] == source
        if q["offers"]:
            assert q["offers"][0]["price"] == min(x["price"] for x in (verified(r) or q["offers"]))


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--base", type=Path, help="上一期 notebook-market.json 路径")
    args = parser.parse_args()
    rows = json.loads(p.DATA.read_text("utf8"))["models"]
    verify(rows)
    result = {"current": report(rows)}
    if args.base:
        prior = json.loads(args.base.read_text("utf-8-sig"))["models"]
        previous = {r["id"] for r in prior}
        assert previous <= p.catalog().keys()
        result["before"] = report(prior)
        result["originalIdsNow"] = report([r for r in rows if r["id"] in previous])
    print(json.dumps(result, indent=2, ensure_ascii=False))


if __name__ == "__main__":
    main()
