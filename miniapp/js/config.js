// Where the online matchmaking API lives (the bot's own Render service). Override with ?api=https://... when testing.
const q = typeof location !== "undefined" ? new URLSearchParams(location.search).get("api") : null;
export const API = (q || "https://toolsbot-telegram-4l2b.onrender.com").replace(/\/$/, "");

// Telegram bot that hosts the Mini App, used for invite links. If you registered a Mini App short name with
// BotFather (/newapp), put it in APP so invites open the app directly; otherwise they open the bot, whose /start has the play button.
export const BOT = "RavenGuardBOT";
export const APP = "";
export const inviteLink = (uid) => (APP ? `https://t.me/${BOT}/${APP}${uid ? `?startapp=ref_${uid}` : ""}` : `https://t.me/${BOT}?start=${uid ? `ref_${uid}` : "play"}`);

// Telegram numeric ids of admins: everything in the store is free and unlocked for them. Send /id to the bot to see yours.
export const ADMINS = [816822644];
