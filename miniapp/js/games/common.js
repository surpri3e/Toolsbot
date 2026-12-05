import { fa } from "../core/fx.js";

export const LEVELS = {
  easy: { name: "آسون", bot: "ربات مبتدی", emoji: "🐣", sub: "برای گرم شدن" },
  medium: { name: "متوسط", bot: "ربات باهوش", emoji: "🦊", sub: "حریف قابل‌احترام" },
  hard: { name: "سخت", bot: "ربات استاد", emoji: "🐉", sub: "پاداش ۱.۶ برابر" },
};
export const el = (html) => { const t = document.createElement("template"); t.innerHTML = html.trim(); return t.content.firstElementChild; };

// Row of player chips; the one whose turn it is lights up.
export function playersBar(list) {
  const bar = el(`<div class="players"></div>`);
  const chips = list.map((p) => {
    const ic = /^https:\/\/[^"'<>\s]+$/.test(p.icon || "") ? `<img src="${p.icon}" alt="" referrerpolicy="no-referrer" onerror="this.remove()">` : p.icon || "";
    const c = el(`<div class="pl" style="--pc:${p.color}"><i>${ic}</i><div><b>${p.name}</b><small></small></div></div>`);
    bar.appendChild(c);
    return c;
  });
  return {
    el: bar,
    turn(i) { chips.forEach((c, k) => c.classList.toggle("turn", k === i)); },
    sub(i, text) { chips[i].querySelector("small").textContent = text; },
    score(i, n) { chips[i].querySelector("small").textContent = `امتیاز ${fa(n)}`; },
  };
}
export function shell(host, title, onBack) {
  host.innerHTML = "";
  const top = el(`<div class="gtop"><button class="round glass" aria-label="بازگشت">➜</button><h2>${title}</h2><button class="round glass" aria-label="شروع دوباره">↻</button></div>`);
  const [back, again] = top.querySelectorAll("button");
  const stage = el(`<div class="stage"></div>`);
  host.append(top, stage);
  return { top, stage, back, again };
}

// Who the opponent is: a bot (from the chosen level) or a real player found online (ctx.opp).
export const oppOf = (ctx) => (ctx.net ? { name: ctx.opp?.name || "حریف", icon: ctx.opp?.photo || ctx.opp?.emoji || "🧑" } : { name: LEVELS[ctx.level].bot, icon: LEVELS[ctx.level].emoji });
