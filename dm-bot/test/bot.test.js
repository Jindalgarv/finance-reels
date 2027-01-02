import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { beforeEach, test } from "node:test";
import bot, { scan, send, usedPercent } from "../src/index.js";
import { RULES, mentions } from "../src/rules.js";

const MIN = 60_000;
const NOW = Date.UTC(2027, 0, 5, 1, 0);
let usage, env, db, comments, calls, fail, morePosts, reads;

function d1(sqlite) {
  const prepare = (sql) => {
    const stmt = sqlite.prepare(sql);
    let args = [];
    return {
      bind(...a) { args = a; return this; },
      first: async () => stmt.get(...args) ?? null,
      all: async () => ({ results: stmt.all(...args) }),
      run: async () => stmt.run(...args),
    };
  };
  return { prepare, batch: async (list) => { for (const s of list) await s.run(); } };
}

const comment = (id, text, username = `user${id}`, at = NOW - MIN) => ({
  id: String(id), text, username, from: { id: `p-${username}`, username },
  timestamp: new Date(at).toISOString().replace(/\.\d+Z/, "+0000"),
});
const rows = () => db.prepare("SELECT id, status, attempts FROM comments ORDER BY id").all().map((r) => ({ ...r }));
const sent = (kind) => calls.filter((c) => c.path.endsWith(kind));

beforeEach(() => {
  for (const rule of RULES) delete rule.until; // live settings; its own test sets one
  db = new DatabaseSync(":memory:");
  db.exec(readFileSync(new URL("../schema.sql", import.meta.url), "utf8"));
  env = { DB: d1(db), IG_USER_ID: "1784", IG_ACCESS_TOKEN: "t", LIVE: "true", DM_VIA: "api" };
  comments = [];
  morePosts = [];
  calls = [];
  fail = () => null;
  reads = 0;
  usage = undefined;
  const page = (start) => ({
    data: comments.slice(start, start + 50),
    paging: {
      cursors: { after: String(start + 50) },
      ...(start + 50 < comments.length && { next: "https://x" }),
    },
  });
  globalThis.fetch = async (url, init) => {
    if (init.method !== "POST") reads++;
    const u = new URL(url);
    const path = u.pathname.slice(1);
    const reply = (status, body) => new Response(JSON.stringify(body), { status, headers: usage && { "x-app-usage": JSON.stringify({ call_count: usage }) } });
    if (init.method === "POST") {
      const body = JSON.parse(init.body);
      const error = fail(path, body);
      if (error) return reply(400, { error });
      calls.push({ path, body });
      return reply(200, { id: "x" });
    }
    if (path === "1784/media") {
      return reply(200, { data: [
        { id: "reel", caption: "Comment karo HOLDPAD", username: "tech", comments: page(0) },
        { id: "other", caption: "Something else", username: "tech" },
        ...morePosts.map((p) => ({ ...p, comments: { data: p.comments } })),
      ] });
    }
    assert.equal(path, "reel/comments"); // posts without the keyword are never read further
    const start = Number(u.searchParams.get("after"));
    return reply(200, page(start));
  };
});

test("keyword matching", () => {
  for (const t of ["holdpad", "HoldPad", "hold pad", "HOLD-PAD!!", "bhai holdpad bhejo 🙏"]) assert.ok(mentions(t, "holdpad"), t);
  for (const t of ["", undefined, "nice", "hold", "trackpad"]) assert.ok(!mentions(t, "holdpad"), String(t));
});

test("DMs the link, then replies, once per person", async () => {
  comments = [comment(3, "holdpad", "asha"), comment(1, "Hold pad!", "asha")];
  await bot.scheduled({ scheduledTime: NOW }, env);
  await bot.scheduled({ scheduledTime: NOW }, env);
  const posts = calls.filter((c) => c.body);
  assert.deepEqual(posts.map((c) => c.path), ["1784/messages", "3/replies"]);
  assert.deepEqual(posts[0].body.recipient, { comment_id: "3" });
  assert.match(posts[0].body.message.text, /https:\/\/github\.com\/Jindalgarv\/holdpad/);
  assert.match(posts[1].body.message, /DM/);
});

test("answers every commenter, whatever they wrote", async () => {
  comments = [comment(1, "🙌"), comment(2, ""), comment(3, undefined), comment(4, "nice video"), comment(5, "बढ़िया"), comment(6, "holdpad")];
  for (let i = 0; i < 3; i++) await bot.scheduled({ scheduledTime: NOW }, env);
  assert.equal(rows().length, 6);
  assert.equal(sent("/messages").length, 6);
});

test("each post sends its own product's link, also to the same person", async () => {
  comments = [comment(1, "nice", "asha")];
  morePosts = [{ id: "reel2", caption: "Comment karo MACTAP 👇", username: "tech", comments: [comment(2, "wow", "asha")] }];
  await bot.scheduled({ scheduledTime: NOW }, env);
  const links = Object.fromEntries(sent("/messages")
    .map((c) => [c.body.recipient.comment_id, c.body.message.text.match(/https:\S+/)[0]]));
  assert.deepEqual(links, { 1: "https://github.com/Jindalgarv/holdpad", 2: "https://mactap.vercel.app/" });
});

test("a rule can be limited to the keyword", async (t) => {
  RULES[0].everyone = false;
  t.after(() => { RULES[0].everyone = true; });
  comments = [comment(1, "nice video"), comment(2, "hold pad")];
  await scan(env, NOW);
  assert.deepEqual(rows().map((r) => r.id), ["2"]);
});

test("leaves comments to another tool from the rule's until time on", async () => {
  const rule = RULES.find((r) => r.keyword === "holdpad");
  comments = [comment(3, "holdpad", "late"), comment(1, "holdpad", "early", NOW - 60 * MIN)];
  await scan(env, NOW); // both collected before the switch
  rule.until = new Date(NOW - 30 * MIN).toISOString();
  comments.unshift(comment(4, "holdpad", "later"));
  await scan(env, NOW);
  await send(env, NOW);
  assert.deepEqual(rows().map((r) => r.status), ["done", "skipped"]);
  assert.deepEqual(sent("/messages").map((c) => c.body.recipient.comment_id), ["1"]);
});

test("ignores the account's own comments and comments past the window", async () => {
  comments = [comment(1, "comment holdpad", "tech"), comment(2, "holdpad", "old", NOW - 8 * 24 * 60 * MIN)];
  await scan(env, NOW);
  assert.deepEqual(rows(), []);
});

test("sends nothing until LIVE is true", async () => {
  env.LIVE = "false";
  comments = [comment(1, "holdpad")];
  await bot.scheduled({ scheduledTime: NOW }, env);
  assert.equal(calls.filter((c) => c.body).length, 0);
  assert.equal(rows()[0].status, "new");
});

test("a permission or rate problem stops the run and retries later", async () => {
  comments = [comment(1, "holdpad"), comment(2, "holdpad")];
  await scan(env, NOW);
  fail = () => ({ code: 190, message: "expired" });
  await send(env, NOW);
  assert.equal(sent("/replies").length, 0);
  assert.deepEqual(rows().map((r) => r.attempts).sort(), [0, 1]);
  fail = () => null;
  await send(env, NOW + 3 * MIN);
  assert.equal(sent("/messages").length, 2);
  assert.ok(rows().every((r) => r.status === "done"));
});

test("a person whose DM keeps being refused gets no public reply", async () => {
  comments = [comment(1, "holdpad"), comment(2, "holdpad")];
  await scan(env, NOW);
  fail = (path, body) => body.recipient?.comment_id === "1" && { code: 100, message: "cannot message" };
  for (let i = 0; i < 4; i++) await send(env, NOW + i * 70 * MIN);
  assert.equal(sent("1/replies").length, 0);
  assert.equal(rows()[0].status, "no_dm");
  assert.equal(sent("2/replies").length, 1);
});

test("an access error about one person does not stop the others", async () => {
  comments = [comment(1, "holdpad"), comment(2, "holdpad")];
  await scan(env, NOW);
  fail = (path, body) => body.recipient?.comment_id === "1" && { code: 200, error_subcode: 2534066, message: "check token" };
  for (let i = 0; i < 4; i++) await send(env, NOW + i * 70 * MIN);
  assert.deepEqual(rows().map((r) => r.status), ["no_dm", "done"]);
  assert.equal(sent("1/replies").length, 0);
});

test("a refused DM leaves no public reply, and a newer comment is tried again", async () => {
  const post = (...list) => [{ id: "mac", caption: "Comment MACTAP", username: "tech", comments: list }];
  morePosts = post(comment(1, "mactap", "asha", NOW - 2 * MIN));
  fail = (path, body) => body.recipient?.comment_id === "1" && { code: 2, error_subcode: 1545133, message: "Service temporarily unavailable" };
  await bot.scheduled({ scheduledTime: NOW }, env);
  await bot.scheduled({ scheduledTime: NOW + 70 * MIN }, env);
  assert.equal(calls.length, 0);
  assert.equal(rows()[0].status, "no_dm");
  morePosts = post(comment(2, "mactap", "asha", NOW - MIN));
  await bot.scheduled({ scheduledTime: NOW + 75 * MIN }, env);
  assert.deepEqual(calls.map((c) => c.path), ["1784/messages", "2/replies"]);
});

test("a failed public reply never sends the DM twice", async () => {
  comments = [comment(1, "holdpad")];
  await scan(env, NOW);
  fail = (path) => path.endsWith("/replies") && { code: 2, message: "try again" };
  await send(env, NOW);
  assert.equal(rows()[0].status, "dm_ok");
  fail = () => null;
  await send(env, NOW + 70 * MIN);
  assert.equal(sent("/messages").length, 1);
  assert.equal(sent("/replies").length, 1);
});

const deleted = { code: 100, error_subcode: 33, message: "does not exist" };

test("a comment deleted after the DM: the new comment gets the reply, not a second DM", async () => {
  comments = [comment(1, "mac", "asha", NOW - 2 * MIN)];
  await scan(env, NOW);
  fail = (path) => path === "1/replies" && deleted;
  await send(env, NOW);
  assert.equal(rows()[0].status, "gone_dm_ok");
  comments = [comment(2, "mac", "asha", NOW - MIN)];
  await scan(env, NOW);
  await send(env, NOW);
  assert.equal(sent("/messages").length, 1);
  assert.equal(sent("2/replies").length, 1);
  assert.deepEqual(rows(), [{ id: "2", status: "done", attempts: 1 }]);
});

test("a comment deleted before the DM: the new comment gets both", async () => {
  comments = [comment(1, "mac", "asha", NOW - 2 * MIN)];
  await scan(env, NOW);
  fail = (path, body) => (path === "1/replies" || body.recipient?.comment_id === "1") && deleted;
  for (let i = 0; i < 3; i++) await send(env, NOW + i * 70 * MIN);
  assert.equal(rows()[0].status, "no_dm");
  await scan(env, NOW); // the same or an older comment never revives it
  assert.equal(rows()[0].status, "no_dm");
  comments = [comment(2, "mac", "asha", NOW - MIN)];
  await scan(env, NOW);
  await send(env, NOW);
  assert.deepEqual(sent("/messages").map((c) => c.body.recipient.comment_id), ["2"]);
  assert.equal(sent("2/replies").length, 1);
});

test("a rush of comments is fully collected and answered a few at a time", async () => {
  comments = Array.from({ length: 130 }, (_, i) => comment(1000 - i, "holdpad", `u${i}`, NOW - i * 1000));
  await scan(env, NOW);
  assert.equal(rows().length, 130);
  assert.equal(reads, 3);
  await send(env, NOW);
  assert.equal(calls.length, 6); // 3 people, 2 requests each
  for (let i = 1; i < 44; i++) await send(env, NOW + i * 5 * MIN);
  assert.equal(sent("/messages").length, 130);
  reads = 0;
  await scan(env, NOW + 60 * MIN);
  assert.ok(reads <= 3);
});

test("a quiet check costs one request", async () => {
  await bot.scheduled({ scheduledTime: NOW }, env);
  assert.equal(reads, 1);
});

test("goes silent for an hour when the request limit is reached", async () => {
  comments = [comment(1, "holdpad"), comment(2, "holdpad")];
  fail = () => ({ code: 4, message: "Application request limit reached" });
  await bot.scheduled({ scheduledTime: NOW }, env);
  reads = 0;
  fail = () => null;
  await bot.scheduled({ scheduledTime: NOW }, env);
  assert.equal(reads, 0);
  assert.equal(calls.length, 0);
  db.exec("UPDATE state SET value = 1; UPDATE comments SET next_try = 0");
  await bot.scheduled({ scheduledTime: NOW }, env);
  assert.equal(sent("/messages").length, 2);
});

test("reads the used share of the limit from either header", () => {
  const used = (h) => Math.max(0, ...Object.values(usedPercent(new Headers(h))));
  assert.equal(used({}), 0);
  assert.equal(used({ "x-app-usage": '{"call_count":28,"total_time":31,"total_cputime":25}' }), 31);
  assert.equal(used({ "x-business-use-case-usage":
    '{"1784":[{"type":"instagram","call_count":12,"total_cputime":1,"total_time":9,"estimated_time_to_regain_access":90},{"type":"messenger","call_count":44}]}' }), 44);
  assert.equal(used({ "x-app-usage": "not json" }), 0);
});

test("pauses when Instagram reports the limit is nearly used up", async () => {
  usage = 90;
  await bot.scheduled({ scheduledTime: NOW }, env);
  await bot.scheduled({ scheduledTime: NOW + 5 * MIN }, env);
  assert.equal(reads, 1);
  await bot.scheduled({ scheduledTime: NOW + 11 * MIN }, env);
  assert.equal(reads, 2);
});

test("a passing server error on one comment does not hold up the others", async () => {
  comments = [comment(1, "holdpad"), comment(2, "holdpad")];
  fail = (path, body) => body.recipient?.comment_id === "1" && { code: 2, message: "unavailable" };
  await bot.scheduled({ scheduledTime: NOW }, env);
  assert.deepEqual(rows().map((r) => r.status), ["new", "done"]);
});

test("Business Suite mode only writes the public reply", async () => {
  env.DM_VIA = "suite";
  comments = [comment(1, "holdpad")];
  await bot.scheduled({ scheduledTime: NOW }, env);
  assert.equal(sent("/messages").length, 0);
  assert.match(sent("/replies")[0].body.message, /on its way/);
});
