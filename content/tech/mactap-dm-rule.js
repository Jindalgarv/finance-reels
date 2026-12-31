// The comment-to-DM rule for the MacTap reel. NOT active here: it goes into RULES in dm-bot/src/rules.js
// (PR 3) once Garv approves posting the reel. It then answers comments on posts with MACTAP in the caption.
export default {
  keyword: "mactap",
  everyone: true,
  dm: "Hey! Ye raha MacTap ka link 👇\n\nM2 ya naya MacBook chahiye, ya M1 Pro/Max (macOS 14.6+). Install ke steps usi page par hain.",
  button: "MacTap kholo",
  link: "https://mactap.vercel.app/",
  replies: ["Link sent ✅ DM check karo", "Link bhej diya ✅ DM check karo", "DM check karo, link sent 📩", "Sent ✅ Apna DM check karo"],
  suiteReply: "Link DM mein aa raha hai 📩 Thoda time lag sakta hai. Message Requests bhi check karna.",
  failedReply: "DM nahi ja paya 😅 Link yahan hai: mactap.vercel.app",
};
