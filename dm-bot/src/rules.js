// A rule is active on every recent post whose caption contains its keyword, so a new reel only
// needs the keyword in its caption. Add another object here for another product.
// until: "2027-01-01T12:00:00Z" leaves comments from that time on to another tool, such as ReplyKaro.
export const RULES = [
  {
    keyword: "holdpad",
    everyone: true, // answer every commenter; false = only comments with the keyword
    // Plain text on purpose: Instagram refuses a first DM with a button to people who do not follow
    // the account ("code 2 sub 1545133"), and that uses up the comment's only private reply.
    dm: "Hey! Please follow @techin60sec.in first 🙌\n\nHere's the HoldPad link 👇\nhttps://github.com/Jindalgarv/holdpad\n\nThe setup steps are on that page.",
    replies: ["Setup sent ✅ Check your DMs", "Just sent you the setup ✅ Check your DMs", "Check your DMs, setup sent 📩", "Sent ✅ Check your DMs"],
    // Used when Meta Business Suite sends the DM, which can take a while.
    suiteReply: "The link is on its way to your DMs 📩 It can take a little while. Check your Message Requests too.",
    // Used when Instagram refuses the DM for this person.
    failedReplies: [
      "The DM didn't go through 😅 Here's the link: github.com/Jindalgarv/holdpad",
      "Instagram blocked the DM 😅 Link: github.com/Jindalgarv/holdpad",
      "Couldn't DM you, so here's the link 👇 github.com/Jindalgarv/holdpad",
    ],
  },
  {
    keyword: "mactap",
    everyone: true,
    until: "2027-01-01T12:20:30Z", // ReplyKaro answers newer comments, with a follow check
    dm: "Hey! Please follow @techin60sec.in first 🙌\n\nHere's the MacTap link 👇\nhttps://mactap.vercel.app/\n\nYou need an M2 or newer MacBook, or an M1 Pro/Max (macOS 14.6+). The install steps are on that page.",
    replies: ["Link sent ✅ Check your DMs", "Just sent you the link ✅ Check your DMs", "Check your DMs, link sent 📩", "Sent ✅ Check your DMs"],
    suiteReply: "The link is on its way to your DMs 📩 It can take a little while. Check your Message Requests too.",
    failedReplies: [
      "The DM didn't go through 😅 Here's the link: mactap.vercel.app",
      "Instagram blocked the DM 😅 Link: mactap.vercel.app",
      "Couldn't DM you, so here's the link 👇 mactap.vercel.app",
    ],
  },
];

const squash = (s) => (s || "").toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");

/** "HoldPad", "hold pad", "HOLD-PAD!!" and "holdpad bhejo" all match "holdpad". */
export const mentions = (text, keyword) => squash(text).includes(squash(keyword));
