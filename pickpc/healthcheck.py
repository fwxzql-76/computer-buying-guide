"""Tiny Docker probe. No proxy, DNS, OCR or application imports on the check path."""

import json
import os
import socket


def probe(port=8456, public=None):
    # The process listens on 8456 in the container. Its Host allowlist uses the published port.
    advertised = int(public if public is not None else os.getenv("PICKPC_SITE_PORT", str(port)))
    if not 1 <= advertised <= 65535:
        raise ValueError("Invalid public port")
    request = (
        f"GET /api/health HTTP/1.0\r\nHost: 127.0.0.1:{advertised}\r\nConnection: close\r\n\r\n"
    ).encode("ascii")
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as client:
        client.settimeout(3)
        client.connect(("127.0.0.1", port))
        client.sendall(request)
        # HTTP/1.0 closes after the reply. Reject incomplete, oversized or unrelated pages.
        with client.makefile("rb") as stream:
            raw = stream.read(8193)
    head, sep, body = raw.partition(b"\r\n\r\n")
    if not sep or len(raw) > 8192 or head.split(b"\r\n", 1)[0].split()[1:2] != [b"200"]:
        return False
    data = json.loads(body)
    return isinstance(data, dict) and data.get("mode") == "container" and data.get("status") == "ok"


if __name__ == "__main__":
    try:
        ready = probe()
    except (ValueError, OSError):
        ready = False
    raise SystemExit(0 if ready else 1)
