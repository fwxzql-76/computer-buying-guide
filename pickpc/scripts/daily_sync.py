"""One unattended price check. Respects offline mode and user opt-out."""

import argparse
import json
import sys
from datetime import datetime
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import server


def run(check=False, scheduled=False):
    if not server.sync_options():
        print("离线或已禁用自动核价。")
        return 0
    server.initialize()
    now = datetime.now(server.quality.ZONE)
    due = server.next_check(now, server.catalog["date"], server.sync)
    if check:
        print(
            "批次",
            server.catalog["updated"],
            "下次检查",
            due.isoformat() if server.sync["enabled"] else "已关闭",
        )
        return 0

    def finish(message, code=0):
        if scheduled:
            status = {"time": server.quality.stamp(), "message": message, "batch": server.catalog["updated"]}
            with server.db() as conn:
                conn.execute(
                    "insert or replace into price_state values ('scheduler',?)", (json.dumps(status),)
                )
        print(message, server.catalog["updated"])
        return code

    if not server.sync["enabled"]:
        return finish("自动核价已关闭")
    if due > now:
        return finish("已有当天报价" if server.catalog["date"] >= now.date().isoformat() else "未到核价时间")
    server.sync.update(mode="scheduled", started=server.quality.stamp(), state="busy")
    server.update()
    if server.sync["state"] != "ok":
        return finish("来源未通过核验，保留旧数据", 1)
    if server.catalog["date"] < now.date().isoformat():
        return finish("今日目录尚未发布", 1)
    return finish("已写入当日有价型号 " + str(server.sync["count"]) + " 款")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true", help="查看计划，不发请求")
    parser.add_argument("--scheduled", action="store_true", help="供本机计划任务使用，记录最近执行结果")
    args = parser.parse_args()
    raise SystemExit(run(args.check, args.scheduled))
