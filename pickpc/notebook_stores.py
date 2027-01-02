"""Public CN retail pages. Only allow the product locations from the shipped catalog."""

import hashlib
import html
import json
import re
from urllib.parse import urlencode

MI = "https://www.mi.com/shop/buy/detail?product_id="
MI_API = "https://api2.order.mi.com/product/"
MECH = "https://mall.mechrevo.com/"
HONOR = "https://www.honor.com/cn/shop/"
HP = "https://www.hpstore.cn/"
MS = "https://www.microsoftstore.com.cn/configure/"
SHOPS = {
    "ms": "微软中国官方商城",
    "mi": "小米商城",
    "honor": "荣耀商城",
    "hp": "惠普官方商城",
    "mech": "机械革命商城",
}


def text(value):
    return " ".join(html.unescape(re.sub("<[^>]+>", " ", value)).split())


def proof(*fields):
    return hashlib.sha256(json.dumps(fields, ensure_ascii=False, sort_keys=True).encode()).hexdigest()


def source(row):
    key = row["slug"]
    vendor = row["provider"]
    if vendor == "ms" and re.fullmatch("surface-(laptop|pro)-[a-z0-9-]{3,48}", key):
        return MS + key
    if vendor == "mi" and re.fullmatch("[0-9]{4,7}", key):
        return MI + key
    if vendor == "honor" and re.fullmatch("10086[0-9]{9}", key):
        return HONOR + "product/" + key + ".html"
    if vendor == "hp" and re.fullmatch("[a-z0-9-]{5,154}", key):
        return HP + key + ".html"
    if vendor == "mech" and re.fullmatch("[0-9]{1,6}", key):
        return MECH + "products/" + key
    raise ValueError("不支持的商城编号")


def read_url(url, mi=False):
    import requests

    headers = {"Origin": "https://www.mi.com", "Referer": "https://www.mi.com/"} if mi else {}
    with requests.get(url, headers=headers, stream=True, timeout=(4, 9), allow_redirects=False) as res:
        if res.status_code != 200:
            raise ValueError("商城暂时无法核价")
        raw = bytearray()
        for chunk in res.iter_content(65536):
            raw.extend(chunk)
            if len(raw) > 4000000:
                raise ValueError("超过商品页大小限制")
    return raw.decode("utf8")


def fetch(row, read=read_url):
    url = source(row)
    key = row["slug"]
    vendor = row["provider"]
    if vendor == "mech":
        return read(MECH + "portal-api/product/detail/" + key), None
    if vendor in ("hp", "ms"):
        return read(url), None
    codes = row["variants"]
    if vendor == "mi":
        if not 1 <= len(codes) <= 12 or not all(re.fullmatch("[0-9]{8,13}", c) for c in codes):
            raise ValueError("无效的小米商品编号")
        return (
            read(MI_API + "view?product_id=" + key + "&version=2", True),
            read(MI_API + "dynamicv2?goods_ids=" + ",".join(codes) + "&type=price", True),
        )
    if not 1 <= len(codes) <= 12 or not all(re.fullmatch("[0-9]{14}", c) for c in codes):
        raise ValueError("无效的荣耀商品编号")
    return read(url), read(HONOR + "product/inventory?" + urlencode([("skuid", k) for k in codes]))


def hp_details(page):
    fields = {k: text(v) for k, v in re.findall(r'<dd data-th="([^"]+)">\s*<h4[^>]*>(.*?)</h4>', page, re.S)}
    keys = ("处理器", "内存（标配）", "硬盘说明", "屏幕尺寸", "显卡", "操作系统", "显示屏")
    (title,) = re.findall(r'<h1 class="page-title"[^>]*>(.*?)</h1>', page, re.S)
    (sku,) = re.findall(r'itemprop="sku">\s*([A-Z0-9]+)\s*</div>', page)
    return text(title), sku, fields, proof(text(title), sku, [fields.get(k) for k in keys])


def hp_offers(row, page):
    title, sku, _, identity = hp_details(page)
    check(row, sku, identity)
    urls = re.findall(r'<link rel="canonical" href="([^"]+)"', page)
    expected = source(row)
    # HP sometimes keeps an old slug after a redirect. Both paths must still identify this exact SKU.
    if urls != [expected] and not (
        len(urls) == 1
        and re.fullmatch(re.escape(HP) + r"[a-z0-9-]+-" + sku.lower() + r"\.html", urls[0])
        and expected.endswith(sku.lower() + ".html")
    ):
        raise ValueError("惠普商品链接不匹配")
    if not re.search(r'class="stock available"[^>]*>\s*<span>\s*有货\s*</span>', page):
        return []
    if set(re.findall(r'data-stock="([^"]+)"', page)) != {"有现货可选购"}:
        return []
    # Cross-check Magento's finalPrice against the visible number on the same product.
    amounts = re.findall(
        r'<span\s+id="product-price-(\d+)"\s+data-price-amount="([\d.]+)"\s+data-price-type="finalPrice"[^>]*>\s*<span class="price">\s*[¥￥]([\d,.]+)\s*</span>',
        page,
    )
    ids = set(re.findall(r'<input[^>]+name="product" value="(\d+)"', page))
    amounts = [x for x in amounts if x[0] in ids]
    if len(ids) != 1 or len(set(amounts)) != 1:
        return []
    _, raw, visible = amounts[0]
    if float(raw) != float(visible.replace(",", "")):
        return []
    return [(sku, raw, title, False)]


def honor_variants(page):
    for sku, block in re.findall(r'ec\.product\.setSku\("(\d+)"\s*,\s*\{(.*?)\}\);', page, re.S):
        fields = dict(re.findall(r'\b(\w+)\s*:\s*"([^"]*)"', block))
        fields["name"] = html.unescape(fields["name"])
        fields["normal"] = bool(re.search(r"\bisProm\s*:\s*false\b", block))
        yield sku, fields


def check(row, sku, identity):
    if row["variants"].get(sku) != identity:
        raise ValueError("商城商品编号或配置已变更")


def honor_offers(row, page, inventory):
    if re.findall(r'<link rel="canonical" href="([^"]+)"', page) != [source(row)]:
        raise ValueError("荣耀商品链接不匹配")
    stocks = json.loads(inventory)["prdSKUList"]
    result = []
    for sku, item in honor_variants(page):
        if sku not in row["variants"]:
            continue
        check(row, sku, proof(item["code"], item["name"]))
        if [v["state"] for v in stocks if v["id"] == sku] != [True]:
            continue
        if not (
            item["buttonMode"] == "1"
            and item["type"] == "normal"
            and item["isEasyBuy"] == "0"
            and item["normal"]
        ):
            continue
        if item["handPrice"] and item["handPrice"] != item["price"]:
            continue
        # Discounted estimates have their own display and are never used for the budget.
        result.append((sku, item["price"], item["name"], item["price"] != item["originPrice"]))
    return result


def mi_offers(row, page, dynamic):
    meta = json.loads(page)
    online = json.loads(dynamic)
    if meta["code"] != 200 or online["code"] != 200:
        raise ValueError("小米商城无法核价")
    result = []
    for part in meta["data"]["goods_list"]:
        item = part["goods_info"]
        sku = str(item["goods_id"])
        if sku not in row["variants"]:
            continue
        check(row, sku, proof(item["sku"], item["name"]))
        if (
            str(item["product_id"]) != row["slug"]
            or item["is_stock"] is not True
            or item["is_sale"] is not True
        ):
            continue
        live = online["data"][sku]["first"]["price"]
        if str(live["product_id"]) != sku or float(live["price"]["price"]) != float(item["price"]):
            continue
        result.append((sku, item["price"], item["name"], float(item["price"]) != float(item["market_price"])))
    return result


def mech_identity(product, item):
    return proof(
        product["name"],
        item["skuCode"],
        item["skuName"],
        sorted((x["title"], x["value"]) for x in item["parameters"]),
    )


def mech_offers(row, page):
    obj = json.loads(page)
    data = obj["data"]
    product = data["product"]
    if obj["code"] != 200 or str(product["id"]) != row["slug"]:
        raise ValueError("机械革命商品编号不符")
    if (
        product["publishStatus"] != 1
        or product["deleteStatus"] != 0
        or product["previewStatus"]
        or product["promotionType"] != 0
    ):
        return []
    result = []
    for item in data["skuStockList"]:
        sku = str(item["id"])
        if sku not in row["variants"]:
            continue
        check(row, sku, mech_identity(product, item))
        if item["productId"] != product["id"] or item["stock"] <= item["lockStock"]:
            continue
        result.append((sku, item["price"], item["skuName"], False))
    return result


def ms_variants(page):
    groups = [
        json.loads(s) for s in re.findall(r'<script type="application/ld\+json">(.*?)</script>', page, re.S)
    ]
    (group,) = [x for x in groups if isinstance(x, dict) and x.get("@type") == "ProductGroup"]
    return group["hasVariant"]


def ms_identity(x):
    return proof(text(x["name"]), x["additionalProperty"])


def ms_offers(row, page):
    found = {}
    for x in ms_variants(page):
        sku = x.get("sku")
        if sku not in row["variants"]:
            continue
        check(row, sku, ms_identity(x))
        o = x["offers"]
        expected = (source(row) + "#" + sku).lower()
        if (
            x["@type"] != "Product"
            or x["@id"].lower() != expected
            or o["url"].lower() != expected
            or o["@type"] != "Offer"
            or o["priceCurrency"] != "CNY"
            or o["seller"]["name"] != SHOPS["ms"]
            or o["availability"] != "https://schema.org/InStock"
            or o["itemCondition"] != "https://schema.org/NewCondition"
        ):
            return []
        entry = (sku, o["price"], text(x["name"]), False)
        if found.setdefault(sku, entry) != entry:
            raise ValueError("微软商城同一商品编号报价不一致")
    return list(found.values())


def observe(row, pages, amount):
    page, extra = pages
    key = row["provider"]
    if key == "mech":
        items = mech_offers(row, page)
    elif key == "hp":
        items = hp_offers(row, html.unescape(page))
    elif key == "ms":
        items = ms_offers(row, page)
    elif key == "mi":
        items = mi_offers(row, page, extra)
    else:
        items = honor_offers(row, page, extra)
    if len(items) != len({i[0] for i in items}):
        raise ValueError("一个商品编号对应多条价格")
    return [
        dict(
            shop=SHOPS[key],
            price=amount(raw),
            variant=sku,
            label=label,
            link=source(row),
            kind="direct",
            conditional=conditional,
        )
        for sku, raw, label, conditional in items
        if amount(raw)
    ]
