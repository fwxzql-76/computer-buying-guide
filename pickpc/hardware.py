"""Opt-in local hardware probe. Never log or persist raw system data."""

import json
import os
import re
import subprocess
import sys
import threading
from pathlib import Path

_guard = threading.Lock()
_ROOT = Path(__file__).resolve().parent


def available():
    return os.name == "nt" and os.environ.get("PICKPC_DEPLOYMENT", "local") == "local"


def _name(value):
    if not isinstance(value, str):
        return ""
    v = re.sub(r"\s+", " ", value).strip()
    if v.casefold() in {"unknown", "default string", "to be filled by o.e.m.", "system product name", "none"}:
        return ""
    return v[:128]


def _num(value, upper=1 << 60):
    try:
        n = int(value)
        return n if 0 < n < upper else 0
    except (TypeError, ValueError, OverflowError):
        return 0


def _memory_rows():
    # Drivers can fail or stall. The main server and basic CIM result must survive.
    try:
        result = subprocess.run(
            [sys.executable, "-B", "-X", "utf8", str(_ROOT / "gpu_memory.py")],
            stdin=subprocess.DEVNULL,
            capture_output=True,
            timeout=4,
            check=True,
            creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0),
            env={
                k: v
                for k, v in os.environ.items()
                if k.upper()
                in {
                    "SYSTEMROOT",
                    "WINDIR",
                    "TEMP",
                    "TMP",
                    "SYSTEMDRIVE",
                    "LOCALAPPDATA",
                    "PROGRAMFILES",
                    "PROGRAMDATA",
                    "USERPROFILE",
                    "PATH",
                }
            },
        )
        return json.loads(result.stdout.decode("utf8"))
    except (OSError, ValueError, subprocess.SubprocessError):
        return []


def normalize(groups, adapters=None):
    """Rebuild the response from allowed fields even when a provider adds metadata."""

    def rows(name):
        return [s for s in (groups.get(name) or [])[:16] if isinstance(s, dict)]

    portable = any(
        _num(n) in (8, 9, 10, 11, 12, 14, 30, 31, 32)
        for info in rows("chassis")
        for n in info.get("ChassisTypes") or []
    )
    result = []

    def add(cat, name, specs, **extra):
        if name:
            result.append({"cat": cat, "name": name, "spec": " · ".join(s for s in specs if s), **extra})

    for r in rows("cpu"):
        name = _name(r.get("Name"))
        portable |= bool(re.search(r"\d{3,5}(?:HX|H|HS|HK|U|Y)\b", name, re.I))
        cores = _num(r.get("NumberOfCores"), 4097)
        threads = _num(r.get("NumberOfLogicalProcessors"), 8193)
        add("cpu", name, [f"{cores} 核" if cores else "", f"{threads} 线程" if threads else ""])
    memory = {}
    for adapter, count in adapters or []:
        key = _name(adapter).casefold()
        if key:
            memory.setdefault(key, set()).add(_num(count))
    gpu_names = [_name(v.get("Name")).casefold() for v in rows("gpu")]
    for r in rows("gpu"):
        name = _name(r.get("Name"))
        portable |= "laptop" in name.lower()
        width = _num(r.get("CurrentHorizontalResolution"), 40000)
        height = _num(r.get("CurrentVerticalResolution"), 40000)
        hz = _num(r.get("CurrentRefreshRate"), 2001)
        matches = memory.get(name.casefold(), set())
        size = next(iter(matches)) if len(matches) == 1 and gpu_names.count(name.casefold()) == 1 else 0
        footprint = f"专用显存 {round(size / 2**20):,} MiB" if size else ""
        add(
            "gpu",
            name,
            [footprint, f"{width} × {height}" if width and height else "", f"{hz} Hz" if hz > 1 else ""],
        )
    for r in rows("mb"):
        add("mb", _name(r.get("Product")), [_name(r.get("Manufacturer"))])
    for r in rows("ram"):
        capacity = round(_num(r.get("Capacity")) / (1 << 30), 1)
        speed = _num(r.get("ConfiguredClockSpeed"), 30000)
        kind = {24: "DDR3", 26: "DDR4", 30: "LPDDR4", 34: "DDR5", 35: "LPDDR5"}.get(
            _num(r.get("SMBIOSMemoryType")), ""
        )
        add(
            "ram",
            _name(r.get("PartNumber")) or _name(r.get("Manufacturer")) or "内存条",
            [
                f"{capacity:g} GB" if capacity else "",
                kind,
                f"{speed} MT/s" if speed else "",
                "SO-DIMM" if r.get("FormFactor") == 12 else "",
            ],
            capacity=capacity,
        )
    for r in rows("disk"):
        size = _num(r.get("Size"))
        if r.get("InterfaceType") == "USB":
            continue
        add("disk", _name(r.get("Model")), [f"{round(size / 10**9)} GB" if size else ""])
    system = next(iter(rows("system")), {})
    if not result:
        raise ValueError("系统未返回可读的硬件型号，请粘贴已脱敏的硬件报告。")
    return {
        "source": "Windows CIM",
        "portable": bool(portable),
        "system": _name(system.get("Caption")) or "Windows",
        "items": result,
    }


def detect(request):
    if not available():
        raise ValueError("当前服务无法直接检测这台电脑，可在 Windows 本机版检测，或导入报告。")
    if request != {"consent": True} or request.get("consent") is not True:
        raise ValueError("请确认本次检测，只读取本机型号和规格。")
    if not _guard.acquire(blocking=False):
        raise ValueError("本机检测正在进行，请稍后再试。")
    try:
        exe = Path(os.environ["SystemRoot"]) / "System32/WindowsPowerShell/v1.0/powershell.exe"
        script = (_ROOT / "hardware.ps1").read_text("utf8")
        result = subprocess.run(
            [str(exe), "-NoLogo", "-NoProfile", "-NonInteractive", "-Command", script],
            stdin=subprocess.DEVNULL,
            capture_output=True,
            check=True,
            timeout=16,
            creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0),
            env={
                k: v
                for k, v in os.environ.items()
                if k.upper()
                in {
                    "SYSTEMROOT",
                    "WINDIR",
                    "PATH",
                    "PROGRAMFILES",
                    "PROGRAMDATA",
                    "TEMP",
                    "TMP",
                    "USERPROFILE",
                    "APPDATA",
                    "LOCALAPPDATA",
                    "COMSPEC",
                    "PROCESSOR_ARCHITECTURE",
                    "PROGRAMFILES(X86)",
                }
            },
        )
        raw = json.loads(result.stdout.decode("utf-8-sig"))
        memory = _memory_rows()
    except (OSError, KeyError, subprocess.SubprocessError, ValueError) as e:
        raise ValueError("系统检测超时或不可用。可以重试，或改用硬件报告。") from e
    finally:
        _guard.release()
    return normalize(raw, memory)
