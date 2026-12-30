"""Pinned public merchant listings. The manifest contains identities, never fallback prices."""

import hashlib
import html
import json
import re
from datetime import datetime, timedelta
from functools import lru_cache
from pathlib import Path
from urllib.parse import quote, urlencode

import price_quality as quality

DATA = Path(__file__).parent / "data"
RM = "https://rmperday.com/deals?"
JD = "https://item.jd.com/product/"
UID = re.compile(r"[\w-]{22}", re.ASCII)


def title_hash(title):
    # Whitespace can change between displays. Every other change needs a new review.
    return hashlib.sha256(" ".join(title.split()).encode()).hexdigest()


@lru_cache(maxsize=1)
def links():
    return json.loads((DATA / "store_links.json").read_bytes())


@lru_cache(maxsize=1)
def read_audit():
    try:
        return json.loads((DATA / "merchant_audit.json").read_bytes()), {
            v["id"]: v for v in json.loads((DATA / "quotes.json").read_bytes())["items"]
        }
    except (OSError, ValueError, KeyError):
        return {}, {}


def audit(ids):
    doc, original = read_audit()
    return {
        "at": doc.get("at"),
        "models": {
            k: codes
            for k, codes in doc.get("merchantModels", {}).items()
            if k in ids
            and k in original
            and all(ids[k][field] == original[k][field] for field in ("name", "brand", "cat"))
        },
    }


def active(item):
    entry = links().get(item["id"])
    return bool(entry and all(entry[k] == item[k] for k in ("name", "brand")))


CATEGORIES = {
    "psu",
    "case",
    "air_cooling",
    "liquid_cooling",
    "cpu",
    "motherboard",
    "monitor",
    "memory",
    "ssd",
    "hdd",
    "gpu",
}


def catalog_url(category, platform, page=1):
    if (
        category not in CATEGORIES
        or platform not in ("tb", "pdd")
        or type(page) is not int
        or not 1 <= page <= 50
    ):
        raise ValueError("未知平台、类别或页码")
    params = {"category": category, "fresh": 1, "platform": platform}
    if page > 1:
        params["page"] = page
    return RM + urlencode(params)


def url_for(rule):
    if rule["site"] == "jd" and UID.fullmatch(rule["page"]):
        return JD + rule["page"] + ".html"
    if rule["site"] == "rm":
        if "pageNo" in rule:
            return catalog_url(rule["category"], rule["platform"], rule["pageNo"])
        return RM + urlencode({"category": rule["category"], "kw": rule["query"], "fresh": 1})
    raise ValueError("未知报价来源")


def parse_market(text):
    """Use only the public, named listing; never visit affiliate redirects."""
    items = []
    scanned = {"tb": 0, "pdd": 0}
    no_seller = {"tb": 0, "pdd": 0}
    for article in text.split('<article class="quote-card">')[1:]:
        article = article.split("</article>", 1)[0]
        raw = re.search(r"data-product='([^']+)'", article)
        if not raw:
            continue
        try:
            v = json.loads(html.unescape(raw[1]))
            if v.get("platform") not in scanned:
                continue
            scanned[v["platform"]] += 1
            if not v["shop"].strip() or "未提供" in v["shop"]:
                no_seller[v["platform"]] += 1
            if (
                v["ambiguous"] is not False
                or v["stale"] is not False
                or v["spec"]
                or not quality.valid_price(v["price"])
                or not v["shop"].strip()
                or "未提供" in v["shop"]
            ):
                continue
            uid = re.fullmatch(r"/out/(p_[0-9a-f]{32})\?source=deals", v["url"])
            # Do not combine a title, price or shop from adjacent cards.
            amount = re.search(r'class="quote-card-price">¥(\d+(?:\.\d{1,2})?)\s*<', article)
            if not uid or not amount or float(amount[1]) != v["price"]:
                continue
            decoded = html.unescape(article.split("data-product=")[0])
            if not all(
                t in decoded
                for t in (
                    'class="quote-card-title">' + v["title"] + "<",
                    "店铺：" + v["shop"] + "<",
                    "采集：" + v["observed"] + "<",
                )
            ):
                continue
            items.append(
                dict(
                    platform=v["platform"],
                    sku=uid[1],
                    title=v["title"],
                    price=v["price"],
                    shop=v["shop"],
                    observed=v["observed"],
                )
            )
        except (ValueError, TypeError, KeyError, AttributeError):
            continue
    return {"items": items, "scanned": scanned, "noSeller": no_seller}


def match(rule, row, item, now):
    if row["sku"] != rule["card"] or title_hash(row["title"]) != rule["titleHash"]:
        return None
    if not quality.valid_price(row.get("price")):
        return None
    if item.get("price") and not 0.5 * item["price"] <= row["price"] <= 2 * item["price"]:
        return None
    if rule["site"] == "jd":
        if row.get("link") != JD + rule["card"] + ".html" or row.get("source") != url_for(rule):
            return None
        return dict(row, candidate=item["id"], market="jd", pack="公开商品卡")
    if row.get("platform") != rule.get("platform", "tb") or row.get("shop") != rule["shop"]:
        return None
    try:
        ts = datetime.strptime(row["observed"], "%Y-%m-%d %H:%M").replace(tzinfo=quality.ZONE)
    except (ValueError, TypeError, KeyError):
        return None
    if not timedelta(0) <= now - ts < timedelta(hours=48):
        return None
    return dict(
        candidate=item["id"],
        title=row["title"],
        price=row["price"],
        market=row["platform"],
        seller=row["shop"],
        link=url_for(rule) + "#:~:text=" + quote(row["title"], safe=""),
        collected=row["observed"],
        pack="店铺展示价",
    )


def check(item, fetch, refresh=False):
    if not active(item):
        return {"items": [], "unsupported": True}
    checked = []
    results = []
    incomplete = False
    for rule in links()[item["id"]]["offers"]:
        paths = [rule]
        if rule["site"] == "jd" and rule.get("fallback"):
            paths.append({**rule, "page": rule["fallback"]})
        for route in paths:
            try:
                block = fetch(url_for(route), refresh)
            except (ValueError, OSError):
                incomplete = True
                continue
            if block.get("stale"):
                incomplete = True
                continue
            checked.append(block["checkedAt"])
            if route["card"] in block.get("conflicts", []):
                break
            candidates = [v for v in block["items"] if v.get("sku") == route["card"]]
            if not candidates:
                continue
            # A conflict blocks the offer. Never search for a cheaper copy to override it.
            if len(candidates) == 1:
                found = match(route, candidates[0], item, datetime.now(quality.ZONE))
                if found:
                    found["readAt"] = block["checkedAt"]
                    results.append(found)
            break
    if not checked:
        return {"items": [], "error": "商家页面未能核实"}
    return {"items": results, "checkedAt": min(checked), "partial": incomplete}
