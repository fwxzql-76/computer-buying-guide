"""Derive only checkable channel attributes. Keep incomplete profiles manual."""

import json
import re
from pathlib import Path

DATA = Path(__file__).resolve().parents[1] / "data"
EXTRACTOR = "channel-v1"


def profile(row, day):
    if row["ask"] or not row["price"]:
        return
    name, spec, cat = row["name"].upper(), row["spec"].upper(), row["cat"]
    if re.search(r"拆|二手|笔记本|移动盘|1U|SFX|返修|翻新|充新|工包|矿卡", name):
        return
    fields = {}
    automatic = False
    if cat == "mb":
        m = re.fullmatch(r"(AM4|AM5|LGA1700|LGA1851) / DDR([45]) / (MATX|ATX)", spec)
        if not m or "ITX" in name or "E-ATX" in name:
            return
        socket, ddr, size = m.groups()
        if re.search(r"\d{3}[EI]?[- ]?I\b|EXTREME|EATX|\d{3}M.*?ITX", name) or (
            size == "ATX" and re.search(r"\d{3}M", name)
        ):
            return
        if (socket == "AM4" and ddr != "4") or (socket in ("AM5", "LGA1851") and ddr != "5"):
            return
        if any(v != ddr for v in re.findall(r"D(?:DR)?([45])\b", name)):
            return
        # A chipset does not prove a VRM rating. No automatic matching without a reviewed board class.
        fields = dict(
            socket=socket,
            ddr=int(ddr),
            size=size,
            wifi=bool(re.search(r"WIFI|WF[67]|无线", name)),
            boardClass=0,
        )
    if cat == "psu":
        rated = re.search(r"额定\s*(\d{3,4})W", name)
        if not rated or not 250 <= int(rated[1]) <= 1800:
            return
        if any(x != rated[1] for x in re.findall(r"(\d{3,4})W", spec)):
            return
        fields = dict(
            power=int(rated[1]), modern=bool(re.search(r"ATX\s*3\.[01]", name)), white="白色" in name
        )
        automatic = fields["modern"] and rated[1] + "W" in spec
    if cat == "ssd" and "NVME" in name and "SATA" not in name + spec:
        m = re.findall(r"(?<!\d)(128G|256G|500G|512G|1T|2T|4T|8T)B?", name)
        if len(m) == 1:
            fields = dict(gb=int(m[0][:-1]) * (1000 if m[0][-1] == "T" else 1), nvme=True)
            automatic = bool(
                re.search(
                    r"M\.?2\b|NM610PRO|NM620|GM7系列|GM9000系列|N3500系列|N5000S?系列|N7000系列|N8000系列",
                    name,
                )
            )
    if cat == "hdd" and "SATA" in spec and re.search(r"ST\d{4,5}[A-Z]{2}\d{3}|WD\d+TB.*电脑盘", name):
        m = re.search(r"(\d{1,2})TB", name)
        if m and spec.startswith(m[0] + " /") and 1 <= int(m[1]) <= 32:
            fields = dict(gb=int(m[1]) * 1000, sata=True)
    if cat == "ram" and not re.search(r"专用|套装|[×*]|ECC|[23]GB M-DIE|服务器", name):
        m = re.search(r"(?:^|[^\d])(8|16|24|32|48)GB?", name)
        generation = re.search(r"DDR([45])", spec)
        if m and generation and re.search(r"/ " + m[1] + r"G\b", spec):
            fields = dict(capacity=int(m[1]), ddr=int(generation[1]), kit=False, white="白色" in name)
    if fields:
        return dict(
            sourceName=row["name"],
            **fields,
            auto=automatic,
            derived=EXTRACTOR,
            observed=day,
            ref="https://diannaobaojia.com/p/" + row["id"] + ".html",
            evidence="渠道名称与规格字段，需复核厂商手册"
            if automatic
            else "渠道字段核对，仅供手选，完整适配需复核",
        )


def rebuild():
    quotes = json.loads((DATA / "quotes.json").read_bytes())
    history = json.loads((DATA / "history.json").read_bytes())
    old = json.loads((DATA / "rules.json").read_bytes())
    out = {k: v for k, v in old.items() if v.get("derived") != EXTRACTOR}
    for row in quotes["items"]:
        if row["id"] not in out and (result := profile(row, quotes["date"])):
            if result["auto"] and len(history.get(row["id"], [])) < 14:
                result["auto"] = False
                result["evidence"] = "渠道规格，记录不足 14 个报价日，仅供手选"
            out[row["id"]] = result
    return out


if __name__ == "__main__":
    import argparse

    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--out", type=Path, required=True)
    with p.parse_args().out.open("x", encoding="utf8", newline="\n") as f:
        json.dump(rebuild(), f, ensure_ascii=False, indent=1)
        f.write("\n")
