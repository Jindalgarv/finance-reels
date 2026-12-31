// A rule is active on every recent post whose caption contains its keyword, so a new reel only
// needs the keyword in its caption. Add another object here for another product.
export const RULES = [
  {
    keyword: "holdpad",
    everyone: true, // answer every commenter; false = only comments with the keyword
    // Sent as a card with a link button, which is always tappable. If Instagram refuses the card,
    // the same text goes out with the plain link.
    dm: "Hey! Ye raha HoldPad ka link 👇\n\nSetup ke steps usi page par hain.",
    button: "HoldPad kholo",
    link: "https://github.com/Jindalgarv/holdpad",
    replies: [
      "Setup sent ✅ DM check karo",
      "Setup bhej diya ✅ DM check karo",
      "DM check karo, setup sent 📩",
      "Sent ✅ Apna DM check karo",
    ],
    // Used when Meta Business Suite sends the DM, which can take a while.
    suiteReply: "Link DM mein aa raha hai 📩 Thoda time lag sakta hai. Message Requests bhi check karna.",
    // Used when Instagram refuses the DM for this person.
    failedReply: "DM nahi ja paya 😅 Link yahan hai: github.com/Jindalgarv/holdpad",
  },
  {
    keyword: "mactap",
    everyone: true,
    dm: "Hey! Ye raha MacTap ka link 👇\n\nM2 ya naya MacBook chahiye, ya M1 Pro/Max (macOS 14.6+). Install ke steps usi page par hain.",
    button: "MacTap kholo",
    link: "https://mactap.vercel.app/",
    replies: ["Link sent ✅ DM check karo", "Link bhej diya ✅ DM check karo", "DM check karo, link sent 📩", "Sent ✅ Apna DM check karo"],
    suiteReply: "Link DM mein aa raha hai 📩 Thoda time lag sakta hai. Message Requests bhi check karna.",
    failedReply: "DM nahi ja paya 😅 Link yahan hai: mactap.vercel.app",
  },
];

const squash = (s) => (s || "").toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");

/** "HoldPad", "hold pad", "HOLD-PAD!!" and "holdpad bhejo" all match "holdpad". */
export const mentions = (text, keyword) => squash(text).includes(squash(keyword));
