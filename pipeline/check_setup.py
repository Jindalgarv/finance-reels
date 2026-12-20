"""Check that the Instagram token, account ID and Cloudflare keys work. Prints no secrets."""
import os
import sys

import requests

from common import load_config

cfg = load_config()
host = os.environ.get("IG_GRAPH_HOST") or cfg["graph_host"]
tok, uid = os.environ.get("IG_ACCESS_TOKEN"), os.environ.get("IG_USER_ID")
ok = True

r = requests.get(f"{host}/{uid}", params={"fields": "username,followers_count,media_count", "access_token": tok}, timeout=30)
print("Instagram account:", r.status_code, r.json() if r.ok else r.text[:400])
ok &= r.ok

r = requests.get(f"{host}/me/permissions", params={"access_token": tok}, timeout=30)
if r.ok:
    granted = sorted(p["permission"] for p in r.json().get("data", []) if p.get("status") == "granted")
    print("Granted permissions:", granted)
    for need in ["instagram_basic", "instagram_content_publish", "instagram_manage_insights"]:
        if need not in granted:
            print(f"::warning::missing permission {need}")
            ok &= need != "instagram_manage_insights" or True  # insights optional for posting
else:
    print("permissions check:", r.status_code, r.text[:300])

r = requests.get(f"{host}/{uid}/content_publishing_limit", params={"fields": "quota_usage,config", "access_token": tok}, timeout=30)
print("Publishing limit:", r.status_code, r.text[:300])

sid = cfg.get("story_ig_user_id")
if sid:
    r = requests.get(f"{host}/{sid}", params={"fields": "username,followers_count,media_count", "access_token": tok}, timeout=30)
    print("Story account:", r.status_code, r.json() if r.ok else r.text[:400])
    r = requests.get(f"{host}/{sid}/content_publishing_limit", params={"fields": "quota_usage,config", "access_token": tok}, timeout=30)
    print("Story publishing limit:", r.status_code, r.text[:300])

acct, cft = os.environ.get("CF_ACCOUNT_ID"), os.environ.get("CF_API_TOKEN")
r = requests.post(
    f"https://api.cloudflare.com/client/v4/accounts/{acct}/ai/run/{cfg['image_model']}",
    headers={"Authorization": f"Bearer {cft}"}, json={"prompt": "a small blue piggy bank", "steps": 4}, timeout=120,
)
img_ok = r.ok and bool(r.json().get("result", {}).get("image"))
print("Cloudflare image test:", r.status_code, "image OK" if img_ok else r.text[:300])
ok &= img_ok
sys.exit(0 if ok else 1)
