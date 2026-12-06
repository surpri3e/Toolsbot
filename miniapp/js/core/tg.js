// Thin Telegram WebApp wrapper. Everything degrades gracefully when the page is opened in a normal browser.
import { inviteLink } from "../config.js";
const W = typeof window !== "undefined" ? window.Telegram?.WebApp : null;

export const tg = {
  ready() {
    try { W?.ready(); W?.expand(); W?.disableVerticalSwipes?.(); W?.setHeaderColor?.("#0b0820"); W?.setBackgroundColor?.("#0b0820"); } catch {}
  },
  user() {
    const u = W?.initDataUnsafe?.user;
    return u ? { id: u.id, name: [u.first_name, u.last_name].filter(Boolean).join(" ") || "بازیکن", photo: u.photo_url || "" } : { id: 0, name: "مهمان", photo: "" };
  },
  haptic(kind = "light") {
    try {
      const h = W?.HapticFeedback; if (!h) return;
      if (["success", "error", "warning"].includes(kind)) h.notificationOccurred(kind);
      else if (kind === "select") h.selectionChanged();
      else h.impactOccurred(kind);
    } catch {}
  },
  onBack(fn) {
    try { const b = W?.BackButton; if (!b) return; b.offClick?.(tg._back); tg._back = fn; if (fn) { b.onClick(fn); b.show(); } else b.hide(); } catch {}
  },
  share(text) {
    try { W?.openTelegramLink?.(`https://t.me/share/url?url=${encodeURIComponent(inviteLink(this.user().id || 0))}&text=${encodeURIComponent(text)}`); } catch {}
  },
  cloud: W?.CloudStorage || null,
};
