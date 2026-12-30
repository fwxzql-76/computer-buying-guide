"""Isolated fixtures. Never treat simulated prices as retail evidence."""

import sqlite3
import unittest

import market_ledger as m


class MarketLedger(unittest.TestCase):
    def test_manual_mapping_price_types_and_replay(self):
        db = sqlite3.connect(":memory:")
        self.addCleanup(db.close)
        db.executescript((m.ROOT / "docs/market-ledger.sql").read_text("utf8"))
        m.load(db)
        self.assertEqual(
            db.execute(
                "select count(*) from daily_sku_summary where confirmed_total_fen is not null"
            ).fetchone()[0],
            0,
        )
        sku = db.execute("select sku_id from hardware_sku limit 1").fetchone()[0]
        for source in ["shop", "jd_union", "tbk", "pdd_ddk"]:
            r = {
                "source": source,
                "external_id": "fixture",
                "title": "测试型号",
                "pack": "盒装",
                "region": "测试区",
                "terms": "含运费税费",
                "state": "confirmed",
                "total_fen": 39900,
                "proof": "本机用例",
                "observed": "2026-12-30 12:00:00",
                "basis": "shop_tax" if source == "shop" else "retail_direct",
            }
            with self.assertRaises(ValueError):
                m.import_authorized(db, [r])
            db.execute(
                "insert into source_mapping values (?,?,?,?,?,?)",
                (source, "fixture", sku, "测试型号", "盒装", "verified"),
            )
            m.import_authorized(db, [r, r])
            self.assertEqual(
                db.execute(
                    "select count(*) from price_observations where source_name=?",
                    (source,),
                ).fetchone()[0],
                1,
            )
            with self.assertRaises(ValueError):
                m.import_authorized(db, [dict(r, total_fen=12300)])
            with self.assertRaises(ValueError):
                m.import_authorized(db, [dict(r, pack="散片")])
            with self.assertRaises(ValueError):
                m.import_authorized(db, [dict(r, proof="")])
            m.import_authorized(
                db,
                [
                    dict(
                        r,
                        observed="2026-12-30 12:30:00",
                        total_fen=None,
                        state="missing",
                    )
                ],
            )
        self.assertEqual(
            db.execute(
                "select count(*) from daily_sku_summary where confirmed_total_fen is not null"
            ).fetchone()[0],
            0,
        )


if __name__ == "__main__":
    unittest.main()
