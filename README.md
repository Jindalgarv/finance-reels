# Money Made Simple — automated finance reels

Fully automatic pipeline: Claude writes and fact-checks scripts daily, GitHub Actions turns them into
reels (edge-tts voice, Flux images on Cloudflare Workers AI, Remotion video) and posts them to
Instagram with the official API, then pulls insights nightly so the next day's scripts adapt.

| When (IST) | What | Where |
| --- | --- | --- |
| ~6:00 AM | Write 2 scripts for tomorrow, update strategy | Claude scheduled task |
| 12:30 PM, 7:30 PM | Render, quality gate, post | `.github/workflows/post-reel.yml` |
| 5:00 AM | Pull insights | `.github/workflows/pull-insights.yml` |
| Monday | Renew Instagram token | `.github/workflows/refresh-token.yml` |

Secrets: `IG_ACCESS_TOKEN`, `IG_USER_ID`, `CF_ACCOUNT_ID`, `CF_API_TOKEN`, `GH_PAT`.

Local test without network: `REMOTION_BROWSER=/usr/bin/google-chrome python3 pipeline/run_slot.py --dry-run --mock --script content/queue/<file>.json`

Folders: `content/queue` (next up), `content/backup` (used if queue is empty), `content/posted`,
`content/held` (failed the gate, with reason), `analytics/`.
