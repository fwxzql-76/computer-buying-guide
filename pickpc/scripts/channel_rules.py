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


# Only enable narrow desktop families. A channel attribute alone cannot certify
# a board's power delivery, connector count or the form factor of an unknown SSD.
def review_entry(row, spec, points, day):
    name = row["name"].upper()
    rule = dict(spec, auto=False)
    if row["ask"] or not row["price"] or spec["sourceName"] != row["name"]:
        return rule
    eligible = False
    proof = None
    if row["cat"] == "ram" and spec["capacity"] >= 16:
        # Require a named desktop line, single module and consistent speed, generation and capacity.
        families = {
            "金百达": r"^金百达 (?:银爵|黑刃无灯|星刃无灯|刃灯条|星刃灯条)",
            "宏碁": r"^(银翼|冰刃)",
            "金士顿": r"^超级野兽",
            "佰维": r"^佰维 时空行者DW100",
        }
        speed = re.match(r"DDR([45]) (\d{4})\b", row["spec"].upper())
        eligible = bool(
            row["brand"] in families
            and re.match(families[row["brand"]], name)
            and not re.search(r"2RX|注册|笔记本|ECC|专用|套装|服务器|[×*]", name)
            and speed
            and int(speed[1]) == spec["ddr"]
            and speed[2] in name
            and int(speed[2]) <= (6400 if spec["ddr"] == 5 else 4000)
            and all(int(d) == spec["ddr"] for d in re.findall(r"DDR([45])", name))
        )
        rule["white"] = bool(re.search(r"白色|\(白\)|（白）", name) and not re.search(r"黑|银/", name))
    if row["cat"] == "ssd" and spec["gb"] >= 500:
        series = re.search(r"(GM7|GM9000|N3500|N5000S?|N7000|N8000)系列", name)
        if series and row["brand"] == "宏碁" and "NVME" in name:
            model = series[1]
            gen = 5 if model == "GM9000" else 3 if model == "N3500" else 4
            unit = str(spec["gb"] // 1000) + "TB" if spec["gb"] % 1000 == 0 else str(spec["gb"]) + "GB"
            eligible = row["spec"].upper() == f"{unit} / PCIE {gen}.0"
            if model == "N5000S":
                proof = "https://www.acerstorage.cn/u_file/fileUpload/2026-03/27/Acer%20V6.0.pdf#page=9"
            if model == "GM7":
                proof = "https://www.predatorstorage.com/products/pcie-m-2-ssd/predator-gm7-ps5-gaming-ssd/"
            if model == "GM9000":
                proof = "https://www.predatorstorage.cn/products/id-25.html"
        elif row["brand"] in {"泽域", "金泰克"} and "M2 NVME" in name and row["spec"].endswith("/ NVMe"):
            eligible = True
    if row["cat"] == "hdd":
        eligible = bool(re.fullmatch(r"希捷酷狼 (4TB NAS盘 ST4000VN006|8TB NAS盘 ST8000VN004)", name))
    if not eligible:
        if spec.get("auto"):
            rule["evidence"] = "待核接口或型号边界，仅供手选"
        return rule
    dated = {d: p for d, p in points if d <= day and p > 0}
    rule.update(expectedSpec=row["spec"], expectedBrand=row["brand"], minimumDays=14)
    if proof:
        rule["vendorRef"] = proof
    rule["auto"] = len(dated) >= 14 and dated.get(day) == row["price"]
    rule["evidence"] = (
        "已复核品类、型号与规格，累计至少 14 个有价日，仍需确认兼容和保修"
        if rule["auto"]
        else "当前价或累计 14 个有价日未满足，仅供手选"
    )
    return rule


def rebuild():
    quotes = json.loads((DATA / "quotes.json").read_bytes())
    history = json.loads((DATA / "history.json").read_bytes())
    old = json.loads((DATA / "rules.json").read_bytes())
    out = {k: v for k, v in old.items() if v.get("derived") != EXTRACTOR}
    for row in quotes["items"]:
        if row["id"] not in out and (result := profile(row, quotes["date"])):
            out[row["id"]] = review_entry(row, result, history.get(row["id"], []), quotes["date"])
    return out


if __name__ == "__main__":
    import argparse

    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--out", type=Path, required=True)
    with p.parse_args().out.open("x", encoding="utf8", newline="\n") as f:
        json.dump(rebuild(), f, ensure_ascii=False, indent=1)
        f.write("\n")
