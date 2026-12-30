"""Public cross-checks. No executable content is evaluated, no URL is supplied by a client."""

import html
import json
import re
from datetime import datetime, timedelta
from functools import lru_cache
from pathlib import Path
from urllib.parse import quote

import price_quality as quality

EAST = "https://www.dongjipc.com"
BUILDER = EAST + "/builder.html"
ZOL = "https://detail.zol.com.cn"
PAGES = {
    "cpu": "cpu",
    "hdd": "hard_drives",
    "mb": "motherboard",
    "monitor": "lcd",
    "case": "case",
    "gpu": "vga",
    "ram": "memory/corsair/s8132",
}
PROMO = "https://tao.hooos.com/goods_5w94Prrtxtyw9rj62wF70jtMtV-9OgVVDu5XdzRA7GuZ.html"
CASE = "https://product.pconline.com.cn/case/tt/1681887_price.html"
DEPTS = dict(
    zip(
        "CPU 主板 内存 固态 硬盘 显卡 散热 机箱 电源 显示器".split(),
        "cpu mb ram ssd hdd gpu cooler case psu monitor".split(),
        strict=True,
    )
)
EXTRA = ("east", "zol", "promo", "pc")
UNSAFE = re.compile(
    r"二手|拆机|翻新|维修|特价处理|工包|白标|停产|回收|瑕疵|定金|议价|样品|套餐|套装|板U|准新|矿卡|无保|散热套|预售|ES版|售罄|下架|无货|缺货|暂无|询价|面议|OEM",
    re.I,
)


def norm(t):
    return re.sub(r"\s+", "", t).upper()


def board_key(title):
    """Strip port descriptions, never revisions, Wi-Fi, ARGB or the memory generation."""
    t = title.upper().strip().replace("（", "(").replace("）", ")").replace("(WIFI)", "WIFI")
    t = re.sub(r"\((D[45])\)$", r" \1", t)
    t = re.sub(r"\((?:D5 )?(?:HDMI|VGA|DP)\+[^)]*\)$", "", t)
    t = re.sub(r" (?:HDMI|VGA|DP)(?:[+ ](?:HDMI|VGA|DP))*(?: 支持ARGB)?$", "", t)
    t = t.replace("重炮手", "").replace("爆破弹", "").replace("大板", "").replace("DDR", "D")
    t = norm(t)
    if t.startswith("华硕TUF") and not t.startswith("华硕TUFGAMING"):
        t = t.replace("华硕TUF", "华硕TUFGAMING", 1)
    if t.startswith(("TUFGAMING", "ROGSTRIX", "PRIME")):
        t = "华硕" + t
    if t.startswith("华硕PRIME"):
        t = "华硕" + t[7:]
    if t.startswith("华硕H610M-K"):
        return None
    # Only modern, DDR5-only chipsets may omit the memory generation.
    if re.search(r"(?:[ABX][68][25]0|[BZ][89][69]0)", t):
        t = t.removesuffix("D5")
    if not re.match(r"(?:华硕|微星|技嘉|华擎|七彩虹|铭瑄)", t) or not re.search(r"[A-Z]\d{3}", t):
        return None
    return "board:" + t


PAIRED_NAMES = {
    "长城300A额定220W不带线": "长城300A额定220W",
    "长城GW-5000SW神威额定400W不带线": "长城电源神威GW-5000SW额定400W",
    "长城X6额定650W金牌全模组": "长城电源X6金牌全模额定650W",
    "长城X8金牌全模组额定850WATX3.1": "长城电源X8金牌全模额定850W",
    "利民PA120SEARGB白色双塔双风白色ARGB": "利民风冷/TR-PA120SEWHITEARGB（白双塔六热管ARGB）",
}


def tokens(cat, title):
    """No fuzzy joins. Use complete codes where reliable, otherwise require the whole name."""
    if UNSAFE.search(title):
        return
    t = norm(title)
    if cat in ("psu", "cooler"):
        t = PAIRED_NAMES.get(t, t)
    if cat == "mb":
        board = board_key(title)
        if board:
            yield board
    if cat == "cpu":
        # Separate suffixes, tray/box info is displayed independently.
        code = re.match(
            r"(?:酷睿|INTEL酷睿|INTEL|AMD|锐龙)?(I[3579]|R(?:YZEN)?[3579])[- ]?(\d{4,5}(?:X3D2?|XT|KF|GT|[FKXG])?)(?![A-Z0-9/])",
            re.sub(r"\s+\d+核.*$", "", title.upper()).replace(" ", ""),
        )
        if code and not re.search(r"/[IR]?\d{4,5}|[+＋]|笔记本|移动版|等同于|散热器|/I[3579]|/R[3579]", t):
            yield "cpu:" + code[1].replace("RYZEN", "R") + code[2]
        return
    if cat == "hdd":
        codes = re.findall(r"(?:ST\d{4,5}[A-Z]{2}\d{3}|WD\d{2,3}[A-Z]{4})(?![A-Z0-9])", title.upper())
        if len(codes) == 1:
            cap = re.findall(r"(?<!\d)(\d{1,2})\s*TB?", title.upper())
            if len(cap) == 1:
                yield codes[0] + ":" + cap[0]
        return
    if cat == "ssd":
        x = re.match(
            r"(?:西数BLACK|西数GREEN|黑盘|蓝盘|绿盘|WD|三星|雷克沙|宏碁|金士顿)?(SN(?:7100|3000|850X|8100|5100)|990EVOPLUS|990PRO|9100PRO|NM790|NM610PRO|N3500|NV3)-?(?:PCIE4\.0|NVME)?(\d{1,4})([TG])B?(?![AC-Z]|[/+][0-9]{1,3}[TG])",
            t,
        )
        if x and not re.search(r"散热片|移动|马甲|2230|工控|带散热|PS5|[0-9][GT]B?[/+][0-9]+[TG]", t):
            yield ":".join(x.groups())
    if cat == "gpu":
        x = re.fullmatch(
            r"(?:华硕)?((?:ATS|TUF|DUAL|ROG-STRIX)-(?:RTX|RX)\d{4}(?:TI|GRE|SUPER|XT)?-O?\d{1,2}G(?:-V2|-GAMING)?)(?:巨齿鲨|电竞特工|TUF|雪豹)?(?:黑色)?(?:三风扇|双风扇|双扇)?",
            t,
        )
        if x:
            yield x[1]
    if cat == "monitor":
        sku = re.match(
            r"^(?:AOC|HKC|华硕)\s*([A-Z0-9-]{5,18}(?:/[A-Z]{1,3})?)\s+(?:\d+(?:\.\d+)?[寸英]|\d+K\b)",
            title.upper(),
        )
        if sku:
            yield sku[1]
        x = re.fullmatch(r"(?:AOC|华硕|HKC|AGON)?([A-Z0-9-]{5,18}(?:/[A-Z]{1,3})?)(?:[（(].*)?", t)
        if x and re.search("[0-9]", x[1]) and re.search("[A-Z]", x[1]):
            yield x[1]
    if cat == "mb" and not re.search("套装|ARGB|WIFI|无线", t):
        if re.fullmatch(
            r"(?:华硕|PRIME|华硕PRIME)?H610M-KD4(?:V\+H\+M\.2|VGA\+HDMI|（VGA\+HDMI\+M\.2）|V\+H双接口)", t
        ):
            yield "ASUS-H610MK-D4-VGA-HDMI"
    if cat == "ram":
        x = re.fullmatch(r"(?:海盗船)?复仇者(8|16|32)G[/\\]?(?:DDR4)?3200(?:马甲|\\DDR4)?", t)
        if x:
            yield "CORSAIR-3200-" + x[1]
        if t in ("16G3200万紫千红", "威刚万紫千红16G/3200"):
            yield "ADATA-16G-3200"
    if cat == "case" and t in ("航嘉S920暴风雪（白）", "航嘉S920暴风雪白色海景房"):
        yield "HUNTKEY-S920-WHITE"
    if cat == "mb":
        t = t.replace("重炮手", "")
    if len(t) >= 7 and re.search(r"\d", t) and cat not in ("monitor", "ram"):
        yield "name:" + t


@lru_cache(maxsize=1)
def reference():
    items = json.loads((Path(__file__).parent / "data/quotes.json").read_bytes())["items"]
    idx = {}
    for v in items:
        for code in tokens(v["cat"], v["name"]):
            idx.setdefault((v["cat"], code), set()).add(v["id"])
    return {i["id"]: i for i in items}, idx


def identify(cat, title):
    _, idx = reference()
    matches = set()
    for code in tokens(cat, title):
        matches.update(idx.get((cat, code), ()))
    return next(iter(matches)) if len(matches) == 1 else None


def resource(source, cat, key):
    if source == "east":
        return BUILDER
    if source == "zol" and cat in PAGES:
        return ZOL + "/" + PAGES[cat] + "/"
    if source == "promo" and key == "psu-e6c252ed29":
        return PROMO
    if source == "pc" and key == "case-897e6f1d61":
        return CASE
    return None


def parse_east(text, read):
    match = re.search(r'<script\b[^>]*\bsrc="(/data/quotes\.[a-f0-9]{8,32}\.js)"', text)
    if not match:
        raise ValueError("未找到公开装机价目表")
    url = EAST + match[1]
    # Parse the one data literal, never run remote JS.
    raw = read(url)
    data = json.loads(raw.strip().removeprefix("window.DJPC_QUOTES = ").removesuffix(";"))
    updated = data["updated_at"]
    quality.verify_time(updated[:10], updated)
    now = datetime.fromisoformat(quality.stamp()).replace(tzinfo=None)
    if (
        datetime.fromisoformat(updated) > now + timedelta(minutes=5)
        or not data["parts"]
        or len(data["parts"]) != data["total"]
    ):
        raise ValueError("价目表日期或数量异常")
    rows = []
    for v in data["parts"]:
        cat = DEPTS.get(v.get("c"))
        title = v.get("n")
        if not cat or not isinstance(title, str) or not quality.valid_price(v.get("p")):
            continue
        candidate = identify(cat, title)
        if not candidate:
            continue
        # A few catalogue rows appear to put shader counts in the price column.
        if cat == "gpu" and (
            v["p"]
            in {2048, 2560, 3072, 3584, 3840, 4352, 4608, 5120, 5888, 6144, 7680, 8192, 8960, 10752, 16384}
            or "风扇" not in title
            and "巨齿鲨" not in title
            and len(title) < 18
            and not title.endswith("-GAMING")
        ):
            continue
        ref = reference()[0][candidate]
        if ref["price"] and not 0.60 * ref["price"] <= v["p"] <= 1.55 * ref["price"]:
            continue
        rows.append(
            dict(
                candidate=candidate,
                title=title,
                price=v["p"],
                updated=updated,
                link=BUILDER,
                source=url + "#:~:text=" + quote(title, safe=""),
                pack="装机商参考",
            )
        )
    return dict(
        items=rows, updated=updated, stale=now - datetime.fromisoformat(updated) > timedelta(hours=72)
    )


def parse_zol(text, cat):
    rows = []
    directory = PAGES[cat].split("/")[0]
    for block in text.split("<h3>")[1:]:
        top, _, rest = block.partition("</h3>")
        m = re.match(r'<a href="(/' + directory + r'/index\d+\.shtml)"[^>]*>([^<]+)', top)
        price = re.search(
            r'参考价：</span>\s*<span class="price price-normal"><b class="price-sign">￥</b><b class="price-type">([0-9]{1,6}(?:\.\d{1,2})?)</b>',
            rest[:520],
        )
        if not m or not price or not quality.valid_price(float(price[1])):
            continue
        title = html.unescape(m[2]).strip()
        if cat == "ram":
            lookup = {
                "1380238": ("32", "ram-f8b4e2f14c"),
                "1380239": ("16", "ram-d250bd2e36"),
                "1250563": ("8", "ram-2341804401"),
            }
            pair = lookup.get(m[1].split("index")[1].split(".")[0])
            if (
                not pair
                or f"单条（{pair[0]}GB）" not in top
                or not title.startswith(f"海盗船复仇者LPX {pair[0]}GB DDR4 3200")
                or "套装" in top
            ):
                continue
            candidate = pair[1]
            title += " · 单条"
        else:
            candidate = identify(cat, title)
        if not candidate:
            continue
        rows.append(
            dict(candidate=candidate, title=title, price=float(price[1]), link=ZOL + m[1], pack="媒体参考价")
        )
    if "price-type" not in text or "中关村在线" not in text and "ZOL" not in text:
        raise ValueError("报价页结构变化")
    return {"items": rows}


def parse_special(text, url):
    if url == PROMO:
        title = "长城电源华夏650HC 额定650W直出线机箱电源铜牌级能效ATX3.1静音"
        m = re.search(
            r"<h1 b>"
            + re.escape(title)
            + r"</h1><p><i>店铺：阿桐装机</i>[^<]*<i>品牌：Great Wall/长城</i><i>[^<]*</i><i>商城：淘宝</i></p><div><em><b p>(\d+(?:\.\d{1,2})?)</b><i>优惠价</i>",
            text,
        )
        key = "psu-e6c252ed29"
        pack = "优惠展示 · 阿桐装机"
    elif url == CASE:
        title = "Tt 启航者 F4 · 未区分颜色"
        if not re.search(r"<title>\s*Tt启航者F4价格_", text, re.I):
            raise ValueError("型号不符")
        m = re.search(
            r'参考价：</dt>\s*<dd>\s*<span class="r-price fc-red" id="nowPrice"><em>￥</em>(\d+(?:\.\d{1,2})?)</span>',
            text,
        )
        key = "case-897e6f1d61"
        pack = "系列参考 · 颜色待核"
    else:
        raise ValueError("未知来源")
    if not m or not quality.valid_price(float(m[1])):
        raise ValueError("未能核实商品页")
    return {
        "items": [
            dict(candidate=key, title=title, link=url, price=float(m[1]), pack=pack, family=url == CASE)
        ]
    }


def selected(block, ids, key):
    base = reference()[0]
    if (
        key not in base
        or key not in ids
        or any(ids[key][x] != base[key][x] for x in ("brand", "name", "cat"))
    ):
        return {**block, "items": []}
    rows = {}
    for x in block["items"]:
        if x.get("candidate") != key:
            continue
        token = (x["title"], x["link"])
        if token in rows and rows[token] and rows[token]["price"] != x["price"]:
            rows[token] = None
        elif token not in rows:
            rows[token] = dict(x)
    return {**block, "items": [r for r in rows.values() if r][:4]}
