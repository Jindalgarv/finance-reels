"""Debug: create REELS containers and try upload variants. Never publishes."""
import os
import sys
import time

import requests

from instagram import HOST, _token, _uid

mp4 = sys.argv[1]
data = open(mp4, "rb").read()
size = len(data)
print("host", HOST, "size", size)


def container():
    r = requests.post(f"{HOST}/{_uid()}/media", data={
        "media_type": "REELS", "upload_type": "resumable", "caption": "test", "access_token": _token()}, timeout=60)
    print("create:", r.status_code, {k: v for k, v in r.json().items() if k != "uri"}, "uri=", r.json().get("uri"))
    return r.json()


def status(cid):
    for _ in range(12):
        time.sleep(10)
        s = requests.get(f"{HOST}/{cid}", params={"fields": "status_code,status", "access_token": _token()}, timeout=30).json()
        print("  status:", s)
        if s.get("status_code") in ("FINISHED", "ERROR"):
            return s


variants = {
    "octet": {"Content-Type": "application/octet-stream"},
    "plain": {},
}
for name, extra in variants.items():
    c = container()
    if "uri" not in c:
        continue
    h = {"Authorization": f"OAuth {_token()}", "offset": "0", "file_size": str(size), **extra}
    r = requests.post(c["uri"], headers=h, data=data, timeout=600)
    print(f"[{name}] upload:", r.status_code, r.text[:500])
    if r.ok:
        s = status(c["id"])
        print(f"[{name}] final:", s)
        if s and s.get("status_code") == "FINISHED":
            print("WORKS:", name)
            break
