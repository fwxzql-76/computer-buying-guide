"""Repair missing dated observations from local feed JSON. No HTTP, no overrides."""

import argparse
import json
import sqlite3
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import price_quality as quality
import server


def project(conn, catalog):
    identities = {x["id"]: (x["name"], x["brand"]) for x in catalog["items"]}
    start = conn.total_changes
    batches = skipped = 0
    for day, payload in conn.execute("SELECT day,data FROM feed ORDER BY day DESC"):
        try:
            doc = json.loads(payload)
            quality.summarize(doc)
            if day != doc["date"]:
                raise ValueError()
        except (ValueError, TypeError, AttributeError, KeyError):
            skipped += 1
            continue
        rows = []
        for row in doc["items"]:
            key = row["id"]
            identity = (row["name"], row["brand"])
            if not row["ask"] and identities.setdefault(key, identity) == identity:
                rows.append((key, day, row["price"]))
        conn.executemany("INSERT OR IGNORE INTO prices(id,day,price) VALUES(?,?,?)", rows)
        batches += 1
    return batches, skipped, conn.total_changes - start


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--apply", action="store_true", help="写入缺失项，默认仅预演")
    args = parser.parse_args()
    path = server.USER / "pickpc.db"
    if not path.is_file():
        sys.exit("请先运行本机服务，尚无可回填的数据库。")
    with sqlite3.connect(path) as db:
        db.execute("BEGIN IMMEDIATE")
        ok, bad, rows = project(db, server.load("quotes.json"))
        if not args.apply:
            db.rollback()
        print("写入" if args.apply else "预演", rows, "项，已检查", ok, "批，跳过", bad, "批")
