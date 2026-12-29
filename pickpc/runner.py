"""Start the optional, CPU-only assistant on demand. Stop with the owning application."""

import os
import secrets
import socket
import subprocess
import threading
import time
from collections import namedtuple
from pathlib import Path

from childjob import ChildJob

Endpoint = namedtuple("Endpoint", "url key model")
Problem = ValueError

MODEL = "Qwen3-4B-Q4_K_M.gguf"
DATA = Path(os.environ.get("PICKPC_HOME", Path(os.environ.get("LOCALAPPDATA", Path.home())) / "PickPC-Radar"))
DEFAULT_DIR = DATA / "models"
if "PICKPC_MODEL_DIR" in os.environ:
    DEFAULT_DIR = Path(os.environ["PICKPC_MODEL_DIR"])
elif (DATA / "model-dir.local").is_file():
    try:
        folder = Path((DATA / "model-dir.local").read_text("utf-8-sig").strip())
        if folder.is_absolute():
            DEFAULT_DIR = folder
    except (OSError, ValueError):
        pass


def cpu_threads():
    count = getattr(os, "process_cpu_count", os.cpu_count)() or 1
    spare = max(1, count - 1)
    return str(min(6, spare)), str(min(8, spare))


class Runner:
    def __init__(self, folder=DEFAULT_DIR):
        self.dir = Path(folder)
        self.exe = self.dir / "llama" / ("llama-server.exe" if os.name == "nt" else "llama-server")
        self.process = None
        self.lock = threading.Lock()
        self.guard = ChildJob()
        self.port = 0
        self.key = ""

    def installed(self):
        return self.exe.is_file() and (self.dir / MODEL).is_file()

    def active(self):
        return self.process is not None and self.process.poll() is None

    def endpoint(self):
        with self.lock:
            if not self.installed():
                raise Problem("未找到离线模型包，仍可使用本机规则。")
            if not self.active():
                with socket.socket() as sock:
                    sock.bind(("127.0.0.1", 0))
                    self.port = sock.getsockname()[1]
                self.key = secrets.token_urlsafe(32)
                generation, batch = cpu_threads()
                args = [
                    str(self.exe),
                    "-m",
                    str(self.dir / MODEL),
                    "-a",
                    "pickpc-local",
                    "--host",
                    "127.0.0.1",
                    "--port",
                    str(self.port),
                    "--api-key",
                    self.key,
                    "-c",
                    "4096",
                    "-t",
                    generation,
                    "-tb",
                    batch,
                    "-np",
                    "1",
                    "--reasoning",
                    "off",
                    "--no-webui",
                    "--no-warmup",
                    "--log-disable",
                ]
                env = {
                    k: v
                    for k, v in os.environ.items()
                    if k.upper()
                    in {
                        "PATH",
                        "TEMP",
                        "TMP",
                        "SYSTEMROOT",
                        "WINDIR",
                        "USERPROFILE",
                        "HOME",
                        "LOCALAPPDATA",
                        "LANG",
                        "LC_ALL",
                        "LD_LIBRARY_PATH",
                        "NUMBER_OF_PROCESSORS",
                    }
                }
                try:
                    self.process = subprocess.Popen(
                        args,
                        stdin=subprocess.DEVNULL,
                        stdout=subprocess.DEVNULL,
                        stderr=subprocess.DEVNULL,
                        cwd=self.dir,
                        env=env,
                        creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0),
                    )
                except OSError:
                    raise Problem("无法载入本机模型，请检查安装文件。") from None
                if os.name == "nt":
                    try:
                        assigned = self.guard.attach(self.process)
                    except (AttributeError, ImportError, OSError, ValueError):
                        assigned = False
                    if not assigned:
                        self._stop()
                        raise Problem("当前系统不允许托管模型进程。已保留本地规则。")
            # Wait until weights are ready, not just until the socket is bound.
            from urllib.request import ProxyHandler, Request, build_opener

            opener = build_opener(ProxyHandler({}))
            url = f"http://127.0.0.1:{self.port}"
            for _ in range(150):
                if not self.active():
                    break
                try:
                    req = Request(url + "/health", headers={"Authorization": "Bearer " + self.key})
                    with opener.open(req, timeout=0.45) as res:
                        if res.status == 200:
                            return Endpoint(url + "/v1/chat/completions", self.key, "pickpc-local")
                except OSError:
                    time.sleep(0.125)
            self._stop()
            raise Problem("本机模型启动超时，本次使用规则结果。")

    def _stop(self):
        if self.active():
            self.process.terminate()
            try:
                self.process.wait(timeout=3)
            except subprocess.TimeoutExpired:
                self.process.kill()
                self.process.wait(timeout=3)
        self.guard.close()
        self.process = None
        self.key = ""

    def close(self):
        with self.lock:
            self._stop()
