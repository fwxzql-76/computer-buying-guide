"""Local import of reviewed lists. Provider exports must be mapped first, no external calls."""

import argparse
import hashlib
import json
import re
import sqlite3
from datetime import datetime
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / "pickpc/data"


def put(db, row, proof=None):
    when, source, external, sku, basis, region, terms, state, fen = row
    if (
        datetime.strptime(when, "%Y-%m-%d %H:%M:%S").strftime("%Y-%m-%d %H:%M:%S")
        != when
    ):
        raise ValueError("使用北京时间 YYYY-MM-DD HH:MM:SS")
    if fen is not None and (type(fen) is not int or not 0 < fen < 100000000):
        raise ValueError("金额须为正整数分")
    digest = hashlib.sha256(
        json.dumps([row, proof], ensure_ascii=False).encode()
    ).hexdigest()
    db.execute(
        "INSERT INTO price_observations VALUES(?,?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT DO NOTHING",
        (
            when,
            when[:10],
            source,
            external,
            sku,
            basis,
            region,
            terms,
            state,
            fen,
            digest,
            proof,
        ),
    )
    if not db.execute(
        "SELECT 1 FROM price_observations WHERE raw_digest=?", (digest,)
    ).fetchone():
        raise ValueError("同一来源同一时刻金额冲突，保留原记录")


def load(db):
    quotes, rules, refs = [
        json.loads((DATA / (n + ".json")).read_bytes())
        for n in ["quotes", "rules", "crosscheck"]
    ]
    mapped = {}
    for x in quotes["items"]:
        key = x["id"]
        r = rules.get(key, {})
        sku = (
            "pc-"
            + hashlib.sha256(
                (key + "|" + x["cat"] + "|" + x["brand"] + "|" + x["name"]).encode()
            ).hexdigest()[:24]
        )
        mapped[key] = (sku, x["name"], x["cat"])
        db.execute(
            "INSERT INTO hardware_sku VALUES(?,?,?,?,?,?,?,?,?) ON CONFLICT(sku_id) DO UPDATE SET "
            "specs_json=excluded.specs_json, specs_verified=excluded.specs_verified,updated_at=excluded.updated_at "
            "WHERE hardware_sku.updated_at<=excluded.updated_at",
            (
                sku,
                x["cat"],
                x["brand"] or "待核",
                x["name"],
                None,
                None,
                json.dumps(r, ensure_ascii=False),
                int(r.get("sourceName") == x["name"]),
                quotes["updated"],
            ),
        )
        db.execute(
            "INSERT OR IGNORE INTO source_mapping VALUES(?,?,?,?,?,?)",
            ("channel", key, sku, x["name"], "待核", "verified"),
        )
        put(
            db,
            (
                quotes["updated"],
                "channel",
                key,
                sku,
                "channel_notax",
                "未指定",
                "未税",
                "listed" if not x["ask"] else "missing" if "缺" in x["ask"] else "ask",
                round(x["price"] * 100) if not x["ask"] else None,
            ),
        )
    for r in refs["rows"]:
        if (
            not r.get("price")
            or not r.get("updated")
            or not r.get("id")
            or r["id"] not in mapped
        ):
            continue
        sku, title, cat = mapped[r["id"]]
        if title != r.get("sourceName") or cat != r["cat"]:
            continue
        pack = r.get("pack") or "待核"
        external = r["id"] + "-" + pack + "-" + r["name"]
        db.execute(
            "INSERT OR IGNORE INTO source_mapping VALUES(?,?,?,?,?,?)",
            ("jinying", external, sku, r["name"], pack, "verified"),
        )
        put(
            db,
            (
                r["updated"] + ":00" if len(r["updated"]) == 16 else r["updated"],
                "jinying",
                external,
                sku,
                "distributor",
                "未指定",
                "供货标价，条件待核",
                "listed",
                round(r["price"] * 100),
            ),
        )


def import_authorized(db, rows):
    """Accept normalized, permissioned exports only, after an independent mapping review."""
    for r in rows:
        source = r["source"]
        if source not in {"jd_union", "tbk", "pdd_ddk", "shop"} or not re.fullmatch(
            r"[\w.-]{1,80}", r["external_id"]
        ):
            raise ValueError("来源或商品编号无效")
        found = db.execute(
            "SELECT sku_id,external_title,pack_type FROM source_mapping WHERE source_name=? AND external_id=? AND status='verified'",
            (source, r["external_id"]),
        ).fetchone()
        if not found or tuple(found[1:]) != (r["title"], r["pack"]):
            raise ValueError("先核对并绑定完整 SKU、标题和包装")
        if r["basis"] not in (
            {"shop_tax"} if source == "shop" else {"retail_direct", "retail_other"}
        ):
            raise ValueError("价格口径与来源不符")
        if any(not r[k].strip() for k in ("region", "terms", "pack", "proof")):
            raise ValueError("缺少适用条件或凭据")
        if r["state"] not in {"confirmed", "missing", "ask"}:
            raise ValueError("需核对库存与含运费税费的最终金额")
        put(
            db,
            (
                r["observed"],
                source,
                r["external_id"],
                found[0],
                r["basis"],
                r["region"],
                r["terms"],
                r["state"],
                r["total_fen"],
            ),
            r["proof"],
        )


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--db", default=":memory:")
    parser.add_argument("--authorized", type=Path)
    args = parser.parse_args()
    if Path(args.db).name == "pickpc.db":
        parser.error("请使用独立研究库")
    with sqlite3.connect(args.db) as db:
        db.executescript((ROOT / "docs/market-ledger.sql").read_text("utf8"))
        load(db)
        if args.authorized:
            import_authorized(db, json.loads(args.authorized.read_text("utf-8-sig")))
        print(
            db.execute(
                "SELECT price_basis,count(*),count(price_fen) FROM price_observations GROUP BY price_basis"
            ).fetchall()
        )
        print(db.execute("PRAGMA integrity_check").fetchone()[0])


if __name__ == "__main__":
    main()
