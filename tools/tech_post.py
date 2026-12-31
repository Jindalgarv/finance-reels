"""Post one finished tech reel to @techin60sec.in, once.
Usage: python tools/tech_post.py <reel id>   (reads content/tech/post/<id>.mp4 and .txt)
Env: IG_ACCESS_TOKEN, IG_USER_ID, GITHUB_TOKEN, GITHUB_REPOSITORY, MEDIA_BRANCH"""
import json
import sys
from pathlib import Path

import requests

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "pipeline"))
import instagram as ig  # noqa: E402
from run_slot import host_publicly  # noqa: E402

rid = sys.argv[1]
mp4, caption = ROOT / f"content/tech/post/{rid}.mp4", (ROOT / f"content/tech/post/{rid}.txt").read_text().strip()
log = ROOT / "analytics/tech-posts.json"
posts = json.loads(log.read_text()) if log.exists() else []
if any(p["id"] == rid for p in posts):
    sys.exit(f"{rid} is already posted")


def get(path, **params):
    return ig._check(requests.get(f"{ig.HOST}/{path}", params={**params, "access_token": ig._token()}, timeout=30))


name = get(ig._uid(), fields="username")["username"]
if name != "techin60sec.in":
    sys.exit(f"wrong account: {name}")
# a run that failed after publishing must not post the same reel twice
first = caption.splitlines()[0]
for m in get(f"{ig._uid()}/media", fields="caption,permalink", limit=10).get("data", []):
    if (m.get("caption") or "").startswith(first):
        sys.exit(f"already on the account: {m['permalink']}")
url = host_publicly(mp4)
info = ig.publish_reel(mp4, caption, video_url=url)
posts.append({"id": rid, **info})
log.write_text(json.dumps(posts, indent=1))
print("posted", info["permalink"])
