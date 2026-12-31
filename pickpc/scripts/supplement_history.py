"""Merge real, individually dated observations from reviewed same-batch item responses."""

import argparse
import json
import sys
from datetime import datetime
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
import price_quality as pq


def merge(doc, archive, captures):
    by_id = {x["id"]: x for x in doc["items"]}
    result = dict(archive)
    evidence = {}
    for capture in captures:
        row = capture["data"]
        k = row["id"]
        pq.require(k in by_id and k not in evidence, "未知或重复的商品编号")
        expected = by_id[k]
        pq.require(
            capture["from"] == "https://diannaobaojia.com/api.php?action=item&id=" + k,
            "核对地址与商品编号不一致",
        )
        observed = datetime.fromisoformat(capture["checked"])
        pq.require(
            observed.tzinfo is not None
            and datetime.fromisoformat(doc["updated"]).replace(tzinfo=pq.ZONE)
            <= observed
            <= datetime.now(pq.ZONE),
            "实际采集时间异常",
        )
        pq.check_row(row, expected["cat"])
        pq.require(
            row["updated_at"] == doc["updated"]
            and row["spec"] == expected["spec"]
            and row["brand"] == expected["brand"]
            and row["cat"] == expected["cat"],
            "批次、品牌或规格不一致",
        )
        seq = pq.parse_detail(row, expected, doc["date"])
        before = dict(archive.get(k, []))
        pq.require(all(d not in before or before[d] == p for d, p in seq), "已存同日报价冲突，停止补录")
        added = [[d, p] for d, p in seq if d not in before]
        if added:
            before.update(added)
            result[k] = [list(t) for t in sorted(before.items())]
            pq.validate_series(result[k], doc["date"], current=expected)
        evidence[k] = dict(
            checked=capture["checked"],
            url=capture["from"],
            sha256=pq.digest(row),
            added=[x[0] for x in added],
        )
    return result, evidence


def main():
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("captures", type=Path)
    ap.add_argument("output", type=Path)
    args = ap.parse_args()
    data = ROOT / "data"

    def read(p):
        return json.loads(p.read_bytes())

    q, h, receipt = [read(data / (name + ".json")) for name in ("quotes", "history", "receipt")]
    pq.require(
        receipt["categories"] == pq.summarize(q) and receipt["archive"]["sha256"] == pq.digest(h),
        "原目录或历史摘要不符",
    )
    updated, evidence = merge(q, h, (read(p) for p in sorted(args.captures.glob("*-*.json"))))
    pq.require(bool(evidence) and updated != h, "没有新增的历史点")
    pq.require(len(updated) == len(h), "新商品需先登记目录")
    receipt["historySupplement"] = dict(base=receipt["archive"], sources=evidence)
    receipt["archive"] = dict(
        products=len(updated), points=sum(map(len, updated.values())), sha256=pq.digest(updated)
    )
    receipt["lastHistoryCheck"] = max(receipt["lastHistoryCheck"], *(r["checked"] for r in evidence.values()))
    args.output.mkdir(parents=True, exist_ok=False)
    for name, value, indent in [("history", updated, None), ("receipt", receipt, 2)]:
        (args.output / (name + ".json")).write_text(
            json.dumps(
                value, ensure_ascii=False, indent=indent, separators=(",", ":") if not indent else None
            )
            + "\n",
            encoding="utf8",
            newline="\n",
        )
    print(
        "核对商品",
        len(evidence),
        "新增观测",
        sum(len(r["added"]) for r in evidence.values()),
        "新档案",
        receipt["archive"]["points"],
    )


if __name__ == "__main__":
    main()
