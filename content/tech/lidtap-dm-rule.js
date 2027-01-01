// The comment-to-DM rule for the LidTap reel. NOT active here: it goes into RULES in dm-bot/src/rules.js
// (PR 3) once Garv approves posting the reel. It then answers comments on posts with LIDTAP in the caption.
export default {
  keyword: "lidtap",
  everyone: true,
  dm: "Hey! Ye raha LidTap ka link 👇\nhttps://yemcube.tech/lidtap\n\nM2 ya naya MacBook chahiye, ya M1 Pro/Max (macOS 14+). Setup ke steps usi page par hain.",
  replies: ["Link sent ✅ DM check karo", "Link bhej diya ✅ DM check karo", "DM check karo, link sent 📩", "Sent ✅ Apna DM check karo"],
  suiteReply: "Link DM mein aa raha hai 📩 Thoda time lag sakta hai. Message Requests bhi check karna.",
  failedReplies: [
    "DM nahi ja paya 😅 Link yahan hai: yemcube.tech/lidtap",
    "Instagram ne DM rok diya 😅 Link: yemcube.tech/lidtap",
    "DM nahi gaya, toh link yahin le lo 👇 yemcube.tech/lidtap",
  ],
};
