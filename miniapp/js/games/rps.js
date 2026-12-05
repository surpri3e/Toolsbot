import { sfx, sleep, confetti, fa } from "../core/fx.js";
import { el, oppOf, playersBar, shell } from "./common.js";

const H = { r: ["✊", "سنگ"], p: ["✋", "کاغذ"], s: ["✌️", "قیچی"] };
const BEATS = { r: "s", p: "r", s: "p" };             // key beats value
const COUNTER = { r: "p", p: "s", s: "r" };           // what beats key
const pick = (a) => a[Math.floor(Math.random() * a.length)];

export function mount(host, ctx) {
  const online = !!ctx.net, opp = oppOf(ctx);
  let alive = true, locked = false, pending = null, hs = 0, os = 0, round = 0;
  const hist = [];
  const sh = shell(host, "سنگ، کاغذ، قیچی");
  sh.back.onclick = () => ctx.exit(); sh.again.onclick = () => (online ? ctx.exit() : ctx.restart());
  const bar = playersBar([{ color: "#4de1ff", name: "تو", icon: (ctx.meIcon || "😎") }, { color: "#ff5fa2", name: opp.name, icon: opp.icon }]);
  bar.score(0, 0); bar.score(1, 0);
  sh.stage.before(bar.el);
  const arena = el(`<div class="rp-arena"><div class="rp-hand them" id="th">✊</div><div class="rp-vs" id="rs">دست ${fa(1)} از ۵ — اولین نفری که ۳ برد بگیره برنده‌ست</div><div class="rp-hand me" id="me">✊</div></div>`);
  const btns = el(`<div class="rp-btns">${Object.entries(H).map(([k, [e, n]]) => `<button class="glass" data-k="${k}"><span>${e}</span>${n}</button>`).join("")}</div>`);
  sh.stage.append(arena, btns);
  const th = arena.querySelector("#th"), me = arena.querySelector("#me"), rs = arena.querySelector("#rs");

  function botPick() {
    const lv = ctx.level;
    if (lv === "easy" || hist.length < 2) return pick(["r", "p", "s"]);
    const last = hist[hist.length - 1];
    if (lv === "medium") return Math.random() < 0.45 ? COUNTER[last] : pick(["r", "p", "s"]);
    const cnt = { r: 0, p: 0, s: 0 }; hist.forEach((h) => cnt[h]++);
    const fav = Object.keys(cnt).sort((a, b) => cnt[b] - cnt[a])[0];
    return Math.random() < 0.55 ? COUNTER[fav] : Math.random() < 0.5 ? COUNTER[last] : pick(["r", "p", "s"]);
  }
  async function choose(k) {
    if (locked || !alive) return;
    locked = true; btns.classList.add("off"); sfx.tap();
    hist.push(k);
    let mine = k, theirs;
    if (online) { ctx.net.send({ t: "pick", v: k }); rs.textContent = "منتظر انتخاب حریف…"; }
    me.textContent = "✊"; th.textContent = "✊";
    me.classList.add("shake"); th.classList.add("shake"); sfx.roll();
    if (online) { const m = await ctx.net.next(); if (!m || !alive) return; if (m.t === "resign") return ctx.finish("win"); theirs = m.v; }
    else { await sleep(900); theirs = botPick(); }
    await sleep(online ? 300 : 0);
    me.classList.remove("shake"); th.classList.remove("shake");
    me.textContent = H[mine][0]; th.textContent = H[theirs][0];
    me.classList.add("pop"); th.classList.add("pop"); setTimeout(() => { me.classList.remove("pop"); th.classList.remove("pop"); }, 400);
    round++;
    if (mine === theirs) { rs.textContent = "مساوی! دوباره"; sfx.land(); }
    else if (BEATS[mine] === theirs) { hs++; rs.textContent = `${H[mine][1]} ${H[theirs][1]} رو می‌بره — این دست مال توئه 🎉`; sfx.home(); me.classList.add("win"); }
    else { os++; rs.textContent = `${H[theirs][1]} ${H[mine][1]} رو می‌بره — این دست مال حریفه`; sfx.capture(); th.classList.add("win"); }
    bar.score(0, hs); bar.score(1, os); bar.turn(hs > os ? 0 : os > hs ? 1 : -1);
    await sleep(1500); if (!alive) return;
    me.classList.remove("win"); th.classList.remove("win");
    if (hs >= 3 || os >= 3) {
      const won = hs >= 3; won ? (sfx.win(), confetti()) : sfx.lose();
      await sleep(600); if (alive) ctx.finish(won ? "win" : "loss"); return;
    }
    rs.textContent = "انتخاب کن!"; locked = false; btns.classList.remove("off");
  }
  btns.querySelectorAll("button").forEach((b) => (b.onclick = () => choose(b.dataset.k)));
  rs.textContent = "انتخاب کن! (اولین نفری که ۳ برد بگیره برنده‌ست)";
  return () => { alive = false; };
}
