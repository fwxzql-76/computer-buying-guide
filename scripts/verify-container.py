"""Exercise a fresh, ephemeral Compose instance on localhost only."""

import json
import os
import re
from urllib.error import HTTPError
from urllib.request import ProxyHandler, Request, build_opener

origin = "http://127.0.0.1:" + os.getenv("RADAR_LOCAL_PORT", "8456")
opener = build_opener(ProxyHandler({}))
page = opener.open(origin + "/", timeout=10).read().decode()
auth = re.search(r'name="desk" content="([^"]+)"', page)
assert auth and auth[1] != "__ACCESS__"
headers = {"X-Desk": auth[1], "Origin": origin, "Content-Type": "application/json"}


def request(path, payload=None):
    data = json.dumps(payload).encode() if payload is not None else None
    with opener.open(
        Request(origin + "/api/" + path, data, headers), timeout=12
    ) as res:
        return json.load(res)


assert request("health")["mode"] == "container"
assert request("radar")["demo"] is True
data = request("data")
assert (
    data["container"]
    and not data["device"]
    and data["ocr"]
    and len(data["items"]) > 1000
)
for path in ("device", "close"):
    try:
        request(path, {"consent": True})
    except HTTPError as exc:
        assert exc.code == 403
        exc.close()
    else:
        raise AssertionError(path)
print("容器首页、数据接口、隔离模拟和本机专用操作保护通过。")
