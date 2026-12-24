// A rule is active on every recent post whose caption contains its keyword, so a new reel only
// needs the keyword in its caption. Add another object here for another product.
export const RULES = [
  {
    keyword: "holdpad",
    dm:
      "Hey! Ye raha HoldPad ka link 👇\n" +
      "https://github.com/Jindalgarv/holdpad\n\n" +
      "Setup ke steps usi page par hain. (Ye automated message hai.)",
    replies: [
      "Link DM kar diya ✅ Na dikhe to Message Requests check karna.",
      "Bhej diya! DM dekho 📩 (Message Requests bhi check kar lena)",
      "Done ✅ HoldPad ka link aapke DM mein hai. Requests folder bhi dekh lena.",
    ],
    // Used when Meta Business Suite sends the DM, which can take a while.
    suiteReply: "Link DM mein aa raha hai 📩 Thoda time lag sakta hai. Message Requests bhi check karna.",
    // Used when Instagram refuses the DM for this person.
    failedReply: "DM nahi ja paya 😅 Link yahan hai: github.com/Jindalgarv/holdpad",
  },
];

const squash = (s) => (s || "").toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");

/** "HoldPad", "hold pad", "HOLD-PAD!!" and "holdpad bhejo" all match "holdpad". */
export const mentions = (text, keyword) => squash(text).includes(squash(keyword));
