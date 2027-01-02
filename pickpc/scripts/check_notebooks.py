"""Recheck configured stores into a separate review file. Run only when online."""

import argparse
import json
import os
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import notebook_prices as market


def main():
    parser = argparse.ArgumentParser(description="核对笔记本公示价，仅写到新的审核文件")
    parser.add_argument("out", type=Path)
    parser.add_argument("--id", action="append", help="指定一个目录 ID，可重复。不指定时复查已有报价的配置")
    parser.add_argument("--all", action="store_true", help="含待核价机型，耗时较长")
    args = parser.parse_args()
    if (
        os.getenv("PICKPC_OFFLINE") == "1"
        or os.getenv("PICKPC_LIVE_QUOTES") == "0"
        or os.getenv("PICKPC_DEPLOYMENT") == "container"
    ):
        parser.error("当前环境未允许联网核价")
    rows = market.catalog()
    if args.id and (args.all or set(args.id) - rows.keys()):
        parser.error("请仅提供有效目录 ID，或仅使用 --all")
    ids = list(
        dict.fromkeys(
            args.id or [k for k, row in rows.items() if args.all or row.get("snapshot", {}).get("offers")]
        )
    )
    # JSON Lines keeps completed observations even on interruption. Do not mutate the checked-in baseline.
    errors = {}
    with args.out.open("x", encoding="utf8") as f:
        for key in ids:
            row = rows[key]
            source = row["provider"]
            if errors.get(source, 0) >= 3:
                continue
            result = market.prices.lookup(key)
            errors[source] = errors.get(source, 0) + 1 if result.get("failed") else 0
            print(
                json.dumps({**result, "url": market.source_url(row)}, ensure_ascii=False), file=f, flush=True
            )
            print(key, "未核实" if result.get("failed") else str(len(result["offers"])) + " 条", flush=True)
    if any(v >= 3 for v in errors.values()):
        raise SystemExit("同一来源连续三次失败，已暂停该来源，未完成的记录请稍后重试。")


if __name__ == "__main__":
    main()
