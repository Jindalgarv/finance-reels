"""Decide whether a timer run should post now. Standard library only, so workflows can call it
before installing anything and stop in seconds when there is nothing to do.

Usage: python pipeline/slot_guard.py reel|story   -> prints the reason, writes go=true|false to $GITHUB_OUTPUT
"""
import datetime as dt
import json
import os
import sys
from pathlib import Path

ANALYTICS = Path(__file__).resolve().parent.parent / "analytics"
IST = dt.timezone(dt.timedelta(hours=5, minutes=30))
REEL_WINDOWS = {"midday": (dt.time(12, 0), dt.time(16, 0)), "evening": (dt.time(19, 0), dt.time(23, 0))}
STORY_WINDOWS = {"morning": (dt.time(9, 0), dt.time(11, 30)), "afternoon": (dt.time(15, 0), dt.time(17, 30)),
                 "night": (dt.time(21, 0), dt.time.max)}
STORY_MIN_GAP_HOURS = 2.5


def _slot(t: dt.datetime, windows: dict):
    clock = t.astimezone(IST).time()
    return next((name for name, (lo, hi) in windows.items() if lo <= clock < hi), None)


def _post_times(file: str) -> list[dt.datetime]:
    f = ANALYTICS / file
    posts = json.loads(f.read_text(encoding="utf-8")) if f.exists() else []
    return [dt.datetime.fromisoformat(p["posted_at_ist"]) for p in posts]


def reel_skip_reason(now: dt.datetime, times: list[dt.datetime]) -> str | None:
    """Finance reels: only inside a window, once per slot, at most 2 per IST day."""
    slot = _slot(now, REEL_WINDOWS)
    if slot is None:
        return "outside the posting windows (12:00-16:00, 19:00-23:00 IST)"
    today = [t for t in times if t.astimezone(IST).date() == now.astimezone(IST).date()]
    if len(today) >= 2 or any(_slot(t, REEL_WINDOWS) == slot for t in today):
        return f"slot {slot} already posted today ({len(today)} posts today)"
    return None


def story_skip_reason(now: dt.datetime, times: list[dt.datetime]) -> str | None:
    """Story episodes: only inside a window, with a minimum gap since the last episode."""
    if _slot(now, STORY_WINDOWS) is None:
        return "outside the story windows (9:00-11:30, 15:00-17:30, 21:00-24:00 IST)"
    if times:
        age = (now - times[-1]).total_seconds() / 3600
        if age < STORY_MIN_GAP_HOURS:
            return f"last story post {age:.1f} h ago; slot already done"
    return None


def skip_reason(channel: str) -> str | None:
    now = dt.datetime.now(IST)
    if channel == "reel":
        return reel_skip_reason(now, _post_times("posts.json"))
    return story_skip_reason(now, _post_times("story-posts.json"))


if __name__ == "__main__":
    reason = skip_reason(sys.argv[1])
    print(f"skipping: {reason}" if reason else "slot is open: posting")
    if os.environ.get("GITHUB_OUTPUT"):
        with open(os.environ["GITHUB_OUTPUT"], "a") as f:
            f.write(f"go={'false' if reason else 'true'}\n")
