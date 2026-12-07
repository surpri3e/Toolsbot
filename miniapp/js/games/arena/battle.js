// Real-time battle engine: arena, elixir, deployment, unit AI, towers, buildings, spells and the bot.
import * as A from '../royale/art/index.js';
import { CARDS, IDS, lvMul, RARITY } from './data.js';
import { sfx } from '../../core/fx.js';
import { tg } from '../../core/tg.js';

export const W = 360, H = 560, RIVER = 280, BR = [90, 270], BRW = 46, TIME = 150, ELIXIR_RATE = 1 / 2.8, DOUBLE_AT = 45;
const BLUE = '#3aa0ff', RED = '#ff4d5e', OUT = '#1b1230';
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const rnd = (a, b) => a + Math.random() * (b - a);
const shuffle = (a) => { for (let i = a.length - 1; i > 0; i--) { const j = (Math.random() * (i + 1)) | 0; [a[i], a[j]] = [a[j], a[i]]; } return a; };
const SC = 0.85; // unit draw scale on the field
const PROJ = { archer: 'arrow', archertower: 'arrow', tower: 'arrow', cannon: 'ball', bomber: 'bomb', bombtower: 'bomb', firewizard: 'fire', dragon: 'fire', phoenix: 'fire', icewarrior: 'ice', fairy: 'magic', king: 'ball' };

export function botDeckFor(trophies) {
  const ok = (id) => { const r = CARDS[id].r; return r === 'common' || (r === 'rare' && trophies >= 250) || (r === 'epic' && trophies >= 800) || (r === 'legendary' && trophies >= 1800); };
  const pool = IDS.filter(ok), by = (g) => shuffle(pool.filter((id) => CARDS[id].g === g));
  const d = [];
  const spells = by('spell'); if (spells.length) d.push(spells[0]);
  const air = by('air'); if (air.length) d.push(air[0]);
  const bl = by('building'); if (bl.length && Math.random() < 0.8) d.push(bl[0]);
  const rest = shuffle(pool.filter((id) => !d.includes(id) && CARDS[id].g !== 'spell' || (!d.includes(id) && Math.random() < 0.25)));
  while (d.length < 8 && rest.length) d.push(rest.shift());
  for (const id of shuffle(pool.slice())) if (d.length < 8 && !d.includes(id)) d.push(id);
  return d.slice(0, 8);
}

export function createBattle(host, o) {
  const { t, deck, lv, botLv, botName, tm = 1, bm = 1, trophies = 0, isFa = true } = o;
  const speedBox = { v: 1 };
  host.innerHTML = '';
  const root = document.createElement('div'); root.className = 'ar-battle'; host.appendChild(root);
  const top = document.createElement('div'); top.className = 'ar-top';
  top.innerHTML = `<div class="ar-side foe"><span class="ar-nm"></span><b class="ar-cr" data-c="1">0</b></div><div class="ar-clock">2:30</div><div class="ar-side me"><b class="ar-cr" data-c="0">0</b><span class="ar-nm"></span></div><button class="ar-pause" aria-label="pause">❚❚</button>`;
  const wrap = document.createElement('div'); wrap.className = 'ar-field';
  const cv = document.createElement('canvas'); cv.className = 'ar-cv'; wrap.appendChild(cv);
  const ov = document.createElement('div'); ov.className = 'ar-ov'; wrap.appendChild(ov);
  const hud = document.createElement('div'); hud.className = 'ar-hud';
  hud.innerHTML = `<div class="ar-elix"><i class="ar-ef"></i><div class="ar-eticks"></div><b class="ar-en">5</b></div><div class="ar-hand"><div class="ar-next"><small></small></div></div>`;
  root.append(top, wrap, hud);
  top.querySelector('.foe .ar-nm').textContent = botName; top.querySelector('.me .ar-nm').textContent = o.meName || '';
  const eticks = hud.querySelector('.ar-eticks'); for (let i = 0; i < 9; i++) eticks.appendChild(document.createElement('i'));
  const dpr = Math.min(2.5, window.devicePixelRatio || 1);
  cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
  const g = cv.getContext('2d'); const bg = A.arenaBackground(dpr);

  // ---------------- state
  let E = [], P = [], S = [], FX = [], FL = [], idc = 1, clock = 0, left = TIME, count = 3.0, over = false, paused = false, shake = 0, raf = 0, last = 0, alive = true, ended = null;
  const crowns = [0, 0], stats = { deploy: 0, spell: 0, air: 0, towers: 0 };
  const el = [5, 5];
  const mkHand = (d) => { const q = shuffle(d.slice()); return { hand: q.splice(0, 4), q }; };
  const hands = [mkHand(deck), null]; const bdeck = o.botDeck || botDeckFor(trophies); hands[1] = mkHand(bdeck);
  const lvlOf = (team, id) => (team === 0 ? lv(id) : botLv);

  function mkTower(team, kind, x, y) {
    const k = kind === 'k', m = team === 0 ? tm : bm;
    const e = { id: 't' + idc++, kind: 't', tk: kind, team, x, y, cy: y - 18, hp: (k ? 2400 : 1400) * m, max: (k ? 2400 : 1400) * m, dmg: (k ? 70 : 55) * m, as: k ? 1.0 : 0.8, range: k ? 108 : 120, r: k ? 28 : 20, cd: 1, atkT: 0, awake: !k, flash: 0, dead: 0, fly: 0, tgt: null, face: 1 };
    E.push(e); return e;
  }
  mkTower(1, 'p', 90, 132); mkTower(1, 'p', 270, 132); mkTower(1, 'k', 180, 78);
  mkTower(0, 'p', 90, 452); mkTower(0, 'p', 270, 452); mkTower(0, 'k', 180, 514);
  const towers = (team) => E.filter((e) => e.kind === 't' && e.team === team);

  function mkUnit(team, id, x, y) {
    const d = CARDS[id], m = lvMul(lvlOf(team, id)), size = A.SIZE[id] || { h: 30, r: 10 };
    const e = { id: 'u' + idc++, cid: id, kind: d.g === 'building' ? 'b' : 'u', team, x, y, cy: y - size.h * 0.4 * SC, d, hp: d.hp * m, max: d.hp * m, dmg: d.dmg * m, r: Math.max(6, size.r * SC), fly: d.fly ? 1 : 0, cd: rnd(0.2, 0.6), atkT: 0, t0: rnd(0, 5), face: team ? -1 : 1, tgt: null, rt: 0, flash: 0, frozen: 0, stun: 0, slow: 0, run: 0, born: 0, moving: false, heal: 0, life: d.life || 0, sp: d.spawns ? d.as * 0.6 : 0, rv: 0, inv: 0 };
    E.push(e); return e;
  }
  const kingOf = (team) => E.find((e) => e.kind === 't' && e.tk === 'k' && e.team === team);

  // ---------------- deployment
  function zoneOk(team, x, y, id) {
    if (CARDS[id].g === 'spell') return x >= 0 && x <= W && y >= 0 && y <= H;
    if (x < 22 || x > W - 22) return false;
    const my = team === 0 ? y >= RIVER + 26 && y <= H - 26 : y <= RIVER - 26 && y >= 26;
    if (my) return true;
    // after an enemy princess tower falls the matching side of the enemy half opens up
    const foe = team ^ 1, left = E.find((e) => e.kind === 't' && e.tk === 'p' && e.team === foe && e.x < 180), right = E.find((e) => e.kind === 't' && e.tk === 'p' && e.team === foe && e.x > 180);
    const dead = (tw) => !tw || tw.dead > 0 || tw.hp <= 0;
    const lim = team === 0 ? y >= 190 && y <= RIVER - 26 : y >= RIVER + 26 && y <= H - 190;
    return lim && ((x < 180 && dead(left)) || (x >= 180 && dead(right)));
  }
  function deploy(team, id, x, y, free = false) {
    const d = CARDS[id]; if (!d || over) return false;
    if (!free && el[team] < d.cost) return false;
    if (!zoneOk(team, x, y, id)) return false;
    if (!free) el[team] -= d.cost;
    const h = hands[team], i = h.hand.indexOf(id);
    if (i >= 0) { h.q.push(id); h.hand[i] = h.q.shift(); }
    if (team === 0) { stats.deploy++; if (d.g === 'spell') stats.spell++; if (d.g === 'air') stats.air += 1; if (hudDirty) hudDirty(); }
    if (d.g === 'spell') { S.push({ id, team, x, y, t: 0, step: 0, lvm: lvMul(lvlOf(team, id)), tg: [] }); fxRing(x, y, d.radius, id === 'freeze' ? '#9fe6ff' : '#ffd36b'); }
    else if (d.g === 'building') { const b = mkUnit(team, id, x, y); b.born = 0.01; fxRing(x, y, 30, '#ffd36b'); fxDust(x, y, 8); }
    else { const n = d.count; for (let i2 = 0; i2 < n; i2++) { const a = n === 1 ? 0 : (i2 / (n - 1) - 0.5) * 2, u = mkUnit(team, id, clamp(x + a * (n > 2 ? 16 : 11), 20, W - 20), y + (i2 % 2 ? 6 : -4) * (n > 1)); u.born = 0.01; } fxRing(x, y, 22, team ? RED : BLUE); fxDust(x, y, 6); }
    if (team === 0) { sfx.tap(); tg.haptic('light'); }
    return true;
  }

  // ---------------- fx helpers
  const fxRing = (x, y, r, c) => FX.push({ k: 'ring', x, y, r, c, t: 0, d: 0.5 });
  const fxDust = (x, y, n) => { for (let i = 0; i < n; i++) FX.push({ k: 'dust', x: x + rnd(-10, 10), y: y + rnd(-3, 3), vx: rnd(-30, 30), vy: rnd(-40, -10), t: 0, d: rnd(0.35, 0.6), r: rnd(3, 6) }); };
  const fxHit = (x, y, c = '#fff') => FX.push({ k: 'hit', x, y, c, t: 0, d: 0.22 });
  const fxPuff = (x, y, big) => { for (let i = 0; i < (big ? 14 : 6); i++) FX.push({ k: 'dust', x: x + rnd(-8, 8), y: y + rnd(-8, 8), vx: rnd(-60, 60), vy: rnd(-70, -10), t: 0, d: rnd(0.4, 0.9), r: rnd(4, big ? 11 : 7), c: big ? '#8a8296' : '#cfd6e8' }); };
  const floater = (x, y, txt, c) => FL.push({ x, y, txt, c, t: 0 });

  // ---------------- combat
  const canHit = (a, c) => c.hp > 0 && c.team !== a.team && !(c.kind === 't' && c.dead) && (c.fly ? (a.kind === 't' || a.d?.t === 'a') : true) && (a.d?.t === 'b' ? c.kind !== 'u' : true);
  const reach = (a, c) => dist(a, c.cy != null && a.kind !== 'u' ? { x: c.x, y: c.cy } : c) - c.r - a.r;
  function damage(src, c, dmg, opts = {}) {
    if (c.hp <= 0 || c.inv > 0) return;
    let d = dmg * (c.d?.armor ? 1 - c.d.armor : 1);
    c.hp -= d; c.flash = 0.14;
    if (c.kind === 't') { if (c.tk === 'k') c.awake = true; const k = kingOf(c.team); if (c.tk === 'p' && k) { /* princess damage doesn't wake king */ } if (dmg >= 60 || opts.spell) floater(c.x, c.cy - 26, String(Math.round(d)), c.team ? '#fff' : '#ffb0b8'); }
    else if (opts.spell && d >= 100) floater(c.x, c.cy - c.r - 14, String(Math.round(d)), '#ffe28a');
    if (opts.slow) c.slow = 2.2;
  }
  function splashHit(src, x, y, rad, dmg, opts = {}) {
    for (const c of E) if (c.hp > 0 && c.team !== src.team && !(c.kind === 't' && c.dead) && (c.fly ? src.d?.t === 'a' || src.kind === 't' : true) && Math.hypot(c.x - x, (c.cy ?? c.y) - y) <= rad + c.r) damage(src, c, dmg, opts);
  }
  function strike(a, c) {
    let dmg = a.dmg;
    if (a.d?.charge && a.run >= 1.4) { dmg *= 2; a.run = 0; fxRing(c.x, c.y, 34, '#ffe28a'); shake = Math.max(shake, 5); }
    const key = a.kind === 't' ? (a.tk === 'k' ? 'king' : 'tower') : a.cid, pk = PROJ[key];
    const range = a.kind === 't' ? a.range : a.d.range;
    if (pk && range > 30) {
      const sx = a.x + (c.x < a.x ? -4 : 4), sy = a.kind === 't' ? a.cy - 18 : (a.cy ?? a.y) - 4;
      P.push({ x: sx, y: sy, sy, tx: c.x, ty: c.cy ?? c.y, tgt: c, k: pk, spd: pk === 'bomb' ? 170 : pk === 'ball' ? 260 : 300, dmg, splash: a.kind === 't' ? 0 : a.d.splash, src: a, team: a.team, t: 0, d0: Math.hypot(c.x - sx, (c.cy ?? c.y) - sy), slow: a.d?.slow });
    } else { damage(a, c, dmg, { slow: a.d?.slow }); if (a.d?.splash) splashHit(a, c.x, c.y, a.d.splash, dmg * 0.7); fxHit(c.x, (c.cy ?? c.y)); }
    a.atkT = 0.0001; a.face = c.x < a.x - 1 ? -1 : c.x > a.x + 1 ? 1 : a.face;
    a.cd = (a.kind === 't' ? a.as : a.d.as) * (a.slow > 0 ? 1.4 : 1);
  }
  function pickTarget(a) {
    const isU = a.kind === 'u', aggro = a.fly ? 120 : 105;
    let best = null, bd = 1e9;
    for (const c of E) {
      if (!canHit(a, c)) continue;
      if (c.kind === 't') continue;
      if (a.d?.t === 'b' && c.kind === 'u') continue;
      const r = reach(a, c), d = dist(a, c);
      const sameSide = (a.y - RIVER) * (c.y - RIVER) >= 0 || Math.abs(c.y - RIVER) < 30 || Math.abs(a.y - RIVER) < 30;
      if (r <= (a.kind === 't' ? a.range : a.d.range) || (isU && d <= aggro && (sameSide || a.fly || c.fly))) { if (d < bd) { bd = d; best = c; } }
    }
    if (best || !isU) return best;
    // otherwise the nearest enemy tower, princess towers first
    for (const c of E) { if (c.kind !== 't' || !canHit(a, c)) continue; const s = dist(a, c) + (c.tk === 'k' ? 70 : 0) + Math.abs(c.x - a.x) * 0.35; if (s < bd) { bd = s; best = c; } }
    return best;
  }
  function bridgeFor(x) { return Math.abs(x - BR[0]) <= Math.abs(x - BR[1]) ? BR[0] : BR[1]; }
  function stepMove(a, goal, dt) {
    let gx = goal.x, gy = goal.cy != null && !goal.fly ? goal.y : goal.y;
    if (!a.fly) {
      const band = Math.abs(a.y - RIVER) < 30, opp = (a.y - RIVER) * (gy - RIVER) < 0;
      const bx = bridgeFor(band || opp ? (band ? a.x : a.x) : a.x);
      if (opp && !band) { gx = bx; gy = RIVER + (a.y < RIVER ? -28 : 28); if (Math.abs(a.y - gy) < 4 && Math.abs(a.x - bx) < 10) { gx = bx; gy = RIVER + (a.y < RIVER ? 40 : -40); } }
      else if (band) { gx = bx + clamp(goal.x - bx, -10, 10); gy = a.y + (gy > RIVER ? 40 : -40); }
    }
    let dx = gx - a.x, dy = gy - a.y; const d = Math.hypot(dx, dy) || 1;
    const sp = a.d.spd * (a.slow > 0 ? 0.55 : 1) * (a.d.charge && a.run >= 1.4 ? 1.7 : 1) * dt;
    a.x += (dx / d) * Math.min(sp, d); a.y += (dy / d) * Math.min(sp, d);
    if (Math.abs(dx) > 1.5) a.face = dx > 0 ? 1 : -1;
    a.moving = true; a.run += dt;
  }
  function inBounds(a) {
    a.x = clamp(a.x, 18, W - 18); a.y = clamp(a.y, 22, H - 22);
    if (!a.fly && Math.abs(a.y - RIVER) < 26) { const bx = bridgeFor(a.x); a.x = clamp(a.x, bx - BRW / 2 + a.r * 0.4, bx + BRW / 2 - a.r * 0.4); }
  }
  function separate() {
    const n = E.length;
    for (let i = 0; i < n; i++) {
      const a = E[i]; if (a.hp <= 0) continue;
      for (let j = i + 1; j < n; j++) {
        const b = E[j]; if (b.hp <= 0 || a.fly !== b.fly) continue;
        const sa = a.kind === 'u' || (a.kind === 'u'), fixedA = a.kind !== 'u', fixedB = b.kind !== 'u';
        if (fixedA && fixedB) continue;
        const dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy) || 0.01, min = (a.r + b.r) * 0.8;
        if (d >= min) continue;
        const p = (min - d) / d, ma = fixedA ? 0 : fixedB ? 1 : a.team === b.team ? 0.5 : 0.5, mb = fixedB ? 0 : fixedA ? 1 : 0.5;
        if (!fixedA) { a.x -= dx * p * ma; a.y -= dy * p * ma; } if (!fixedB) { b.x += dx * p * mb; b.y += dy * p * mb; }
      }
    }
    for (const e of E) if (e.kind === 'u' && e.hp > 0) inBounds(e);
  }
  function killEntity(e) {
    if (e.kind === 'u' && e.d.revive && !e.rv) { e.rv = 1; e.hp = e.max * 0.45; e.inv = 0.8; fxPuff(e.x, e.y, true); fxRing(e.x, e.y, 40, '#ff9a3a'); return; }
    if (e.kind === 't') {
      e.hp = 0; e.dead = 0.001; shake = 9; fxPuff(e.x, e.cy, true); fxPuff(e.x, e.cy, true); fxRing(e.x, e.cy, 60, '#ffd36b'); sfx.capture(); tg.haptic('heavy');
      const k = e.tk === 'k'; const w = e.team ^ 1; crowns[w] += k ? Math.max(1, 3 - crowns[w]) : 1; if (w === 0) stats.towers++;
      if (!k) { const kk = kingOf(e.team); if (kk) kk.awake = true; }
      refreshCrowns(); if (k) endMatch(w);
      return;
    }
    e.dying = 0.001; e.hp = 0; fxPuff(e.x, e.y - 8, false);
    if (e.kind === 'b') fxPuff(e.x, e.y - 10, true);
  }

  // ---------------- spells
  function updSpell(s, dt) {
    const d = CARDS[s.id]; s.t += dt;
    const foe = (c) => c.hp > 0 && c.team !== s.team && !(c.kind === 't' && c.dead) && Math.hypot(c.x - s.x, (c.cy ?? c.y) - s.y) <= d.radius + c.r * 0.6;
    const hit = (c, dm) => damage({ team: s.team, d: { t: 'a' }, kind: 'x' }, c, dm * (c.kind === 't' ? d.towerK : 1), { spell: 1 });
    if (s.id === 'fireball' && s.step === 0 && s.t >= 0.5) { s.step = 1; shake = 6; fxPuff(s.x, s.y, true); sfx.land(); for (const c of E) if (foe(c)) { hit(c, d.dmg * s.lvm); c.slow = 0; } }
    else if (s.id === 'arrows') { const tt = [0.45, 0.8, 1.15]; if (s.step < 3 && s.t >= tt[s.step]) { s.step++; sfx.land(); for (const c of E) if (foe(c)) { hit(c, (d.dmg * s.lvm) / 3); fxHit(c.x, c.cy ?? c.y, '#e8e0c8'); } } }
    else if (s.id === 'lightning' && s.step === 0 && s.t >= 0.35) {
      s.step = 1; const cand = E.filter(foe).sort((a, b) => b.hp - a.hp).slice(0, d.hits); s.tg = cand.map((c) => ({ x: c.x, y: c.cy ?? c.y }));
      cand.forEach((c) => { hit(c, d.dmg * s.lvm); c.stun = 0.9; fxHit(c.x, c.cy ?? c.y, '#cfe9ff'); }); shake = 5; sfx.land();
      if (!cand.length) s.tg = [{ x: s.x, y: s.y }];
    } else if (s.id === 'freeze' && s.step === 0 && s.t >= 0.4) { s.step = 1; sfx.land(); for (const c of E) if (foe(c)) { c.frozen = d.freeze; hit(c, d.dmg * s.lvm); } }
    const dur = { fireball: 1.15, arrows: 1.7, lightning: 1.1, freeze: 1.6 }[s.id];
    if (s.t >= dur) s.done = 1;
  }

  // ---------------- simulation step
  function update(dt) {
    if (count > 0) { count -= dt; if (count <= 0) { banner(t('go'), '#ffe28a'); } return; }
    if (over) { tickFx(dt); return; }
    clock += dt; left -= dt;
    const rate = ELIXIR_RATE * (left <= DOUBLE_AT ? 2 : 1);
    for (const k of [0, 1]) el[k] = Math.min(10, el[k] + rate * dt);
    botThink(dt);
    for (const e of E.slice()) {
      if (e.dying) { e.dying += dt * 2.2; if (e.dying > 1.2) e.gone = 1; continue; }
      if (e.dead) { e.dead = Math.min(1, e.dead + dt * 0.9); continue; }
      e.flash = Math.max(0, e.flash - dt); e.inv = Math.max(0, (e.inv || 0) - dt);
      if (e.atkT > 0) { e.atkT += dt / 0.42; if (e.atkT >= 1) e.atkT = 0; }
      e.t0 = (e.t0 || 0) + dt;
      if (e.frozen > 0) e.frozen -= dt; if (e.stun > 0) e.stun -= dt; if (e.slow > 0) e.slow -= dt;
      if (e.born) { e.born = Math.min(1, e.born + dt * 3.2); if (e.born >= 1) e.born = 0; }
      if (e.kind === 'b') {
        e.hp -= (e.max / e.d.life) * dt; if (e.hp <= 0) { killEntity(e); continue; }
        if (e.frozen > 0 || e.stun > 0 || e.born) continue;
        if (e.d.spawns) { e.sp -= dt; if (e.sp <= 0) { e.sp = e.d.as; const u = mkUnit(e.team, e.d.spawns, e.x + rnd(-8, 8), e.y + (e.team ? 22 : -22)); u.born = 0.01; e.atkT = 0.0001; fxDust(e.x, e.y, 4); } continue; }
        e.cd -= dt; e.rt -= dt;
        if (!e.tgt || !canHit(e, e.tgt) || reach(e, e.tgt) > e.d.range + 6 || e.rt <= 0) { e.rt = 0.3; e.tgt = nearest(e, e.d.range); }
        if (e.tgt && e.cd <= 0) strike(e, e.tgt);
        continue;
      }
      if (e.kind === 't') {
        if (e.tk === 'k' && !e.awake) { /* sleeping until hit or provoked */ if (E.some((c) => c.kind === 'u' && c.team !== e.team && c.hp > 0 && dist(c, e) < e.range + 10)) e.awake = true; if (!e.awake) continue; }
        if (e.frozen > 0 || e.stun > 0) continue;
        e.cd -= dt; e.rt = (e.rt || 0) - dt;
        if (!e.tgt || !canHit(e, e.tgt) || reach(e, e.tgt) > e.range || e.rt <= 0) { e.rt = 0.25; e.tgt = nearest(e, e.range); }
        if (e.tgt) { e.face = e.tgt.x < e.x ? -1 : 1; if (e.cd <= 0) strike(e, e.tgt); }
        continue;
      }
      // mobile unit
      if (e.hp <= 0) continue;
      if (e.frozen > 0 || e.stun > 0) { e.moving = false; continue; }
      if (e.born) { e.moving = false; continue; }
      e.cd -= dt; e.rt -= dt; e.moving = false;
      if (e.d.heal) { e.heal -= dt; if (e.heal <= 0) { e.heal = 1.5; const m = lvMul(lvlOf(e.team, e.cid)); let tgt = null, bh = 0.97; for (const c of E) if (c.kind === 'u' && c.team === e.team && c !== e && c.hp < c.max * bh && dist(c, e) < 62) { bh = c.hp / c.max; tgt = c; } if (tgt) { tgt.hp = Math.min(tgt.max, tgt.hp + e.d.heal * m); fxRing(tgt.x, tgt.y, 16, '#7cf7a8'); } } }
      if (!e.tgt || !canHit(e, e.tgt) || e.rt <= 0 || e.tgt.kind === 't') { if (e.rt <= 0 || !e.tgt || !canHit(e, e.tgt)) { e.rt = 0.28; e.tgt = pickTarget(e); } }
      const c = e.tgt;
      if (!c) continue;
      if (e.tgt.kind === 't' && e.rt > 0.2 && false) continue;
      if (reach(e, c) <= e.d.range) { e.face = c.x < e.x - 1 ? -1 : c.x > e.x + 1 ? 1 : e.face; if (e.cd <= 0 && e.atkT === 0) strike(e, c); e.run = 0; }
      else stepMove(e, c, dt);
    }
    // projectiles
    for (const p of P) {
      p.t += dt; const alive = p.tgt && p.tgt.hp > 0 && !(p.tgt.kind === 't' && p.tgt.dead); if (alive) { p.tx = p.tgt.x; p.ty = p.tgt.cy ?? p.tgt.y; }
      const dx = p.tx - p.x, dy = p.ty - p.y, d = Math.hypot(dx, dy), st = p.spd * dt;
      if (d <= st + 3) { p.done = 1; if (alive) { damage(p.src, p.tgt, p.dmg, { slow: p.slow }); if (p.splash) splashHit({ team: p.team, d: { t: p.src.d?.t || 'a' }, kind: 'x' }, p.tx, p.ty, p.splash, p.dmg * 0.7); fxHit(p.tx, p.ty, p.k === 'fire' ? '#ffb12e' : p.k === 'ice' ? '#bff0ff' : '#fff'); if (p.k === 'bomb' || p.k === 'fire') fxPuff(p.tx, p.ty, false); } else if (p.splash) { splashHit({ team: p.team, d: { t: 'a' }, kind: 'x' }, p.tx, p.ty, p.splash, p.dmg * 0.7); fxPuff(p.tx, p.ty, false); } }
      else { p.x += (dx / d) * st; p.y += (dy / d) * st; }
    }
    for (const s of S) updSpell(s, dt);
    separate();
    for (const e of E) if (e.hp <= 0 && !e.dying && !(e.kind === 't' && e.dead)) killEntity(e);
    E = E.filter((e) => !e.gone); P = P.filter((p) => !p.done); S = S.filter((s) => !s.done);
    tickFx(dt);
    if (left <= 0 && !over) timeUp();
  }
  function nearest(a, range) { let b = null, bd = 1e9; for (const c of E) { if (!canHit(a, c)) continue; const r = reach(a, c); if (r <= range && r < bd) { bd = r; b = c; } } return b; }
  function tickFx(dt) {
    for (const f of FX) { f.t += dt; if (f.k === 'dust') { f.x += f.vx * dt; f.y += f.vy * dt; f.vy += 30 * dt; } }
    FX = FX.filter((f) => f.t < f.d); for (const f of FL) f.t += dt; FL = FL.filter((f) => f.t < 0.9); shake = Math.max(0, shake - dt * 22);
  }
  function timeUp() {
    const hpSum = (tm_) => towers(tm_).reduce((a, b) => a + Math.max(0, b.hp) / b.max, 0);
    let w = crowns[0] > crowns[1] ? 0 : crowns[1] > crowns[0] ? 1 : -1;
    if (w < 0) { const a = hpSum(0), b = hpSum(1); w = Math.abs(a - b) < 0.02 ? -1 : a > b ? 0 : 1; }
    endMatch(w, true);
  }
  function endMatch(w, timeout) {
    if (over) return; over = true; ended = { win: w === 0 ? 1 : w === 1 ? -1 : 0, crowns: crowns.slice(), stats: { ...stats }, time: Math.round(TIME - left), timeout: !!timeout };
    banner(w === 0 ? t('victory') : w === 1 ? t('defeat') : t('draw'), w === 0 ? '#ffe28a' : w === 1 ? '#ff6b7a' : '#cfd6e8', 3);
    if (w === 0) sfx.win(); else if (w === 1) sfx.lose(); tg.haptic(w === 0 ? 'success' : 'error');
    setTimeout(() => { if (alive) o.onEnd(ended); }, 1900);
  }

  // ---------------- bot
  const STYLES = ['rush', 'defend', 'cycle', 'spell'];
  const bot = { style: STYLES[(Math.random() * 4) | 0], t: rnd(4, 6), lane: Math.random() < 0.5 ? 0 : 1, wait: 0, lastCard: '' };
  const lanePx = (l) => BR[l];
  function botThink(dt) {
    bot.t -= dt; if (bot.t > 0) return;
    const skill = clamp(0.45 + botLv * 0.06, 0.5, 1);
    bot.t = rnd(0.6, 1.2) * (2.0 - skill);
    const h = hands[1].hand.filter((id) => CARDS[id].cost <= el[1]); if (!h.length) return;
    // threat scan: player units that crossed into (or near) the bot half
    const thr = E.filter((e) => e.kind === 'u' && e.team === 0 && e.hp > 0 && e.y < RIVER + 30);
    const pw = (u) => (u.hp / 120 + u.dmg / 30) * (u.cid === 'golem' ? 1.2 : 1);
    const laneThr = [0, 0]; thr.forEach((u) => (laneThr[u.x < 180 ? 0 : 1] += pw(u)));
    const lane = laneThr[0] >= laneThr[1] ? 0 : 1, power = laneThr[lane];
    const mine = E.filter((e) => e.kind === 'u' && e.team === 1 && e.hp > 0);
    if (power > 2.2 + (bot.style === 'defend' ? -0.8 : 0) && Math.random() < skill + 0.1) {
      const enemies = thr.filter((u) => (u.x < 180 ? 0 : 1) === lane), front = enemies.reduce((a, b) => (b.y < a.y ? b : a), enemies[0]);
      const air = enemies.filter((u) => u.fly).length, swarm = enemies.filter((u) => u.max < 260).length, tank = enemies.some((u) => u.max > 800);
      let pick = null, bs = -1;
      for (const id of h) {
        const d = CARDS[id]; let s = rnd(0, 1.5) + (id === bot.lastCard ? -1.2 : 0);
        if (d.g === 'spell') { const hits = enemies.filter((u) => dist(u, front) < d.radius).length; if (id === 'arrows' || id === 'fireball') s += swarm >= 3 && hits >= 3 ? 6 : hits >= 2 && el[1] >= 6 ? 2.5 : -4; else if (id === 'lightning') s += tank ? 3.5 : -2; else if (id === 'freeze') s += power > 5 ? 3 : -3; if (bot.style === 'spell') s += 1.5; }
        else if (d.g === 'building') { s += (tank ? 4 : 2) - (mine.length > 3 ? 1.5 : 0) + (air && d.t !== 'a' ? -4 : 0); }
        else { if (air && d.t === 'g') s -= 5; if (air && d.t === 'a') s += 3; if (tank) s += d.dmg > 100 || d.count > 1 ? 2.5 : 0; if (swarm >= 3 && d.splash) s += 3; if (d.cost <= 3) s += 1; if (bot.style === 'cycle') s += 3 - d.cost * 0.6; }
        if (bot.style === 'rush' && d.cost >= 4) s -= 0.5;
        if (s > bs) { bs = s; pick = id; }
      }
      if (pick) {
        const d = CARDS[pick];
        if (d.g === 'spell') { const hit = enemies.filter((u) => dist(u, front) < d.radius * 1.2); const cx = hit.reduce((a, b) => a + b.x, 0) / (hit.length || 1), cy = hit.reduce((a, b) => a + b.y, 0) / (hit.length || 1); if (deploy(1, pick, hit.length ? cx : front.x, hit.length ? cy : front.y)) bot.lastCard = pick; }
        else {
          const rng = d.range > 60, by = d.g === 'building' ? clamp(front.y - 95, 190, RIVER - 60) : clamp(front.y - (rng ? 85 : 55), 120, RIVER - 40);
          const x = clamp(lanePx(lane) + rnd(-18, 18) + (rng ? (lane ? 14 : -14) : 0) + (skill < 0.7 ? rnd(-25, 25) : 0), 30, W - 30);
          if (deploy(1, pick, x, by)) bot.lastCard = pick;
        }
        return;
      }
    }
    // offence & development
    const reserve = (bot.style === 'defend' ? 7 : bot.style === 'rush' ? 4.2 : 5.5) + (botLv <= 2 ? 1.5 : 0);
    if (el[1] < reserve && el[1] < 9.5) return;
    if (thr.length && power > 1.2 && el[1] < 7) return;
    // spell value on enemy towers / pushes
    const sp = h.filter((id) => CARDS[id].g === 'spell');
    for (const id of sp) { const d = CARDS[id]; const cl = E.filter((e) => e.team === 0 && e.hp > 0 && e.kind === 'u'); let best = null, bn = 0; for (const u of cl) { const n = cl.filter((v) => dist(v, u) < d.radius * 0.9).length; if (n > bn) { bn = n; best = u; } } if (best && bn >= 3 && el[1] >= d.cost + 1 && Math.random() < skill) { if (deploy(1, id, best.x, best.y)) { bot.lastCard = id; return; } } const tw = towers(0).find((tt) => tt.tk === 'p' && !tt.dead && tt.hp < d.dmg * 0.9 * (d.towerK || 0.35) * 3 && tt.hp < tt.max * 0.45); if (tw && (id === 'fireball' || id === 'arrows') && el[1] >= d.cost + 2 && bot.style !== 'defend') { if (deploy(1, id, tw.x, tw.cy)) { bot.lastCard = id; return; } } }
    const nonSpell = h.filter((id) => CARDS[id].g !== 'spell' && id !== bot.lastCard || (CARDS[id].g !== 'spell' && h.length === 1));
    if (!nonSpell.length) return;
    // pick lane: weaker princess tower or keep supporting the active push
    const pushing = mine.filter((u) => u.y > RIVER - 60 || u.y > 150), act = pushing.length ? (pushing[0].x < 180 ? 0 : 1) : null;
    if (act !== null && Math.random() < 0.7) bot.lane = act; else if (Math.random() < 0.55) { const a = towers(0).find((tt) => tt.tk === 'p' && tt.x < 180), b = towers(0).find((tt) => tt.tk === 'p' && tt.x > 180); bot.lane = (a?.hp ?? 0) <= (b?.hp ?? 0) ? 0 : 1; } else bot.lane = Math.random() < 0.5 ? 0 : 1;
    const heavy = nonSpell.filter((id) => CARDS[id].cost >= 4 || CARDS[id].g === 'ground' && CARDS[id].hp > 800), light = nonSpell.filter((id) => CARDS[id].cost <= 3);
    let id;
    if (pushing.length >= 1 && light.length && Math.random() < 0.7) id = light[(Math.random() * light.length) | 0]; // support behind the push
    else if (heavy.length && el[1] >= 5) id = heavy[(Math.random() * heavy.length) | 0];
    else id = nonSpell[(Math.random() * nonSpell.length) | 0];
    const d = CARDS[id];
    if (d.g === 'building') { if (el[1] < 8 && !thr.length) return; deploy(1, id, clamp(lanePx(bot.lane) + rnd(-20, 20), 40, 320), rnd(190, 225)); bot.lastCard = id; return; }
    if (el[1] < d.cost + (bot.style === 'defend' ? 2 : 0)) return;
    const back = d.range > 60 ? rnd(70, 110) : rnd(110, 170);
    if (deploy(1, id, clamp(lanePx(bot.lane) + rnd(-14, 14), 28, W - 28), back)) bot.lastCard = id;
  }

  // ---------------- input & HUD
  let sel = -1, drag = null, ghost = null, hudDirty = null;
  const handEl = hud.querySelector('.ar-hand'), nextEl = hud.querySelector('.ar-next'), efill = hud.querySelector('.ar-ef'), enum_ = hud.querySelector('.ar-en'), ticks = [...eticks.children];
  const cardEls = [];
  const fanum = (n) => (isFa ? String(n).replace(/\d/g, (d) => '۰۱۲۳۴۵۶۷۸۹'[d]) : String(n));
  for (let i = 0; i < 4; i++) {
    const b = document.createElement('button'); b.className = 'ar-card'; b.innerHTML = '<span class="ar-pt"></span><i class="ar-cost"></i><em></em>';
    b.addEventListener('pointerdown', (e) => { if (over || count > 0 || paused) return; e.preventDefault(); const id = hands[0].hand[i]; if (el[0] < CARDS[id].cost) { sfx.tap(); flashNeed(); return; } sel = i; drag = { i, id, moved: false, x0: e.clientX, y0: e.clientY }; ghost = null; paintHand(); try { b.setPointerCapture(e.pointerId); } catch {} });
    handEl.appendChild(b); cardEls.push(b);
  }
  handEl.prepend(nextEl);
  function flashNeed() { efill.parentElement.classList.remove('need'); void efill.offsetWidth; efill.parentElement.classList.add('need'); }
  const pcache = {};
  function paintHand() {
    hands[0].hand.forEach((id, i) => {
      const c = cardEls[i], d = CARDS[id];
      if (c.dataset.id !== id) { c.dataset.id = id; const pt = c.querySelector('.ar-pt'); pt.innerHTML = ''; const cvx = A.cardPortrait(id, 64, 76, 2); const cc = document.createElement('canvas'); cc.width = cvx.width; cc.height = cvx.height; cc.getContext('2d').drawImage(cvx, 0, 0); pt.appendChild(cc); c.style.setProperty('--rc', RARITY[d.r].c); c.title = isFa ? d.fa : d.en; c.querySelector('em').textContent = isFa ? d.fa : d.en; c.querySelector('.ar-cost').textContent = fanum(d.cost); }
      c.classList.toggle('sel', sel === i); c.classList.toggle('off', el[0] < d.cost);
    });
    const nx = hands[0].q[0]; if (nextEl.dataset.id !== nx) { nextEl.dataset.id = nx; nextEl.innerHTML = `<small>${t('next')}</small>`; const cvx = A.cardPortrait(nx, 40, 46, 2); const cc = document.createElement('canvas'); cc.width = cvx.width; cc.height = cvx.height; cc.getContext('2d').drawImage(cvx, 0, 0); nextEl.appendChild(cc); }
  }
  hudDirty = paintHand;
  const mapPt = (e) => { const r = cv.getBoundingClientRect(); return { x: ((e.clientX - r.left) / r.width) * W, y: ((e.clientY - r.top) / r.height) * H, inside: e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom }; };
  const onMove = (e) => { if (!drag) { return; } if (Math.hypot(e.clientX - drag.x0, e.clientY - drag.y0) > 8) drag.moved = true; const p = mapPt(e); ghost = drag.moved && p.inside ? p : null; };
  const onUp = (e) => {
    if (!drag) return; const d = drag; drag = null; const p = mapPt(e);
    if (d.moved) { if (p.inside) { if (deploy(0, d.id, p.x, p.y)) { sel = -1; } else if (zoneOk(0, p.x, p.y, d.id) === false) { tipFlash(); } } else sel = -1; }
    ghost = null; paintHand();
  };
  const tipFlash = () => { floater(W / 2, RIVER + 60, t('tip_deploy'), '#fff'); };
  const onCv = (e) => { if (over || count > 0 || paused || sel < 0 || drag) return; const p = mapPt(e), id = hands[0].hand[sel]; if (deploy(0, id, p.x, p.y)) { sel = -1; paintHand(); } else tipFlash(); };
  window.addEventListener('pointermove', onMove); window.addEventListener('pointerup', onUp); window.addEventListener('pointercancel', onUp);
  cv.addEventListener('pointerdown', onCv);
  const crEls = top.querySelectorAll('.ar-cr');
  function refreshCrowns() { crEls[0].textContent = fanum(crowns[1]); crEls[1].textContent = fanum(crowns[0]); }
  refreshCrowns();
  function banner(txt, c, secs = 1.2) { const b = document.createElement('div'); b.className = 'ar-banner'; b.textContent = txt; b.style.color = c; ov.appendChild(b); setTimeout(() => b.remove(), secs * 1000); }
  function hudTick() {
    const e0 = el[0]; efill.style.width = (e0 / 10) * 100 + '%'; enum_.textContent = fanum(Math.floor(e0));
    ticks.forEach((tk, i) => tk.classList.toggle('on', e0 >= i + 1));
    const m = Math.max(0, Math.ceil(left)), s = m % 60; const clk = top.querySelector('.ar-clock'); clk.textContent = fanum(`${Math.floor(m / 60)}:${String(s).padStart(2, '0')}`); clk.classList.toggle('hot', left <= DOUBLE_AT);
    cardEls.forEach((c, i) => { const id = hands[0].hand[i]; c.classList.toggle('off', el[0] < CARDS[id].cost); });
  }
  top.querySelector('.ar-pause').onclick = () => { if (over) return; paused = true; o.onPause(() => { paused = false; last = performance.now(); }, () => { paused = false; alive = false; cancelAnimationFrame(raf); cleanup(); const r = { win: -1, crowns: crowns.slice(), stats: { ...stats }, time: Math.round(TIME - left), quit: true }; o.onEnd(r); }); };

  // ---------------- render
  function drawEntity(e) {
    if (e.kind === 't') {
      A.drawTower(g, e.tk, { x: e.x, y: e.y, team: e.team, t: clock + e.x, awake: e.awake, atk: e.atkT, destroyed: e.dead, hp: e.hp / e.max, flash: e.flash * 6 });
      return;
    }
    if (e.kind === 'b') { A.drawBuilding(g, e.cid, { x: e.x, y: e.y, team: e.team, t: e.t0, atk: e.atkT, hp: e.hp / e.max, flash: e.flash * 6, alpha: e.born ? e.born : 1, life: e.hp / e.max, aim: e.tgt ? Math.atan2((e.tgt.cy ?? e.tgt.y) - e.y, e.tgt.x - e.x) : undefined }); return; }
    let al = e.dying ? Math.max(0, 1 - e.dying) : e.born ? 0.25 + e.born * 0.75 : 1;
    A.drawUnit(g, e.cid, { x: e.x, y: e.y + (e.born ? (1 - e.born) * -14 : 0), team: e.team, t: e.t0, moving: e.moving, atk: e.atkT, face: e.face, scale: SC * (e.dying ? 1 - e.dying * 0.2 : 1), flash: e.flash * 6, frozen: e.frozen > 0, alpha: al });
  }
  function bar(x, y, w, f, team, big) {
    g.fillStyle = 'rgba(14,6,34,.75)'; g.beginPath(); g.roundRect(x - w / 2 - 1.5, y - 1.5, w + 3, (big ? 7 : 5) + 3, 3); g.fill();
    g.fillStyle = team ? '#ff4d5e' : '#3aa0ff'; g.beginPath(); g.roundRect(x - w / 2, y, Math.max(2, w * clamp(f, 0, 1)), big ? 7 : 5, 2); g.fill();
    g.fillStyle = 'rgba(255,255,255,.35)'; g.fillRect(x - w / 2 + 1, y + 1, Math.max(0, w * clamp(f, 0, 1) - 2), 1.4);
  }
  function draw() {
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    const sx = shake ? rnd(-shake, shake) * 0.5 : 0, sy = shake ? rnd(-shake, shake) * 0.5 : 0; g.save(); g.translate(sx, sy);
    g.drawImage(bg, 0, 0, W, H); A.drawRiverWaves(g, clock);
    if (drag?.moved || sel >= 0) { const id = hands[0].hand[sel >= 0 ? sel : drag?.i]; if (id && CARDS[id].g !== 'spell') { g.save(); g.fillStyle = 'rgba(80,200,255,.12)'; g.fillRect(14, RIVER + 24, W - 28, H - RIVER - 24 - 14); g.setLineDash([6, 5]); g.strokeStyle = 'rgba(255,255,255,.55)'; g.lineWidth = 1.5; g.beginPath(); g.moveTo(14, RIVER + 26); g.lineTo(W - 14, RIVER + 26); g.stroke();
      for (const tw of towers(1)) if (tw.tk === 'p' && tw.dead) { g.fillStyle = 'rgba(80,200,255,.12)'; g.fillRect(tw.x < 180 ? 14 : 180, 190, tw.x < 180 ? 166 : 166, RIVER - 26 - 190); } g.restore(); } }
    const list = E.slice().sort((a, b) => (a.fly - b.fly) * 1000 + a.y - b.y);
    for (const e of list) { if (e.fly) continue; drawEntity(e); }
    for (const e of list) { if (!e.fly) continue; drawEntity(e); }
    for (const e of list) {
      if (e.dying || e.dead) continue;
      if (e.kind === 't') { const w = e.tk === 'k' ? 52 : 40; bar(e.x, e.y + 5, w, e.hp / e.max, e.team, true); g.fillStyle = '#fff'; g.font = '800 8px system-ui'; g.textAlign = 'center'; g.strokeStyle = OUT; g.lineWidth = 2.5; const tx = String(Math.max(0, Math.ceil(e.hp))); g.strokeText(tx, e.x, e.y + 25); g.fillText(tx, e.x, e.y + 25); }
      else if (e.hp < e.max - 0.5) bar(e.x, e.y - (A.SIZE[e.cid]?.h || 30) * SC - 9 - (e.fly ? 0 : 0), clamp(e.r * 2.4, 22, 40), e.hp / e.max, e.team, false);
      if (e.frozen > 0) { g.fillStyle = 'rgba(160,230,255,.9)'; g.font = '700 9px system-ui'; g.textAlign = 'center'; }
    }
    for (const p of P) drawProj(p);
    for (const s of S) drawSpell(s);
    for (const f of FX) drawFx(f);
    g.textAlign = 'center';
    for (const f of FL) { g.globalAlpha = 1 - f.t / 0.9; g.font = '900 12px system-ui'; g.strokeStyle = OUT; g.lineWidth = 3; g.strokeText(f.txt, f.x, f.y - f.t * 26); g.fillStyle = f.c; g.fillText(f.txt, f.x, f.y - f.t * 26); g.globalAlpha = 1; }
    if (ghost && drag?.moved) { const id = drag.id, ok = zoneOk(0, ghost.x, ghost.y, id), d = CARDS[id]; g.save(); g.globalAlpha = ok ? 0.65 : 0.3;
      if (d.g === 'spell') { g.strokeStyle = ok ? '#ffe28a' : '#ff6b7a'; g.lineWidth = 2.5; g.setLineDash([7, 5]); g.beginPath(); g.arc(ghost.x, ghost.y, d.radius, 0, 6.3); g.stroke(); g.fillStyle = 'rgba(255,226,138,.12)'; g.fill(); }
      else if (d.g === 'building') A.drawBuilding(g, id, { x: ghost.x, y: ghost.y, team: 0, t: clock });
      else { const n = d.count; for (let i = 0; i < n; i++) A.drawUnit(g, id, { x: ghost.x + (n === 1 ? 0 : (i / (n - 1) - 0.5) * 22), y: ghost.y, team: 0, t: clock, face: 1, scale: SC }); }
      if (!ok) { g.globalAlpha = 0.9; g.strokeStyle = '#ff6b7a'; g.lineWidth = 3; g.beginPath(); g.moveTo(ghost.x - 10, ghost.y - 10); g.lineTo(ghost.x + 10, ghost.y + 10); g.moveTo(ghost.x + 10, ghost.y - 10); g.lineTo(ghost.x - 10, ghost.y + 10); g.stroke(); } g.restore(); }
    if (count > 0) { const n = Math.ceil(count); g.save(); g.textAlign = 'center'; g.font = '900 70px system-ui'; g.lineWidth = 8; g.strokeStyle = OUT; g.fillStyle = '#ffe28a'; const k = 1 + (count % 1) * 0.3; g.translate(W / 2, H / 2); g.scale(k, k); g.strokeText(fanum(n), 0, 22); g.fillText(fanum(n), 0, 22); g.restore(); }
    g.restore();
  }
  function drawProj(p) {
    g.save(); const h = p.k === 'bomb' ? Math.sin(Math.min(1, p.t * p.spd / Math.max(30, p.d0)) * Math.PI) * 26 : 0; g.translate(p.x, p.y - h); const a = Math.atan2(p.ty - p.y, p.tx - p.x);
    if (p.k === 'arrow') { g.rotate(a); g.strokeStyle = OUT; g.lineWidth = 3.2; g.beginPath(); g.moveTo(-9, 0); g.lineTo(6, 0); g.stroke(); g.strokeStyle = '#f5e6c4'; g.lineWidth = 1.5; g.stroke(); A.poly(g, '#dfe6f5', [9, 0, 4, -2.6, 4, 2.6], 1); A.poly(g, p.team ? RED : BLUE, [-9, 0, -12, -3, -8, 0, -12, 3], 1); }
    else if (p.k === 'ball') { A.ball(g, 0, 0, 4.6, 4.6, '#3a3650', 1.8); }
    else if (p.k === 'bomb') { A.ball(g, 0, 0, 4.8, 4.8, '#2a2a38', 1.8); A.glow(g, 3, -5, 4, '#ffb12e', 0.9); }
    else if (p.k === 'fire') { A.glow(g, 0, 0, 13, '#ff7a1a', 0.85); A.ball(g, 0, 0, 5, 5, '#ffb12e', 1.4); A.ball(g, -1, -1, 2.4, 2.4, '#fff0a0', 0, 0, false); }
    else if (p.k === 'ice') { g.rotate(a); A.poly(g, '#bff0ff', [8, 0, 0, -4, -7, 0, 0, 4], 1.6); A.glow(g, 0, 0, 10, '#9fe6ff', 0.6); }
    else { A.glow(g, 0, 0, 10, '#ff9ae0', 0.8); A.star(g, 0, 0, 4, 5, '#fff', 0.8, 0.45, p.t * 8); }
    g.restore();
  }
  function drawSpell(s) {
    const d = CARDS[s.id];
    if (s.id === 'fireball') {
      if (s.t < 0.5) { const k = s.t / 0.5, y = s.y - (1 - k) * (s.y + 60), x = s.x + (1 - k) * (s.team ? 40 : -40); A.glow(g, x, y, 22, '#ff7a1a', 0.9); A.ball(g, x, y, 9, 9, '#ff9a2a', 2); A.ball(g, x - 1, y - 1, 4.6, 4.6, '#fff0a0', 0, 0, false); A.flame(g, x, y - 6, 12, s.t * 3, 1); g.fillStyle = 'rgba(0,0,0,.25)'; g.beginPath(); g.ellipse(s.x, s.y, d.radius * k * 0.7, d.radius * k * 0.4, 0, 0, 6.3); g.fill(); }
      else A.drawSpellFx(g, 'fireball', { x: s.x, y: s.y, p: (s.t - 0.5) / 0.65, r: d.radius });
    } else if (s.id === 'arrows') A.drawSpellFx(g, 'arrows', { x: s.x, y: s.y, p: s.t / 1.7, r: d.radius, team: s.team });
    else if (s.id === 'lightning') { if (s.t < 0.35) { g.strokeStyle = 'rgba(190,230,255,.7)'; g.lineWidth = 2; g.setLineDash([5, 5]); g.beginPath(); g.arc(s.x, s.y, d.radius, 0, 6.3); g.stroke(); g.setLineDash([]); } else for (const p of s.tg) A.drawSpellFx(g, 'lightning', { x: p.x, y: p.y, p: (s.t - 0.35) / 0.75, r: 34 }); }
    else if (s.id === 'freeze') { if (s.t < 0.4) { g.strokeStyle = 'rgba(190,235,255,.8)'; g.lineWidth = 2; g.beginPath(); g.arc(s.x, s.y, d.radius * (s.t / 0.4), 0, 6.3); g.stroke(); } else A.drawSpellFx(g, 'freeze', { x: s.x, y: s.y, p: (s.t - 0.4) / 1.2, r: d.radius }); }
  }
  function drawFx(f) {
    const k = f.t / f.d; g.save();
    if (f.k === 'ring') { g.globalAlpha = 1 - k; g.strokeStyle = f.c; g.lineWidth = 3 * (1 - k) + 1; g.beginPath(); g.ellipse(f.x, f.y, f.r * (0.3 + k * 0.8), f.r * (0.3 + k * 0.8) * 0.55, 0, 0, 6.3); g.stroke(); }
    else if (f.k === 'dust') { g.globalAlpha = (1 - k) * 0.7; g.fillStyle = f.c || '#d9cdb0'; g.beginPath(); g.arc(f.x, f.y, f.r * (0.6 + k * 0.7), 0, 6.3); g.fill(); }
    else if (f.k === 'hit') { g.globalAlpha = 1 - k; A.star(g, f.x, f.y, 4 + k * 8, 6, f.c, 0, 0.4, k * 2); }
    g.restore();
  }

  // ---------------- main loop
  banner(t('ready_go'), '#fff', 1.6);
  paintHand(); hudTick();
  function frame(now) {
    if (!alive) return; raf = requestAnimationFrame(frame);
    if (!last) last = now; let dt = Math.min(0.05, (now - last) / 1000); last = now;
    if (!paused) { dt *= speedBox.v; const steps = Math.max(1, Math.ceil(dt / 0.034)); for (let i = 0; i < steps; i++) update(dt / steps); }
    draw(); hudTick(); if (!paused && ((now | 0) % 6 === 0)) paintHand();
  }
  raf = requestAnimationFrame(frame);
  function cleanup() { window.removeEventListener('pointermove', onMove); window.removeEventListener('pointerup', onUp); window.removeEventListener('pointercancel', onUp); }
  const api = {
    destroy() { alive = false; cancelAnimationFrame(raf); cleanup(); },
    // test/debug hooks
    deploy, E: () => E, el, crowns, left: () => left, hands, speed: speedBox, over: () => over, ended: () => ended, bot, force: (k, v) => { if (k === 'left') left = v; if (k === 'count') count = v; }, stats,
  };
  return api;
}
