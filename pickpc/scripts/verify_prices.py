"""Compare source captures or a fresh daily feed with the repository, never with a personal database."""

import argparse
import json
import sys
from collections import Counter
from datetime import datetime
from pathlib import Path
from urllib.parse import urlparse

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / "data"
sys.path.insert(0, str(ROOT))
import price_quality as pq
import sources


def read(path):
    return json.loads(path.read_text("utf8"))


def compare(first, other):
    local = {row["id"]: row for row in first["items"]}
    external = {row["id"]: row for row in other["items"]}
    rows = []
    for k in sorted(local.keys() | external.keys()):
        a, b = local.get(k, {}), external.get(k, {})
        if a != b:
            rows.append(
                dict(
                    id=k,
                    fields=[field for field in pq.FIELDS if a.get(field) != b.get(field)],
                    old=a.get("price"),
                    new=b.get("price"),
                )
            )
    return rows


def verify_crosscheck(rows, lookup):
    unique = set()
    counts = Counter()
    links = set()
    for row in rows:
        cat, kind = row["cat"], row["kind"]
        pq.require(cat in pq.CATS and kind in ("model", "package", "example", "review"), "旁证品类或类型无效")
        expected_host = "detail.zol.com.cn" if kind == "review" else "jinyingpc.com"
        for url in [row["url"], row.get("detail", row["url"])]:
            parsed = urlparse(url)
            pq.require((parsed.scheme, parsed.netloc) == ("https", expected_host), "旁证链接来源不匹配")
        observed = datetime.fromisoformat(row["checkedAt"])
        pq.require(observed.utcoffset() == pq.ZONE.utcoffset(None), "旁证缺少北京时间")
        if kind == "review":
            pq.require("price" not in row and "updated" not in row, "无日期记录不得提供价格")
        else:
            updated = datetime.strptime(row["updated"], "%Y-%m-%d %H:%M")
            pq.require(
                updated <= observed.replace(tzinfo=None) and pq.valid_price(row["price"]),
                "旁证日期或金额无效",
            )
            if "taxed" in row:
                pq.require(pq.valid_price(row["taxed"]) and row["taxed"] >= row["price"], "含税标价无效")
            if kind == "package":
                pq.require(row["pack"] in ("散片", "原盒") and cat == "cpu", "包装标签无效")
        if kind == "example":
            pq.require(not row.get("id"), "其他品牌样本不能与主库同款绑定")
        else:
            item = lookup[row["id"]]
            pq.require(item["cat"] == cat and item["name"] == row["sourceName"], "旁证对应商品已变更")
            if kind != "review":
                links.add(row["id"])
        entry = (cat, row["name"], row.get("pack"))
        pq.require(entry not in unique, "旁证行重复")
        unique.add(entry)
        counts[kind] += 1
    return dict(
        priced=len(rows) - counts["review"],
        linkedProducts=len(links),
        types=dict(counts),
        sha256=pq.digest(rows),
    )


def issue(folder, q, h):
    """Issue an offline receipt only after exact comparison against separate captures."""
    catalog = folder / "catalog"
    meta = read(catalog / "meta.json")
    run = read(catalog / "run.json")
    observed = pq.assemble(meta, lambda cat, n: read(catalog / f"{cat}-{n}.json"))
    pq.require(
        observed["updated"] == q["updated"] == run["provider"] and not compare(q, observed),
        "复核批次或目录数据不一致",
    )
    checked = datetime.fromisoformat(run["captured"])
    pq.require(checked >= datetime.fromisoformat(q["updated"]).replace(tzinfo=pq.ZONE), "核对时间不合理")
    origins = Counter()
    stamps = []
    for k, points in h.items():
        f = read(folder / "history" / (k + ".json"))
        pq.require(
            f["from"] in ("item", "same-day-item-cache") and f["points"] == points, "历史复核与存档有差异"
        )
        ts = datetime.fromisoformat(f["captured"])
        pq.require(ts >= datetime.fromisoformat(q["updated"]).replace(tzinfo=pq.ZONE), "历史复核时间不合理")
        stamps.append(ts.isoformat(timespec="seconds"))
        origins[f["from"]] += 1
    return dict(
        checkedAt=run["captured"],
        firstHistoryCheck=min(stamps),
        lastHistoryCheck=max(stamps),
        origins=dict(origins),
    )


def summarize(q, h, rows):
    index = {r["id"]: r for r in q["items"]}
    groups = pq.summarize(q)
    for k, seq in h.items():
        pq.require(k in index and seq, "空历史或商品已不在目录")
        pq.validate_series(seq, q["date"], current=index[k])
    summary = verify_crosscheck(rows, index)
    return dict(
        provider="https://diannaobaojia.com/api.php",
        updated=q["updated"],
        fields=list(pq.FIELDS),
        categories=groups,
        secondary=summary,
        archive=dict(products=len(h), points=sum(map(len, h.values())), sha256=pq.digest(h)),
    )


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    modes = parser.add_mutually_exclusive_group()
    modes.add_argument("--live", action="store_true", help="联网比对当前目录，仅输出差异，不覆盖文件")
    modes.add_argument("--issue-from", type=Path, help="以独立采集的目录及逐款历史文件重建复核记录")
    args = parser.parse_args()
    q, h = read(DATA / "quotes.json"), read(DATA / "history.json")
    receipt = summarize(q, h, read(DATA / "crosscheck.json")["rows"])
    groups, summary = receipt["categories"], receipt["secondary"]
    path = DATA / "receipt.json"
    if args.issue_from:
        proof = issue(args.issue_from, q, h)
        path.write_text(
            json.dumps({**receipt, **proof}, ensure_ascii=False, indent=2) + "\n", "utf8", newline="\n"
        )
    recorded = read(path)
    pq.require(sum(recorded["origins"].values()) == len(h), "复核来源计数错误")
    pq.require(
        all(recorded.get(k) == v for k, v in receipt.items()), "文件与核对记录不一致，请核查来源后再更新"
    )
    print(
        q["updated"],
        len(groups),
        "类",
        len(q["items"]),
        "条渠道记录，",
        receipt["archive"]["points"],
        "个历史点，",
        summary["priced"],
        "条独立参考。与仓库核对记录一致。",
    )
    if args.live:
        observed = sources.catalog()
        changes = compare(q, observed)
        print("当前来源", observed["updated"], "差异条目", len(changes))
        for row in changes[:40]:
            print(json.dumps(row, ensure_ascii=False))
        if changes or observed["updated"] != q["updated"]:
            raise SystemExit("来源与仓库版本不同。保留原件，请核对后再更新。")


if __name__ == "__main__":
    main()
