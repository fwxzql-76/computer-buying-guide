"""Public structured feed. Local-only reference, no store or inventory claims."""

import time

from price_quality import ID, FeedError, assemble, parse_detail, require, stamp

try:
    import requests
except ImportError:
    requests = None

BASE = "https://diannaobaojia.com/api.php?"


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


def catalog(progress=lambda _cat, _n: None, *, capture=None):
    before = fetch(action="meta")
    pages = {}

    def page(cat, n):
        time.sleep(0.8)
        data = fetch(action="list", cat=cat, page=n, size=200)
        if capture is not None:
            pages[f"{cat}-{n}"] = data
        return data

    doc = assemble(before, page, progress)
    time.sleep(0.8)
    after = fetch(action="meta")
    require(
        before["updated_at"] == after["updated_at"]
        and before["cats"] == after["cats"]
        and before["date"] == after["date"],
        "抓取期间来源发生更新，请稍后重试",
    )
    observed = stamp()
    if capture is not None:
        capture("meta", before)
        for name, data in pages.items():
            capture(name, data)
        capture("run", dict(captured=observed, provider=doc["updated"]))
    return dict(**doc, checkedAt=observed)


def history(expected, day):
    key = expected["id"]
    if not ID.fullmatch(key):
        raise ValueError("未知商品")
    try:
        r = fetch(action="item", id=key, timeout=7, attempts=2)
        return parse_detail(r, expected, day)
    except FeedError as error:
        raise ValueError(str(error) + "，已保留本地历史。") from error
    except (OSError, ValueError, KeyError, TypeError) as error:
        raise ValueError("未能核实该型号的历史，已保留本地记录。") from error


if __name__ == "__main__":
    # Refresh from the repository script only. An incomplete acquisition must never replace a fixture.
    print("只读核对。请使用 python scripts/verify_prices.py --live 获取差异清单。")
    data = catalog(print)
    print(len(data["items"]), "条渠道记录，未写入")
