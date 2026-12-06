// Icons and card portraits (all drawn procedurally, one distinct picture per card).
import { OUT, TAU, BLUE, RED, clamp, rrect, poly, ball, glow, star, flame, shadow, seed } from './helpers.js';
import { drawUnit, SIZE } from './units.js';
import { drawBuilding, drawSpellFx } from './world.js';

export const ART_IDS = {
  ground: ['knight', 'archer', 'golem', 'goblin', 'skeleton', 'darkknight', 'bomber', 'icewarrior', 'armored', 'warriorking', 'firewizard'],
  air: ['dragon', 'bats', 'phoenix', 'fairy', 'gargoyle'],
  spell: ['fireball', 'arrows', 'lightning', 'freeze'],
  building: ['cannon', 'archertower', 'bombtower', 'barracks'],
};
export const ALL_IDS = [].concat(ART_IDS.ground, ART_IDS.air, ART_IDS.spell, ART_IDS.building);
export const groupOf = (id) => Object.keys(ART_IDS).find((k) => ART_IDS[k].includes(id));
const BG = { ground: ['#6fd06a', '#2f7f3f'], air: ['#8fd4ff', '#3a7fd0'], spell: ['#c08cff', '#4a2a9a'], building: ['#ffd08a', '#9a6a3a'] };
const cache = new Map();

export function cardPortrait(id, w = 96, h = 110, dpr = 1) {
  const key = `${id}|${w}|${h}|${dpr}`; if (cache.has(key)) return cache.get(key);
  const c = document.createElement('canvas'); c.width = Math.round(w * dpr); c.height = Math.round(h * dpr);
  const g = c.getContext('2d'); g.scale(dpr, dpr);
  const grp = groupOf(id) || 'ground', [a, b] = BG[grp];
  const bg = g.createLinearGradient(0, 0, 0, h); bg.addColorStop(0, a); bg.addColorStop(1, b); g.fillStyle = bg; g.fillRect(0, 0, w, h);
  g.globalAlpha = 0.18; for (let i = 0; i < 9; i++) { g.save(); g.translate(w / 2, h * 0.62); g.rotate((i * TAU) / 9); poly(g, '#fff', [0, 0, -w * 0.12, -h], 0); g.restore(); } g.globalAlpha = 1;
  glow(g, w / 2, h * 0.55, w * 0.55, '#fff', 0.35);
  if (grp === 'spell') {
    g.save(); g.translate(w / 2, h * 0.6); const s = Math.min(w, h) / 70;
    g.scale(s, s);
    if (id === 'fireball') drawSpellFx(g, 'fireball', { x: 0, y: 0, p: 0.18, r: 42 });
    else if (id === 'arrows') drawSpellFx(g, 'arrows', { x: 0, y: 0, p: 0.55, r: 38, team: 0 });
    else if (id === 'lightning') drawSpellFx(g, 'lightning', { x: 0, y: 0, p: 0.1, r: 40 });
    else drawSpellFx(g, 'freeze', { x: 0, y: 0, p: 0.5, r: 40 });
    g.restore();
  } else if (grp === 'building') {
    const s = Math.min(w / 48, h / 75); g.save(); g.translate(w / 2, h * 0.88); g.scale(s, s); drawBuilding(g, id, { x: 0, y: 0, team: 0, t: 1 }); g.restore();
  } else {
    const sz = SIZE[id] || { h: 40 }; const s = Math.min(w * 0.8 / Math.max(30, (sz.r || 14) * 3), h * 0.72 / sz.h, 3.2);
    g.save(); g.translate(w / 2, h * 0.84); g.scale(s, s); drawUnit(g, id, { x: 0, y: 0, team: 0, t: 0.6, moving: false, atk: 0, face: 1, scale: 1 }); g.restore();
  }
  cache.set(key, c); return c;
}

// small HUD icons ---------------------------------------------------------
export function drawIcon(g, name, x, y, s = 1) {
  g.save(); g.translate(x, y); g.scale(s, s);
  if (name === 'elixir') { g.beginPath(); g.moveTo(0, -11); g.bezierCurveTo(10, -1, 9, 9, 0, 10); g.bezierCurveTo(-9, 9, -10, -1, 0, -11); g.fillStyle = '#c04bff'; g.fill(); g.lineWidth = 2; g.strokeStyle = OUT; g.stroke(); g.beginPath(); g.ellipse(-3, -2, 2, 4, 0.4, 0, TAU); g.fillStyle = 'rgba(255,255,255,.7)'; g.fill(); }
  else if (name === 'coin') { ball(g, 0, 0, 9, 9, '#ffcf3a', 2); g.beginPath(); g.arc(0, 0, 5.4, 0, TAU); g.lineWidth = 1.4; g.strokeStyle = '#b07a10'; g.stroke(); star(g, 0, 0, 2, 4.4, '#fff3b0', 0.6); }
  else if (name === 'gem') { poly(g, '#3de0c8', [-8, -3, -4, -9, 4, -9, 8, -3, 0, 10], 2); poly(g, '#a6fff0', [-4, -9, 0, -3, 4, -9], 1); poly(g, '#1da895', [-8, -3, 0, -3, 0, 10], 1); }
  else if (name === 'trophy') { rrect(g, 0, 9, 10, 4, 1.5, '#b07a10', 1.6); rrect(g, 0, 5, 4, 6, 1, '#e8b02a', 1.4); g.beginPath(); g.moveTo(-8, -9); g.lineTo(8, -9); g.quadraticCurveTo(8, 5, 0, 5); g.quadraticCurveTo(-8, 5, -8, -9); g.fillStyle = '#ffcf3a'; g.fill(); g.lineWidth = 2; g.strokeStyle = OUT; g.stroke(); for (const sg of [-1, 1]) { g.beginPath(); g.arc(sg * 9, -5, 4, -1.5, 1.5, sg < 0); g.lineWidth = 2; g.stroke(); } }
  else if (name === 'crown') { poly(g, '#ffcf3a', [-9, 7, -10, -6, -4, 0, 0, -9, 4, 0, 10, -6, 9, 7], 2); for (const px of [-10, 0, 10]) ball(g, px, px ? -6 : -9, 2, 2, '#ff4d5e', 1, 0, false); }
  else if (name === 'sword') { g.rotate(-0.78); rrect(g, 0, -2, 4, 22, 1.5, '#dfe6f5', 1.8); poly(g, '#dfe6f5', [-2, -12, 2, -12, 0, -17], 1.4); rrect(g, 0, 9, 14, 3, 1.5, '#d9a93a', 1.6); rrect(g, 0, 14, 4, 6, 1.5, '#7a4a2a', 1.4); }
  else if (name === 'shield') { g.beginPath(); g.moveTo(-9, -9); g.lineTo(9, -9); g.lineTo(9, 1); g.quadraticCurveTo(9, 9, 0, 12); g.quadraticCurveTo(-9, 9, -9, 1); g.closePath(); g.fillStyle = '#3aa0ff'; g.fill(); g.lineWidth = 2; g.strokeStyle = OUT; g.stroke(); star(g, 0, 0, 3, 6, '#fff', 0.8); }
  else if (name === 'chest') { rrect(g, 0, 2, 22, 12, 3, '#a8703a', 2); g.beginPath(); g.moveTo(-11, 2); g.quadraticCurveTo(-11, -10, 0, -10); g.quadraticCurveTo(11, -10, 11, 2); g.fillStyle = '#c4844a'; g.fill(); g.lineWidth = 2; g.stroke(); rrect(g, 0, 1, 5, 6, 1, '#ffcf3a', 1.2); }
  else if (name === 'cards') { for (const [dx, r, c] of [[-5, -0.25, '#7a5cff'], [0, 0, '#3aa0ff'], [5, 0.25, '#ff4d5e']]) { g.save(); g.translate(dx, 0); g.rotate(r); rrect(g, 0, 0, 12, 17, 2.5, c, 1.8); g.restore(); } }
  else if (name === 'fire') { flame(g, 0, 8, 12, 1, 1); }
  else if (name === 'lock') { rrect(g, 0, 3, 16, 12, 3, '#ffcf3a', 2); g.beginPath(); g.arc(0, -4, 5, Math.PI, 0); g.lineWidth = 2.6; g.strokeStyle = OUT; g.stroke(); }
  else if (name === 'gear') { ball(g, 0, 0, 8, 8, '#cfd6e8', 2); for (let i = 0; i < 8; i++) { g.save(); g.rotate(i * TAU / 8); rrect(g, 0, -10, 4, 5, 1, '#cfd6e8', 1.4); g.restore(); } ball(g, 0, 0, 3, 3, '#4a4660', 1.4, 0, false); }
  g.restore();
}
