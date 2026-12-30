"""Public structured feed. Local-only reference, no store or inventory claims."""

import time

from price_quality import ID, FeedError, assemble, parse_detail, require, stamp

try:
    import requests
except ImportError:
    requests = None

BASE = "https://diannaobaojia.com/api.php?"


class DownloadError(FeedError):
    """Sanitized error suitable for the local progress screen."""


def fetch(*, timeout=15, attempts=3, client=None, report=None, host="diannaobaojia.com", **params):
    if host not in ("diannaobaojia.com", "baojia.xinde8.com", "baojia.yunzhuanmi.com"):
        raise DownloadError("非指定渠道")
    target = BASE if host == "diannaobaojia.com" else "https://" + host + "/api.php?"
    if requests is None:
        raise DownloadError("缺少网络依赖，请安装 requests")
    for attempt in range(1, attempts + 1):
        if report:
            report(attempt=attempt)
        retry = True
        try:
            with (client or requests).get(
                target,
                params=params,
                allow_redirects=False,
                timeout=(min(6, timeout), timeout),
                headers={"User-Agent": "PickPC/1.1 (educational local desktop price viewer)"},
            ) as response:
                response.raise_for_status()
                if getattr(response, "is_redirect", False) is True:
                    raise DownloadError("渠道地址已变更")
                reply = response.json()
            if not isinstance(reply, dict) or not reply.get("ok") or not isinstance(reply.get("data"), dict):
                raise DownloadError("来源没有返回有效数据，请稍后再试")
            return reply["data"]
        except DownloadError:
            raise
        except requests.exceptions.ProxyError:
            message = "代理连接失败，请检查系统代理"
        except requests.exceptions.Timeout:
            message = "连接或读取超时，请检查网络"
        except requests.exceptions.SSLError:
            message, retry = "证书验证失败，请检查系统时间和网络", False
        except requests.exceptions.HTTPError as exc:
            status = exc.response.status_code if exc.response is not None else 0
            message, retry = f"来源返回 HTTP {status}，请稍后再试", status >= 500 or status == 408
        except ValueError:
            message = "响应格式异常，请稍后再试"
        except OSError:
            message = "连接中断，请检查网络"
        if not retry or attempt == attempts:
            raise DownloadError(message)
        time.sleep(1 + attempt)


def catalog(progress=lambda _cat, _n: None, *, capture=None, cache=None, report=lambda **_kw: None):
    """Reuse completed pages for a retry only while the provider batch remains unchanged."""
    from contextlib import nullcontext

    from price_quality import digest

    with requests.Session() if requests else nullcontext() as client:
        report(cat="meta", page=0, attempt=1)
        before = fetch(action="meta", client=client, report=report)
        signature = digest([before["date"], before["updated_at"], before["cats"]])
        if cache is None:
            cache = {}
        if cache.get("signature") != signature or time.monotonic() - cache.get("time", 0) > 3600:
            cache.clear()
            cache.update(signature=signature, time=time.monotonic(), pages={})
        pages = cache["pages"]
        resumed = 0
        count = 0

        def page(cat, n):
            nonlocal count, resumed
            key = f"{cat}-{n}"
            report(cat=cat, page=n, count=count, resumed=resumed, attempt=1)
            if key in pages:
                resumed += 1
            else:
                time.sleep(0.8)
                pages[key] = fetch(action="list", cat=cat, page=n, size=200, client=client, report=report)
            count += len(pages[key]["list"])
            report(count=count, resumed=resumed)
            return pages[key]

        try:
            doc = assemble(before, page, progress)
            report(cat="check", page=0, attempt=1)
            time.sleep(0.8)
            after = fetch(action="meta", client=client, report=report)
            require(
                before["updated_at"] == after["updated_at"]
                and before["cats"] == after["cats"]
                and before["date"] == after["date"],
                "抓取期间来源发生更新，请稍后重试",
            )
        except DownloadError:
            raise
        except Exception:
            cache.clear()
            raise
        observed = stamp()
        if capture is not None:
            capture("meta", before)
            for name, data in pages.items():
                capture(name, data)
            capture("run", dict(captured=observed, provider=doc["updated"]))
        cache.clear()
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
