# Comment to DM bot

When someone comments the keyword (for example "holdpad") on a post whose caption contains it, this
Cloudflare Worker sends them the link by DM and replies to the comment. It checks once a minute and
fits Cloudflare's free plan. Keywords and messages: `src/rules.js`. Switches: `wrangler.toml`.

It checks every minute instead of using Meta's comment notifications because those need Advanced Access.

Repository secrets:
- `TECH_IG_ACCESS_TOKEN`: token with `instagram_basic`, `instagram_manage_comments`, `instagram_manage_messages`
- `CF_DEPLOY_TOKEN`: Cloudflare token with Workers Scripts: Edit and D1: Edit (`CF_ACCOUNT_ID` already exists)

Going live:
1. Set `IG_USER_ID` in `wrangler.toml` and merge to main. `.github/workflows/dm-bot.yml` deploys it.
2. Set `LIVE = "true"`, then comment the keyword from an account that has **no role** in the Meta app.
3. If the comment stays `new` with a permission error (see the workflow's last step), Meta wants
   Advanced Access for `instagram_manage_messages`. Until that is approved, set `DM_VIA = "suite"` and
   turn on "Comment to message" in Meta Business Suite.

Limits set by Instagram: one DM per comment, within 7 days; no follow-up unless the person answers.
Tests: `npm test`. To deploy again or see the counts, change `triggers/dm-bot`.
