// Small helpers shared by the board games (checkers, reversi, snakes).
import { el } from "./common.js";

export function confirmSheet(text, yes = "بله", no = "نه") {
  return new Promise((res) => {
    const m = el(`<div class="modal"><div class="sheet"><div class="emoji">🏳️</div><h2>${text}</h2><div class="btns" style="margin-top:18px"><button class="btn ghost" data-n>${no}</button><button class="btn" data-y>${yes}</button></div></div></div>`);
    const done = (v) => { m.remove(); res(v); };
    m.querySelector("[data-y]").onclick = () => done(true);
    m.querySelector("[data-n]").onclick = () => done(false);
    m.onclick = (e) => { if (e.target === m) done(false); };
    document.body.appendChild(m);
  });
}
// Adds a 🏳️ button to the game header; onYes runs after the player confirmed.
export function addResign(sh, onYes) {
  const b = el(`<button class="round glass" aria-label="تسلیم">🏳️</button>`);
  sh.top.insertBefore(b, sh.again);
  b.onclick = async () => { if (await confirmSheet("تسلیم می‌شی؟", "آره، تسلیم", "نه، ادامه")) onYes(); };
  return b;
}
