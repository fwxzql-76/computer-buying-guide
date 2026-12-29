"""Generate a review queue from public snapshot text. Never auto-approve inferred rules."""

import argparse
import json
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


def candidates(row):
    text = row["name"] + " " + row["spec"]
    result = {}
    for field, pattern in {
        "socket": r"\b(LGA\d{4}|AM[45])\b",
        "ddr": r"DDR([345])\b",
        "size": r"\b(MATX|ATX|ITX)\b",
        "storage": r"(?<!\d)(\d+\s*[GT]B?)\s*(?![a-z])",
        "power": r"(?:额定\s*)?(\d{3,4})\s*W\b",
        "cooler": r"(240|280|360|420)(?:\s*mm)?\s*(?:一体)?水冷",
        "hz": r"(\d{2,3})\s*Hz",
    }.items():
        match = re.search(pattern, text, re.I | re.ASCII)
        if match:
            result[field] = match[1].upper()
    # Marketing names often contain strings such as "4K" unrelated to resolution.
    required = {
        "gpu": "核显存版本、整卡长度、供电和基准套件",
        "cpu": "核平台、核显和功耗分档",
        "mb": "核插槽、版型、内存、M.2 与 CPU 支持列表",
        "monitor": "核厂商分辨率和刷新率",
        "cooler": "核扣具、塔高或冷排与风扇厚度",
        "case": "核限长、限高、冷排位和板型",
        "psu": "核额定功率、线材与外形",
        "ram": "核台式机内存、单条或套装、代际",
        "ssd": "核容量、接口、协议和长度",
        "hdd": "核型号、盘位与接口",
    }
    return dict(
        id=row["id"],
        name=row["name"],
        fields=result,
        review=required[row["cat"]],
        source="https://diannaobaojia.com/p/" + row["id"] + ".html",
    )


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--out", type=Path, help="新建供人工核对的 JSON 文件")
    p.add_argument("--cat", help="仅列出指定品类")
    args = p.parse_args()
    data = json.loads((ROOT / "data/quotes.json").read_text("utf8"))
    rules = json.loads((ROOT / "data/rules.json").read_text("utf8"))
    queue = [
        candidates(r)
        for r in data["items"]
        if r["price"] > 0
        and not r["ask"]
        and (not args.cat or r["cat"] == args.cat)
        and rules.get(r["id"], {}).get("sourceName") != r["name"]
    ]
    if args.out:
        with args.out.open("x", encoding="utf8") as f:
            json.dump(queue, f, ensure_ascii=False, indent=2)
    print(f"{data['date']} 有价待核 {len(queue)} 条，未修改规则。")


if __name__ == "__main__":
    main()
