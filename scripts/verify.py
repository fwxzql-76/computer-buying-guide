"""Run project checks manually or from CI. Does not commit, publish or use a personal database."""

import argparse
import base64
import hashlib
import os
import re
import shutil
import subprocess
import sys
from pathlib import Path
from urllib.parse import unquote

ROOT = Path(__file__).resolve().parents[1]
ENV = (
    ROOT
    / "pickpc"
    / ".venv"
    / ("Scripts/python.exe" if os.name == "nt" else "bin/python")
)
PY = str(ENV) if ENV.is_file() else sys.executable
NPM = shutil.which("npm.cmd" if os.name == "nt" else "npm")
ENV_VARS = {**os.environ, "PYTHONUTF8": "1", "PYTHONDONTWRITEBYTECODE": "1"}


def run(*args):
    print("+", " ".join(args), flush=True)
    subprocess.run(args, check=True, cwd=ROOT, env=ENV_VARS)


def validate_paths(paths):
    issues = []
    links = 0
    # Only reviewed course binaries may bypass UTF-8 decoding. Release assets
    # are published separately and are never needed for a source checkout.
    binaries = {
        name for name in paths
        if name.startswith("course/") and Path(name).suffix in {".pptx", ".docx", ".pdf", ".jpg"}
    }
    manifest = "course/materials.sha256"
    if binaries or manifest in paths:
        expected = [
            hashlib.sha256((ROOT / name).read_bytes()).hexdigest() + "  " + name.removeprefix("course/")
            for name in sorted(binaries) if (ROOT / name).is_file()
        ]
        if manifest not in paths or not (ROOT / manifest).is_file() or (
            (ROOT / manifest).read_text("utf-8").splitlines() != expected
        ):
            issues.append("check course documents and hashes: " + manifest)
    for name in paths:
        p = ROOT / name
        if not p.exists():
            issues.append("missing " + name)
            continue
        if re.search(
            r"(^|/)(\.env($|\.(?!example$))|\.venv/|node_modules/|__pycache__/|.*\.baiduyun\.|.*\.(?:sqlite3?|db|gguf|log|pyc|local)(?:$|-))",
            name,
            re.IGNORECASE,
        ):
            issues.append("private file " + name)
        if name in binaries or p.suffix in {".png", ".webp"}:
            continue
        content = p.read_text("utf-8-sig")
        if re.search(r"(?m)^(?:<<<<<<< |>>>>>>> )", content):
            issues.append("merge marker " + name)
        if re.search(
            r"(?m)^(?:AI_API_KEY|DB_PASSWORD|GITHUB_TOKEN)\s*=\s*[^#\s].+|-----BEGIN [A-Z ]*PRIVATE KEY-----|(?:gh[pousr]_|sk-)[a-zA-Z0-9_-]{32,}",
            content,
        ):
            issues.append("review possible credential " + name)
        if name == "快速体验.html":
            # Local file URLs cannot always trigger downloads. Match embedded samples
            # to the exact same public share files used by the app's browser tests.
            embedded = re.findall(
                r'download="([^"]+)"\s+href="data:application/json;base64,([^"]+)"',
                content,
            )
            samples = {
                Path(k).name: ROOT / k
                for k in paths
                if re.fullmatch(r"docs/examples/0[1-3]-[^/]+\.json", k)
            }
            if len(embedded) != 3 or {n for n, _ in embedded} != set(samples):
                issues.append("图文指南缺少可导入的配置样例")
            for key, encoded in embedded:
                if (
                    key not in samples
                    or base64.b64encode(samples[key].read_bytes()).decode("ascii")
                    != encoded
                ):
                    issues.append("图文指南与样例内容不一致 " + key)
            targets = re.findall(r'(?:href|src)="(?!data:)([^"]+)"', content)
        elif p.suffix == ".md":
            targets = re.findall(r"\]\(([^)]+)\)", content)
        else:
            continue
        for link in targets:
            if link.startswith(("https:", "http:", "mailto:", "#")):
                continue
            target = (p.parent / unquote(link.split("#")[0])).resolve()
            if not target.is_relative_to(ROOT) or not target.exists():
                issues.append(name + " -> " + link)
                continue
            if target.is_file() and target.relative_to(ROOT).as_posix() not in paths:
                issues.append("untracked " + link)
            links += 1
    if issues:
        raise SystemExit("请核对这些文件\n" + "\n".join(issues))
    print(f"核对 {len(paths)} 个文件和 {links} 个文档链接。", flush=True)


def paths():
    if (ROOT / ".git").exists():
        return set(
            subprocess.check_output(["git", "ls-files", "-z"], cwd=ROOT)
            .decode("utf8")
            .rstrip("\0")
            .split("\0")
        )
    # The optional Windows distribution and any extracted runtime are binary.
    # package_submission.py --check validates the original archive separately.
    course = (ROOT / "提交包校验.json").is_file()
    runtime_dir = ROOT / "离线体验"
    return {
        p.relative_to(ROOT).as_posix()
        for p in ROOT.rglob("*")
        if p.is_file()
        and not (course and p.is_relative_to(runtime_dir))
        and not {
            ".venv",
            ".git",
            "node_modules",
            "dist",
            "__pycache__",
            ".ruff_cache",
            ".cache",
        }.intersection(p.parts)
        and p.suffix != ".pyc"
    }


def main():
    p = argparse.ArgumentParser()
    p.add_argument(
        "--browser", action="store_true", help="另外运行 Chrome 或 Chromium 端到端测试"
    )
    p.add_argument(
        "--files-only", action="store_true", help="只检查提交文件、链接和统计"
    )
    p.add_argument(
        "--accessibility",
        action="store_true",
        help="在两个视口检查页面与弹窗的读屏名称、对比度和宽度",
    )
    p.add_argument("--standalone", action="store_true", help="另外构建独立模拟站")
    opts = p.parse_args()
    validate_paths(paths())
    run("node", "pickpc/snapshot.mjs", "--check")
    run(PY, "-B", "-X", "utf8", "pickpc/scripts/verify_prices.py")
    run(PY, "-B", "-X", "utf8", "pickpc/scripts/verify_notebooks.py")
    if opts.files_only:
        return
    if not NPM:
        raise SystemExit("需要 Node.js 24 和 npm")
    run("node", "pickpc/scripts/check-views.mjs")
    run(NPM, "--prefix", "backend", "test")
    run(NPM, "--prefix", "pickpc", "test")
    run(NPM, "--prefix", "pickpc", "run", "build")
    run(PY, "-B", "-X", "utf8", "pickpc/test/service.py")
    run(PY, "-B", "-X", "utf8", "pickpc/test/capture.py")
    run(PY, "-B", "-X", "utf8", "scripts/test_submission.py")
    if opts.standalone:
        run(NPM, "--prefix", "frontend", "run", "build")
    if opts.browser:
        run(PY, "-B", "-X", "utf8", "pickpc/test/browser.py")
    if opts.accessibility:
        run(PY, "-B", "-X", "utf8", "pickpc/test/browser.py", "--accessibility")
    print("所选检查全部通过。")


if __name__ == "__main__":
    main()
