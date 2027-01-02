"""Build a private, offline Windows x64 preview from committed files in a clean directory."""

import argparse
import hashlib
import json
import os
import platform
import shutil
import subprocess
import sys
import tempfile
import urllib.request
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
PY_FILE = "python-3.14.11-embed-amd64.zip"
PY_URL = "https://www.python.org/ftp/python/3.14.11/" + PY_FILE
PY_SHA256 = "52b9775fe08eb7344068fb2ea161482cd78fdccbbe921603271cd60aaaec5964"
EXCLUDED = {
    "__pycache__",
    ".git",
    ".venv",
    "node_modules",
    "bin",
    ".cache",
    ".ruff_cache",
}


def git(*args):
    return subprocess.check_output(["git", *args], cwd=ROOT)


def digest(p):
    with p.open("rb") as stream:
        return hashlib.file_digest(stream, "sha256").hexdigest()


def run(args, cwd):
    subprocess.run(
        args,
        cwd=cwd,
        check=True,
        env={**os.environ, "PYTHONUTF8": "1", "PYTHONDONTWRITEBYTECODE": "1"},
    )


def embedded(folder, cache, lock):
    zip_path = cache / PY_FILE
    if not zip_path.exists():
        cache.mkdir(exist_ok=True, parents=True)
        with (
            urllib.request.urlopen(PY_URL, timeout=90) as source,
            zip_path.open("xb") as file,
        ):
            shutil.copyfileobj(source, file)
    if digest(zip_path) != PY_SHA256:
        raise ValueError("Python 压缩包与官网校验值不符。请检查缓存文件。")
    with zipfile.ZipFile(zip_path) as z:
        z.extractall(folder)
    (folder / "python314._pth").write_text(
        "python314.zip\n.\nLib/site-packages\n../pickpc\nimport site\n", "utf8"
    )
    run(
        [
            sys.executable,
            "-m",
            "pip",
            "install",
            "--disable-pip-version-check",
            "--no-compile",
            "--no-input",
            "--ignore-installed",
            "--only-binary=:all:",
            "--require-hashes",
            "--target",
            str(folder / "Lib" / "site-packages"),
            "-r",
            str(lock),
        ],
        ROOT,
    )


def main():
    cli = argparse.ArgumentParser()
    cli.add_argument("out", type=Path, help="输出到仓库外的新 zip 文件")
    cli.add_argument(
        "--cache", type=Path, default=Path.home() / ".cache" / "radar-release"
    )
    args = cli.parse_args()
    if (
        sys.platform != "win32"
        or sys.version_info[:2] != (3, 14)
        or platform.machine().lower() not in ("amd64", "x86_64")
    ):
        raise SystemExit("请在 Windows x64 上用 Python 3.14 构建。")
    dest = args.out.resolve()
    if dest.is_relative_to(ROOT) or dest.suffix.lower() != ".zip" or dest.exists():
        raise SystemExit("请选择仓库外尚不存在的 zip 文件。")
    dest.parent.mkdir(exist_ok=True, parents=True)
    rev = git("rev-parse", "HEAD").decode().strip()
    with tempfile.TemporaryDirectory(prefix="RadarBuild-") as d:
        root = Path(d).resolve()
        if root.parent != Path(tempfile.gettempdir()).resolve():
            raise ValueError("临时路径异常。")
        src = root / "src"
        origin = root / "source.zip"
        git("archive", "-o", str(origin), rev)
        with zipfile.ZipFile(origin) as z:
            z.extractall(src)
        app = src / "pickpc"
        npm = shutil.which("npm.cmd")
        if not npm:
            raise SystemExit("构建时需要 Node.js 24 和 npm.cmd。")
        run([npm, "ci", "--prefer-offline", "--no-fund", "--no-audit"], app)
        run([npm, "run", "build"], app)
        run(["node", "snapshot.mjs", "--check"], app)
        run([sys.executable, "-B", "-X", "utf8", "scripts/verify_prices.py"], app)
        bundle = root / "装机雷达"
        site = bundle / "pickpc"
        site.mkdir(parents=True)
        for name in ("dist", "data"):
            shutil.copytree(app / name, site / name)
        for name in (
            "server.py",
            "live_prices.py",
            "public_sources.py",
            "store_quotes.py",
            "batch_prices.py",
            "notebook_prices.py",
            "notebook_stores.py",
            "runner.py",
            "childjob.py",
            "sources.py",
            "price_quality.py",
            "planner.py",
            "retail.py",
            "hardware.py",
            "gpu_memory.py",
            "hardware.ps1",
            "schema.sql",
            ".env.example",
        ):
            shutil.copy2(app / name, site / name)
        shutil.copytree(src / "docs", bundle / "docs")
        shutil.copy2(src / "新手体验说明.md", bundle / "先读我.md")
        guide = (src / "快速体验.html").read_text("utf8")
        (bundle / "快速体验.html").write_text(
            guide.replace("pickpc/public/", "pickpc/dist/"), "utf8", newline="\n"
        )
        (bundle / "源码版本.txt").write_text(
            "https://github.com/fwxzql-76/computer-buying-guide/tree/" + rev + "\n",
            "utf8",
        )
        runtime = bundle / "runtime"
        embedded(runtime, args.cache, app / "requirements-win-amd64.lock")
        (bundle / "启动装机雷达.cmd").write_text(
            '@echo off\nsetlocal\nchcp 65001 >nul\ncd /d "%~dp0" || exit /b 1\ntitle 装机雷达\n'
            '"runtime\\python.exe" -B -u -X utf8 "pickpc\\server.py" --port 8456 %*\nif errorlevel 1 pause\n',
            "utf8",
            newline="\r\n",
        )
        run(
            [
                str(runtime / "python.exe"),
                "-B",
                "-c",
                (
                    "import server,requests,rapidocr_onnxruntime,openpyxl,notebook_prices,notebook_stores; "
                    "assert server.ocr_available() and notebook_prices.catalog(); "
                    "assert all(notebook_prices.source_url(row) for row in notebook_prices.catalog().values())"
                ),
            ],
            bundle,
        )
        manifest = {}
        for p in bundle.rglob("*"):
            rel = p.relative_to(bundle)
            if not p.is_file() or EXCLUDED.intersection(rel.parts):
                continue
            if (
                p.is_symlink()
                or p.name == ".env"
                or p.suffix.lower()
                in {".db", ".sqlite", ".local", ".pyc", ".log", ".gguf"}
            ):
                raise ValueError("发现禁止打包的文件 " + p.name)
            if p.name in ("direct_url.json", "INSTALLER"):
                continue
            manifest[rel.as_posix()] = digest(p)
        report = bundle / "文件校验.json"
        report.write_text(json.dumps(manifest, ensure_ascii=False, indent=2), "utf8")
        output = root / "preview.zip"
        with zipfile.ZipFile(
            output, "x", compression=zipfile.ZIP_DEFLATED, compresslevel=6
        ) as z:
            for name in [*sorted(manifest), report.name]:
                z.write(bundle / name, "装机雷达/" + name)
        with zipfile.ZipFile(output) as z:
            if z.testzip() is not None:
                raise ValueError("打包校验失败")
        with output.open("rb") as source, dest.open("xb") as dst:
            shutil.copyfileobj(source, dst)
        print(rev, len(manifest), "files", dest.stat().st_size, "bytes", digest(dest))


if __name__ == "__main__":
    main()
