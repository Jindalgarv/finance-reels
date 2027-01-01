// The comment-to-DM rule for the LidTap reel. NOT active here: it goes into RULES in dm-bot/src/rules.js
// (PR 3) once Garv approves posting the reel. It then answers comments on posts with LIDTAP in the caption.
// Replies are in English: Garv asked for that on 2027-01-01.
export default {
  keyword: "lidtap",
  everyone: true,
  dm: "Hey! Please follow @techin60sec.in first 🙌\n\nHere's the LidTap link 👇\nhttps://yemcube.tech/lidtap\n\nYou need a MacBook with M2 or newer, or M1 Pro/Max (macOS 14+). The setup steps are on that page.",
  replies: ["Link sent ✅ Check your DMs", "Just sent you the link ✅ Check your DMs", "Check your DMs, link sent 📩", "Sent ✅ It's in your DMs"],
  suiteReply: "The link is on its way to your DMs 📩 It can take a little while. Check your Message Requests too.",
  failedReplies: [
    "Couldn't DM you 😅 Here's the link: yemcube.tech/lidtap",
    "Instagram blocked the DM 😅 Link: yemcube.tech/lidtap",
    "The DM didn't go through, so here's the link 👇 yemcube.tech/lidtap",
  ],
};
