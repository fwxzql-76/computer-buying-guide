"""Public laptop observations. No input URLs or ad redirects, no sign-in or personal data."""

import hashlib
import html
import json
import re
import threading
import time
import unicodedata
from datetime import datetime, timedelta, timezone
from functools import lru_cache
from pathlib import Path

import notebook_stores as stores

CN = timezone(timedelta(hours=8))
TTL = 900
DATA = Path(__file__).resolve().parent / "data" / "notebook-market.json"
DELL = "https://www.dell.com/zh-cn/shop/laptop-computers/spd/"
APPLE = "https://www.apple.com.cn/shop/buy-mac/"
ZOL = "https://detail.zol.com.cn/"


def canonical(value):
    return re.sub(r"\s+", "", unicodedata.normalize("NFKC", html.unescape(value))).casefold()


def text(value):
    return " ".join(html.unescape(re.sub("<[^>]+>", " ", value)).split())


def fingerprint(value):
    return hashlib.sha256(canonical(value).encode()).hexdigest()


def amount(raw):
    if not re.fullmatch(r"[1-9]\d{2,5}(?:\.\d{1,2})?", str(raw)):
        return None
    value = float(raw)
    return value if 1000 <= value <= 150000 else None


def spec_url(uid, kind="price"):
    if not re.fullmatch(r"\d{6,8}", uid) or kind not in ("price", "param"):
        raise ValueError("无效的机型编号")
    return f"{ZOL}{int(uid) // 1000 + 1}/{uid}/{kind}.shtml"


def source_url(row):
    if row["provider"] in stores.SHOPS:
        return stores.source(row)
    if row["provider"] == "apple" and re.fullmatch(r"macbook-(?:neo|air|pro)/[a-z0-9-]{8,145}", row["slug"]):
        return APPLE + row["slug"]
    if row["provider"] == "zol":
        return spec_url(row["sku"])
    if (
        row["provider"] == "dell"
        and re.fullmatch("[a-z0-9-]{4,65}", row["slug"])
        and re.fullmatch("[a-z0-9_]{5,54}", row["sku"])
    ):
        return DELL + row["slug"] + "/" + row["sku"]
    raise ValueError("暂不支持此来源")


def model_title(page, kind):
    names = re.findall(r'<h1 class="product-model__name">([^<]+)</h1>', page)
    if len(names) != 1 or not names[0].endswith(kind):
        raise ValueError("无法确认具体配置")
    return html.unescape(names[0][: -len(kind)]).strip()


def dell_spec(page):
    # Only the selected values, never the alternative configurations or their price differences.
    fields = re.findall(r'option-title-collapsed d-none">([^<]+)</span>', html.unescape(page))
    return [text(x) for x in fields[:14]]


def dell_offer(row, page):
    items = []
    for block in re.findall(r"<script\b[^>]*application/ld\+json[^>]*>(.*?)</script>", page, re.S | re.I):
        try:
            obj = json.loads(block)
        except (ValueError, RecursionError):
            continue
        if isinstance(obj, dict) and obj.get("@type") == "Product":
            items.append(obj)
    if len(items) != 1 or items[0].get("sku") != row["sku"]:
        raise ValueError("厂商商品编号不符")
    offer = items[0].get("offers")
    if (
        not isinstance(offer, dict)
        or offer.get("url") != source_url(row)
        or fingerprint("|".join(dell_spec(page))) != row["proof"]
    ):
        raise ValueError("所选配置已变更")
    if (
        offer.get("availability") != "https://schema.org/InStock"
        or str(offer.get("priceCurrency")).upper() != "CNY"
        or offer.get("itemCondition") != "https://schema.org/NewCondition"
    ):
        return []
    price = amount(offer.get("price"))
    visible = {
        amount(text(v).replace("¥", "").replace("￥", "").replace(",", "").strip())
        for v in re.findall(r'<span[^>]*class="[^"]*\bsale-price\b[^"]*"[^>]*>(.*?)</span>', page, re.S)
    }
    if not price or visible - {None} != {price}:
        return []
    return [dict(shop="戴尔中国官网", price=price, link=source_url(row), kind="direct")]


def apple_offer(row, page):
    """Only accept a specific preconfigured retail part and its own full price."""
    if re.findall(r'<link rel="canonical" href="([^"]+)"', page) != [source_url(row)]:
        raise ValueError("商品链接未对应所选版本")
    try:
        matches = re.findall(r'<script type="application/json" id="metrics">(.*?)</script>', page, re.S)
        if len(matches) != 1:
            raise ValueError("未能确认商品价格")
        data = json.loads(matches[0])["data"]
        (product,) = data["products"]
        if (
            data["currency"] != "CNY"
            or product["partNumber"] != row["sku"] + "CH/A"
            or product["sku"] != row["sku"]
        ):
            raise ValueError("零售编号或币种不匹配")
        decoder = json.JSONDecoder()
        options = decoder.raw_decode(page.split("productSelectionData: ", 1)[1])[0]["products"]
        (choice,) = [x for x in options if x.get("btrOrFdPartNumber") == product["partNumber"]]
        if (
            choice["type"] != "PRECONFIGURED_BTR"
            or choice["isComingSoon"] is not False
            or choice["priceKey"] != row["option"]
        ):
            return []
        marker = json.dumps(choice["priceKey"]) + ":"
        if page.count(marker) != 1:
            return []
        details = decoder.raw_decode(page.split(marker, 1)[1])[0]
        price = amount(product["price"]["fullPrice"])
        if (
            not price
            or details.get("promoSavings")
            or price != details["amount"]
            or price != amount(details["currentPrice"]["raw_amount"])
        ):
            return []
        return [dict(shop="Apple 中国官网", price=price, link=source_url(row), kind="direct")]
    except (KeyError, TypeError, IndexError) as e:
        raise ValueError("无法确认预选配置") from e


def store_stamp(page, now):
    m = re.search(r"价格更新时间：(\d\d-\d\d \d\d:\d\d)", page)
    if not m:
        return None
    try:
        stamp = datetime.strptime(f"{now.year}-{m[1]}", "%Y-%m-%d %H:%M").replace(tzinfo=CN)
        if stamp > now + timedelta(days=180):
            stamp = stamp.replace(year=stamp.year - 1)
    except ValueError:
        return None
    return stamp if timedelta(0) <= now - stamp <= timedelta(hours=24) else None


def local_offers(page, now):
    section = page.partition('id="js_merchantList"')[2]
    stamp = store_stamp(section, now)
    if not stamp:
        return []
    parts = re.split(r'<div class="clearfix merchant__item[^"]*" data-mid="(\d+)">', section)
    rows = {}
    for i in range(1, len(parts), 2):
        mid, body = parts[i : i + 2]
        name = re.search(r'<h3>\s*<a href="//s\.zol\.com\.cn/shop_(\d+)/(\d+)\.html"[^>]*>([^<]+)</a>', body)
        prices = re.findall(
            r'<a href="//s\.zol\.com\.cn/shop_(\d+)/(\d+)\.html(?:\?spm=[\d.\-]+)?" class="price-href buy-btn">\s*[¥￥](\d+(?:\.\d{1,2})?)\s*</a>',
            html.unescape(body),
        )
        if not name or len(prices) != 1:
            continue
        shop, item, p = prices[0]
        seller = text(name[3])
        if (
            shop != mid
            or (shop, item) != (name[1], name[2])
            or not amount(p)
            or not 2 <= len(seller) <= 50
            or re.search(r"\d{6}|二手|回收|租赁", seller)
        ):
            continue
        candidate = dict(
            shop=seller,
            price=amount(p),
            link=f"https://s.zol.com.cn/shop_{shop}/{item}.html",
            kind="dealer",
            updated=stamp.isoformat(),
        )
        rows[shop] = candidate if rows.get(shop, candidate) == candidate else None
    return [x for x in rows.values() if x]


def jd_cards(page):
    # An offer must bind both title and amount to one product number within a single card.
    section = (
        page.partition('id="brand-seller-jd"')[2]
        .split('id="brand-seller-', 1)[0]
        .split('<ul class="adSpace"', 1)[0]
    )
    if not section:
        return []
    parts = section.split('<ul class="brand-seller--list', 1)
    cards = [parts[0]]
    if len(parts) > 1:
        cards += re.findall('<li class="item">(.*?)</li>', parts[1].split("</ul>", 1)[0], re.S)
    rows = {}
    for card in cards:
        titles = re.findall(r'<p class="(?:info-link|name)">\s*<a[^>]*>([^<]+)</a>', card)
        ids = set(re.findall(r"https://union-click\.jd\.com/jdc\?e=jd_(\d{7,18})&", html.unescape(card)))
        prices = re.findall(r'<span class="price">\s*[￥¥]([\d.]+)\s*</span>', html.unescape(card))
        if len(titles) != 1 or len(ids) != 1 or len(prices) != 1 or not amount(prices[0]):
            continue
        sku = ids.pop()
        row = (sku, text(titles[0]), amount(prices[0]))
        rows[sku] = row if rows.get(sku, row) == row else None
    return [v for v in rows.values() if v]


def observe(row, page, now):
    if row["provider"] in stores.SHOPS:
        offers = stores.observe(row, page, amount)
    elif row["provider"] == "dell":
        offers = dell_offer(row, page)
    elif row["provider"] == "apple":
        offers = apple_offer(row, page)
    else:
        if (
            canonical(model_title(page, "比价")) != canonical(row["title"])
            or f"/{row['sku']}/price.shtml" not in page
        ):
            raise ValueError("比价页与目标配置不匹配")
        offers = local_offers(page, now)
        for sku, title, price in jd_cards(page):
            if row.get("jd", {}).get(sku) == fingerprint(title):
                offers.append(
                    dict(
                        shop="京东商品卡",
                        link=f"https://item.jd.com/{sku}.html",
                        price=price,
                        kind="platform",
                    )
                )
    # Withhold sharp deviations from the last audited price. Never silently assume a new variant.
    base = row.get("anchor")
    accepted = [v for v in offers if not base or 0.70 * base <= v["price"] <= base * 1.30]
    # No historical anchor: do not promote an isolated low quote from a conflicting dealer list.
    dealers = [v["price"] for v in accepted if v["kind"] == "dealer"]
    if not base and dealers and max(dealers) > min(dealers) * 1.30:
        accepted = [v for v in accepted if v["kind"] != "dealer"]
    accepted.sort(key=lambda x: (x["kind"] == "platform", x["price"]))
    conditional = [v for v in accepted if v.get("conditional")]
    held = len(offers) - len(accepted)
    accepted = [v for v in accepted if not v.get("conditional")]
    return dict(
        id=row["id"],
        offers=accepted,
        checked=now.isoformat(timespec="seconds"),
        held=held,
        **({"conditional": conditional} if conditional else {}),
    )


@lru_cache(maxsize=1)
def catalog():
    return {x["id"]: x for x in json.loads(DATA.read_text("utf8"))["models"]}


def download(row):
    if row["provider"] in stores.SHOPS:
        return stores.fetch(row)
    import requests

    with requests.get(
        source_url(row),
        timeout=(4, 9),
        allow_redirects=False,
        stream=True,
        headers={"User-Agent": "PickPC/1.3 (educational price comparison)"},
    ) as r:
        if r.status_code != 200 or "text/html" not in r.headers.get("Content-Type", ""):
            raise ValueError("商家页面暂不可用")
        buf = bytearray()
        for chunk in r.iter_content(65536):
            buf.extend(chunk)
            if len(buf) > 4_000_000:
                raise ValueError("商家页面超过上限")
    return buf.decode("utf8" if row["provider"] != "zol" else "gb18030", errors="replace")


class PriceBook:
    """One rate limit per provider and a shared, short-lived cache across tabs."""

    def __init__(self):
        self.lock = threading.Lock()
        self.lanes = {p: threading.Lock() for p in ("zol", "dell", "apple", *stores.SHOPS)}
        self.cache = {}
        self.next_at = {}

    def recent(self):
        with self.lock:
            return [
                {**result, "cached": True}
                for t, result in self.cache.values()
                if time.monotonic() - t < (60 if result.get("failed") else TTL)
            ]

    def lookup(self, key, refresh=False, read=download):
        if not isinstance(key, str) or key not in catalog():
            raise ValueError("没有对应的整机编号")
        row = catalog()[key]
        source = row["provider"]
        with self.lock:
            entry = self.cache.get(key)
            if entry and time.monotonic() - entry[0] < (60 if refresh or entry[1].get("failed") else TTL):
                return {**entry[1], "cached": True}
            if not self.lanes[source].acquire(blocking=False):
                return {"id": key, "busy": True}
        try:
            time.sleep(max(0, self.next_at.get(source, 0) - time.monotonic()))
            self.next_at[source] = time.monotonic() + 1.2
            try:
                pages = read(row)
                at = datetime.now(CN)
                reply = observe(row, pages, at)
                # One Microsoft product group contains all its exact variants. Cache the
                # parsed quotes together, keeping the original observation time.
                if source == "ms" and read is download:
                    observed = {key: reply}
                    for other in catalog().values():
                        if (
                            other["provider"] == source
                            and other["slug"] == row["slug"]
                            and other["id"] != key
                        ):
                            try:
                                observed[other["id"]] = observe(other, pages, at)
                            except (KeyError, ValueError, TypeError):
                                continue
                    with self.lock:
                        stamp = time.monotonic()
                        self.cache.update({k: (stamp, q) for k, q in observed.items()})
            except Exception as exc:
                reply = {
                    "rejected": isinstance(exc, (ValueError, KeyError, TypeError)),
                    "id": key,
                    "failed": True,
                    "message": "来源暂不可达或型号未核实",
                    "offers": [],
                    "checked": datetime.now(CN).isoformat(timespec="seconds"),
                }
            with self.lock:
                self.cache[key] = (time.monotonic(), reply)
            return reply
        finally:
            self.lanes[source].release()


prices = PriceBook()
