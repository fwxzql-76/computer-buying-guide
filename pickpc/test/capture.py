"""No network: verify the publisher path against a deliberately small synthetic feed."""

import contextlib
import io
import json
import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
import capture_prices as capture
from capture_prices import audit, pq, read, sources


class CaptureTests(unittest.TestCase):
    def test_supplement_merges_real_points_without_filling_gaps(self):
        from supplement_history import merge

        item = self.record["cpu"]
        raw = dict(
            item, date=self.doc["date"], updated_at=self.doc["updated"], history=[dict(d="2025-12-28", p=91)]
        )
        evidence = {
            "from": "https://diannaobaojia.com/api.php?action=item&id=cpu-abcd",
            "checked": "2026-01-02T12:00:00+08:00",
            "data": raw,
        }
        value, proof = merge(self.doc, self.hist, [evidence])
        self.assertEqual(proof["cpu-abcd"]["added"], ["2025-12-28"])
        self.assertEqual(len(value["cpu-abcd"]), 3)
        self.assertEqual(len(self.hist["cpu-abcd"]), 2)
        self.assertEqual(merge(self.doc, value, [evidence])[0], value)
        for change in [
            dict(name="其他型号"),
            dict(spec="另一规格"),
            dict(price=98),
            dict(history=[dict(d="2026-01-01", p=50)]),
        ]:
            with self.assertRaises(ValueError):
                merge(self.doc, self.hist, [dict(evidence, data=dict(raw, **change))])

    def setUp(self):
        tmp = tempfile.TemporaryDirectory(prefix="price-check ")
        self.addCleanup(tmp.cleanup)
        root = Path(tmp.name)
        self.folder, self.data, self.out = root / "proof", root / "example", root / "result"
        self.meta = dict(
            date="2026-01-02",
            updated_at="2026-01-02 11:00:00",
            cats=[dict(id=c, n=1, min=100, max=100) for c in pq.CATS],
        )
        self.record = {
            c: dict(
                cat=c,
                name="Test " + c,
                price=100,
                brand="Test",
                spec="",
                prev=99,
                id=c + "-abcd",
                ask="",
                note="",
            )
            for c in pq.CATS
        }
        self.doc = dict(
            date=self.meta["date"], updated=self.meta["updated_at"], items=list(self.record.values())
        )
        self.hist = {"cpu-abcd": [["2026-01-01", 99], ["2026-01-02", 100]]}
        for key, content in [
            ("quotes", self.doc),
            ("rules", {"cpu-abcd": {"sourceName": "Test cpu"}}),
            ("history", self.hist),
            ("crosscheck", {"rows": []}),
        ]:
            capture.new_file(self.data / (key + ".json"), content)
        quiet = contextlib.redirect_stdout(io.StringIO())
        quiet.__enter__()
        self.addCleanup(quiet.__exit__, None, None, None)

    def feed(self, action, **params):
        if action == "meta":
            return self.meta
        if action == "item":
            return {**self.record["cpu"], "date": "2026-01-02", "history": [{"d": "2026-01-01", "p": 99}]}
        return dict(
            date=self.doc["date"],
            page=1,
            size=200,
            total=1,
            has_more=False,
            list=[self.record[params["cat"]]],
        )

    def fresh(self, with_history=True):
        with patch.object(sources, "fetch", side_effect=self.feed), patch("time.sleep"):
            doc = capture.collect(self.folder)
            capture.prepare(self.folder, self.out, doc, details=with_history, online=True, data=self.data)
        return doc

    def test_replay_reproduces_without_requests(self):
        self.fresh()
        with patch.object(sources, "fetch", side_effect=AssertionError("network forbidden")):
            doc = capture.replay(self.folder)
            dest = self.folder.parent / "replay"
            capture.prepare(self.folder, dest, doc, details=True, data=self.data)
        for file in ("quotes.json", "history.json", "receipt.json"):
            self.assertEqual(
                (dest / "candidate" / file).read_bytes(), (self.out / "candidate" / file).read_bytes()
            )
        self.assertEqual(read(dest / "changes.json")["changes"], [])
        self.assertEqual(read(dest / "candidate/receipt.json")["archive"]["points"], 2)

    def test_report_only_never_manufactures_history_or_overwrites(self):
        doc = self.fresh(False)
        self.assertFalse((self.out / "candidate").exists())
        self.assertFalse((self.folder / "history").exists())
        with self.assertRaises(pq.FeedError):
            capture.collect(self.folder)
        with self.assertRaises(pq.FeedError):
            capture.prepare(self.folder, self.out, doc, details=False, data=self.data)
        with self.assertRaises(pq.FeedError):
            capture.require_external(audit.DATA / "test")

    def test_changed_product_and_wrong_history_block_candidate(self):
        self.fresh(False)
        row = self.record["cpu"]
        with self.assertRaises(pq.FeedError):
            pq.parse_detail(
                {**row, "date": self.meta["date"], "name": "Different", "history": []}, row, self.meta["date"]
            )
        capture.new_file(
            self.folder / "history/cpu-abcd.json",
            {"from": "item", "points": [["2026-01-02", 123]], "captured": pq.stamp()},
        )
        target = self.folder.parent / "refused"
        with self.assertRaises(pq.FeedError):
            capture.prepare(self.folder, target, self.doc, details=True, data=self.data)
        self.assertFalse((target / "candidate").exists())

    def test_source_change_during_paging_keeps_snapshot_out(self):
        calls = 0

        def rotate(action, **kw):
            nonlocal calls
            if action == "meta":
                calls += 1
                if calls == 2:
                    return {**self.meta, "updated_at": "2026-01-02 12:10:00"}
            return self.feed(action, **kw)

        with (
            patch.object(sources, "fetch", side_effect=rotate),
            patch("time.sleep"),
            self.assertRaises(pq.FeedError),
        ):
            capture.collect(self.folder)
        self.assertFalse((self.folder / "catalog").exists())

    def test_partial_page_retry_reuses_only_same_batch(self):
        seen = []
        cache = {}

        def network(action, **kw):
            if action == "list":
                seen.append(kw["cat"])
                if len(seen) == 2:
                    raise sources.DownloadError("连接中断")
            return self.feed(action, **kw)

        with patch("time.sleep"), patch.object(sources, "fetch", side_effect=network):
            with self.assertRaises(sources.DownloadError):
                sources.catalog(cache=cache)
            self.assertIn("cpu-1", cache["pages"])
            doc = sources.catalog(cache=cache)
            self.assertEqual(doc["items"], self.doc["items"])
            self.assertEqual(seen.count("cpu"), 1)
            self.assertEqual(seen.count("gpu"), 2)
            self.assertFalse(cache)
            seen.clear()
            with self.assertRaises(sources.DownloadError):
                sources.catalog(cache=cache)
            self.meta["updated_at"] = "2026-01-02 12:30:00"
            sources.catalog(cache=cache)
            self.assertEqual(seen.count("cpu"), 2)

    def test_safe_failures_and_retry_limits(self):
        from unittest.mock import Mock

        from requests.exceptions import HTTPError, ProxyError, Timeout

        for err, label, expected in [
            (ProxyError("private"), "代理", 3),
            (Timeout("private"), "超时", 3),
            (HTTPError("private", response=Mock(status_code=404)), "404", 1),
        ]:
            session = Mock()
            session.get.side_effect = err
            with patch("time.sleep"), self.assertRaisesRegex(sources.DownloadError, label) as raised:
                sources.fetch(action="meta", client=session)
            self.assertNotIn("private", str(raised.exception))
            self.assertEqual(session.get.call_count, expected)

    def test_two_catalogs_classify_missing_and_new_separately(self):
        prior = dict(self.doc, date="2026-01-01")
        rows = [dict(x) for x in self.doc["items"]]
        rows[0]["price"] += 1
        rows[1]["price"] -= 1
        rows[2].update(price=0, ask="缺货")
        rows[3]["id"] += "v2"
        stats = pq.batch_changes(prior, dict(self.doc, items=rows))
        self.assertEqual(stats["total"], dict(up=1, down=1, flat=6, unavailable=1, added=1, removed=1))
        self.assertEqual(stats["added"], [rows[3]["id"]])
        with self.assertRaises(pq.FeedError):
            pq.batch_changes(prior, prior)

    def test_supplement_never_overwrites_a_conflicting_point(self):
        from spot_check import merge_observations

        original = [["2026-01-02", 100]]
        merged = merge_observations(original, [["2026-01-01", 95], ["2026-01-02", 100]])
        self.assertEqual(merged, [("2026-01-01", 95), ("2026-01-02", 100)])
        with self.assertRaises(pq.FeedError):
            merge_observations(original, [["2026-01-02", 99]])
        self.assertEqual(original, [["2026-01-02", 100]])

    def test_failure_never_overwrites_source(self):
        previous = read(self.data / "quotes.json")
        changed = json.loads(json.dumps(previous))
        changed["items"][0]["price"] = 122
        result = capture.review(changed, previous, self.hist, read(self.data / "rules.json"))
        self.assertEqual(result["reviewLargeChanges"][0]["new"], 122)
        self.assertEqual(result["changes"][0]["fields"], ["price"])
        self.assertEqual(previous, read(self.data / "quotes.json"))


if __name__ == "__main__":
    unittest.main(verbosity=2)
