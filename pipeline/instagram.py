"""Instagram API helpers: publish a Reel, read insights.

Uses graph.facebook.com with a never-expiring system-user token (Meta's "Unified login"
setup for new apps). Set IG_GRAPH_HOST=https://graph.instagram.com for an Instagram-login token.

Env: IG_ACCESS_TOKEN (system-user token), IG_USER_ID (Instagram business account ID, 1784...)
Docs: https://developers.facebook.com/docs/instagram-platform/content-publishing/
"""
import os
import time
from pathlib import Path

import requests

from common import load_config

CFG = load_config()
HOST = os.environ.get("IG_GRAPH_HOST") or CFG["graph_host"]


def _token() -> str:
    return os.environ["IG_ACCESS_TOKEN"]


def _uid() -> str:
    return os.environ["IG_USER_ID"]


def _check(r: requests.Response) -> dict:
    try:
        data = r.json()
    except ValueError:
        r.raise_for_status()
        raise
    if not r.ok or "error" in data:
        raise RuntimeError(f"Instagram API error {r.status_code}: {data}")
    return data


def publish_reel(mp4: Path, caption: str, share_to_feed: bool = True, video_url: str | None = None) -> dict:
    """Publish a Reel. With video_url, Meta fetches the file from that public link (reliable for
    1-minute videos); otherwise the bytes are sent with a resumable upload (fails for long videos
    on the Facebook-login path). Returns {'media_id', 'permalink', 'timestamp'}."""
    base = {
        "media_type": "REELS",
        "caption": caption,
        "share_to_feed": "true" if share_to_feed else "false",
        "access_token": _token(),
    }
    if video_url:
        c = _check(requests.post(f"{HOST}/{_uid()}/media", data={**base, "video_url": video_url}, timeout=60))
        container_id = c["id"]
    else:
        c = _check(requests.post(f"{HOST}/{_uid()}/media", data={**base, "upload_type": "resumable"}, timeout=60))
        container_id, upload_uri = c["id"], c["uri"]
        size = mp4.stat().st_size
        with open(mp4, "rb") as f:
            r = requests.post(
                upload_uri,
                headers={"Authorization": f"OAuth {_token()}", "offset": "0", "file_size": str(size)},
                data=f,
                timeout=600,
            )
        _check(r)

    # 3. wait for processing (docs: poll about once a minute, at most 5 minutes)
    status = None
    for _ in range(20):
        time.sleep(20)
        s = _check(requests.get(
            f"{HOST}/{container_id}",
            params={"fields": "status_code,status", "access_token": _token()},
            timeout=30,
        ))
        status = s.get("status_code")
        if status == "FINISHED":
            break
        if status in {"ERROR", "EXPIRED"}:
            raise RuntimeError(f"container {container_id} failed: {s}")
    if status != "FINISHED":
        raise RuntimeError(f"container {container_id} not ready after waiting: {status}")

    # 4. publish
    pub = _check(requests.post(
        f"{HOST}/{_uid()}/media_publish",
        data={"creation_id": container_id, "access_token": _token()},
        timeout=60,
    ))
    media_id = pub["id"]
    info = _check(requests.get(
        f"{HOST}/{media_id}",
        params={"fields": "permalink,timestamp", "access_token": _token()},
        timeout=30,
    ))
    return {"media_id": media_id, "permalink": info.get("permalink"), "timestamp": info.get("timestamp")}


REEL_METRICS = [
    "views", "reach", "likes", "comments", "shares", "saved", "total_interactions",
    "ig_reels_avg_watch_time", "ig_reels_video_view_total_time", "reels_skip_rate",
]


def media_insights(media_id: str) -> dict:
    """Return {metric: value}. Falls back to one metric at a time if a batch call errors."""
    def fetch(metrics):
        r = requests.get(
            f"{HOST}/{media_id}/insights",
            params={"metric": ",".join(metrics), "access_token": _token()},
            timeout=30,
        )
        data = _check(r)
        return {m["name"]: (m.get("values") or [{}])[0].get("value") for m in data.get("data", [])}

    try:
        return fetch(REEL_METRICS)
    except RuntimeError:
        out = {}
        for m in REEL_METRICS:
            try:
                out.update(fetch([m]))
            except RuntimeError:
                pass
        return out


def account_followers() -> int | None:
    try:
        d = _check(requests.get(
            f"{HOST}/{_uid()}",
            params={"fields": "followers_count,media_count,username", "access_token": _token()},
            timeout=30,
        ))
        return d.get("followers_count")
    except RuntimeError:
        return None


def refresh_token() -> tuple[str, int]:
    """Refresh a long-lived token (must be at least 24 hours old). Returns (token, expires_in)."""
    d = _check(requests.get(
        f"{HOST}/refresh_access_token",
        params={"grant_type": "ig_refresh_token", "access_token": _token()},
        timeout=30,
    ))
    return d["access_token"], d.get("expires_in", 0)
