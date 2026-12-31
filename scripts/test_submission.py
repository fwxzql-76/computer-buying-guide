"""Offline course-archive checks. Fixtures exist in temporary directories only."""

import contextlib
import hashlib
import io
import json
import tempfile
import unittest
import zipfile
from pathlib import Path
from unittest.mock import patch

import package_submission as pkg
import verify as project_check


class Submission(unittest.TestCase):
    def setUp(self):
        self.rev = "1" * 40
        tmp = tempfile.TemporaryDirectory(prefix="装机验收 ")
        self.addCleanup(tmp.cleanup)
        self.directory = Path(tmp.name)

    def fake_git(self, *params):
        if params[0] == "rev-parse":
            return self.rev.encode()
        if params[0] == "status":
            return b""
        if params[0] == "archive":
            with zipfile.ZipFile(params[3], "x") as z:
                for entry in pkg.REQUIRED + ("pickpc/price_quality.py",):
                    z.writestr(entry, entry.encode("utf8"))
            return b""
        self.fail(params)

    def runtime(self, revision, modified=False):
        p = self.directory / "离线.zip"
        with zipfile.ZipFile(p, "w") as z:
            manifest = {}
            for n in [
                "启动装机雷达.cmd",
                "runtime/python.exe",
                "pickpc/dist/index.html",
                "源码版本.txt",
                "pickpc/price_quality.py",
                "pickpc/server.py",
                "pickpc/schema.sql",
                *(n for n in pkg.REQUIRED if n.startswith("pickpc/data/")),
            ]:
                value = (pkg.REPO + revision if n == "源码版本.txt" else n).encode(
                    "utf8"
                )
                if modified and n.endswith("quotes.json"):
                    value = b"stale snapshot"
                z.writestr(pkg.PREFIX + n, value)
                manifest[n] = hashlib.sha256(value).hexdigest()
            z.writestr(pkg.PREFIX + "文件校验.json", json.dumps(manifest))
        return p

    def test_preview_and_offline_contents(self):
        with (
            patch.object(pkg, "git", self.fake_git),
            contextlib.redirect_stdout(io.StringIO()),
        ):
            p = pkg.create(
                self.directory, True, None, None, self.runtime(self.rev), None
            )
            doc = pkg.verify(p)
        self.assertTrue(doc["preview"])
        self.assertIn(pkg.PORTABLE, doc["files"])
        self.assertNotIn(pkg.VIDEO, doc["files"])
        self.assertEqual(p.name, "装机雷达_课程预览包.zip")
        with zipfile.ZipFile(p) as z:
            z.extractall(self.directory)
        unpacked = self.directory / pkg.TITLE
        with patch.object(project_check, "ROOT", unpacked):
            nested = unpacked / "离线体验" / "装机雷达" / "runtime"
            nested.mkdir(parents=True)
            (nested / "engine.dll").write_bytes(b"\xff\x99")
            source_files = project_check.paths()
            self.assertNotIn(pkg.PORTABLE, source_files)
            self.assertTrue(set(pkg.REQUIRED) <= source_files)
            self.assertFalse(any(n.startswith("离线体验/") for n in source_files))
        with zipfile.ZipFile(p, "a") as z:
            z.writestr(pkg.PREFIX + "extra.bin", "extra")
        with self.assertRaises(ValueError):
            pkg.verify(p)

    def test_reject_mismatched_source_and_runtime(self):
        with (
            patch.object(pkg, "git", self.fake_git),
            contextlib.redirect_stdout(io.StringIO()),
        ):
            with self.assertRaisesRegex(ValueError, "同一提交"):
                pkg.create(
                    self.directory, True, None, None, self.runtime("2" * 40), None
                )
            with self.assertRaisesRegex(ValueError, "数据不匹配"):
                pkg.create(
                    self.directory, True, None, None, self.runtime(self.rev, True), None
                )
        self.assertFalse((self.directory / "装机雷达_课程预览包.zip").exists())

    def test_certifi_exception_is_location_and_hash_bound(self):
        data = io.BytesIO()
        with zipfile.ZipFile(data, "w") as z:
            z.writestr(pkg.CERT_PATH, b"not the official root list")
        with zipfile.ZipFile(data) as z:
            with self.assertRaisesRegex(ValueError, "根证书"):
                pkg.index_files(z, 800_000_000, portable=True)
            with self.assertRaises(ValueError):
                pkg.index_files(z, 800_000_000)
        with self.assertRaises(ValueError):
            pkg.clean_path("other/cacert.pem")

    def test_no_private_files_or_unsafe_links(self):
        for path in (
            ".env",
            "pickpc/.env",
            "data.db",
            "x.sqlite3",
            "../sample",
            "C:/path",
            "nested/.git/HEAD",
            "models/test.gguf",
            "logs/file.log",
        ):
            with self.assertRaises(ValueError):
                pkg.clean_path(path)
        for url in [
            "http://example.org",
            "https://a:b@example.org/file",
            "https://example.org/?access_token=x",
            "file:///video.mp4",
        ]:
            with self.assertRaises(ValueError):
                pkg.safe_link(url)
        self.assertIsNone(pkg.clean_path("pickpc/.env.example"))

    def test_course_materials_must_match_reviewed_files(self):
        folder = self.directory / "course"
        folder.mkdir()
        doc = folder / "答辩.pptx"
        doc.write_bytes(bytes([255, 0, 1]))
        manifest = folder / "materials.sha256"
        digest = hashlib.sha256(doc.read_bytes()).hexdigest()
        manifest.write_text(f"{digest}  {doc.name}\n", encoding="utf8")
        entries = {"course/答辩.pptx", "course/materials.sha256"}
        with patch.object(project_check, "ROOT", self.directory):
            project_check.validate_paths(entries)
            with self.assertRaises(SystemExit):
                project_check.validate_paths(entries - {"course/答辩.pptx"})
            doc.write_bytes(b"changed")
            with self.assertRaises(SystemExit):
                project_check.validate_paths(entries)
            with self.assertRaises(SystemExit):
                project_check.validate_paths(entries - {"course/materials.sha256"})

    def test_group_required_for_final_and_no_overwrite(self):
        self.assertEqual(
            pkg.archive_name(False, "03", "小组示例"), "03_小组示例_装机雷达.zip"
        )
        with self.assertRaises(ValueError):
            pkg.archive_name(False, None, None)
        with self.assertRaises(ValueError):
            pkg.archive_name(False, "04", "待定")
        with self.assertRaises(ValueError):
            pkg.create(self.directory, True, None, None, None, None)
        with (
            patch.object(pkg, "git", self.fake_git),
            contextlib.redirect_stdout(io.StringIO()),
        ):
            p = pkg.create(
                self.directory,
                False,
                "03",
                "小组示例",
                None,
                "https://example.org/demo",
            )
            self.assertIn(pkg.VIDEO, pkg.verify(p)["files"])
            with self.assertRaises(ValueError):
                pkg.create(
                    self.directory,
                    False,
                    "03",
                    "小组示例",
                    None,
                    "https://example.org/demo",
                )


class OfflineCourse(unittest.TestCase):
    def setUp(self):
        self.files = {
            "README.md",
            pkg.MOVIE,
            "tests/TEST_REPORT.md",
            "src/frontend/src/main.tsx",
            "src/backend/src/server.mjs",
            "src/pickpc/src/main.js",
            "src/pickpc/dist/index.html",
        } | set(pkg.COPIES)
        self.files.update("src/" + n for n in pkg.REQUIRED)
        self.files.update("docs/" + n for n in pkg.DOCS)
        self.files.update(
            pkg.REPORT + n
            for n in (
                "答辩报告.docx",
                "答辩报告.pdf",
                "答辩演示文档.pptx",
                "答辩演示文档.pdf",
            )
        )

    def test_final_layout(self):
        pkg.check_layout(self.files, False)

    def test_recording_is_not_submission(self):
        kit = (self.files - {pkg.MOVIE}) | pkg.KIT
        pkg.check_layout(kit, True)
        with self.assertRaises(ValueError):
            pkg.check_layout(kit, False)

    def test_extra_files(self):
        for n in [
            "old/README.md",
            "src/个人清单.json",
            "video/旁白.wav",
            "src/录音草稿/a",
            "docs/演示视频链接.txt",
        ]:
            with self.subTest(n=n), self.assertRaises(ValueError):
                pkg.check_layout(self.files | {n}, False)

    def test_required_sources(self):
        for n in (
            pkg.MOVIE,
            pkg.REPORT + "答辩报告.docx",
            "database/schema.sql",
            "tests/audit-verification.json",
        ):
            with self.subTest(n=n), self.assertRaises(ValueError):
                pkg.check_layout(self.files - {n}, False)

    def test_secrets(self):
        for n in (
            "src/.env",
            "docs/cache.db",
            "src/a.sqlite3",
            "src/.venv/info",
            "src/.baiduyun.uploading.cfg",
        ):
            with self.assertRaises(ValueError):
                pkg.clean_path(n)
        self.assertTrue(pkg.SECRET.search(b"api_key=" + b"z" * 24))


if __name__ == "__main__":
    unittest.main(verbosity=2)
