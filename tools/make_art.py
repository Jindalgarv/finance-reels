"""Generate images from prompts in triggers/art (one prompt per line) with Cloudflare Flux.
Writes art/<n>.jpg. Used for one-off branding art."""
import base64
import os
import sys
from pathlib import Path

import requests

acct, tok = os.environ["CF_ACCOUNT_ID"], os.environ["CF_API_TOKEN"]
out = Path(sys.argv[2]); out.mkdir(parents=True, exist_ok=True)
prompts = [l.strip() for l in Path(sys.argv[1]).read_text().splitlines() if l.strip()]
for i, p in enumerate(prompts, 1):
    for attempt in range(3):
        r = requests.post(
            f"https://api.cloudflare.com/client/v4/accounts/{acct}/ai/run/@cf/black-forest-labs/flux-1-schnell",
            headers={"Authorization": f"Bearer {tok}"}, json={"prompt": p, "steps": 8}, timeout=120)
        img = r.ok and r.json().get("result", {}).get("image")
        if img:
            (out / f"{i}.jpg").write_bytes(base64.b64decode(img))
            print("ok", i)
            break
        print("fail", i, r.status_code, r.text[:200])
