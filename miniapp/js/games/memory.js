import { sfx, sleep, confetti, fa } from "../core/fx.js";
import { el, oppOf, playersBar, shell } from "./common.js";

const FACES = ["🦊", "🐼", "🦁", "🐸", "🦄", "🐙", "🦋", "🐳", "🍉", "🚀", "🎸", "💎"];
const MEM = { easy: 0.3, medium: 0.65, hard: 0.95 };   // chance the bot remembers a card it has already seen

export function mount(host, ctx) {
  const opp = oppOf(ctx), n = 12;
  const faces = FACES.slice().sort(() => Math.random() - 0.5).slice(0, n / 2);
  const deck = [...faces, ...faces].sort(() => Math.random() - 0.5);
  let alive = true, busy = false, turn = 0, first = -1;
  const done = new Set(), seen = new Set(), score = [0, 0];
  const sh = shell(host, "بازی حافظه");
  sh.back.onclick = () => ctx.exit(); sh.again.onclick = () => ctx.restart();
  const bar = playersBar([{ color: "#4de1ff", name: "تو", icon: (ctx.meIcon || "😎") }, { color: "#ff5fa2", name: opp.name, icon: opp.icon }]);
  bar.score(0, 0); bar.score(1, 0); bar.turn(0);
  sh.stage.before(bar.el);
  const hint = el(`<div class="hint">دو کارت رو باز کن؛ اگه یکی بودن مال توئه</div>`);
  const grid = el(`<div class="mm-grid"></div>`);
  const cards = deck.map((f, i) => {
    const c = el(`<button class="mm-card" aria-label="کارت ${i + 1}"><span class="mm-in"><b class="mm-back">❔</b><b class="mm-front">${f}</b></span></button>`);
    c.onclick = () => { if (turn === 0 && !busy) flip(i); };
    grid.appendChild(c); return c;
  });
  sh.stage.append(grid, hint);

  async function flip(i) {
    if (done.has(i) || i === first || !alive) return;
    sfx.tap(); cards[i].classList.add("up"); seen.add(i);
    if (first < 0) { first = i; return; }
    busy = true; const a = first, b = i; first = -1;
    await sleep(750); if (!alive) return;
    if (deck[a] === deck[b]) {
      done.add(a); done.add(b); score[turn]++; bar.score(turn, score[turn]); sfx.home();
      cards[a].classList.add("ok"); cards[b].classList.add("ok");
      if (done.size === deck.length) return finish();
      hint.textContent = turn === 0 ? "آفرین! دوباره بازی کن" : `${opp.name} جفت پیدا کرد و دوباره بازی می‌کنه`;
    } else {
      cards[a].classList.remove("up"); cards[b].classList.remove("up"); sfx.land();
      turn = 1 - turn; bar.turn(turn);
      hint.textContent = turn === 0 ? "نوبت توئه" : `${opp.name} داره فکر می‌کنه…`;
    }
    busy = false;
    if (turn === 1) botPlay();
  }
  async function botPlay() {
    busy = true; await sleep(700); if (!alive) return;
    const free = [...Array(deck.length).keys()].filter((k) => !done.has(k));
    const known = free.filter((k) => seen.has(k) && Math.random() < MEM[ctx.level]);
    let pair = null;
    for (const a of known) { const b = known.find((k) => k !== a && deck[k] === deck[a]); if (b !== undefined) { pair = [a, b]; break; } }
    let a, b;
    if (pair) [a, b] = pair;
    else {
      const unseen = free.filter((k) => !seen.has(k));
      a = (unseen.length ? unseen : free)[Math.floor(Math.random() * (unseen.length || free.length))];
      const match = known.find((k) => k !== a && deck[k] === deck[a]);
      const rest = free.filter((k) => k !== a);
      b = match ?? (rest.filter((k) => !seen.has(k))[0] ?? rest[0]);
      if (match === undefined) b = rest.filter((k) => !seen.has(k)).length ? rest.filter((k) => !seen.has(k))[Math.floor(Math.random() * rest.filter((k) => !seen.has(k)).length)] : rest[0];
    }
    busy = false; await flipBot(a); await sleep(650); if (!alive) return; await flipBot(b);
  }
  async function flipBot(i) { turn = 1; first >= 0 ? await flip(i) : await flip(i); }
  function finish() {
    busy = true; bar.turn(-1);
    const [m, o] = score, out = m > o ? "win" : m < o ? "loss" : "draw";
    out === "win" ? (sfx.win(), confetti()) : out === "loss" ? sfx.lose() : sfx.home();
    hint.textContent = `نتیجه ${fa(m)} به ${fa(o)}`;
    setTimeout(() => alive && ctx.finish(out), 1000);
  }
  return () => { alive = false; };
}
