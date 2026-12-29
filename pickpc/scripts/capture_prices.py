"""One-off public feed review. Nothing in the repository or a user's database is modified."""

import argparse
import json
import time
from datetime import datetime
from pathlib import Path

import verify_prices as audit
from verify_prices import pq, read, sources

REPOSITORY = audit.ROOT.parent


def new_file(path, data, *, indent=None, final_newline=True):
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open("x", encoding="utf8", newline="\n") as out:
        json.dump(data, out, ensure_ascii=False, indent=indent, allow_nan=False)
        if final_newline:
            out.write("\n")


def require_external(path):
    folder = path.resolve()
    pq.require(not folder.is_relative_to(REPOSITORY), "请使用仓库外的工作目录")
    return folder


def replay(folder):
    catalog = folder / "catalog"
    meta = read(catalog / "meta.json")
    doc = pq.assemble(meta, lambda name, n: read(catalog / f"{name}-{n}.json"))
    run = read(catalog / "run.json")
    pq.require(bool(run["captured"]) and run["provider"] == doc["updated"], "目录批次不同")
    return doc


def collect(folder):
    """Only save complete responses from an unchanged provider batch."""
    folder = require_external(folder)
    pq.require(not (folder / "catalog").exists(), "本目录已有采集资料。请使用回放或换一个新目录")
    doc = sources.catalog(
        lambda cat, n: print("完成", cat, n, flush=True),
        capture=lambda name, body: new_file(folder / "catalog" / (name + ".json"), body),
    )
    doc.pop("checkedAt")
    return doc


def review(doc, previous, prior_history, rules):
    by = {r["id"]: r for r in doc["items"]}
    current = {r["id"]: r for r in previous["items"]}
    diff = audit.compare(previous, doc)
    groups = pq.summarize(doc, previous)
    pending = set(prior_history) | set(rules)
    problems = sorted(
        k for k in pending if k not in by or k in rules and rules[k]["sourceName"] != by[k]["name"]
    )
    # A move can be real. Surface it; do not smooth, clip or substitute a neighboring model.
    changed = []
    for key, row in by.items():
        baseline = current.get(key, {}).get("price")
        if not row["price"] or not baseline:
            continue
        if abs(row["price"] / baseline - 1) >= 0.15:
            changed.append({"id": key, "old": baseline, "new": row["price"]})
    return dict(
        previous=previous["updated"],
        observed=doc["updated"],
        categories=groups,
        changes=diff,
        reviewLargeChanges=changed,
        unresolvedIds=problems,
    )


def archive_details(folder, doc, keys, online=False):
    records = {item["id"]: item for item in doc["items"]}
    result = {}
    missing = []
    for number, key in enumerate(keys, start=1):
        pq.require(bool(pq.ID.fullmatch(key)) and key in records, "商品资料不在当前批次")
        path = folder / "history" / (key + ".json")
        if not path.is_file() and online:
            # Respect the provider's daily publication cadence. Exact known IDs only.
            time.sleep(2.2)
            points = sources.history(records[key], doc["date"])
            pq.require(points, "商品详情没有可用观测日")
            new_file(path, {"from": "item", "captured": pq.stamp(), "points": points})
        if not path.is_file():
            missing.append(key)
            continue
        capture = read(path)
        pq.require(capture["from"] in {"item", "same-day-item-cache"}, "历史来源信息不完整")
        points = capture["points"]
        pq.require(points, "商品没有有效历史记录")
        pq.validate_series(points, doc["date"], current=records[key])
        if not records[key]["ask"]:
            pq.require(points[-1] == [doc["date"], records[key]["price"]], "详情末值与目录不一致")
        result[key] = points
        if number % 40 == 0:
            print("历史核对", number, "/", len(keys), flush=True)
    pq.require(not missing, "缺少 " + str(len(missing)) + " 款独立详情，首个缺失编号 " + (missing or [""])[0])
    return result


def prepare(folder, out, doc, *, details, online=False, data=audit.DATA):
    out = require_external(out)
    pq.require(not out.exists(), "输出目录已存在，请另选目录以保留原结果")
    q = read(data / "quotes.json")
    old = read(data / "history.json")
    rules = read(data / "rules.json")
    report = review(doc, q, old, rules)
    new_file(out / "changes.json", report, indent=2)
    print(
        "与原目录有",
        len(report["changes"]),
        "处商品差异，需复核大幅变价",
        len(report["reviewLargeChanges"]),
        "款。",
    )
    if not details:
        print("仅生成差异报告。未采集额外历史，未生成发布文件。")
        return
    pq.require(not report["unresolvedIds"], "存在下架或待复核的历史型号，请先看 changes.json")
    keys = list(dict.fromkeys([*old, *rules]))
    archive = archive_details(folder, doc, keys, online)
    receipt = audit.summarize(doc, archive, read(data / "crosscheck.json")["rows"])
    evidence = audit.issue(folder, doc, archive)
    # No invented history. Provider windows may roll off older observations.
    removed = sum(len(dict(seq).keys() - dict(archive[key]).keys()) for key, seq in old.items())
    new_file(
        out / "review.json",
        {
            "previousPointsMissingFromSource": removed,
            "historyProducts": len(keys),
            "captured": evidence["checkedAt"],
            "checkedAgainst": q["updated"],
            "nextStep": "仅供人工复核。先确认价格跳变、下架、窗口变化、包装与税费，再更新仓库。",
        },
        indent=2,
    )
    new_file(
        out / "candidate" / "quotes.json",
        doc,
        final_newline=(data / "quotes.json").read_bytes().endswith(b"\n"),
    )
    new_file(out / "candidate" / "history.json", archive)
    new_file(out / "candidate" / "receipt.json", {**receipt, **evidence}, indent=2)
    print(
        "核查完成。",
        len(keys),
        "款，",
        receipt["archive"]["points"],
        "点。旧窗口有",
        removed,
        "个观测点未出现在此次来源中。未更改原文件。",
    )


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    select = parser.add_mutually_exclusive_group(required=True)
    select.add_argument("--live", type=Path, help="新建独立采集目录，每天只需一次")
    select.add_argument("--resume", type=Path, help="同日断点续取，须核对服务端批次仍一致")
    select.add_argument("--replay", type=Path, help="从独立采集目录离线核对，不访问网络")
    parser.add_argument("--out", type=Path, required=True, help="差异或候选文件输出目录，须在仓库外且不存在")
    parser.add_argument(
        "--with-history", action="store_true", help="另外验证已有历史与规则对应型号，按请求限制逐件复核"
    )
    args = parser.parse_args()
    try:
        folder = require_external(args.live or args.replay or args.resume)
        out = require_external(args.out)
        pq.require(
            not out.exists() and not out.is_relative_to(folder) and not folder.is_relative_to(out),
            "请指定独立的新输出目录，不能与采集目录重叠",
        )
        doc = collect(folder) if args.live else replay(folder)
        if args.resume:
            stamp = read(folder / "catalog" / "run.json")["captured"]
            pq.require(
                datetime.fromisoformat(stamp).astimezone(pq.ZONE).date().isoformat() == pq.stamp()[:10],
                "请从当天的采集记录继续",
            )
            meta = sources.fetch(action="meta")
            pq.require(
                meta["updated_at"] == doc["updated"] and meta["date"] == doc["date"],
                "来源已更新，不混用不同批次",
            )
        prepare(folder, out, doc, details=args.with_history, online=not args.replay)
    except (OSError, KeyError, ValueError, IndexError, TypeError) as exc:
        raise SystemExit(
            "未生成完整候选，已保留原始数据。"
            + (str(exc) if isinstance(exc, ValueError) else type(exc).__name__)
        ) from exc


if __name__ == "__main__":
    main()
