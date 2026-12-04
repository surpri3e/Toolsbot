// Where the online matchmaking API lives (the bot's own Render service). Override with ?api=https://... when testing.
const q = typeof location !== "undefined" ? new URLSearchParams(location.search).get("api") : null;
export const API = (q || "https://toolsbot-telegram-4l2b.onrender.com").replace(/\/$/, "");
