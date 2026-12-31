"""Recompute the reviewed repository snapshot. No network or personal data."""

import argparse
import json
from datetime import date, timedelta
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / "pickpc/data"


def report():
    doc, hist, rules = [
        json.loads((DATA / (n + ".json")).read_bytes())
        for n in ["quotes", "history", "rules"]
    ]
    day = date.fromisoformat(doc["date"])

    def run(keys):
        n = 0
        while str(day - timedelta(days=n)) in keys:
            n += 1
        return n

    vendors = json.loads((ROOT / "pickpc/src/vendors.json").read_bytes())
    if len(set(vendors)) < 65:
        raise ValueError("厂商观察名单不足 65 家")
    rows = doc["items"]
    missing = [
        x["id"]
        for x in rows
        if not x["ask"] and [doc["date"], x["price"]] not in hist.get(x["id"], [])
    ]
    if missing or len({x["cat"] for x in rows}) != 10:
        raise ValueError("十类报价入库不完整")
    lines = [
        "# 行情覆盖记录",
        "",
        f"渠道批次 {doc['updated']}，来源为电脑报价网。统计范围是随包目录，厂商观察名单含 {len(set(vendors))} 家。名单不代表已经取得报价。",
        "",
        "| 品类 | 目录 | 有价 | 有规则 | 渠道提取 | 提取后可自动 | 累计 ≥14 天 | 连续 ≥3 天 | 连续 ≥7 天 | 连续 ≥14 天 | 最长连续至本批 |",
        "|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|",
    ]
    names = [
        "处理器",
        "显卡",
        "主板",
        "内存",
        "固态硬盘",
        "电源",
        "散热",
        "机箱",
        "显示器",
        "机械硬盘",
    ]
    for cat, label in list(
        zip(
            [
                "cpu",
                "gpu",
                "mb",
                "ram",
                "ssd",
                "psu",
                "cooler",
                "case",
                "monitor",
                "hdd",
            ],
            names,
            strict=True,
        )
    ) + [("", "合计")]:
        group = [x for x in rows if not cat or x["cat"] == cat]
        dates = [{d for d, _ in hist.get(x["id"], [])} for x in group]
        checked = [
            rules[x["id"]]
            for x in group
            if rules.get(x["id"], {}).get("sourceName") == x["name"]
        ]
        runs = [run(d) for d in dates]
        n = [
            len(group),
            sum(not x["ask"] for x in group),
            len(checked),
            sum(bool(x.get("derived")) for x in checked),
            sum(bool(x.get("derived") and x.get("auto")) for x in checked),
            sum(len(d) >= 14 for d in dates),
            *(sum(r >= k for r in runs) for k in (3, 7, 14)),
            max(runs, default=0),
        ]
        lines.append("| " + label + " | " + " | ".join(map(str, n)) + " |")
    missing_days = [
        str(day - timedelta(days=n))
        for n in reversed(range(14))
        if not any(str(day - timedelta(days=n)) in d for d in dates)
    ]
    lines += [
        "",
        "近 14 个自然日全库缺报日期为 "
        + ("、".join(missing_days) or "无")
        + "。连续计数必须逐个自然日有价且截止目录日，不得拼接不同来源或使用上一日价格代填。",
        "",
        "有价记录全部能回查到本批价格点。累计观测不代表连续采集。渠道提取的规则须经过型号和字段核验并累计 14 个有效报价日，仍需通过运行时异常过滤。自动候选数以 [快照统计](DATA.md) 为准。",
        "",
        "本库没有授权的实时电商到手价。第二份供货标价、个人报价和四平台演示数据均不充当零售实价。",
    ]
    return "\n".join(lines) + "\n"


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--check", action="store_true")
    f = ROOT / "docs/COVERAGE.md"
    expected = report()
    if p.parse_args().check:
        if f.read_text("utf8") != expected:
            raise SystemExit(
                "覆盖率文档过期，请核实后运行 python scripts/coverage_report.py"
            )
    else:
        f.write_text(expected, encoding="utf8", newline="\n")
    print(next(line for line in expected.splitlines() if line.startswith("| 合计")))
