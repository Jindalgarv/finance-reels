// Instagram's request limit (about 200 an hour) is shared with the finance and story accounts, whose
// posts fail when it runs out. This bot therefore stays near 90 requests an hour: one per check,
// every 5 minutes, plus two per person for 3 people. If the limit is hit it goes silent for an hour.
//
// Each run: finds new comments on posts with a keyword in the caption, sends the link by DM (Instagram's
// "private reply"), then replies publicly. The DM goes first so the reply never claims a DM
// that was not sent.
import { RULES, mentions } from "./rules.js";

const HOST = "https://graph.facebook.com";
const DAY = 86_400_000;
const REPLY_WINDOW = 6.9 * DAY; // Instagram allows a private reply for 7 days after the comment
const MAX_PAGES = 5;            // 50 comments each; only the first when nothing was missed
const PER_RUN = 3;
const PAUSE = 3_600_000;
const MAX_REFUSALS = 3;
// Token, permission, rate-limit and server trouble: not this person's fault, so stop and retry.
const LIMIT = new Set([4, 17, 32, 368, 613, 80002, 80006]);
const ACCESS = new Set([3, 10, 102, 190, 200]);
// This comment or person cannot get a private reply, in any format.
const NO_DM = new Set([2534014, 2534023, 2534025]);

// One row per person and rule. If their comment was deleted before it was answered, a newer comment
// takes its place; the DM is not repeated if it had already gone out.
const ADD_COMMENT = `INSERT INTO comments (id, rule, person, created) VALUES (?, ?, ?, ?)
  ON CONFLICT (id) DO NOTHING
  ON CONFLICT (rule, person) DO UPDATE SET
    id = excluded.id, created = excluded.created, attempts = 0, next_try = 0,
    status = CASE status WHEN 'gone' THEN 'new' ELSE 'dm_ok' END
  WHERE status IN ('gone', 'gone_dm_ok') AND excluded.created > created`;

class GraphError extends Error {
  constructor(status, error = {}) {
    super(`${status} code ${error.code} sub ${error.error_subcode}: ${error.message || "no message"}`.slice(0, 300));
    this.gone = error.code === 100 && error.error_subcode === 33; // the comment was deleted
    this.noDm = NO_DM.has(error.error_subcode);
    this.limit = status === 429 || LIMIT.has(error.code);
    this.stop = this.limit || ACCESS.has(error.code);
    this.temporary = this.stop || status >= 500 || error.code === 1 || error.code === 2 || error.code === undefined;
  }
}

async function graph(env, path, body) {
  const res = await fetch(path.startsWith("https://") ? path : `${HOST}/${path}`, {
    method: body ? "POST" : "GET",
    headers: { Authorization: `Bearer ${env.IG_ACCESS_TOKEN}`, "Content-Type": "application/json" },
    body: body && JSON.stringify(body),
    signal: AbortSignal.timeout(10_000),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || data.error) throw new GraphError(res.status, data.error);
  return data;
}

const COMMENT_FIELDS = "id,text,timestamp,username,from";

async function scanPost(env, media, rule, now) {
  const row = await env.DB.prepare("SELECT newest FROM scans WHERE media_id = ?").bind(media.id).first();
  const seenUpTo = (row?.newest ?? 0) - 10 * 60_000; // overlap, for comments that show up late
  let newest = row?.newest ?? 0;
  let complete = false;
  let res = media.comments || {};
  for (let page = 1; !complete; page++) {
    // Newest first. Only top-level comments are returned.
    const comments = (res.data || []).map((c) => ({ ...c, at: Date.parse(c.timestamp) }));
    const inserts = comments
      .filter((c) => (rule.everyone || mentions(c.text, rule.keyword)) && now - c.at < REPLY_WINDOW)
      .filter((c) => (c.username || c.from?.username) !== media.username)
      .map((c) => env.DB
        .prepare(ADD_COMMENT)
        .bind(c.id, rule.keyword, c.from?.id || c.username || c.id, c.at));
    if (inserts.length) await env.DB.batch(inserts);
    newest = Math.max(newest, ...comments.map((c) => c.at));
    const cursor = res.paging?.next && res.paging.cursors?.after;
    complete = !cursor || comments.some((c) => c.at < seenUpTo);
    if (complete || page === MAX_PAGES) break;
    res = await graph(env, `${media.id}/comments?fields=${COMMENT_FIELDS}&limit=50&after=${encodeURIComponent(cursor)}`);
  }
  if (!complete) console.warn(`more than ${MAX_PAGES} pages of new comments on ${media.id}`);
  else if (newest) {
    await env.DB.prepare("INSERT INTO scans VALUES (?1, ?2) ON CONFLICT (media_id) DO UPDATE SET newest = ?2")
      .bind(media.id, newest).run();
  }
}

export async function scan(env, now) {
  const posts = await graph(env, `${env.IG_USER_ID}/media?fields=id,caption,username,comments.limit(50){${COMMENT_FIELDS}}&limit=10`);
  for (const media of posts.data || []) {
    const rule = RULES.find((r) => mentions(media.caption, r.keyword));
    if (rule) await scanPost(env, media, rule, now);
  }
}

const setStatus = (env, id, status, error = null) =>
  env.DB.prepare("UPDATE comments SET status = ?, last_error = coalesce(?, last_error) WHERE id = ?")
    .bind(status, error, id).run();

async function sendLink(env, commentId, rule) {
  const post = (message) =>
    graph(env, `${env.IG_USER_ID}/messages`, { recipient: { comment_id: commentId }, message });
  try {
    await post({
      attachment: {
        type: "template",
        payload: {
          template_type: "button",
          text: rule.dm,
          buttons: [{ type: "web_url", url: rule.link, title: rule.button }],
        },
      },
    });
  } catch (e) {
    if (!(e instanceof GraphError) || e.temporary || e.noDm) throw e;
    await post({ text: `${rule.dm}\n\n${rule.link}` });
    return `sent as plain link, button refused: ${e.message}`;
  }
}

async function handle(env, row) {
  const rule = RULES.find((r) => r.keyword === row.rule);
  if (!rule) return setStatus(env, row.id, "done", "rule removed");

  let status = row.status;
  let note;
  if (status === "new" && env.DM_VIA !== "suite") {
    try {
      note = await sendLink(env, row.id, rule);
      status = "dm_ok";
    } catch (e) {
      if (!(e instanceof GraphError) || e.temporary || row.attempts < MAX_REFUSALS) throw e;
      status = "dm_failed";
      await setStatus(env, row.id, status, e.message);
    }
    if (status === "dm_ok") await setStatus(env, row.id, status, note ?? null);
  }

  const message =
    status === "dm_failed" ? rule.failedReply
    : status === "new" ? rule.suiteReply
    : rule.replies[Number(row.id.slice(-4)) % rule.replies.length || 0];
  try {
    await graph(env, `${row.id}/replies`, { message });
  } catch (e) {
    if (e.gone) return setStatus(env, row.id, status === "dm_ok" ? "gone_dm_ok" : "gone", e.message);
    // The comment may be hidden; the DM is what matters.
    if (!(e instanceof GraphError) || e.temporary || row.attempts < MAX_REFUSALS) throw e;
    return setStatus(env, row.id, "done", e.message);
  }
  return setStatus(env, row.id, "done");
}

export async function send(env, now) {
  await env.DB.prepare("UPDATE comments SET status = 'expired' WHERE status = 'new' AND created < ?")
    .bind(now - REPLY_WINDOW).run();
  // Claiming moves next_try ahead (2, 4, 8... up to 64 minutes), so overlapping runs never take
  // the same comment and a failing one cannot block the others.
  const { results } = await env.DB.prepare(
    `UPDATE comments SET attempts = attempts + 1, next_try = ?1 + 60000 * (2 << min(attempts, 5))
     WHERE id IN (SELECT id FROM comments WHERE status IN ('new', 'dm_ok', 'dm_failed') AND next_try <= ?1
                  ORDER BY attempts, created LIMIT ${PER_RUN})
     RETURNING id, rule, status, attempts`,
  ).bind(now).all();
  let stop = null; // a limit or access problem affects everyone; anything else only this comment
  for (const row of results) {
    if (stop) {
      // Not tried, so hand it back.
      await env.DB.prepare("UPDATE comments SET attempts = attempts - 1, next_try = 0 WHERE id = ?").bind(row.id).run();
      continue;
    }
    try {
      await handle(env, row);
    } catch (e) {
      await env.DB.prepare("UPDATE comments SET last_error = ? WHERE id = ?").bind(e.message, row.id).run();
      console.error(`comment ${row.id}: ${e.message}`);
      if (e.stop) stop = e;
    }
  }
  return stop;
}

export default {
  async scheduled(event, env) {
    if (!env.IG_USER_ID || !env.IG_ACCESS_TOKEN) return console.log("not set up yet");
    const now = Date.now();
    const paused = await env.DB.prepare("SELECT value FROM state WHERE key = 'paused_until'").first();
    if (paused?.value > now) return;
    let limited = false;
    try {
      await scan(env, now);
    } catch (e) {
      console.error(`scan: ${e.message}`); // comments already collected can still be answered
      limited = e.limit;
    }
    if (env.LIVE === "true" && !limited) limited = (await send(env, now))?.limit;
    if (limited) {
      await env.DB.prepare("INSERT INTO state VALUES ('paused_until', ?1) ON CONFLICT (key) DO UPDATE SET value = ?1")
        .bind(now + PAUSE).run();
    }
  },
};
