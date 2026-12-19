"""Pull insights for every posted reel from the last 30 days into analytics/.

Writes:
  analytics/insights.json  latest metrics per reel (overwritten)
  analytics/history.csv    one row per reel per day (appended), for trends
Insights can lag up to 48 hours, so reels younger than 2 days are marked 'early'.
"""
import csv
import datetime as dt

from common import ANALYTICS, read_json, write_json
from instagram import REEL_METRICS, account_followers, media_insights

UTC = dt.timezone.utc


def main() -> None:
    posts_file = ANALYTICS / "posts.json"
    if not posts_file.exists():
        print("no posts yet")
        return
    posts = read_json(posts_file)
    now = dt.datetime.now(UTC)
    today = now.date().isoformat()
    out = []
    for p in posts:
        mid = p.get("media_id")
        if not mid:
            continue
        posted = dt.datetime.fromisoformat(p["posted_at_ist"])
        age_days = (now - posted).total_seconds() / 86400
        if age_days > 30:
            continue
        m = media_insights(mid)
        out.append({
            "id": p["id"], "topic": p["topic"], "category": p["category"], "hook_style": p["hook_style"],
            "posted_at_ist": p["posted_at_ist"], "age_days": round(age_days, 1),
            "early": age_days < 2, "permalink": p.get("permalink"), **m,
        })
    followers = account_followers()
    write_json(ANALYTICS / "insights.json", {"pulled_at": now.isoformat(timespec="minutes"),
                                              "followers": followers, "reels": out})
    hist = ANALYTICS / "history.csv"
    new = not hist.exists()
    with open(hist, "a", newline="") as f:
        w = csv.writer(f)
        if new:
            w.writerow(["date", "id", "age_days", "followers", *REEL_METRICS])
        for r in out:
            w.writerow([today, r["id"], r["age_days"], followers, *[r.get(k, "") for k in REEL_METRICS]])
    print(f"updated insights for {len(out)} reels; followers={followers}")


if __name__ == "__main__":
    main()
