"""One unattended price check. Respects offline mode and user opt-out."""

import argparse
import sys
from datetime import datetime
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import server


def run(check=False):
    if not server.sync_options():
        print("离线或已禁用自动核价。")
        return 0
    server.initialize()
    now = datetime.now(server.quality.ZONE)
    due = server.next_check(now, server.catalog["date"], server.sync)
    if not server.sync["enabled"] or check or due > now:
        print(
            "批次",
            server.catalog["updated"],
            "下次检查",
            due.isoformat() if server.sync["enabled"] else "已关闭",
        )
        return 0
    server.sync.update(mode="scheduled", started=server.quality.stamp(), state="busy")
    server.update()
    print(server.sync["state"], server.catalog["updated"], server.sync.get("message", ""))
    return int(server.sync["state"] != "ok" or server.catalog["date"] < now.date().isoformat())


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true", help="查看计划，不发请求")
    raise SystemExit(run(parser.parse_args().check))
