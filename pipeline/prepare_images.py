"""Pre-generate images for every queued and backup script into IMAGE_CACHE.

Runs just after the Cloudflare free quota resets (00:00 UTC) so posting never depends on
quota left over later in the day. Removes cached images no script uses any more.
"""
import os
import sys
from pathlib import Path

from common import BACKUP, QUEUE, load_config, read_json
from produce import image_cloudflare, image_key

cfg = load_config()
cache = Path(os.environ["IMAGE_CACHE"])
cache.mkdir(parents=True, exist_ok=True)
wanted, made, failed = set(), 0, 0
for f in sorted(QUEUE.glob("*.json")) + sorted(BACKUP.glob("*.json")):
    for s in read_json(f)["scenes"]:
        v = s["visual"]
        if v["type"] != "image":
            continue
        k = image_key(v["prompt"], cfg)
        wanted.add(k)
        if (cache / k).exists():
            continue
        try:
            image_cloudflare(v["prompt"], cache / ("tmp-" + k), cfg)
            (cache / ("tmp-" + k)).rename(cache / k)
            made += 1
        except Exception as e:
            failed += 1
            print(f"{f.name}: {e}", flush=True)
for p in cache.glob("*.jpg"):
    if p.name not in wanted:
        p.unlink()
print(f"images: {len(wanted)} needed, {made} new, {failed} failed")
sys.exit(0)
