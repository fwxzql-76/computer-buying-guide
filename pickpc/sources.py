"""Public structured feed. Local-only reference, no store or inventory claims."""

import json
import re
import time

try:
    import requests
except ImportError:
    requests = None
from pathlib import Path

BASE = "https://diannaobaojia.com/api.php?"
CATS = ["cpu", "gpu", "mb", "ram", "ssd", "psu", "cooler", "case", "hdd", "monitor"]


def fetch(*, timeout=14, attempts=3, **params):
    if requests is None:
        raise ValueError("未安装网络依赖，仍可使用本机报价。")
    for i in range(attempts):
        try:
            with requests.get(
                BASE,
                params=params,
                timeout=timeout,
                headers={"User-Agent": "PickPC/1.0 (educational local desktop price viewer)"},
            ) as r:
                r.raise_for_status()
                reply = r.json()
            if not reply.get("ok"):
                raise ValueError("接口异常")
            return reply["data"]
        except (OSError, ValueError):
            if i == attempts - 1:
                raise
            time.sleep(2 + i)


def catalog(progress=print):
    d = fetch(action="meta")
    rows = {}
    for cat in CATS:
        for n in range(1, 12):
            block = fetch(action="list", cat=cat, page=n, size=200)
            if block["date"] != d["date"]:
                raise ValueError("报价跨日，请稍后重试")
            for row in block["list"]:
                if row["cat"] != cat or not re.fullmatch(r"[a-z]+-[a-z0-9]+", row["id"]):
                    raise ValueError("数据格式不匹配")
                rows[row["id"]] = {
                    k: row[k]
                    for k in (
                        "cat",
                        "name",
                        "price",
                        "brand",
                        "spec",
                        "prev",
                        "id",
                        "ask",
                        "note",
                    )
                }
            time.sleep(0.5)
            if not block["has_more"]:
                break
        progress(cat, len(rows))
    if len(rows) < 1000:
        raise ValueError("数据缺失，保留旧快照")
    return dict(date=d["date"], updated=d["updated_at"], items=list(rows.values()))


def history(key):
    if not re.fullmatch("[a-z]+-[a-z0-9]+", key):
        raise ValueError("未知商品")
    try:
        r = fetch(action="item", id=key, timeout=5, attempts=1)
    except (OSError, ValueError) as error:
        raise ValueError("未能连接报价源，已保留本地历史。") from error
    if r["id"] != key:
        raise ValueError("型号不一致")
    dates = {i["d"]: i["p"] for i in r["history"] if i.get("p") and float(i["p"]) > 0}
    if r["price"] > 0 and not r["ask"]:
        dates[r["date"]] = r["price"]
    return sorted(dates.items())


if __name__ == "__main__":
    p = Path("data/quotes.json")
    p.parent.mkdir(exist_ok=True)
    data = catalog()
    p.write_text(json.dumps(data, ensure_ascii=False), "utf8")
    print(len(data["items"]), "条渠道记录已写入", p)
