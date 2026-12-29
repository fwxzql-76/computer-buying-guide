"""Per-quote rows for the private desk. Amounts use integer fen, not binary floats."""

import json
from decimal import Decimal, InvalidOperation


def read(conn, desk_id, desk):
    rows = conn.execute(
        "SELECT sku, detail FROM retail_observation WHERE desk_id=? ORDER BY ordinal", (desk_id,)
    )
    saved = {}
    for sku, detail in rows:
        saved.setdefault(sku, []).append(json.loads(detail))
    if saved:
        desk["stores"] = saved
    return desk


def write(conn, desk_id, offers):
    if not isinstance(offers, dict):
        raise ValueError("个人报价结构无效。")
    rows = []
    for sku, history in offers.items():
        if not isinstance(history, list) or len(history) > 500:
            raise ValueError("单款报价最多保留 500 条，请先备份清理。")
        for ordinal, item in enumerate(history):
            if not isinstance(item, dict) or item.get("condition") not in ("全新", "二手"):
                raise ValueError("报价成色无效。")
            try:
                cents = Decimal(str(item.get("price"))) * 100
                if not cents.is_finite() or not 0 < cents < 100_000_000 or cents != cents.to_integral_value():
                    raise ValueError("个人报价金额需要大于零且最多两位小数。")
            except InvalidOperation as error:
                raise ValueError("个人报价金额无效。") from error
            rows.append(
                (
                    desk_id,
                    sku,
                    ordinal,
                    str(item.get("at") or item.get("date", "")),
                    str(item.get("channel", "")),
                    str(item.get("shop", "")),
                    item["condition"],
                    int(cents),
                    str(item.get("until", "")),
                    json.dumps(item, ensure_ascii=False, allow_nan=False, separators=(",", ":")),
                )
            )
    # Both operations share the desk revision transaction. A failed validation or
    # concurrent edit rolls back the desk and observations together.
    conn.execute("DELETE FROM retail_observation WHERE desk_id=?", (desk_id,))
    conn.executemany("INSERT INTO retail_observation VALUES(?,?,?,?,?,?,?,?,?,?)", rows)
