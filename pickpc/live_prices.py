"""Read public price displays without logins. Never infer a page's own price from a different card."""

import json
import re
import threading
import time
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta
from decimal import Decimal, InvalidOperation
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import urlsplit

import price_quality as quality
import public_sources as public
import sources
import store_quotes

# Curated public category starting pages. A card must carry its own product URL.
JD = "https://item.jd.com"
JY = "https://jinyingpc.com/index"
START = {
    "cpu": "HAUN4V4uXY9CfiQcfJVzSQ",
    "gpu": "_UnumQthkFWdkFclgwiIaQ",
    "mb": "izxa7SduYF-ZH1eqQlTNWw",
    "ram": "-Zk7OzL9fBPLHXmu86YINA",
    "ssd": "okNdvRTkhDrsaN7jUq4k4w",
    "psu": "S2pbkeXNO61gVgO0sdynkA",
    "cooler": "Zm-ONL8m8GPY37zVulQ1ww",
    "case": "4_Jo4m-MPlJC6TXd25qPwg",
    "hdd": "i7zTk06VjsAeCbJlsDTNrA",
    "monitor": "9sNaG_JyJbzHYi1gxzUZAw",
}
DEPTS = {
    "mb": "",
    "cpu": "/pathway",
    "ram": "/pathway",
    "ssd": "/pathway",
    "gpu": "/gcard",
    "psu": "/power",
    "monitor": "/monitor",
    "case": "/chassis",
    "cooler": "/cooler",
}
ROOT = Path(__file__).resolve().parent
TTL = 300
LOCK = threading.Lock()
CACHE = {}
PENDING = {}
LIMIT = threading.BoundedSemaphore(4)
# Public card identity, catalog ID and exact model identifiers verified together.
PAIRS = {
    "pBkGhCQ4TQlQxTfarlKr3w": ("cpu-5ad420298c", "14600K 14核", "盒装"),
    "ULsn6hzIALUnAHdxmLfBUw": ("cpu-5ad420298c", "i5-14600K 盒装"),
    "2tm8gsPUtRWbQM-Yby3jvA": ("cpu-b5ec219953", "i5-12400F散片"),
    "-4bGG88OcUQjvuCzPbBGQQ": ("cpu-b5ec219953", "i5处理器12400F"),
    "kKsUL1wMLWHgLLGapBX3fQ": ("cpu-b3a6484dd5", "i5-14600KF 盒装"),
    "TBlYzmGaxyrxZ0x8d8-GSQ": ("cpu-b3a6484dd5", "I5 14600KF盒装"),
    "7UAAFaL7DBINlmkcjmBMOg": ("gpu-565b95a2ac", "华硕", "ROG STRIX", "RTX 5070 O12G"),
    "GGbV4uWnAL5MZO3UopwVnw": ("gpu-eb7a5e0327", "华硕", "ATS-RTX5070-O12G-V2"),
    "K2GU18bcz5ixuzdE0bSftg": ("hdd-b17665d864", "希捷", "ST2000DM008", "2TB"),
    "BKhIjJOlYp4jOPIYClLqrA": ("hdd-b17665d864", "希捷", "ST2000DM008", "2TB"),
    "E7td4-awWp6ETVZ7lIVOOQ": ("mb-397b6c4449", "华硕", "PRIME H610M-K ARGB D4单板"),
    "1t_H9DN9zR0MmUpciTT6ug": ("mb-291cf5c30b", "华硕", "TUF GAMING B760M-PLUS WIFI D4"),
    "EfcPK7HhOxZEbdctI4LB2Q": ("cpu-161fb4102b", "I5-13400F", "全新散片"),
    "VSaMFMRHp_LjMrIO1pjl-Q": ("cpu-b3a6484dd5", "14600KF", "盒装"),
    "149lH5uYXImoq_9Pmklpjg": ("mb-815ac99da5", "华硕", "H610M-K D4"),
    "Mw8_WYJQBe6vy5mfB8P2Wg": ("mb-815ac99da5", "华硕PRIME H610M-K D4"),
    "o69c8awg1tUkZvjgOba5yQ": ("cooler-aeaec650c5", "利民", "AX120R SE ARGB"),
    "D7KQsG9XH1CzW4SR0-_HWQ": ("ssd-52e37a1b96", "雷克沙", "500G", "NM610PRO"),
    "M-Jf598ndSxaSZ2nzvs77g": ("ssd-5ce9eb093c", "雷克沙", "NM610 PRO 1TB"),
    "11ZXmVElrDnwWcC4d9xztQ": ("gpu-29799eb819", "七彩虹", "RTX 5060 TI ULTRA DUO OC 16GB"),
}


def product_url(value):
    if not isinstance(value, str) or len(value) > 1024 or re.search(r"[\x00-\x20\\]", value):
        raise ValueError("请输入京东商品详情页的 HTTPS 网址")
    try:
        u = urlsplit(value)
    except ValueError:
        raise ValueError("商品链接格式不正确") from None
    if (
        u.scheme != "https"
        or u.netloc != "item.jd.com"
        or not re.fullmatch(r"/(?:product/[A-Za-z0-9_-]{8,60}|[0-9]{5,20})\.html", u.path)
    ):
        raise ValueError("仅支持 item.jd.com 商品详情链接。其他平台请粘贴页面标价或上传截图。")
    return JD + u.path


def price(raw):
    s = raw.strip().lstrip("¥￥").strip()
    if re.fullmatch(r"\d{1,3},\d{3}(?:\.\d{1,2})?", s):
        s = s.replace(",", "")
    if not re.fullmatch(r"\d{1,6}(?:\.\d{1,2})?", s):
        return None
    try:
        n = Decimal(s)
        return float(n) if 0 < n < 1000000 else None
    except InvalidOperation:
        return None


class Retail(HTMLParser):
    def __init__(self, url):
        super().__init__()
        self.url = url
        self.card = None
        self.title = ""
        self.canonical = ""
        self.text_key = ""
        self.offers = {}
        self.conflicts = set()
        self.ld = None
        self.direct = []

    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        cls = (attrs.get("class") or "").split()
        if tag == "title":
            self.text_key = "title"
        if tag == "link" and attrs.get("rel") == "canonical":
            self.canonical = attrs.get("href", "")
        if tag == "script" and attrs.get("type") == "application/ld+json":
            self.ld = []
        if tag == "a":
            self.card = None
            if "youLikeItem" in cls:
                href = attrs.get("href") or ""
                try:
                    link = product_url("https:" + href if href.startswith("//") else href)
                except ValueError:
                    return
                self.card = {"link": link, "title": "", "amount": "", "pricing": False}
        if self.card:
            if tag == "h5":
                self.card["title"] = (attrs.get("title") or "").strip()
            if tag == "span" and "takePrice" in cls:
                self.card["pricing"] = True
            if tag == "i" and self.card["pricing"]:
                self.text_key = "amount"

    def handle_data(self, text):
        if self.ld is not None:
            self.ld.append(text)
        if self.text_key == "title":
            self.title += text
        if self.card and self.text_key == "amount":
            self.card["amount"] += text

    def handle_endtag(self, tag):
        if tag == "script" and self.ld is not None:
            try:
                obj = json.loads("".join(self.ld))
                if isinstance(obj, dict) and obj.get("@type") == "Product":
                    offer = obj.get("offers")
                    if (
                        isinstance(offer, dict)
                        and offer.get("@type") == "Offer"
                        and offer.get("priceCurrency") == "CNY"
                        and product_url(offer.get("url") or obj.get("url")) == self.url
                        and not re.search(
                            "outofstock|soldout|discontinued", str(offer.get("availability")), re.I
                        )
                    ):
                        p = price(str(offer.get("price")))
                        if p:
                            self.direct.append(p)
            except (ValueError, TypeError, RecursionError):
                pass
            self.ld = None
        if tag in ("title", "i"):
            self.text_key = ""
        if not self.card:
            return
        if tag == "span":
            self.card["pricing"] = False
        if tag != "a":
            return
        c, self.card = self.card, None
        amount = price(c["amount"])
        if not amount or not c["title"] or len(c["title"]) > 300:
            return
        sku = c["link"].split("/")[-1][:-5]
        if sku in self.conflicts:
            return
        old = self.offers.get(sku)
        if old and (old["title"] != c["title"] or old["price"] != amount):
            self.conflicts.add(sku)
            del self.offers[sku]
            return
        self.offers[sku] = dict(link=c["link"], title=c["title"], price=amount, sku=sku, source=self.url)

    def result(self):
        if not self.title.strip() or "京东" not in self.title or product_url(self.canonical) != self.url:
            raise ValueError("京东页面未确认商品身份")
        offers = list(self.offers.values())
        item = next((x for x in offers if x["link"] == self.url), None)
        if len(set(self.direct)) == 1:
            item = dict(price=self.direct[0], link=self.url, title=self.title[:250], source=self.url)
        return {
            "items": offers,
            "conflicts": sorted(self.conflicts),
            "product": {"title": self.title.strip()[:250], "link": self.url, "offer": item},
        }


def compact(s):
    return " ".join(s.split())


class Supplier(HTMLParser):
    def __init__(self, group):
        super().__init__()
        self.group = group
        self.when = ""
        self.clock = False
        self.row = None
        self.cell = None
        self.link = ""
        self.spec = False
        self.items = []
        self.head = []

    def handle_starttag(self, tag, attrs):
        a = dict(attrs)
        cls = (a.get("class") or "").split()
        if tag == "span" and ("q-time" in cls or "search-time" in cls):
            self.clock = True
            self.when = ""
        if tag == "tr":
            self.row = []
            self.link = ""
        if self.row is None:
            return
        if tag in ("td", "th"):
            self.cell = [cls, ""]
            self.spec = False
        if tag == "div" and "td-spec" in cls:
            self.spec = True
        if tag == "a" and re.fullmatch(
            r"/?index/\w+/(?:cpuDetail|memoryDetail|diskDetail|detail)\?id=\d+", a.get("href") or ""
        ):
            self.link = "https://jinyingpc.com/" + a["href"].lstrip("/")

    def handle_data(self, text):
        if self.clock:
            m = re.search(r"20\d\d-\d\d-\d\d \d\d:\d\d", text)
            if m:
                self.when = m[0]
        if self.cell is not None and not self.spec:
            self.cell[1] += text

    def handle_endtag(self, tag):
        if tag == "span":
            self.clock = False
        if tag in ("td", "th") and self.row is not None and self.cell is not None:
            self.cell[1] = compact(self.cell[1])
            self.row.append(self.cell)
            self.cell = None
        if tag == "tr" and self.row is not None:
            self.finish_row()
            self.row = None

    def finish_row(self):
        if not self.row:
            return
        cells = [c[1] for c in self.row]
        if any("单价" in v for v in cells) and any("库存" in v for v in cells):
            self.head = cells
            return
        if not self.link or not self.when or not self.head:
            return

        def get(cls):
            return next((text for classes, text in self.row if cls in classes), "")

        if self.group == "/pathway":
            kind = next(
                (
                    k
                    for t, k in [("cpuDetail", "cpu"), ("memoryDetail", "ram"), ("diskDetail", "ssd")]
                    if t in self.link
                ),
                None,
            )
        else:
            kind = next((k for k, t in DEPTS.items() if t == self.group), None)
        if not kind:
            return
        model = get("td-model") or get("model-col")
        if kind == "mb":
            model = "微星 " + model
        stock = get("td-stock") or get("stock-col")
        if not model or len(model) > 180 or not stock or len(stock) > 30:
            return
        pos = [i for i, label in enumerate(self.head) if label.startswith("单价")]
        tax = [i for i, label in enumerate(self.head) if label.startswith("含税单价")]
        if len(pos) != 1 or max(pos + tax) >= len(cells):
            return
        value = price(cells[pos[0]])
        lot = get("minQty-col")
        if lot and not lot.isdigit():
            return
        try:
            dt = datetime.strptime(self.when, "%Y-%m-%d %H:%M")
        except ValueError:
            return
        if dt.replace(tzinfo=quality.ZONE) > datetime.now(quality.ZONE):
            return
        self.items.append(
            dict(
                cat=kind,
                title=model,
                price=value,
                stock=stock,
                lot=int(lot or 1),
                taxed=price(cells[tax[0]]) if tax else None,
                link=self.link,
                updated=self.when,
            )
        )


def download(url):
    if not sources.requests:
        raise ValueError("请安装 requests")
    with sources.requests.get(
        url,
        timeout=(5, 10),
        stream=True,
        allow_redirects=False,
        headers={"User-Agent": "PickPC/1.2 (educational price comparison)"},
    ) as response:
        kind = response.headers.get("Content-Type", "").lower()
        accepted = ("javascript", "text/plain", "octet-stream") if url.endswith(".js") else ("text/html",)
        if response.status_code != 200 or not any(s in kind for s in accepted):
            raise ValueError("来源未返回商品页面")
        buf = bytearray()
        for block in response.iter_content(65536):
            if len(buf) + len(block) > 3000000:
                raise ValueError("来源页面过大")
            buf.extend(block)
        if url.startswith(public.ZOL + "/") or url == public.CASE:
            return buf.decode("gb18030", errors="replace")
        return buf.decode("utf8")


def fetch(url, refresh=False):
    # Bounded key space for cached public pages, one active fetch per URL.
    now = time.monotonic()
    with LOCK:
        prev = CACHE.get(url)
        if prev and now - prev[0] < (30 if refresh else TTL):
            return {**prev[1], "cached": True}
        waiting = PENDING.get(url)
        if waiting is None:
            PENDING[url] = threading.Event()
    if waiting is not None:
        if not waiting.wait(timeout=25):
            raise ValueError("同一来源核对超时")
        with LOCK:
            ready = CACHE.get(url)
        if ready and ready is not prev:
            return {**ready[1], "cached": True}
        if prev and time.monotonic() - prev[0] < 86400:
            return {**prev[1], "cached": True, "stale": True}
        raise ValueError("未能取得新的报价")
    try:
        with LIMIT:
            try:
                text = download(url)
            except OSError:
                time.sleep(0.35)
                text = download(url)
        if url.startswith(store_quotes.RM):
            result = store_quotes.parse_market(text)
        elif url == public.BUILDER:
            with LIMIT:
                result = public.parse_east(text, download)
        elif url.startswith(public.ZOL + "/"):
            cat = next(c for c in public.PAGES if public.resource("zol", c, None) == url)
            result = public.parse_zol(text, cat)
        elif url in (public.CASE, public.PROMO):
            result = public.parse_special(text, url)
        elif url.startswith(JD + "/"):
            parser = Retail(url)
            parser.feed(text)
            result = parser.result()
        else:
            parser = Supplier(url[len(JY) :])
            parser.feed(text)
            if not parser.items:
                raise ValueError("未找到可靠的供货记录")
            result = {"items": parser.items}
        result.update(checkedAt=quality.stamp(), cached=False)
        with LOCK:
            if len(CACHE) >= 96:
                CACHE.pop(next(iter(CACHE)))
            CACHE[url] = (time.monotonic(), result)
        return result
    except Exception as exc:
        if prev and time.monotonic() - prev[0] < 86400:
            return {**prev[1], "cached": True, "stale": True}
        raise ValueError("来源暂不可用，未采用任何新价格") from exc
    finally:
        with LOCK:
            PENDING.pop(url).set()


def norm(s):
    return re.sub(r"\s+", "", s).upper()


def retailer(cat, ids, link=None, refresh=False, read=None):
    url = product_url(link) if link else JD + "/product/" + START[cat] + ".html"
    data = (read or fetch)(url, refresh)
    results = []
    ref = {
        r.get("ref"): k
        for k, r in json.loads((ROOT / "data/rules.json").read_bytes()).items()
        if r.get("ref", "").startswith(JD + "/") and r.get("sourceName") == ids.get(k, {}).get("name")
    }
    catalog = {x["id"]: x for x in json.loads((ROOT / "data/quotes.json").read_bytes())["items"]}
    for raw in data["items"]:
        x = dict(raw)
        pair = PAIRS.get(x["sku"])
        if pair and pair[0] in ids and all(norm(t) in norm(x["title"]) for t in pair[1:]):
            x["candidate"] = pair[0]
        elif not pair and x["link"] in ref:
            x["candidate"] = ref[x["link"]]
        candidate = x.get("candidate")
        if candidate and (
            candidate not in catalog
            or ids[candidate]["name"] != catalog[candidate]["name"]
            or ids[candidate]["brand"] != catalog[candidate]["brand"]
            or ids[candidate]["cat"] != cat
            or re.search("二手|翻新|拆机|工包|[0-9]成新|维修|定金", x["title"])
        ):
            x.pop("candidate", None)
        results.append(x)
    product = dict(data["product"])
    # An exact link may be observed on a different page. Keep that page and its original timestamp.
    if data.get("stale"):
        product["offer"] = None
    if link and not data.get("stale") and not product["offer"]:
        with LOCK:
            for seen, other in sorted(CACHE.values(), key=lambda p: -p[0]):
                if "product" not in other or time.monotonic() - seen >= TTL:
                    continue
                match = next((c for c in other["items"] if c["link"] == url), None)
                if match:
                    product["offer"] = {**match, "checkedAt": other["checkedAt"]}
                    break
    return {**data, "items": results, "product": product}


def supplier(cat, ids, refresh=False, read=None):
    if cat not in DEPTS:
        return {"items": [], "unsupported": True}
    url = JY + DEPTS[cat]
    block = (read or fetch)(url, refresh)
    refs = json.loads((ROOT / "data/crosscheck.json").read_bytes())["rows"]
    rows = []
    for raw in block["items"]:
        if raw["cat"] != cat:
            continue
        x = {**raw, "source": url}
        for r in refs:
            key = r.get("id")
            if not key or r["cat"] != cat or key not in ids or ids[key]["name"] != r.get("sourceName"):
                continue
            if r.get("detail") and r["detail"] != x["link"]:
                continue
            title = norm(x["title"])
            if cat == "ram":
                title = re.sub("DDR[45]$", "", title)
            if cat == "ssd":
                title = re.sub(r"(?:M\.2|SATA)$", "", title)
            if cat == "cpu":
                if r.get("pack") == "散片" and not title.endswith("散"):
                    continue
                if r.get("pack") == "原盒" and title.endswith("散"):
                    continue
                title = title.removesuffix("散")
            if title != norm(r["name"]):
                continue
            x["candidate"] = key
            x["pack"] = r.get("pack", "")
            break
        rows.append(x)
    if not rows:
        raise ValueError("无该品类报价")
    now = datetime.fromisoformat(quality.stamp()).replace(tzinfo=None)
    fresh = [
        r
        for r in rows
        if -timedelta(minutes=5) <= now - datetime.fromisoformat(r["updated"]) <= timedelta(hours=72)
    ]
    return {**block, "items": fresh or rows, "stale": bool(block.get("stale") or not fresh)}


def matching(source, cat, key, ids, force):
    url = public.resource(source, cat, key)
    if not url:
        return {"unsupported": True, "items": []}
    return public.selected(fetch(url, force), ids, key)


CHANNEL_HOSTS = ("diannaobaojia.com", "baojia.xinde8.com", "baojia.yunzhuanmi.com")
preferred = CHANNEL_HOSTS[0]


def direct(item, day):
    global preferred
    # These alternate hosts carry the same feed. Never count them as additional sellers.
    with LIMIT:
        first = preferred
        hosts = [first] + [h for h in CHANNEL_HOSTS if h != first]
        for host in hosts:
            try:
                raw = sources.fetch(action="item", id=item["id"], attempts=1, timeout=4, host=host)
                break
            except sources.DownloadError:
                if host == hosts[-1]:
                    raise
    quality.check_row(raw, item["cat"])
    quality.verify_time(raw["date"], raw["updated_at"])
    quality.require(
        raw["date"] >= day and all(raw[k] == item[k] for k in ("id", "name", "brand", "cat")),
        "型号或日期不一致",
    )
    if raw.get("history"):
        quality.parse_detail(raw, raw, raw["date"])
    age = datetime.fromisoformat(quality.stamp()).replace(tzinfo=None) - datetime.fromisoformat(
        raw["updated_at"]
    )
    quality.require(age >= -timedelta(minutes=5), "未来时间")
    preferred = host
    return dict(
        stale=age > timedelta(hours=72),
        via=host,
        price=raw["price"] or None,
        stock=raw["ask"],
        updated=raw["updated_at"],
        checkedAt=quality.stamp(),
        link="https://" + host + "/p/" + item["id"] + ".html",
        title=item["name"],
    )


def restore_public(conn, result):
    """Only on failed lookups: redisplay the last successful records, never as fresh offers."""
    key = result.get("id")
    if not key:
        return
    for source in ("jd", "supplier"):
        block = result.get(source)
        if not block or not block.get("error"):
            continue
        cutoff = (datetime.now(quality.ZONE) - timedelta(days=7)).isoformat(timespec="seconds")
        rows = conn.execute(
            "SELECT observed_at,product,title,price_fen,quoted_at FROM public_quote "
            "WHERE source=? AND sku=? AND observed_at>=? ORDER BY observed_at DESC LIMIT 10",
            (source, key, cutoff),
        ).fetchall()
        if not rows:
            continue
        items = []
        for seen, link, title, fen, quoted in rows:
            if seen != rows[0][0]:
                break
            if source == "jd":
                if product_url(link) != link:
                    continue
            elif not re.fullmatch(
                r"https://jinyingpc[.]com/index/\w+/(?:cpuDetail|memoryDetail|diskDetail|detail)\?id=\d+",
                link,
            ):
                continue
            items.append(
                dict(
                    link=link,
                    title=title,
                    price=fen / 100,
                    updated=quoted,
                    candidate=key,
                    stock="上次记录，库存待核",
                )
            )
        if items:
            block.update(items=items, checkedAt=rows[0][0], stale=True, cached=True)


def remember_public(conn, result):
    """Compare like-for-like public displays. Private pasted URLs never enter this path."""
    for source in ("jd", "supplier"):
        block = result.get(source) or {}
        if block.get("error") or block.get("stale") or not block.get("checkedAt"):
            continue
        seen = block["checkedAt"]
        for item in block["items"]:
            if not item.get("price") or not item.get("candidate"):
                continue
            key = (source, item["link"], item["candidate"], item["title"])
            fen = int(Decimal(str(item["price"])) * 100)
            conn.execute(
                "INSERT OR IGNORE INTO public_quote VALUES(?,?,?,?,?,?,?)",
                (*key, seen, item.get("updated"), fen),
            )
            prev = conn.execute(
                "SELECT observed_at,price_fen FROM public_quote "
                "WHERE source=? AND product=? AND sku=? AND title=? AND observed_at<? "
                "ORDER BY observed_at DESC LIMIT 1",
                (*key, seen),
            ).fetchone()
            if prev:
                item["previousAt"], item["previousPrice"] = prev[0], prev[1] / 100
    cutoff = (datetime.now(quality.ZONE) - timedelta(days=90)).isoformat(timespec="seconds")
    conn.execute("DELETE FROM public_quote WHERE observed_at < ?", (cutoff,))


def query(payload, ids, day, *, offline=False, container=False):
    if offline:
        raise ValueError("离线模式不访问外部报价，可查看随包记录")
    cat = payload.get("cat")
    key = payload.get("id")
    if not isinstance(cat, str) or cat not in START:
        raise ValueError("请选择有效品类")
    if key is not None and (not isinstance(key, str) or key not in ids or ids[key]["cat"] != cat):
        raise ValueError("型号已变更，请重新选择")
    compare = payload.get("source") == "compare"
    if compare and not key:
        raise ValueError("请选择具体配件")
    if payload.get("url"):
        if container:
            raise ValueError("商品链接查询仅限本机模式")
        url = product_url(payload["url"])
        try:
            result = retailer(cat, ids, url)
        except ValueError:
            return {"error": "商品页暂时无法确认，未读取其他商品的价格。可使用粘贴标价或截图。", "url": url}
        if not result["product"]["offer"] and not result.get("stale"):
            # Some storefronts show the published price only on a linked listing.
            # A matching ID is mandatory, even when the title looks identical.
            try:
                listing = fetch(JD + "/product/" + START[cat] + ".html")
                hit = next((x for x in listing["items"] if x["link"] == url), None)
                if hit and not listing.get("stale"):
                    result["product"]["offer"] = {**hit, "checkedAt": listing["checkedAt"]}
            except ValueError:
                pass
        return {
            "product": result["product"],
            "checkedAt": result["checkedAt"],
            "cached": result["cached"],
            "stale": result.get("stale", False),
            "url": url,
        }
    force = payload.get("refresh") is True
    jobs = {"jd": (retailer, cat, ids, None, force), "supplier": (supplier, cat, ids, force)}
    if key:
        jobs["channel"] = (direct, ids[key], day)
        jobs["store"] = (store_quotes.check, ids[key], fetch, force)
        for provider in public.EXTRA:
            jobs[provider] = (matching, provider, cat, key, ids, force)
    result = {"cat": cat, "id": key, "ttl": TTL}
    selected = payload.get("source")
    if selected is not None and not compare:
        if not isinstance(selected, str) or selected not in jobs:
            raise ValueError("未知报价来源")
        jobs = {selected: jobs[selected]}
    with ThreadPoolExecutor(max_workers=5) as pool:
        running = {name: pool.submit(fn, *args) for name, (fn, *args) in jobs.items()}
        for name, future in running.items():
            try:
                block = future.result()
                if compare and name in ("jd", "supplier"):
                    block = {**block, "items": [x for x in block["items"] if x.get("candidate") == key]}
                result[name] = block
            except Exception:
                result[name] = {"error": "本次未能核实", "items": []}
    return result
