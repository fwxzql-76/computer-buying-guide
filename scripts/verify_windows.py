"""Verify a trusted, freshly built package in a temporary profile. Do not use on third-party ZIPs."""

import hashlib
import json
import os
import re
import socket
import subprocess
import sys
import tempfile
import zipfile
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

if len(sys.argv) != 3 or sys.platform != "win32":
    raise SystemExit(
        "Windows only. Usage: verify_windows.py <trusted local ZIP> <expected sha256>"
    )
zip_path = Path(sys.argv[1]).resolve()
with zip_path.open("rb") as f:
    sha = hashlib.file_digest(f, "sha256").hexdigest()
if sha != sys.argv[2].lower():
    raise SystemExit("Digest mismatch. Do not run untrusted packages.")
with (
    tempfile.TemporaryDirectory(prefix="课程验收 离线 ") as tmp,
    socket.socket() as reserved,
):
    # Reproduce the old Windows listener, which allowed other sockets to share its port.
    reserved.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
    reserved.bind(("127.0.0.1", 0))
    reserved.listen()
    preferred = str(reserved.getsockname()[1])
    t = Path(tmp).resolve()
    assert t.parent == Path(tempfile.gettempdir()).resolve()
    with zipfile.ZipFile(zip_path) as z:
        if (
            len(z.namelist()) > 7000
            or sum(i.file_size for i in z.infolist()) > 800_000_000
        ):
            raise ValueError("Unexpected archive size")
        for name in z.namelist():
            assert (t / name).resolve().is_relative_to(t)
            assert not re.search(
                r"(?:^|/)(?:node_modules|__pycache__|\.env$|\.venv|\.git|bin)(?:/|$)|\.(?:db|sqlite|local|gguf|pyc|log)$",
                name,
            ), name
        z.extractall(t)
    app = t / "装机雷达"
    manifest = json.loads((app / "文件校验.json").read_text("utf8"))
    for name, h in manifest.items():
        b = (app / name).read_bytes()
        assert hashlib.sha256(b).hexdigest() == h, name
        assert str(Path.home()).lower().encode("utf8") not in b.lower(), name
    print("manifest, no build user path:", len(manifest))
    env = {
        k: v
        for k, v in os.environ.items()
        if k.lower() not in ("pythonhome", "pythonpath")
        and not k.startswith(("AI_", "PICKPC_"))
    }
    env.update(
        PICKPC_HOME=str(t / "userdata"),
        PICKPC_AUTO_SYNC="0",
        PATH=os.environ["SystemRoot"] + r"\System32;" + os.environ["SystemRoot"],
        PYTHONUTF8="1",
        PICKPC_MODEL_DIR=str(t / "nomodel"),
    )
    process = subprocess.Popen(
        [
            str(app / "runtime/python.exe"),
            "-B",
            "-X",
            "utf8",
            "-u",
            str(app / "pickpc/server.py"),
            "--no-browser",
            "--port",
            preferred,
        ],
        cwd=app,
        env=env,
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
        creationflags=subprocess.CREATE_NO_WINDOW,
    )
    try:
        output = process.stdout.readline().decode().strip()
        if not output:
            print(process.stderr.read().decode()[-490:])
            raise RuntimeError("portable failed")
        url = output.split()[-1]
        print(output)
        assert url != f"http://127.0.0.1:{preferred}/"
        repeat = subprocess.run(
            process.args,
            cwd=app,
            env=env,
            capture_output=True,
            timeout=15,
            creationflags=subprocess.CREATE_NO_WINDOW,
            check=True,
        )
        assert repeat.stdout.decode().strip() == "已在运行 " + url
        print("Occupied port fallback and reuse OK")
        with sync_playwright() as p:
            b = p.chromium.launch(
                executable_path=os.environ.get("CHROME")
                or next(
                    (
                        n
                        for n in [
                            r"C:\Program Files\Google\Chrome\Application\chrome.exe",
                            r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe",
                        ]
                        if Path(n).is_file()
                    ),
                    None,
                ),
                headless=True,
                args=["--enable-unsafe-swiftshader"],
            )
            try:
                pg = b.new_page(
                    viewport={"width": 1366, "height": 890}, reduced_motion="reduce"
                )
                pg.set_default_timeout(22000)
                errors = []
                pg.on("pageerror", lambda e: errors.append(str(e)[:130]))
                pg.route(
                    "**/*",
                    lambda r: (
                        r.continue_()
                        if r.request.url.startswith((url, "data:", "blob:"))
                        else r.abort()
                    ),
                )

                def click(name):
                    pg.get_by_role("button", name=name, exact=True).first.click()

                def nav(key):
                    pg.goto(url + "#" + key)
                    pg.locator("main").wait_for()

                nav("prices")
                expect(pg.locator(".ledgerTotal")).to_be_visible()
                click("来源与覆盖")
                expect(pg.locator("button.sourceLine")).to_have_count(10)
                click("逐件核价")
                click("留出 200 元，还够买吗？")
                expect(pg.locator(".stressPlot")).to_be_visible()
                pg.locator(".axis[role=slider]").press("End")
                assert "¥" in pg.locator(".readout").inner_text()
                print("Offline prices & stress OK")
                nav("home")
                pg.get_by_label("补充需求").fill("预算七千，玩游戏")
                click("生成配置")
                pg.locator(".bill .costbar").wait_for()
                amount = int(
                    re.sub(
                        r"[^\d]", "", pg.locator(".bill .costbar strong").inner_text()
                    )
                )
                print("cost", amount)
                assert 0 < amount <= 7000
                pg.locator(".rig canvas").wait_for()
                click("导出")
                with pg.expect_download() as download:
                    click("Excel 表格")
                xlsx = t / "qa.xlsx"
                download.value.save_as(xlsx)
                nav("check")
                pg.locator("input[type=file]").first.set_input_files(xlsx)
                expect(pg.locator(".model select")).to_have_count(8, timeout=15000)
                assert all(x.input_value() for x in pg.locator(".model select").all())
                print("XLSX import 8/8")
                pg.locator("input[type=file]").first.set_input_files(
                    app / "docs/examples/export.png"
                )
                expect(pg.get_by_label("商家配置")).to_have_value(
                    re.compile("装机雷达"), timeout=30000
                )
                assert (
                    len(
                        [
                            x
                            for x in pg.locator(".model select").all()
                            if x.input_value()
                        ]
                    )
                    == 8
                )
                print("OCR 8/8")
                nav("radar")
                click("多平台与二手模拟")
                expect(pg.locator(".offers button")).to_have_count(4, timeout=11000)
                print("Offline simulation OK")
                nav("device")
                click("先看一台演示样机")
                pg.locator(".deviceLine").first.wait_for()
                print("Offline hardware example OK")
                assert not errors, errors
                nav("setup")
                pg.once("dialog", lambda d: d.accept())
                click("关闭本机服务")
                process.wait(timeout=10)
            finally:
                b.close()
    finally:
        if process.poll() is None:
            process.terminate()
            process.wait(timeout=15)
    print("PASS packaged app")
