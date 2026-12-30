"""Shared launcher for Windows, Linux and macOS. No global installation or cloud account required."""

import argparse
import os
import shutil
import subprocess
import sys
from pathlib import Path

HOME = Path(__file__).resolve().parent / "pickpc"
WINDOWS = os.name == "nt"
ENV = HOME / ".venv" / ("Scripts/python.exe" if WINDOWS else "bin/python")


def run(args, check=True):
    return subprocess.run(args, cwd=HOME, check=check).returncode


def build(offline=False):
    node = shutil.which("node")
    if offline or not node:
        if not all(
            (HOME / "dist" / file).is_file()
            for file in ("index.html", "radar-demo.json")
        ):
            raise SystemExit(
                "本机没有构建好的网页。请安装 Node.js 24，再连网运行启动脚本。"
            )
        print("使用本机已构建的网页，未联网安装前端依赖。")
        return
    major = subprocess.check_output(
        [node, "-p", "process.versions.node.split('.')[0]"], text=True
    ).strip()
    if int(major) < 24:
        raise SystemExit("请用 Node.js 24 或更高版本构建，已有离线包可用 --offline。")
    status = run([node, "need-build.mjs"], check=False)
    if status not in (0, 1, 2):
        raise SystemExit("前端构建检查失败，请查看上面的具体错误。")
    if status:
        npm = shutil.which("npm.cmd" if WINDOWS else "npm")
        if not npm:
            raise SystemExit("未找到 npm，请核对 Node.js 安装。")
        if status == 2:
            run([npm, "ci", "--prefer-offline", "--no-audit", "--no-fund"])
        run([npm, "run", "build"])


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument(
        "--offline", action="store_true", help="跳过安装和构建，使用已构建文件"
    )
    parser.add_argument("--no-browser", action="store_true")
    parser.add_argument("--port", type=int, default=8456)
    parser.add_argument(
        "--check", action="store_true", help="检查环境和构建，不启动服务"
    )
    args = parser.parse_args()
    if not 0 <= args.port <= 65535:
        parser.error("端口应在 0 到 65535 之间")
    if sys.version_info < (3, 12) and not ENV.is_file():
        raise SystemExit("请安装 Python 3.12 或更高版本，建议 Python 3.14。")
    if args.offline:
        os.environ["PICKPC_OFFLINE"] = "1"
    build(args.offline)
    if not ENV.is_file() and not args.offline:
        print("正在本项目内安装识图、Excel 和网络依赖，首次运行需要联网。", flush=True)
        try:
            run([sys.executable, "-m", "venv", ".venv"])
            run(
                [
                    str(ENV),
                    "-m",
                    "pip",
                    "install",
                    "--disable-pip-version-check",
                    "--retries",
                    "1",
                    "--timeout",
                    "12",
                    "-r",
                    "requirements.txt",
                ]
            )
        except (subprocess.CalledProcessError, OSError):
            print(
                "识图依赖尚未就绪，先使用本机快照和文字体检。可稍后运行 pickpc 内的安装识图依赖脚本。"
            )
    python = str(ENV) if ENV.is_file() else sys.executable
    if args.check:
        run(
            [
                python,
                "-B",
                "-c",
                "import server;print('网页和服务模块可载入。OCR',server.ocr_available())",
            ]
        )
        return
    command = [python, "-B", "-X", "utf8", "-u", "server.py", "--port", str(args.port)]
    if args.no_browser:
        command.append("--no-browser")
    os.chdir(HOME)
    if WINDOWS:
        raise SystemExit(run(command, check=False))
    os.execv(python, command)


if __name__ == "__main__":
    try:
        main()
    except KeyboardInterrupt:
        pass
    except subprocess.CalledProcessError as e:
        raise SystemExit(
            "启动步骤未完成，请检查网络、Python、Node.js 和上方报错。"
        ) from e
