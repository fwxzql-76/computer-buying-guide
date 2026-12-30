"""Build a review candidate from a verified older archive and an independent full catalog.
Run in a disposable checkout. Never republish a changed rule without checking its model.
"""

import argparse
from collections import Counter
from datetime import datetime
from pathlib import Path

import capture_prices as capture
from verify_prices import DATA, pq, read, summarize


def roll(folder, out, data=DATA):
    folder = capture.require_external(folder)
    out = capture.require_external(out)
    pq.require(not out.exists(), "请为候选批次指定一个新目录")
    old = read(data / "quotes.json")
    archive = read(data / "history.json")
    prior_receipt = read(data / "receipt.json")
    prior = summarize(old, archive, read(data / "crosscheck.json")["rows"])
    pq.require(all(prior_receipt.get(k) == v for k, v in prior.items()), "旧快照与核对记录不一致")
    doc = capture.replay(folder)
    pq.summarize(doc, old)
    changes = pq.batch_changes(old, doc)
    run = read(folder / "catalog/run.json")
    checked = datetime.fromisoformat(run["captured"])
    pq.require(checked >= datetime.fromisoformat(doc["updated"]).replace(tzinfo=pq.ZONE), "采集时间早于发布")
    before = {r["id"]: r for r in old["items"]}
    history = {}
    origins = Counter()
    for row in doc["items"]:
        key = row["id"]
        observations = dict(archive.get(key, []))
        previous = before.get(key)
        if previous and not previous["ask"]:
            observations[old["date"]] = previous["price"]
        if not row["ask"]:
            observations[doc["date"]] = row["price"]
        if observations:
            history[key] = sorted(observations.items())
            origins["carried" if key in archive else "catalog"] += 1
    extra = folder / "cross.json"
    references = read(extra if extra.exists() else data / "crosscheck.json")
    receipt = summarize(doc, history, references["rows"])
    receipt.update(
        checkedAt=run["captured"],
        origins=origins,
        movement=changes,
        previousArchive=prior["archive"],
        previousBatch=old["updated"],
        firstHistoryCheck=prior_receipt["firstHistoryCheck"],
        lastHistoryCheck=prior_receipt["lastHistoryCheck"],
    )
    review = capture.review(doc, old, archive, read(data / "rules.json"))
    capture.new_file(out / "review.json", review, indent=2)
    for name, value, indent in [
        ("quotes", doc, None),
        ("history", history, None),
        ("receipt", receipt, 2),
        ("crosscheck", references, 1),
    ]:
        capture.new_file(out / f"{name}.json", value, indent=indent)
    return changes


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("capture", type=Path)
    parser.add_argument("out", type=Path)
    args = parser.parse_args()
    print(roll(args.capture, args.out)["total"])
    print("请人工复核 review.json 中的下架、改名和跳价，候选尚未发布。")
