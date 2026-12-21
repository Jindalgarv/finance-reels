"""One posting slot: take the next script, render it, run the quality gate, post it.

Order of preference: content/queue (oldest first), then content/backup.
A script that fails the gate is moved to content/held with the reason, and the
next one is tried (up to 3 attempts per slot).

Usage: python pipeline/run_slot.py [--dry-run] [--mock] [--script path]
  --dry-run  render and gate but do not post or move files
"""
import argparse
import datetime as dt
import os
import shutil
import subprocess
import time
import sys
import traceback
from pathlib import Path

import requests

from common import ANALYTICS, BACKUP, HELD, OUT, POSTED, QUEUE, load_config, media_duration, read_json, write_json
from produce import build
from validate import validate

IST = dt.timezone(dt.timedelta(hours=5, minutes=30))


def next_scripts() -> list[Path]:
    q = sorted(QUEUE.glob("*.json"))
    b = sorted(BACKUP.glob("*.json"))
    return q + b


def make_caption(data: dict, cfg: dict) -> str:
    uniq = list(dict.fromkeys(f["source"] for f in data["facts"]))
    sources = "\n".join(f"- {u}" for u in uniq[:3])
    tags = " ".join(data["hashtags"])
    return (
        f"{data['caption'].strip()}\n\n"
        f"{cfg['disclaimer']}\n{cfg['ai_disclosure']}\n"
        f"Sources:\n{sources}\n\n{tags}"
    )[:2150]


def host_publicly(mp4: Path) -> str | None:
    """If MEDIA_MODE=github (public repo), push the MP4 to the 'media' branch and return its raw URL."""
    if (os.environ.get("MEDIA_MODE") or load_config().get("media_mode")) != "github":
        return None
    repo, token = os.environ["GITHUB_REPOSITORY"], os.environ["GITHUB_TOKEN"]
    work = Path("/tmp/media-branch")
    shutil.rmtree(work, ignore_errors=True)
    work.mkdir()
    shutil.copy(mp4, work / mp4.name)
    run = lambda *a: subprocess.run(a, cwd=work, check=True)
    branch = os.environ.get("MEDIA_BRANCH", "media")
    run("git", "init", "-q", "-b", branch)
    run("git", "add", "-A")
    run("git", "-c", "user.name=reels-bot", "-c", "user.email=reels-bot@users.noreply.github.com", "commit", "-qm", "media")
    run("git", "push", "-qf", f"https://x-access-token:{token}@github.com/{repo}", branch)
    url = f"https://raw.githubusercontent.com/{repo}/{branch}/{mp4.name}"
    for _ in range(12):  # wait until the raw URL serves the file
        try:
            if requests.head(url, timeout=20, allow_redirects=True).ok:
                break
        except requests.RequestException:
            pass
        time.sleep(5)
    print(f"public video url: {url}")
    return url


def gate(data: dict, mp4: Path, cfg: dict) -> list[str]:
    errs = validate(data)
    if not mp4.exists() or mp4.stat().st_size < 200_000:
        errs.append("rendered file missing or too small")
    else:
        d = media_duration(mp4)
        if not (cfg["min_seconds"] <= d <= cfg["max_seconds"]):
            errs.append(f"duration {d:.1f}s outside {cfg['min_seconds']}-{cfg['max_seconds']}s")
    return errs


def log_post(data: dict, result: dict, src: Path) -> None:
    rec = {
        "id": data["id"],
        "topic": data["topic"],
        "category": data["category"],
        "hook_style": data["hook_style"],
        "visual_mix": [s["visual"]["type"] for s in data["scenes"]],
        "posted_at_ist": dt.datetime.now(IST).isoformat(timespec="minutes"),
        "from": src.parent.name,
        **result,
    }
    posts_file = ANALYTICS / "posts.json"
    posts = read_json(posts_file) if posts_file.exists() else []
    posts.append(rec)
    write_json(posts_file, posts)


SLOT_WINDOWS = {"midday": (dt.time(12, 0), dt.time(16, 0)), "evening": (dt.time(19, 0), dt.time(23, 0))}


def current_slot(t: dt.datetime):
    t = t.astimezone(IST).time()
    for name, (lo, hi) in SLOT_WINDOWS.items():
        if lo <= t < hi:
            return name
    return None


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--dry-run", action="store_true")
    ap.add_argument("--mock", action="store_true")
    ap.add_argument("--script")
    ap.add_argument("--scheduled", action="store_true",
                    help="cron run: post only inside a slot window, once per slot per IST day")
    ap.add_argument("--min-gap-hours", type=float, default=0, help=argparse.SUPPRESS)  # old flag, ignored
    a = ap.parse_args()
    if (a.scheduled or a.min_gap_hours) and not a.dry_run:
        slot = current_slot(dt.datetime.now(IST))
        if slot is None:
            print("outside the posting windows (12:00-16:00, 19:00-23:00 IST); skipping")
            return 0
        posts = read_json(ANALYTICS / "posts.json") if (ANALYTICS / "posts.json").exists() else []
        today = dt.datetime.now(IST).date()
        todays = [dt.datetime.fromisoformat(p["posted_at_ist"]) for p in posts]
        todays = [t for t in todays if t.astimezone(IST).date() == today]
        if len(todays) >= 2 or any(current_slot(t) == slot for t in todays):
            print(f"slot {slot} already posted today ({len(todays)} posts today); skipping")
            return 0
    cfg = load_config()

    candidates = [Path(a.script)] if a.script else next_scripts()
    if not candidates:
        print("::error::queue and backup are both empty; nothing to post")
        return 1

    for src in candidates[:3]:
        data = read_json(src)
        print(f"== trying {src}")
        pre = validate(data)
        if pre:
            reason = "; ".join(pre)
        else:
            try:
                mp4 = build(src, a.mock, OUT / f"{data['id']}.mp4")
                errs = gate(data, mp4, cfg)
                reason = "; ".join(errs)
            except Exception:
                reason = "render failed: " + traceback.format_exc()[-800:]
        if reason:
            print(f"::warning::held {src.name}: {reason}")
            if not a.dry_run and not a.script:
                HELD.mkdir(parents=True, exist_ok=True)
                data["held_reason"] = reason
                write_json(HELD / src.name, data)
                src.unlink()
            continue

        if a.dry_run:
            print(f"dry run OK: {mp4} ({media_duration(mp4):.1f}s)")
            print("caption preview:\n" + make_caption(data, cfg))
            return 0

        from instagram import publish_reel  # imported late so dry runs need no token

        result = publish_reel(mp4, make_caption(data, cfg), video_url=host_publicly(mp4))
        print(f"posted {result}")
        log_post(data, result, src)
        POSTED.mkdir(parents=True, exist_ok=True)
        data["posted"] = result
        write_json(POSTED / src.name, data)
        src.unlink()  # each script (queue or backup) posts once
        return 0

    print("::error::no script passed the gate this slot")
    return 1


if __name__ == "__main__":
    sys.exit(main())
