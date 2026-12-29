"""Assemble an offline course preview or a named archive from one public Git revision."""

import argparse
import hashlib
import io
import json
import re
import shutil
import subprocess
import tempfile
import zipfile
from pathlib import Path, PurePosixPath
from urllib.parse import urlsplit

ROOT = Path(__file__).resolve().parents[1]
REPO = "https://github.com/fwxzql-76/computer-buying-guide/tree/"
TITLE = "装机雷达"
PREFIX = TITLE + "/"
CHECK = "提交包校验.json"
PORTABLE = "离线体验/装机雷达-Windows-x64.zip"
VIDEO = "演示视频链接.txt"
GUIDE = "00_先看这里.txt"
REQUIRED = (
    "README.md",
    "新手体验说明.md",
    "快速体验.html",
    "启动装机雷达.cmd",
    "start.py",
    "compose.yaml",
    "docs/real-prices.sql",
    "pickpc/schema.sql",
    "pickpc/src/App.vue",
    "backend/src/build.mjs",
    "frontend/src/chartMath.ts",
    "pickpc/test/browser.py",
    "pickpc/data/quotes.json",
    "pickpc/data/history.json",
    "pickpc/data/rules.json",
    "pickpc/data/crosscheck.json",
    "pickpc/data/receipt.json",
    "pickpc/server.py",
    "docs/USER_GUIDE.md",
    "docs/TEST_REPORT.md",
    "docs/REQUIREMENTS.md",
    "docs/TEAM_CONTRIBUTION.md",
    "docs/DESIGN.md",
    "docs/DEPLOY.md",
    "docs/PRICE_CHECK.md",
    "docs/THIRD_PARTY_LICENSES.md",
    "scripts/verify.py",
    "scripts/package_windows.py",
    "scripts/package_submission.py",
)


def git(*args):
    return subprocess.check_output(["git", *args], cwd=ROOT)


def ensure(ok, msg):
    if not ok:
        raise ValueError(msg)


def clean_path(name):
    path = PurePosixPath(name)
    ensure(
        name
        and not path.is_absolute()
        and str(path) == name
        and not set(path.parts) & {".", ".."},
        "压缩包包含异常路径",
    )
    ensure(
        not re.search(
            r"[\\:\x00-\x1f]|(^|/)(?:\.git|node_modules|\.venv|__pycache__|\.env(?!\.example$)(?:\..*)?|\.idea|\.vscode)(?:/|$)|\.baiduyun\.|\.(?:log|gguf|db|sqlite3?|sqlite-wal|local|pyc|pem|key|pfx)$",
            name,
            re.IGNORECASE,
        ),
        "压缩包包含本机或敏感文件 " + name,
    )


def clean_name(s):
    ensure(
        bool(
            s
            and s == s.strip()
            and re.fullmatch(r"[\w\u4e00-\u9fff·（）() -]{1,40}", s)
            and "_" not in s
        ),
        "组号或组名为空、过长或含分隔符",
    )
    ensure(
        s not in ("组号", "组名", "待定", "组号待定", "组名待定"),
        "正式打包请使用真实组号和组名",
    )
    return s


def archive_name(preview, group, team):
    if preview:
        ensure(not group and not team, "预览版无需提供组别")
        return "装机雷达_课程预览包.zip"
    return f"{clean_name(group)}_{clean_name(team)}_{TITLE}.zip"


def safe_link(link):
    u = urlsplit(link)
    ensure(
        u.scheme == "https"
        and u.hostname
        and not u.username
        and not u.password
        and len(link) < 2048
        and not re.search(
            r"[\x00-\x20]|(?:access_token|api_key|password|signature)=",
            link,
            re.IGNORECASE,
        ),
        "视频需要可分享的 HTTPS 链接，不能带登录凭据。",
    )
    return link


# Exact public CA bundle in the hash-locked certifi 2026.11.20 wheel.
# Update only when independently checking the pinned wheel. Never whitelist *.pem.
CERT_PATH = PREFIX + "runtime/Lib/site-packages/certifi/cacert.pem"
CERT_SHA = "bb92c6ac31c92f4f553bffd6bf093db02c858c23e111b0b4df9bafa3fdbe00d1"


def index_files(archive, limit, *, portable=False):
    files = {}
    seen = set()
    total = 0
    ensure(len(archive.infolist()) <= 8000, "压缩包文件数量异常")
    for item in archive.infolist():
        name = item.filename.rstrip("/")
        if portable and name == CERT_PATH:
            ensure(
                item.file_size == 223646 and archive_hash(archive, item) == CERT_SHA,
                "公开根证书包内容与锁定版本不符",
            )
        else:
            clean_path(name)
        ensure((item.external_attr >> 16) & 0o170000 != 0o120000, "不打包符号链接")
        if item.is_dir():
            continue
        total += item.file_size
        ensure(
            name.casefold() not in seen and total <= limit, "压缩包含重复文件或体积异常"
        )
        seen.add(name.casefold())
        files[name] = item
    return files


def archive_hash(z, info):
    with z.open(info) as f:
        return hashlib.file_digest(f, "sha256").hexdigest()


def validate_installer(z, rev):
    files = index_files(z, 800_000_000, portable=True)
    prefix = PREFIX
    version = prefix + "源码版本.txt"
    filename = prefix + "文件校验.json"
    ensure(
        {
            version,
            filename,
            prefix + "启动装机雷达.cmd",
            prefix + "runtime/python.exe",
            prefix + "pickpc/dist/index.html",
        }
        <= files.keys(),
        "运行包不完整。请用 package_windows.py 重新构建",
    )
    ensure(
        z.read(version).decode("utf8").strip() == REPO + rev, "体验包和源码不是同一提交"
    )
    manifest = json.loads(z.read(filename))
    ensure(
        set(files) == {filename} | {prefix + k for k in manifest},
        "运行包含未登记或遗漏的文件",
    )
    for k, h in manifest.items():
        ensure(archive_hash(z, prefix + k) == h, "运行包文件校验不符 " + k)
    return manifest


def guide(rev, preview, has_installer, has_video):
    lines = [
        "装机雷达 · 课程预览" if preview else "装机雷达 · 课程资料",
        "版本 " + rev,
        REPO + rev,
        "",
    ]
    if preview:
        lines.extend(
            ["这是供功能验收的预览包。组号和组名待定，请勿直接作为最终作业提交。", ""]
        )
    if has_installer:
        lines.extend(
            [
                "一、Windows 体验",
                "想先看图文步骤，请双击同目录的「快速体验.html」。里面有三份清单可以下载。",
                "打开「离线体验」，将里面的 zip 解压到普通文件夹，双击解压后的「启动装机雷达.cmd」。",
                "浏览器会打开本机页面。关闭时请在「设置和数据」里停止本机服务。",
                "源代码目录里的同名脚本面向开发环境，需要事先装好依赖。",
                "",
            ]
        )
    if has_video:
        lines.append("演示视频见「演示视频链接.txt」。")
    lines.extend(
        [
            "源代码、部署与验收",
            "项目根目录保留 Git 归档结构。先读 README.md 和「新手体验说明.md」。",
            "pickpc/src 是融合版界面，pickpc/server.py 提供本机服务。frontend 和 backend 为保留的模拟站与共享模块。",
            "pickpc/schema.sql 是本机版实际建表脚本。docs/real-prices.sql 是数据扩展设计，请勿直接导入本机版。",
            "docs 中有需求、设计、测试、用户手册、部署、分工核对和价格证据。命令行检查入口为 scripts/verify.py。",
            "公开行情保留日期与来源。个人清单、密钥、检测报告和本机数据库未打包。",
            "",
            "提交包校验.json 记录了每个文件的 SHA-256。可在源码目录运行 python scripts/package_submission.py --check 外层压缩包路径。",
        ]
    )
    return ("\r\n".join(lines) + "\r\n").encode("utf-8-sig")


def verify(path):
    with zipfile.ZipFile(path) as z:
        files = index_files(z, 600_000_000)
        filename = PREFIX + CHECK
        ensure(filename in files, "没有课程包校验记录")
        record = json.loads(z.read(filename))
        rev = record["revision"]
        ensure(re.fullmatch("[0-9a-f]{40}", rev), "缺少版本标识")
        ensure(all(PREFIX + name in files for name in REQUIRED), "源码或文档不完整")
        ensure(
            PREFIX + PORTABLE in files or PREFIX + VIDEO in files,
            "缺少安装包或演示视频链接",
        )
        ensure(
            set(files) == {filename} | {PREFIX + k for k in record["files"]},
            "课程包文件名单不一致",
        )
        for k, h in record["files"].items():
            ensure(archive_hash(z, PREFIX + k) == h, "文件校验不符 " + k)
        if PREFIX + VIDEO in files:
            safe_link(z.read(PREFIX + VIDEO).decode("utf-8-sig").strip())
        if PREFIX + PORTABLE in files:
            with zipfile.ZipFile(io.BytesIO(z.read(PREFIX + PORTABLE))) as app:
                inner = validate_installer(app, rev)
                for key, h in record["files"].items():
                    if key.startswith("pickpc/data/") or key in (
                        "pickpc/server.py",
                        "pickpc/schema.sql",
                        "pickpc/price_quality.py",
                    ):
                        ensure(inner.get(key) == h, "安装包与课程包数据不匹配 " + key)
        print("核对通过", rev, len(files), "个文件，含完整源码与数据库脚本。")
        return record


def create(directory, preview, group, team, installer, video):
    dest = directory.resolve() / archive_name(preview, group, team)
    ensure(
        not dest.is_relative_to(ROOT) and not dest.exists(),
        "请使用仓库外的新目录。已有文件不会覆盖。",
    )
    ensure(installer or video, "请提供已构建的本机运行包，或演示视频链接。")
    if video:
        safe_link(video)
    ensure(
        not git("status", "--porcelain", "--untracked-files=normal").strip(),
        "请先核对工作区并提交本次修改，再从干净的 HEAD 打包。",
    )
    rev = git("rev-parse", "HEAD").decode().strip()
    with tempfile.TemporaryDirectory(prefix="RadarCourse-") as tmp:
        tmp = Path(tmp)
        src = tmp / "source.zip"
        git("archive", "--format=zip", "--output", str(src), rev)
        out = tmp / "course.zip"
        manifest = {}
        if installer:
            with zipfile.ZipFile(installer) as app:
                validate_installer(app, rev)
        with (
            zipfile.ZipFile(src) as z,
            zipfile.ZipFile(
                out, "x", compression=zipfile.ZIP_DEFLATED, compresslevel=6
            ) as output,
        ):
            source = index_files(z, 250_000_000)
            ensure(set(REQUIRED) <= source.keys(), "Git 归档缺少提交材料")
            ensure(
                not set(source).intersection([GUIDE, VIDEO, PORTABLE, CHECK]),
                "归档路径与提交材料重名",
            )

            def add(name, content, mode=zipfile.ZIP_DEFLATED):
                clean_path(name)
                manifest[name] = hashlib.sha256(content).hexdigest()
                output.writestr(PREFIX + name, content, compress_type=mode)

            for name in sorted(source):
                content = z.read(name)
                ensure(
                    not name.endswith((".zip", ".dll", ".exe")),
                    "源代码中含嵌套压缩包或运行文件",
                )
                add(name, content)
            add(GUIDE, guide(rev, preview, bool(installer), bool(video)))
            if installer:
                add(PORTABLE, installer.read_bytes(), zipfile.ZIP_STORED)
            if video:
                add(VIDEO, (video + "\n").encode("utf-8-sig"))
            report = {
                "revision": rev,
                "preview": preview,
                "sourceFiles": len(source),
                "files": manifest,
            }
            output.writestr(
                PREFIX + CHECK,
                json.dumps(report, ensure_ascii=False, indent=2).encode("utf8"),
            )
        verify(out)
        ensure(
            git("rev-parse", "HEAD").decode().strip() == rev,
            "打包期间 HEAD 已变动，请重试。",
        )
        dest.parent.mkdir(parents=True, exist_ok=True)
        with out.open("rb") as f, dest.open("xb") as target:
            shutil.copyfileobj(f, target)
        print(dest.name, dest.stat().st_size, "bytes")
        with dest.open("rb") as f:
            print("SHA256", hashlib.file_digest(f, "sha256").hexdigest())
    return dest


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--out", type=Path, help="目标目录，请使用仓库外路径")
    parser.add_argument("--preview", action="store_true", help="不虚填组名的验收包")
    parser.add_argument("--group", help="真实组号")
    parser.add_argument("--team", help="真实组名")
    parser.add_argument(
        "--installer", type=Path, help="同一提交构建的 Windows 离线体验包"
    )
    parser.add_argument("--video-url", help="可供评阅的演示链接")
    parser.add_argument("--check", type=Path, help="只核验已生成的预览或课程 zip")
    args = parser.parse_args()
    if args.check:
        verify(args.check)
    elif args.out:
        create(
            args.out,
            args.preview,
            args.group,
            args.team,
            args.installer,
            args.video_url,
        )
    else:
        parser.error("需要指定 --out 或 --check")


if __name__ == "__main__":
    main()
