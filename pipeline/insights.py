"""Pull insights for every posted reel from the last 30 days into analytics/.

Writes:
  analytics/insights.json  latest metrics per reel (overwritten)
  analytics/summary.md     one short line per reel, the only metrics file the script writer reads
  analytics/history.csv    one row per reel per day (appended), for trends
Insights can lag up to 48 hours, so reels younger than 2 days are marked 'early'.
"""
import csv
import datetime as dt

from common import ANALYTICS, read_json, write_json
from instagram import REEL_METRICS, account_followers, media_insights

UTC = dt.timezone.utc


def summary(reels: list[dict], followers, now: dt.datetime) -> str:
    """Compact table, newest reel first. '-' means Instagram returned no value."""
    val = lambda r, k: "-" if r.get(k) is None else r[k]
    rows = [f"Pulled {now.isoformat(timespec='minutes')}, followers {followers if followers is not None else '-'}.",
            "Reels under 2 days old are marked early: do not judge them yet.", "",
            "| id | topic | category | hook | images/charts | age days | views | avg watch s | skip % | saves | shares | likes |",
            "|" + " --- |" * 12]
    for r in reversed(reels):
        mix, watch = r.get("visual_mix", []), r.get("ig_reels_avg_watch_time")
        rows.append("| " + " | ".join(str(x) for x in [
            r["id"], r["topic"], r["category"], r["hook_style"], f"{mix.count('image')}/{mix.count('chart')}",
            f"{r['age_days']}{' early' if r['early'] else ''}", val(r, "views"),
            "-" if watch is None else round(watch / 1000, 1), val(r, "reels_skip_rate"),
            val(r, "saved"), val(r, "shares"), val(r, "likes")]) + " |")
    return "\n".join(rows) + "\n"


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
            "visual_mix": p.get("visual_mix", []),
            "posted_at_ist": p["posted_at_ist"], "age_days": round(age_days, 1),
            "early": age_days < 2, "permalink": p.get("permalink"), **m,
        })
    followers = account_followers()
    write_json(ANALYTICS / "insights.json", {"pulled_at": now.isoformat(timespec="minutes"),
                                              "followers": followers, "reels": out})
    (ANALYTICS / "summary.md").write_text(summary(out, followers, now), encoding="utf-8")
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
