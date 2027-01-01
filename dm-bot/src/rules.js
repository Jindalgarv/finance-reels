// A rule is active on every recent post whose caption contains its keyword, so a new reel only
// needs the keyword in its caption. Add another object here for another product.
// until: "2027-01-01T12:00:00Z" leaves comments from that time on to another tool, such as ReplyKaro.
export const RULES = [
  {
    keyword: "holdpad",
    everyone: true, // answer every commenter; false = only comments with the keyword
    // Plain text on purpose: Instagram refuses a first DM with a button to people who do not follow
    // the account ("code 2 sub 1545133"), and that uses up the comment's only private reply.
    dm: "Hey! Pehle @techin60sec.in ko follow kar lo 🙌\n\nYe raha HoldPad ka link 👇\nhttps://github.com/Jindalgarv/holdpad\n\nSetup ke steps usi page par hain.",
    replies: [
      "Setup sent ✅ DM check karo",
      "Setup bhej diya ✅ DM check karo",
      "DM check karo, setup sent 📩",
      "Sent ✅ Apna DM check karo",
    ],
    // Used when Meta Business Suite sends the DM, which can take a while.
    suiteReply: "Link DM mein aa raha hai 📩 Thoda time lag sakta hai. Message Requests bhi check karna.",
    // Used when Instagram refuses the DM for this person.
    failedReplies: [
      "DM nahi ja paya 😅 Link yahan hai: github.com/Jindalgarv/holdpad",
      "Instagram ne DM rok diya 😅 Link: github.com/Jindalgarv/holdpad",
      "DM nahi gaya, toh link yahin le lo 👇 github.com/Jindalgarv/holdpad",
    ],
  },
  {
    keyword: "mactap",
    everyone: true,
    dm: "Hey! Pehle @techin60sec.in ko follow kar lo 🙌\n\nYe raha MacTap ka link 👇\nhttps://mactap.vercel.app/\n\nM2 ya naya MacBook chahiye, ya M1 Pro/Max (macOS 14.6+). Install ke steps usi page par hain.",
    replies: ["Link sent ✅ DM check karo", "Link bhej diya ✅ DM check karo", "DM check karo, link sent 📩", "Sent ✅ Apna DM check karo"],
    suiteReply: "Link DM mein aa raha hai 📩 Thoda time lag sakta hai. Message Requests bhi check karna.",
    failedReplies: [
      "DM nahi ja paya 😅 Link yahan hai: mactap.vercel.app",
      "Instagram ne DM rok diya 😅 Link: mactap.vercel.app",
      "DM nahi gaya, toh link yahin le lo 👇 mactap.vercel.app",
    ],
  },
];

const squash = (s) => (s || "").toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");

/** "HoldPad", "hold pad", "HOLD-PAD!!" and "holdpad bhejo" all match "holdpad". */
export const mentions = (text, keyword) => squash(text).includes(squash(keyword));
