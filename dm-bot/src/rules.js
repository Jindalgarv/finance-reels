// A rule is active on every recent post whose caption contains its keyword, so a new reel only
// needs the keyword in its caption. Add another object here for another product.
export const RULES = [
  {
    keyword: "holdpad",
    // Sent as a card with a link button, which is always tappable. If Instagram refuses the card,
    // the same text goes out with the plain link.
    dm:
      "HoldPad ka setup ready hai 🙌\n\n" +
      "Aise aur tech tricks ke liye pehle @techin60sec.in ko follow kar lo, phir niche se HoldPad kholo 👇",
    button: "HoldPad kholo",
    link: "https://github.com/Jindalgarv/holdpad",
    replies: ["Setup sent ✅ DM check karo"],
    // Used when Meta Business Suite sends the DM, which can take a while.
    suiteReply: "Link DM mein aa raha hai 📩 Thoda time lag sakta hai. Message Requests bhi check karna.",
    // Used when Instagram refuses the DM for this person.
    failedReply: "DM nahi ja paya 😅 Link yahan hai: github.com/Jindalgarv/holdpad",
  },
];

const squash = (s) => (s || "").toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");

/** "HoldPad", "hold pad", "HOLD-PAD!!" and "holdpad bhejo" all match "holdpad". */
export const mentions = (text, keyword) => squash(text).includes(squash(keyword));
