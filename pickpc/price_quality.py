"""Price provenance and consistency checks. A valid quote is never a stock guarantee."""

import hashlib
import json
import re
from datetime import date, datetime, timedelta, timezone
from decimal import Decimal

CATS = ("cpu", "gpu", "mb", "ram", "ssd", "psu", "cooler", "case", "hdd", "monitor")
FIELDS = ("cat", "name", "price", "brand", "spec", "prev", "id", "ask", "note")
ZONE = timezone(timedelta(hours=8))
ID = re.compile(r"[a-z]+-[a-z0-9]{4,48}")


class FeedError(ValueError):
    """Messages must contain only our own safe, actionable diagnostics."""


def require(test, message):
    if not test:
        raise FeedError(message)


def stamp():
    return datetime.now(ZONE).isoformat(timespec="seconds")


def valid_date(day):
    try:
        return isinstance(day, str) and date.fromisoformat(day).isoformat() == day
    except ValueError:
        return False


def valid_price(value):
    # Bool is a subclass of int. Avoid both coercion and binary-float equality on cents.
    return (
        type(value) in (float, int)
        and 0 < value < 1_000_000
        and Decimal(str(value)).normalize().as_tuple().exponent >= -2
    )


def digest(value):
    canonical = json.dumps(value, ensure_ascii=False, separators=(",", ":"), sort_keys=True, allow_nan=False)
    return hashlib.sha256(canonical.encode("utf-8")).hexdigest()


def verify_time(day, updated):
    require(valid_date(day) and day <= stamp()[:10], "报价日期无效或晚于北京时间")
    try:
        parsed = datetime.strptime(updated, "%Y-%m-%d %H:%M:%S")
    except (ValueError, TypeError) as exc:
        raise FeedError("缺少有效的来源更新时间") from exc
    require(
        parsed.date().isoformat() == day and parsed.strftime("%Y-%m-%d %H:%M:%S") == updated,
        "来源时间与报价日不一致",
    )


def check_row(row, cat):
    key = row.get("id")
    require(
        row.get("cat") == cat
        and cat in CATS
        and isinstance(key, str)
        and ID.fullmatch(key)
        and key.startswith(cat + "-"),
        "分类或商品编号异常",
    )
    require(
        all(
            isinstance(row.get(k), str) and len(row[k]) <= 512
            for k in ("name", "brand", "spec", "ask", "note")
        )
        and row["name"].strip(),
        "商品字段不完整",
    )
    price = row.get("price")
    require(
        (bool(row["ask"].strip()) and type(price) in (float, int) and price == 0)
        or (not row["ask"] and valid_price(price)),
        "报价金额与缺货或询价状态不一致",
    )
    require("prev" in row and (row["prev"] is None or valid_price(row["prev"])), "上次报价金额异常")


def summarize(doc, previous=None):
    """Check every field, even after reloading the last good snapshot from SQLite."""
    verify_time(doc["date"], doc["updated"])
    old = {}
    if previous:
        require(doc["updated"] >= previous["updated"], "来源早于现有快照")
        old = {r["id"]: r for r in previous["items"]}
    seen, groups = set(), {key: [] for key in CATS}
    for row in doc["items"]:
        cat, key = row["cat"], row["id"]
        check_row(row, cat)
        require(key not in seen, "存在重复商品编号")
        if key in old:
            require(
                (old[key]["name"], old[key]["brand"]) == (row["name"], row["brand"]),
                "相同编号的品牌或型号发生变化，请复核来源",
            )
        seen.add(key)
        groups[cat].append(row)
    result = {}
    for cat, group in groups.items():
        prices = [r["price"] for r in group if not r["ask"]]
        require(prices, "分类缺失或整类无有效报价")
        result[cat] = dict(
            total=len(group),
            priced=len(prices),
            unavailable=len(group) - len(prices),
            low=min(prices),
            high=max(prices),
            sha256=digest(sorted(group, key=lambda row: row["id"])),
        )
    return result


def assemble(meta, get_page, progress=lambda _cat, _n: None):
    """Require complete, ordered pages and cross-check the provider's per-category totals."""
    counts = {c["id"]: c for c in meta["cats"] if c["id"] in CATS}
    require(len(counts) == len(CATS), "来源缺少所需分类")
    verify_time(meta["date"], meta["updated_at"])
    rows = []
    for cat in CATS:
        count = counts[cat]["n"]
        require(type(count) is int and 0 < count <= 10000, "分类条数异常")
        for page in range(1, (count + 199) // 200 + 1):
            block = get_page(cat, page)
            require(block["date"] == meta["date"], "报价跨日，请稍后重试")
            require(
                block["page"] == page
                and block["size"] == 200
                and block["total"] == count
                and block["has_more"] is (page * 200 < count)
                and len(block["list"]) == min(count - (page - 1) * 200, 200),
                "分页缺失或条数不一致",
            )
            for row in block["list"]:
                check_row(row, cat)
                rows.append({k: row[k] for k in FIELDS})
        progress(cat, len(rows))
    doc = dict(date=meta["date"], updated=meta["updated_at"], items=rows)
    report = summarize(doc)
    for cat, check in report.items():
        require(
            (check["low"], check["high"]) == (counts[cat]["min"], counts[cat]["max"]),
            "分类价格区间与来源摘要不符",
        )
    return doc


def validate_series(points, day, *, current=None):
    last = ""
    for d, p in points:
        require(valid_date(d) and last < d <= day, "历史日期重复、越界或无效")
        require(valid_price(p), "历史金额异常")
        if current is not None and d == day:
            require(not current["ask"] and p == current["price"], "同一天的详情与列表价格不符")
        last = d
    return points


def parse_detail(row, expected, day):
    key = expected["id"]
    require(
        row.get("id") == key
        and row.get("name") == expected["name"]
        and row.get("cat", expected["cat"]) == expected["cat"]
        and row.get("brand", expected["brand"]) == expected["brand"],
        "详情与目录型号不符",
    )
    require(
        row["date"] == day and row["price"] == expected["price"] and row["ask"] == expected["ask"],
        "详情与目录不在同一批次，请先更新渠道价",
    )
    dates = {}
    for point in row["history"]:
        d, p = point["d"], point["p"]
        require(valid_date(d) and d <= day and d not in dates, "历史日期重复、越界或无效")
        if p is None or type(p) in (int, float) and p == 0:
            dates[d] = None
        else:
            require(valid_price(p), "历史金额异常")
            dates[d] = p
    if dates.get(day) is not None:
        require(not expected["ask"] and dates[day] == expected["price"], "同日历史记录有冲突")
    if not expected["ask"]:
        dates[day] = expected["price"]
    return sorted((d, p) for d, p in dates.items() if p is not None)


def batch_changes(previous, current):
    """Compare exact SKUs on two published dates, never the provider's undated prev."""
    require(previous["date"] < current["date"], "对比需要两个不同报价日")
    before = {r["id"]: r for r in previous["items"]}
    after = {r["id"]: r for r in current["items"]}
    groups = {k: dict(up=0, down=0, flat=0, unavailable=0, added=0, removed=0) for k in CATS}
    for key, row in after.items():
        counts = groups[row["cat"]]
        prior = before.get(key)
        if prior is None:
            state = "added"
        elif row["ask"] or prior["ask"]:
            state = "unavailable"
        else:
            a, b = prior["price"], row["price"]
            state = "up" if b > a else "down" if b < a else "flat"
        counts[state] += 1
    for key in before.keys() - after.keys():
        groups[before[key]["cat"]]["removed"] += 1
    return dict(
        previous=previous["date"],
        date=current["date"],
        categories=groups,
        added=sorted(after.keys() - before.keys()),
        removed=sorted(before.keys() - after.keys()),
        total={k: sum(c[k] for c in groups.values()) for k in groups["cpu"]},
    )
