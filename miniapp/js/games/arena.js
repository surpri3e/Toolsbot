// RavenGuard Arena: complete card-battler meta game (login, home, deck, upgrades, shop, chests, missions, rank, profile, history, settings).
import * as A from './royale/art/index.js';
import { CARDS, IDS, RARITY, GROUPS, CHESTS, MISSIONS, ARENAS, arenaOf, lvMul, upNeed, upCoins, MAXLV, xpFor, levelOf, gemsToOpen, DICT, BOTS } from './arena/data.js';
import * as SV from './arena/save.js';
import { createBattle, botDeckFor } from './arena/battle.js';
import { sfx, setSound, confetti } from '../core/fx.js';
import { tg } from '../core/tg.js';
import * as HUB from '../core/hub.js';

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
let cssDone = false;
function ensureCss() { if (cssDone) return; cssDone = true; if (!document.querySelector('link[data-arena]')) { const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = new URL('../../css/arena.css', import.meta.url).href; l.dataset.arena = 1; document.head.appendChild(l); } }

export function mount(host, ctx) {
  ensureCss();
  let S = SV.fresh(), alive = true, battle = null, tab = 'home', splashRaf = 0, loaded = false;
  const me = tg.user();
  const isFa = () => S.lang !== 'en';
  const t = (k) => DICT[isFa() ? 'fa' : 'en'][k] ?? DICT.fa[k] ?? k;
  const num = (n) => { n = Math.round(n); const s = String(n); return isFa() ? s.replace(/\d/g, (d) => '۰۱۲۳۴۵۶۷۸۹'[d]) : s; };
  const cname = (id) => (isFa() ? CARDS[id].fa : CARDS[id].en);
  const root = document.createElement('div'); root.className = 'ar-app'; host.innerHTML = ''; host.appendChild(root);
  const q = (s, r = root) => r.querySelector(s);
  const mk = (html) => { const d = document.createElement('div'); d.innerHTML = html.trim(); return d.firstElementChild; };
  const icon = (n, s = 22) => { const c = document.createElement('canvas'); const d = Math.min(2, devicePixelRatio || 1); c.width = c.height = s * 2 * d; c.style.width = c.style.height = s + 'px'; const g = c.getContext('2d'); g.scale(d, d); A.drawIcon(g, n, s, s, s / 17); return c; };
  const iconHTML = (n, s = 22) => { const c = icon(n, s); return `<img class="ar-ic" width="${s}" height="${s}" src="${c.toDataURL()}">`; };
  const portrait = (id, w, h) => { const src = A.cardPortrait(id, w, h, 2); const c = document.createElement('canvas'); c.width = src.width; c.height = src.height; c.getContext('2d').drawImage(src, 0, 0); c.className = 'ar-pcv'; return c; };
  const applyLang = () => { root.dir = isFa() ? 'rtl' : 'ltr'; root.lang = isFa() ? 'fa' : 'en'; };

  // ---------- generic widgets
  function cardTile(id, o = {}) {
    const d = CARDS[id], c = S.cards[id], lv = c?.lv || 1, need = upNeed(lv);
    const el = mk(`<button class="ar-ct ${o.locked ? 'lock' : ''} ${o.sel ? 'sel' : ''}" style="--rc:${RARITY[d.r].c}"><span class="p"></span><i class="cost">${num(d.cost)}</i>${o.locked ? '' : `<b class="lv">${num(lv)}</b>`}<em>${esc(cname(id))}</em>${o.bar && c ? `<u class="bar"><s style="width:${lv >= MAXLV ? 100 : clamp((c.n / need) * 100, 0, 100)}%"></s><small>${lv >= MAXLV ? t('max') : num(c.n) + '/' + num(need)}</small></u>` : ''}</button>`);
    el.querySelector('.p').appendChild(portrait(id, 72, 86)); if (o.locked) el.insertAdjacentHTML('beforeend', '<span class="lk"></span>');
    if (o.click) el.onclick = () => { sfx.tap(); o.click(id); };
    return el;
  }
  function sheet(html, o = {}) {
    const sh = mk(`<div class="ar-sheet"><div class="ar-card-sheet ${o.cls || ''}">${o.noclose ? '' : `<button class="ar-x" aria-label="close">✕</button>`}${html}</div></div>`);
    root.appendChild(sh); const close = () => { sh.remove(); o.onClose?.(); };
    sh.addEventListener('pointerdown', (e) => { if (e.target === sh && !o.noclose) close(); }); q('.ar-x', sh) && (q('.ar-x', sh).onclick = close);
    return { el: sh, close };
  }
  const toast = (m) => { const x = mk(`<div class="ar-toast">${esc(m)}</div>`); root.appendChild(x); setTimeout(() => x.remove(), 1800); };
  const confirmBox = (msg, yes) => { const s = sheet(`<p class="ar-msg">${esc(msg)}</p><div class="ar-row"><button class="ar-btn red" data-y>${t('yes')}</button><button class="ar-btn" data-n>${t('no')}</button></div>`, { noclose: true }); q('[data-y]', s.el).onclick = () => { s.close(); yes(); }; q('[data-n]', s.el).onclick = s.close; };
  const timeFmt = (ms) => { const s = Math.max(0, Math.ceil(ms / 1000)), h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), x = s % 60; const r = h ? `${h}:${String(m).padStart(2, '0')}:${String(x).padStart(2, '0')}` : `${m}:${String(x).padStart(2, '0')}`; return isFa() ? r.replace(/\d/g, (d) => '۰۱۲۳۴۵۶۷۸۹'[d]) : r; };
  const persist = () => SV.save(S);

  // ---------- splash / login
  function splash() {
    cancelAnimationFrame(splashRaf);
    root.innerHTML = `<div class="ar-splash"><canvas class="hero"></canvas><div class="logo"><h1>${t('app')}</h1><p>${t('tagline')}</p></div><button class="ar-btn big go">${t('login')}</button><div class="ar-langrow"><button data-l="fa">فارسی</button><button data-l="en">English</button></div></div>`;
    applyLang(); const cv = q('.hero'), g = cv.getContext('2d'), dpr = Math.min(2, devicePixelRatio || 1); cv.width = 360 * dpr; cv.height = 300 * dpr;
    const cast = [['knight', 70, 250, 1], ['archer', 290, 250, -1], ['warriorking', 180, 262, 1.1], ['firewizard', 120, 205, 1], ['darkknight', 240, 208, -1], ['dragon', 180, 110, 1.2], ['bats', 62, 120, 1], ['phoenix', 300, 130, -1]];
    const t0 = performance.now(); const sky = g.createLinearGradient(0, 0, 0, 300);
    const loop = (now) => { if (!alive || !q('.hero')) return; splashRaf = requestAnimationFrame(loop); const tt = (now - t0) / 1000; g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, 360, 300);
      A.drawTower(g, 'k', { x: 180, y: 190, team: 0, t: tt, awake: true, atk: (tt % 3) / 3 > 0.8 ? 0.5 : 0 });
      for (const [id, x, y, s] of cast) A.drawUnit(g, id, { x, y: y + Math.sin(tt * 2 + x) * (id === 'dragon' || id === 'bats' || id === 'phoenix' ? 6 : 0), team: x > 180 ? 1 : 0, t: tt, moving: false, atk: id === 'knight' ? ((tt % 2) / 2 > 0.7 ? (tt % 2 / 2 - 0.7) / 0.3 : 0) : 0, face: x > 180 ? -1 : 1, scale: s * 1.1 }); };
    splashRaf = requestAnimationFrame(loop);
    q('.go').onclick = async () => { sfx.home(); cancelAnimationFrame(splashRaf); if (!S.name) S.name = me.name || (isFa() ? 'بازیکن' : 'Player'); persist(); render(); };
    root.querySelectorAll('[data-l]').forEach((b) => (b.onclick = () => { S.lang = b.dataset.l; persist(); splash(); }));
  }

  // ---------- frame (top bar + nav)
  function render(keepScroll) {
    applyLang(); cancelAnimationFrame(splashRaf);
    SV.ensureDaily(S);
    const lvl = SV.plvl(S), lo = xpFor(lvl), hi = xpFor(lvl + 1), pct = clamp(((S.xp - lo) / (hi - lo)) * 100, 0, 100);
    root.innerHTML = `<div class="ar-bar"><button class="ar-exit" aria-label="exit">${isFa() ? '›' : '‹'}</button><div class="ar-lvl"><b>${num(lvl)}</b><u><s style="width:${pct}%"></s></u></div><div class="ar-res"><span>${iconHTML('trophy', 18)}${num(S.tr)}</span><span>${iconHTML('coin', 18)}${num(S.coins)}</span><span>${iconHTML('gem', 18)}${num(S.gems)}</span></div></div><div class="ar-main"></div><nav class="ar-nav">${[['shop', 'coin'], ['cards', 'cards'], ['home', 'sword'], ['rank', 'trophy'], ['profile', 'shield']].map(([k, ic]) => `<button data-t="${k}" class="${tab === k ? 'on' : ''}">${iconHTML(ic, 26)}<span>${t(k === 'home' ? 'battle' : k)}</span></button>`).join('')}</nav>`;
    q('.ar-exit').onclick = () => { SV.flush(); ctx.exit(); };
    root.querySelectorAll('.ar-nav button').forEach((b) => (b.onclick = () => { sfx.tap(); tab = b.dataset.t; render(); }));
    ({ home: viewHome, shop: viewShop, cards: viewCards, rank: viewRank, profile: viewProfile })[tab](q('.ar-main'));
  }

  // ---------- HOME
  function viewHome(m) {
    const ar = ARENAS[arenaOf(S.tr)], nextAr = ARENAS[arenaOf(S.tr) + 1], claim = S.mis.list.filter((x, i) => !x.c && x.h >= MISSIONS.find((d) => d.k === x.k).need).length;
    m.innerHTML = `<div class="ar-arena"><canvas class="ar-aview"></canvas><div class="an"><small>${t('league')}</small><b>${esc(isFa() ? ar.fa : ar.en)}</b><em>${num(S.tr)} ${nextAr ? '/ ' + num(nextAr.at) : ''}</em></div></div>
    <button class="ar-btn big fight">${iconHTML('sword', 26)} ${t('battle')}</button>
    <h3>${t('chests')}</h3><div class="ar-chests"></div>
    <div class="ar-row"><button class="ar-btn sm mis">${iconHTML('fire', 20)} ${t('missions')}${claim ? `<i class="dot">${num(claim)}</i>` : ''}</button><button class="ar-btn sm hist">${iconHTML('crown', 20)} ${t('history')}</button></div>
    <h3>${t('deck')}</h3><div class="ar-deck mini"></div>`;
    const av = q('.ar-aview', m), g = av.getContext('2d'), dpr = Math.min(2, devicePixelRatio || 1); av.width = 360 * dpr; av.height = 110 * dpr; g.scale(dpr, dpr);
    const bgc = A.arenaBackground(1); g.drawImage(bgc, 0, 200, 360, 120, 0, 0, 360, 110); A.drawTower(g, 'p', { x: 70, y: 96, team: 0, t: 0, awake: true }); A.drawTower(g, 'p', { x: 290, y: 96, team: 1, t: 0, awake: true }); A.drawUnit(g, S.deck[0], { x: 140, y: 100, team: 0, t: 1, face: 1, scale: 1 }); A.drawUnit(g, S.deck[1], { x: 220, y: 100, team: 1, t: 1, face: -1, scale: 1 });
    q('.fight', m).onclick = () => { sfx.home(); startBattle(); };
    q('.mis', m).onclick = missionsSheet; q('.hist', m).onclick = historySheet;
    const dk = q('.ar-deck', m); S.deck.forEach((id) => dk.appendChild(cardTile(id, { click: () => { tab = 'cards'; render(); } })));
    paintChests(q('.ar-chests', m));
  }
  const chestReady = (c) => c.st && Date.now() >= c.st + CHESTS[c.k].time * 1000;
  function paintChests(box) {
    box.innerHTML = '';
    S.chests.forEach((c, i) => {
      const b = mk(`<button class="ar-slot ${c ? (chestReady(c) ? 'ready' : c.st ? 'run' : '') : 'empty'}"></button>`);
      if (!c) b.innerHTML = `<small>${t('empty_slot')}</small>`;
      else { const cv = document.createElement('canvas'); cv.width = 160; cv.height = 140; const g = cv.getContext('2d'); A.drawChest(g, c.k, { x: 80, y: 112, s: 1.05, t: 0, open: chestReady(c) ? 0.18 : 0, glow: chestReady(c) ? 0.6 : 0 }); b.appendChild(cv); b.insertAdjacentHTML('beforeend', `<small data-tm>${chestReady(c) ? t('tap_open') : c.st ? timeFmt(c.st + CHESTS[c.k].time * 1000 - Date.now()) : timeFmt(CHESTS[c.k].time * 1000)}</small>`); b.onclick = () => chestSheet(i); }
      box.appendChild(b);
    });
  }
  function chestSheet(i) {
    const c = S.chests[i]; if (!c) return; const def = CHESTS[c.k], ready = chestReady(c), running = S.chests.some((x) => x && x.st && !chestReady(x));
    if (ready) return openChest(i);
    const left = c.st ? c.st + def.time * 1000 - Date.now() : def.time * 1000, cost = gemsToOpen(left);
    const s = sheet(`<h2>${isFa() ? def.fa : def.en}</h2><div class="ar-chestbig"></div><p class="ar-msg">${c.st ? t('opening') + ' · ' + timeFmt(left) : timeFmt(def.time * 1000)}</p><div class="ar-row">${!c.st ? `<button class="ar-btn green" data-s ${running ? 'disabled' : ''}>${t('unlock')}</button>` : ''}<button class="ar-btn gold" data-i>${iconHTML('gem', 18)} ${num(cost)} · ${t('instant')}</button></div>`);
    const cv = document.createElement('canvas'); cv.width = 240; cv.height = 190; A.drawChest(cv.getContext('2d'), c.k, { x: 120, y: 150, s: 1.5, t: 0 }); q('.ar-chestbig', s.el).appendChild(cv);
    const st = q('[data-s]', s.el); if (st) st.onclick = () => { c.st = Date.now(); persist(); s.close(); render(); };
    q('[data-i]', s.el).onclick = () => { if (S.gems < cost) { toast(t('need_gems')); return; } S.gems -= cost; c.st = Date.now() - def.time * 1000; persist(); s.close(); openChest(i); };
  }
  function openChest(i) {
    const c = S.chests[i]; if (!c) return; const res = SV.rollChest(c.k, S); S.chests[i] = null; persist(); sfx.coin();
    const s = sheet(`<h2>${isFa() ? CHESTS[c.k].fa : CHESTS[c.k].en}</h2><canvas class="ar-copen" width="300" height="230"></canvas><div class="ar-loot" hidden></div><button class="ar-btn green" data-ok hidden>${t('collect')}</button>`, { noclose: true });
    const cv = q('.ar-copen', s.el), g = cv.getContext('2d'); const t0 = performance.now();
    const loop = (now) => { if (!s.el.isConnected) return; const tt = (now - t0) / 1000, op = clamp((tt - 0.5) / 0.9, 0, 1); g.clearRect(0, 0, 300, 230); const sh = tt < 0.5 ? Math.sin(tt * 50) * 3 : 0; A.drawChest(g, c.k, { x: 150 + sh, y: 180, s: 1.7, t: tt, open: op, glow: 0.4 }); if (tt < 2.2) requestAnimationFrame(loop); else done(); };
    let fin = false; const done = () => { if (fin) return; fin = true; const loot = q('.ar-loot', s.el); loot.hidden = false; q('[data-ok]', s.el).hidden = false; cv.style.display = 'none';
      loot.innerHTML = `<div class="ar-coins">${iconHTML('coin', 24)} +${num(res.coins)} ${res.gems ? `&nbsp; ${iconHTML('gem', 24)} +${num(res.gems)}` : ''}</div><div class="ar-lootgrid"></div>`;
      const gr = q('.ar-lootgrid', loot); Object.keys(res.got).forEach((id, k) => { const tl = cardTile(id, {}); tl.style.animationDelay = k * 60 + 'ms'; tl.classList.add('pop'); tl.insertAdjacentHTML('beforeend', `<span class="x">×${num(res.got[id])}</span>${res.fresh.includes(id) ? `<span class="nw">${t('new_card')}</span>` : ''}`); gr.appendChild(tl); }); confetti(root, 60); sfx.win(); tg.haptic('success'); };
    requestAnimationFrame(loop); cv.onclick = done; q('[data-ok]', s.el).onclick = () => { s.close(); render(); };
  }
  function missionsSheet() {
    const s = sheet(`<h2>${t('missions')}</h2><div class="ar-mlist"></div>`);
    const L = q('.ar-mlist', s.el);
    S.mis.list.forEach((m, i) => { const d = MISSIONS.find((x) => x.k === m.k), ok = m.h >= d.need; const r = mk(`<div class="ar-m ${m.c ? 'done' : ''}"><div><b>${esc(isFa() ? d.fa : d.en)}</b><u><s style="width:${clamp((m.h / d.need) * 100, 0, 100)}%"></s></u><small>${num(Math.min(m.h, d.need))}/${num(d.need)}</small></div><button class="ar-btn sm ${ok && !m.c ? 'gold' : ''}" ${ok && !m.c ? '' : 'disabled'}>${m.c ? t('claimed') : `${iconHTML('coin', 16)}${num(d.coins)}${d.gems ? ` ${iconHTML('gem', 16)}${num(d.gems)}` : ''}`}</button></div>`); q('button', r).onclick = () => { if (SV.claimMission(S, i)) { sfx.coin(); s.close(); missionsSheet(); render(); } }; L.appendChild(r); });
  }
  function historySheet() {
    const rows = S.hist.map((h) => `<div class="ar-h ${h.w > 0 ? 'w' : h.w < 0 ? 'l' : 'd'}"><b>${h.w > 0 ? t('victory') : h.w < 0 ? t('defeat') : t('draw')}</b><span>${esc(h.b)}</span><span>${num(h.c0)} - ${num(h.c1)} ${iconHTML('crown', 14)}</span><span>${h.d >= 0 ? '+' : ''}${num(h.d)} ${iconHTML('trophy', 14)}</span></div>`).join('') || `<p class="ar-msg">${t('no_hist')}</p>`;
    sheet(`<h2>${t('history')}</h2><div class="ar-hist">${rows}</div>`);
  }

  // ---------- CARDS
  function viewCards(m) {
    m.innerHTML = `<h3>${t('deck')} <small>${num(S.deck.length)}/8</small></h3><div class="ar-deck"></div><h3>${t('collection')} <small>${num(Object.keys(S.cards).length)}/${num(IDS.length)}</small></h3><div class="ar-grid"></div>`;
    const dk = q('.ar-deck', m); S.deck.forEach((id) => dk.appendChild(cardTile(id, { bar: 1, click: detail })));
    const gr = q('.ar-grid', m); const order = (id) => ['ground', 'air', 'spell', 'building'].indexOf(CARDS[id].g) * 100 + CARDS[id].cost;
    for (const grp of ['ground', 'air', 'spell', 'building']) { gr.insertAdjacentHTML('beforeend', `<h4>${isFa() ? GROUPS[grp].fa : GROUPS[grp].en}</h4>`); const box = mk('<div class="ar-sub"></div>'); gr.appendChild(box); IDS.filter((id) => CARDS[id].g === grp).sort((a, b) => order(a) - order(b)).forEach((id) => box.appendChild(cardTile(id, { locked: !S.cards[id], bar: !!S.cards[id], sel: S.deck.includes(id), click: detail }))); }
  }
  function statLines(id, lv) {
    const d = CARDS[id], m = lvMul(lv), L = [];
    if (d.g === 'spell') { L.push([t('dmg'), Math.round(d.dmg * m)], [t('range'), d.radius]); if (d.freeze) L.push(['❄', d.freeze + 's']); if (d.hits) L.push(['⚡', '×' + d.hits]); }
    else { L.push([t('hp'), Math.round(d.hp * m)]); if (d.dmg) L.push([t('dmg'), Math.round(d.dmg * m)]); if (d.g !== 'building') L.push([t('speed'), d.spd < 30 ? (isFa() ? 'کند' : 'Slow') : d.spd < 50 ? (isFa() ? 'متوسط' : 'Medium') : d.spd < 70 ? (isFa() ? 'تند' : 'Fast') : (isFa() ? 'خیلی تند' : 'Very fast')]); if (d.range) L.push([t('range'), d.range > 60 ? (isFa() ? 'دور' : 'Long') : (isFa() ? 'نزدیک' : 'Melee')]); L.push([t('target'), d.t === 'a' ? t('t_a') : d.t === 'b' ? t('t_b') : t('t_g')]); if (d.count > 1) L.push([t('count'), '×' + d.count]); if (d.life) L.push([t('life'), d.life + 's']); }
    L.push([t('rarity'), isFa() ? RARITY[d.r].fa : RARITY[d.r].en]); return L;
  }
  function detail(id) {
    const c = S.cards[id], d = CARDS[id], lv = c?.lv || 1, inDeck = S.deck.includes(id);
    const s = sheet(`<div class="ar-det" style="--rc:${RARITY[d.r].c}"><div class="pt"></div><h2>${esc(cname(id))} <small>${isFa() ? GROUPS[d.g].fa : GROUPS[d.g].en}</small></h2><p class="ar-msg">${esc(isFa() ? d.d_fa : d.d_en)}</p><div class="ar-stats"></div><div class="ar-act"></div></div>`);
    const big = A.cardPortrait(id, 150, 170, 2), cv = document.createElement('canvas'); cv.width = big.width; cv.height = big.height; cv.getContext('2d').drawImage(big, 0, 0); cv.className = 'big'; q('.pt', s.el).appendChild(cv);
    const stats = q('.ar-stats', s.el), cur = statLines(id, lv), nxt = c && lv < MAXLV ? statLines(id, lv + 1) : null;
    stats.innerHTML = `<div><span>${t('cost')}</span><b>${iconHTML('elixir', 16)} ${num(d.cost)}</b></div>` + cur.map((r, i) => `<div><span>${r[0]}</span><b>${typeof r[1] === 'number' ? num(r[1]) : r[1]}${nxt && nxt[i][1] !== r[1] && typeof r[1] === 'number' ? ` <em class="up">→ ${num(nxt[i][1])}</em>` : ''}</b></div>`).join('');
    const act = q('.ar-act', s.el);
    if (!c) { act.innerHTML = `<p class="ar-msg">${iconHTML('lock', 18)} ${t('locked')} — ${t('chests')}</p>`; return; }
    if (lv < MAXLV) { const bad = SV.canUpgrade(S, id); act.innerHTML = `<div class="ar-pg"><u><s style="width:${clamp((c.n / upNeed(lv)) * 100, 0, 100)}%"></s></u><small>${num(c.n)}/${num(upNeed(lv))}</small></div><button class="ar-btn gold" data-u ${bad ? 'disabled' : ''}>${t('up_to')} ${num(lv + 1)} · ${iconHTML('coin', 18)} ${num(upCoins(lv))}</button>`; q('[data-u]', act).onclick = () => { if (SV.upgrade(S, id)) { sfx.win(); tg.haptic('success'); s.close(); render(); detail(id); } }; if (bad) act.insertAdjacentHTML('beforeend', `<small class="warn">${bad === 'cards' ? t('need_cards') : t('need_coins')}</small>`); }
    else act.innerHTML = `<p class="ar-msg">${t('max')}</p>`;
    if (!inDeck) { act.insertAdjacentHTML('beforeend', `<button class="ar-btn green" data-use>${t('use')}</button>`); q('[data-use]', act).onclick = () => { s.close(); swapSheet(id); }; }
    else act.insertAdjacentHTML('beforeend', `<small class="ok">✓ ${t('in_deck')}</small>`);
  }
  function swapSheet(newId) {
    const s = sheet(`<h2>${t('use')} → ${esc(cname(newId))}</h2><div class="ar-deck"></div>`); const dk = q('.ar-deck', s.el);
    S.deck.forEach((id) => dk.appendChild(cardTile(id, { click: () => { S.deck[S.deck.indexOf(id)] = newId; persist(); s.close(); sfx.tap(); render(); } })));
  }

  // ---------- SHOP
  function viewShop(m) {
    const offers = SV.dailyOffers(S);
    m.innerHTML = `<h3>${t('daily_offers')}</h3><div class="ar-offers"></div><h3>${t('chest_shop')}</h3><div class="ar-cshop"></div><h3>${t('coin_pack')}</h3><div class="ar-packs"></div>`;
    const ob = q('.ar-offers', m);
    offers.forEach((o, i) => { const done = S.shop.bought.includes(i), w = mk(`<div class="ar-off"><div class="t"></div><b>×${num(o.n)}</b><button class="ar-btn sm ${done ? '' : 'gold'}" ${done ? 'disabled' : ''}>${done ? t('bought') : iconHTML('coin', 16) + ' ' + num(o.price)}</button></div>`); q('.t', w).appendChild(cardTile(id_(o), { click: detail })); q('button', w).onclick = () => { if (S.coins < o.price) return toast(t('need_coins')); S.coins -= o.price; SV.addCards(S, o.id, o.n); S.shop.bought.push(i); persist(); sfx.coin(); render(); }; ob.appendChild(w); });
    const cs = q('.ar-cshop', m);
    for (const [k, d] of Object.entries(CHESTS)) { const w = mk(`<div class="ar-cs"><canvas width="120" height="104"></canvas><b>${isFa() ? d.fa : d.en}</b><button class="ar-btn sm gold">${iconHTML('gem', 16)} ${num(d.price)}</button></div>`); A.drawChest(q('canvas', w).getContext('2d'), k, { x: 60, y: 86, s: 0.8, t: 0 }); q('button', w).onclick = () => { const slot = S.chests.findIndex((x) => !x); if (slot < 0) return toast(t('chest_full')); if (S.gems < d.price) return toast(t('need_gems')); S.gems -= d.price; S.chests[slot] = { k, st: 0 }; persist(); sfx.coin(); render(); }; cs.appendChild(w); }
    const pk = q('.ar-packs', m);
    [[10, 300], [30, 1000], [100, 3800]].forEach(([gm, co]) => { const w = mk(`<button class="ar-pack">${iconHTML('coin', 30)}<b>${num(co)}</b><span>${iconHTML('gem', 16)} ${num(gm)}</span></button>`); w.onclick = () => { if (S.gems < gm) return toast(t('need_gems')); S.gems -= gm; S.coins += co; persist(); sfx.coin(); render(); }; pk.appendChild(w); });
  }
  const id_ = (o) => o.id;

  // ---------- RANK
  function viewRank(m) {
    const ai = arenaOf(S.tr);
    m.innerHTML = `<h3>${t('league')}</h3><div class="ar-ladder">${ARENAS.map((a, i) => `<div class="ar-lg ${i === ai ? 'on' : ''} ${S.tr >= a.at ? 'ok' : ''}"><b>${esc(isFa() ? a.fa : a.en)}</b><span>${iconHTML('trophy', 14)} ${num(a.at)}+</span></div>`).reverse().join('')}</div><h3>${t('top_players')}</h3><div class="ar-top10"><p class="ar-msg">…</p></div>`;
    HUB.arenaTop().then((r) => { const box = q('.ar-top10', m); if (!box) return; if (!r?.ok || !r.top) { box.innerHTML = `<p class="ar-msg">${t('offline_rank')}</p>`; return; }
      box.innerHTML = r.top.map((p, i) => `<div class="ar-r ${p.me ? 'me' : ''}"><i>${num(i + 1)}</i><b>${esc(p.name)}</b><span>${num(p.lvl || 1)}</span><em>${iconHTML('trophy', 14)} ${num(p.tr)}</em></div>`).join('') || `<p class="ar-msg">${t('no_hist')}</p>`; if (r.rank) box.insertAdjacentHTML('beforeend', `<div class="ar-r me"><i>${num(r.rank)}</i><b>${esc(S.name)}</b><span>${num(SV.plvl(S))}</span><em>${iconHTML('trophy', 14)} ${num(S.tr)}</em></div>`); });
  }

  // ---------- PROFILE
  function viewProfile(m) {
    const lvl = SV.plvl(S), wr = S.st.p ? Math.round((S.st.w / S.st.p) * 100) : 0;
    m.innerHTML = `<div class="ar-prof"><div class="av">${me.photo ? `<img src="${esc(me.photo)}" referrerpolicy="no-referrer">` : `<span>${esc((S.name || '?')[0])}</span>`}</div><h2>${esc(S.name)}</h2><small>${t('level')} ${num(lvl)} · ${esc(isFa() ? ARENAS[arenaOf(S.tr)].fa : ARENAS[arenaOf(S.tr)].en)}</small></div>
    <div class="ar-stat4"><div><b>${num(S.st.p)}</b><span>${t('played')}</span></div><div><b>${num(S.st.w)}</b><span>${t('won')}</span></div><div><b>${num(wr)}%</b><span>${t('win_rate')}</span></div><div><b>${num(S.st.t)}</b><span>${t('towers')}</span></div><div><b>${num(S.best)}</b><span>${t('best')}</span></div><div><b>${num(S.st.c)}</b><span>${t('crowns')}</span></div></div>
    <div class="ar-row"><button class="ar-btn sm hist">${t('history')}</button><button class="ar-btn sm set">${iconHTML('gear', 18)} ${t('settings')}</button></div>`;
    q('.hist', m).onclick = historySheet; q('.set', m).onclick = settingsSheet;
  }
  function settingsSheet() {
    const s = sheet(`<h2>${t('settings')}</h2><label class="ar-set">${t('name')}<input maxlength="20" value="${esc(S.name)}"></label><div class="ar-set">${t('language')}<span><button data-l="fa" class="${isFa() ? 'on' : ''}">فارسی</button><button data-l="en" class="${isFa() ? '' : 'on'}">English</button></span></div><div class="ar-set">${t('sound')}<span><button data-s="1" class="${S.sound ? 'on' : ''}">${t('on')}</button><button data-s="0" class="${S.sound ? '' : 'on'}">${t('off')}</button></span></div><button class="ar-btn red sm" data-r>${t('reset')}</button>`);
    q('input', s.el).onchange = (e) => { S.name = e.target.value.trim().slice(0, 20) || S.name; persist(); render(); };
    s.el.querySelectorAll('[data-l]').forEach((b) => (b.onclick = () => { S.lang = b.dataset.l; persist(); s.close(); render(); settingsSheet(); }));
    s.el.querySelectorAll('[data-s]').forEach((b) => (b.onclick = () => { S.sound = b.dataset.s === '1'; setSound(S.sound); persist(); s.el.querySelectorAll('[data-s]').forEach((x) => x.classList.toggle('on', x === b)); }));
    q('[data-r]', s.el).onclick = () => confirmBox(t('reset_q'), () => { const keep = { name: S.name, lang: S.lang, sound: S.sound }; S = { ...SV.fresh(), ...keep }; persist(); s.close(); tab = 'home'; render(); });
  }

  // ---------- BATTLE FLOW
  function botLevelFor() { const base = clamp(1 + Math.floor(S.tr / 350), 1, 9), avg = SV.deckAvg(S); return clamp(Math.round((base + avg) / 2 + (Math.random() < 0.3 ? 1 : 0) - (Math.random() < 0.3 ? 1 : 0)), 1, 9); }
  function startBattle() {
    if (S.deck.length < 8) return toast(t('deck_min'));
    const botLv = botLevelFor(), bn = BOTS[(Math.random() * BOTS.length) | 0], bname = isFa() ? bn[0] : bn[1], plv = SV.plvl(S);
    root.innerHTML = `<div class="ar-match"><canvas class="mv" width="320" height="160"></canvas><h2>${t('searching')}</h2><p class="ar-msg">${S.seen ? '' : t('tutorial')}</p></div>`;
    const g = q('.mv').getContext('2d'); let k = 0; const loop = () => { if (!q('.mv') || !alive) return; k += 0.04; g.clearRect(0, 0, 320, 160); A.drawUnit(g, S.deck[0], { x: 90 - Math.max(0, 1 - k) * 80, y: 130, team: 0, t: k, face: 1, scale: 2.3 }); A.drawUnit(g, 'darkknight', { x: 230 + Math.max(0, 1 - k) * 80, y: 130, team: 1, t: k, face: -1, scale: 1.9 }); g.font = '900 34px system-ui'; g.textAlign = 'center'; g.fillStyle = '#ffe28a'; g.strokeStyle = '#1b1230'; g.lineWidth = 6; g.strokeText('VS', 160, 100); g.fillText('VS', 160, 100); requestAnimationFrame(loop); }; loop();
    q('h2').insertAdjacentHTML('afterend', `<div class="vs"><b>${esc(S.name)}</b><i>${t('vs')}</i><b>${esc(bname)}</b></div>`);
    setTimeout(() => { if (!alive) return; S.seen = 1; const bd = botDeckFor(S.tr);
      root.innerHTML = ''; const bh = document.createElement('div'); bh.className = 'ar-bh'; root.appendChild(bh);
      const tmv = Math.pow(1.07, Math.min(12, plv - 1)), bmv = Math.pow(1.07, (botLv - 1) * 1.5);
      battle = createBattle(bh, { t, deck: S.deck.slice(), lv: (id) => S.cards[id]?.lv || 1, botLv, botName: bname, meName: S.name, tm: tmv, bm: bmv, trophies: S.tr, isFa: isFa(), botDeck: bd,
        onPause: (resume, quit) => { const s = sheet(`<h2>${t('pause')}</h2><div class="ar-row"><button class="ar-btn green" data-r>${t('resume')}</button><button class="ar-btn red" data-q>${t('leave')}</button></div>`, { noclose: true }); q('[data-r]', s.el).onclick = () => { s.close(); resume(); }; q('[data-q]', s.el).onclick = () => { s.close(); confirmBox(t('leave_q'), () => { quit(); }); }; },
        onEnd: (r) => finishBattle(r, bname) });
      window.__arena = battle;
    }, 1700);
  }
  function finishBattle(r, bname) {
    battle?.destroy(); battle = null; window.__arena = null;
    const w = r.win, c0 = r.crowns[0], c1 = r.crowns[1], tr0 = S.tr;
    let dt = w > 0 ? 30 + c0 * 3 : w < 0 ? -(S.tr >= 600 ? 24 : S.tr >= 250 ? 18 : S.tr >= 80 ? 12 : 0) : 0; if (S.tr + dt < 0) dt = -S.tr;
    const coins = w > 0 ? 45 + c0 * 18 : w === 0 ? 20 : 12 + c0 * 6, xp = w > 0 ? 40 + c0 * 6 : w === 0 ? 20 : 14 + c0 * 4;
    S.tr += dt; S.best = Math.max(S.best, S.tr); S.coins += coins; const lu = SV.grantXp(S, xp);
    S.st.p++; if (w > 0) S.st.w++; S.st.t += r.stats.towers; S.st.c += c0;
    SV.missionEvent(S, 'play'); if (w > 0) SV.missionEvent(S, 'win'); SV.missionEvent(S, 'deploy', r.stats.deploy); SV.missionEvent(S, 'towers', r.stats.towers); SV.missionEvent(S, 'spell', r.stats.spell); SV.missionEvent(S, 'air', r.stats.air); SV.missionEvent(S, 'crowns', c0);
    let chest = null; if (w > 0) { const slot = S.chests.findIndex((x) => !x); if (slot >= 0) { chest = SV.randomChestKind(); S.chests[slot] = { k: chest, st: 0 }; } else chest = 'full'; }
    S.hist.unshift({ w, c0, c1, d: dt, b: bname, ts: Date.now() }); S.hist = S.hist.slice(0, 12); persist();
    HUB.arenaSubmit(S.tr, S.name, SV.plvl(S));
    render();
    const title = w > 0 ? t('victory') : w < 0 ? t('defeat') : t('draw');
    const s = sheet(`<div class="ar-end ${w > 0 ? 'win' : w < 0 ? 'lose' : ''}"><h1>${title}</h1><div class="ar-crowns"><div class="me">${iconHTML('crown', 34)}<b>${num(c0)}</b></div><div class="foe">${iconHTML('crown', 34)}<b>${num(c1)}</b></div></div><div class="ar-rw"><span>${iconHTML('trophy', 22)} ${dt >= 0 ? '+' : ''}${num(dt)}</span><span>${iconHTML('coin', 22)} +${num(coins)}</span><span>XP +${num(xp)}</span></div>${chest ? `<p class="ar-msg">${chest === 'full' ? t('chest_full') : `${t('chest_won')}: ${isFa() ? CHESTS[chest].fa : CHESTS[chest].en}`}</p>` : ''}${lu ? `<p class="ar-msg gold">${t('level_up')} ${num(lu.to)} · ${iconHTML('gem', 16)} +${num(lu.gems)}</p>` : ''}<div class="ar-row"><button class="ar-btn" data-h>${t('home')}</button><button class="ar-btn green" data-a>${t('rematch')}</button></div></div>`, { noclose: true });
    if (w > 0) { confetti(root, 90); }
    q('[data-h]', s.el).onclick = () => { s.close(); render(); }; q('[data-a]', s.el).onclick = () => { s.close(); startBattle(); };
  }

  // ---------- boot
  root.innerHTML = '<div class="ar-splash"><div class="logo"><h1>…</h1></div></div>';
  const tick = setInterval(() => { const box = q('.ar-chests'); if (box && !q('.ar-sheet')) { box.querySelectorAll('.ar-slot').forEach((b, i) => { const c = S.chests[i]; if (!c) return; const tm = b.querySelector('[data-tm]'); if (c.st && tm) { if (chestReady(c)) { paintChests(box); } else tm.textContent = timeFmt(c.st + CHESTS[c.k].time * 1000 - Date.now()); } }); } }, 1000);
  SV.load().then((s) => { if (!alive) return; S = s; loaded = true; setSound(S.sound !== false); SV.ensureDaily(S); persist(); (S.name ? render : splash)(); });
  window.__arenaApp = { S: () => S, startBattle, render, go: (t2) => { tab = t2; render(); }, setTab: (x) => { tab = x; } };
  return () => { alive = false; clearInterval(tick); cancelAnimationFrame(splashRaf); battle?.destroy(); SV.flush(); window.__arena = null; host.innerHTML = ''; };
}
