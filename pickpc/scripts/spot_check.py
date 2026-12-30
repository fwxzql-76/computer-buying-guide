"""Read-only manual spot check against public item details, separate from the catalog download."""

import argparse
import json
import random
import time
from pathlib import Path

from verify_prices import DATA, pq, read, sources


def sample(doc, history, rules, seed):
    randomizer = random.Random(seed)
    chosen = []
    for cat in pq.CATS:
        pool = sorted((r for r in doc["items"] if r["cat"] == cat and not r["ask"]), key=lambda r: r["id"])
        # Check scarce history and unusually large moves first, then take a reproducible sample.
        focus = [
            r
            for r in pool
            if (
                r["id"] in rules
                and len(history.get(r["id"], [])) < 14
                or r["prev"]
                and abs(r["price"] - r["prev"]) * 10 >= r["prev"] * 3
            )
        ]
        other = [r for r in pool if r not in focus]
        randomizer.shuffle(other)
        chosen.extend(focus + other[: max(0, 5 - len(focus))])
    return chosen


def inspect(item, payload, date, prior):
    points = pq.parse_detail(payload, item, date)
    old = dict(prior)
    overlap = [(d, p) for d, p in points if d in old]
    return dict(
        id=item["id"],
        cat=item["cat"],
        name=item["name"],
        price=item["price"],
        url="https://diannaobaojia.com/p/" + item["id"] + ".html",
        points=len(points),
        shared=len(overlap),
        conflicts=[d for d, p in overlap if old[d] != p],
        extra=sum(d not in old for d, p in points),
        fields=[x for x in ("id", "cat", "brand", "name", "date", "price", "ask") if x in payload],
    )


def merge_observations(existing, verified):
    merged = dict(existing)
    for when, price in verified:
        pq.require(when not in merged or merged[when] == price, "同日报价冲突，禁止覆盖")
        merged[when] = price
    return sorted(merged.items())


def check(folder):
    doc = read(DATA / "quotes.json")
    history = read(DATA / "history.json")
    seed = int(doc["date"].replace("-", ""))
    chosen = sample(doc, history, read(DATA / "rules.json"), seed)
    root = folder.resolve()
    pq.require(not root.is_relative_to(DATA.parents[1]), "原始记录须保存在仓库之外")
    root.mkdir(parents=True, exist_ok=True)
    report = []
    additions = {}
    with sources.requests.Session() as client:
        for row in chosen:
            k = row["id"]
            pq.require(pq.ID.fullmatch(k), "无效编号")
            target = root / (k + ".json")
            if target.exists():
                capture = read(target)
            else:
                time.sleep(2.3)
                raw = sources.fetch(action="item", id=k, client=client)
                capture = dict(updated=doc["updated"], checkedAt=pq.stamp(), payload=raw)
                with target.open("x", encoding="utf8") as f:
                    json.dump(capture, f, ensure_ascii=False)
            pq.require(capture["updated"] == doc["updated"], "抽样批次不一致，请换目录")
            entry = inspect(row, capture["payload"], doc["date"], history.get(k, []))
            entry["checkedAt"] = capture["checkedAt"]
            report.append(entry)
            additions[k] = pq.parse_detail(capture["payload"], row, doc["date"])
            print(k, entry["shared"], entry["conflicts"], flush=True)
        pq.require(
            sources.fetch(action="meta", client=client)["updated_at"] == doc["updated"],
            "来源已更新，请重查目录",
        )
    result = dict(updated=doc["updated"], seed=seed, checked=len(report), rows=report)
    (root / "report.json").write_text(json.dumps(result, ensure_ascii=False, indent=2) + "\n", "utf8")
    pq.require(not any(r["conflicts"] for r in report), "同日价格差异需要人工复核")
    for k, extra in additions.items():
        history[k] = merge_observations(history.get(k, []), extra)
    candidate = root / "history-candidate.json"
    candidate.write_text(json.dumps(history, ensure_ascii=False) + "\n", "utf8")


if __name__ == "__main__":
    args = argparse.ArgumentParser(description=__doc__)
    args.add_argument("folder", type=Path)
    check(args.parse_args().folder)
