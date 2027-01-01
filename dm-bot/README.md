# Comment to DM bot

When someone comments on a post whose caption contains a keyword (for example "holdpad"), this
Cloudflare Worker sends them the link by DM and replies to the comment. It checks every 5 minutes,
answers up to 24 people an hour, and pauses before planned posts so the other accounts keep their share of the request limit, and
fits Cloudflare's free plan. With `everyone: false` a rule answers only
comments that contain the keyword. Keywords and messages: `src/rules.js`. Switches: `wrangler.toml`.

It checks on a timer instead of using Meta's comment notifications because those need Advanced Access.

Repository secrets:
- `TECH_IG_ACCESS_TOKEN`: token with `instagram_basic`, `instagram_manage_comments`, `instagram_manage_messages`
- `CF_DEPLOY_TOKEN`: Cloudflare token with Workers Scripts: Edit and D1: Edit (`CF_ACCOUNT_ID` already exists)

It is on for @techin60sec.in. `.github/workflows/dm-bot.yml` deploys it when `dm-bot/` changes on main.
To use another account, change `IG_USER_ID` in `wrangler.toml`; `LIVE = "false"` stops all sending.

Test with a comment from an account that has **no role** in the Meta app. If it stays `new` with a
permission error (see the workflow's last step), Meta wants Advanced Access for
`instagram_manage_messages`. Until that is approved, set `DM_VIA = "suite"` and turn on "Comment to
message" in Meta Business Suite.

Limits set by Instagram: one DM per comment, within 7 days; no follow-up unless the person answers.
Tests: `npm test`. To deploy again or see the counts, change `triggers/dm-bot`.
