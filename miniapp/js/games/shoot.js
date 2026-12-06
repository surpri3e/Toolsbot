import { sfx, confetti, fa } from "../core/fx.js";
import { el, shell } from "./common.js";

// Endless shooting gallery: targets pop up from behind a sandbag wall. Tap to shoot. Hit the red-masked ones, spare the white-faced
// friends. Miss a masked target for too long (or shoot a friend) and you lose a heart. Speed ramps up; best score is saved.
const W = 360, H = 640, WALL_Y = 330, SLOTS = [70, 180, 290], BEST = "rg_shoot_best";

export function mount(host, ctx) {
  const sh = shell(host, "تیرانداز");
  sh.back.onclick = () => ctx.exit(); sh.again.onclick = () => ctx.restart();
  let best = 0; try { best = +localStorage.getItem(BEST) || 0; } catch {}
  const info = el(`<div class="ballz-info"><span>امتیاز <b id="sc">۰</b></span><span>جان <b id="hp">❤️❤️❤️</b></span><span>رکورد <b id="bs">${fa(best)}</b></span></div>`);
  const cv = el(`<canvas class="ballz shoot"></canvas>`);
  const hint = el(`<div class="hint">به نقاب‌قرمزها شلیک کن؛ دوست‌های سفید رو نزن!</div>`);
  sh.stage.append(info, cv, hint);
  const dpr = Math.min(3, window.devicePixelRatio || 1);
  cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); cv.style.aspectRatio = `${W}/${H}`;
  const g = cv.getContext("2d"), $ = (id) => info.querySelector(id);
  const rnd = Math.random;

  let score = 0, lives = 3, combo = 0, over = false, alive = true, clock = 0, spawnIn = 40, shots = 0, raf = 0, last = 0, acc = 0;
  let targets = [], parts = [], texts = [], flash = 0, red = 0, recoil = 0, muzzle = 0, aim = { x: W / 2, y: 200 }, shake = 0, holes = [];

  // sandbag wall drawn once
  const wall = document.createElement("canvas"); wall.width = W * 2; wall.height = (H - WALL_Y) * 2;
  (() => {
    const w = wall.getContext("2d"); w.scale(2, 2);
    for (let r = 0; r < 5; r++) for (let c = -1; c < 6; c++) {
      const x = c * 66 + (r % 2 ? 33 : 0), y = r * 46 + 6, hue = 32 + ((r * 7 + c * 5) % 8);
      const gr = w.createLinearGradient(0, y, 0, y + 44); gr.addColorStop(0, `hsl(${hue} 48% 62%)`); gr.addColorStop(1, `hsl(${hue} 42% 40%)`);
      w.fillStyle = gr; w.strokeStyle = "#2a1a0c"; w.lineWidth = 2.5; w.beginPath(); w.roundRect(x, y, 70, 44, 20); w.fill(); w.stroke();
      w.strokeStyle = "rgba(60,35,10,.45)"; w.lineWidth = 1.5; w.beginPath(); w.moveTo(x + 14, y + 16); w.lineTo(x + 30, y + 14); w.moveTo(x + 38, y + 30); w.lineTo(x + 56, y + 28); w.stroke();
    }
  })();

  const level = () => Math.floor(score / 8);
  const stayTime = () => Math.max(55, 150 - level() * 9);      // ticks a masked target stays up
  const gap = () => Math.max(16, 62 - level() * 4);             // ticks between pop-ups
  const setUI = () => { $("#sc").textContent = fa(score); $("#hp").textContent = "❤️".repeat(Math.max(0, lives)) + "🖤".repeat(Math.max(0, 3 - lives)); };

  function spawn() {
    const free = SLOTS.map((x, i) => i).filter((i) => !targets.some((t) => t.slot === i));
    if (!free.length) return;
    const slot = free[Math.floor(rnd() * free.length)], friend = rnd() < Math.min(0.32, 0.12 + level() * 0.02);
    targets.push({ slot, friend, t: 0, stay: friend ? stayTime() * 0.8 : stayTime(), phase: "up", hit: false, wob: rnd() * 6 });
  }
  const burst = (x, y, col, n = 12) => { for (let i = 0; i < n; i++) { const a = rnd() * 6.283, s = 1 + rnd() * 4; parts.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s - 1.5, life: 1, col, s: 2 + rnd() * 3 }); } };
  const say = (x, y, t, col) => texts.push({ x, y, t, col, life: 1 });
  const hurt = () => { lives--; red = 1; shake = 10; combo = 0; sfx.lose(); setUI(); if (lives <= 0) end(); };

  function end() {
    over = true; hint.textContent = `بازی تموم شد؛ ${fa(score)} امتیاز`;
    if (score > best) { best = score; try { localStorage.setItem(BEST, String(best)); } catch {} $("#bs").textContent = fa(best); hint.textContent += " — رکورد جدید! 🏆"; confetti(); }
    setTimeout(() => alive && ctx.finish(score >= 15 ? "win" : "loss", { reward: Math.min(120, score * 3) }), 1400);
  }

  const headOf = (t) => ({ x: SLOTS[t.slot], y: WALL_Y - 118 * t.t + 4, r: 20 });
  function shoot(x, y) {
    if (over) return;
    shots++; recoil = 1; muzzle = 1; sfx.tap(); flash = 0.25;
    for (const t of targets) {
      if (t.hit || t.t < 0.25) continue;
      const hd = headOf(t), cx = SLOTS[t.slot];
      const head = Math.hypot(x - hd.x, y - hd.y - 20) < hd.r + 6;
      const bodyTop = hd.y + 40, body = x > cx - 30 && x < cx + 30 && y > bodyTop && y < WALL_Y && y > bodyTop - 4;
      if (!head && !body) continue;
      t.hit = true; t.phase = "down"; const px = cx, py = hd.y + 20;
      if (t.friend) { say(px, py - 20, "دوست بود! 💔", "#ff6b81"); burst(px, py, "#fff", 10); hurt(); }
      else {
        combo++; const pts = (head ? 2 : 1) * (1 + Math.floor(combo / 5)); score += pts; sfx[head ? "coin" : "home"]();
        say(px, py - 20, head ? `هدشات +${fa(pts)} 🎯` : `+${fa(pts)}`, head ? "#ffd36b" : "#fff"); burst(px, py, "#ff5d73", head ? 16 : 9);
        if (combo >= 3 && combo % 5 === 0) say(W / 2, 150, `کمبو ×${fa(combo)} 🔥`, "#ff9f43");
        setUI();
      }
      return;
    }
    holes.push({ x, y, life: 1 }); combo = 0; if (holes.length > 12) holes.shift();
  }

  function step() {
    clock++;
    if (!over) {
      if (--spawnIn <= 0) { spawn(); if (level() >= 5 && rnd() < 0.35) spawn(); spawnIn = gap() * (0.7 + rnd() * 0.6); }
      for (const t of targets) {
        if (t.phase === "up") { t.t = Math.min(1, t.t + 0.14); if (t.t >= 1) { t.phase = "stay"; } }
        else if (t.phase === "stay") { if (--t.stay <= 0) { t.phase = "down"; t.missed = true; } }
        else { t.t -= t.hit ? 0.2 : 0.12; }
      }
      for (const t of targets) if (t.missed && t.phase === "down" && !t.pen) { t.pen = true; if (!t.friend) { say(SLOTS[t.slot], WALL_Y - 100, "فرار کرد! 💥", "#ff6b81"); hurt(); } }
    }
    targets = targets.filter((t) => t.t > -0.02 || t.phase !== "down");
    targets = targets.filter((t) => !(t.phase === "down" && t.t <= 0));
    for (const p of parts) { p.x += p.vx; p.y += p.vy; p.vy += 0.2; p.life -= 0.03; } parts = parts.filter((p) => p.life > 0);
    for (const t of texts) { t.y -= 0.7; t.life -= 0.018; } texts = texts.filter((t) => t.life > 0);
    for (const h of holes) h.life -= 0.004; holes = holes.filter((h) => h.life > 0);
    recoil *= 0.8; muzzle *= 0.7; flash *= 0.8; red *= 0.93; shake *= 0.85;
  }

  function figure(t) {
    const cx = SLOTS[t.slot], top = WALL_Y - 118 * t.t, bob = t.phase === "stay" ? Math.sin(clock * 0.15 + t.wob) * 2 : 0;
    g.save(); g.translate(cx, top + bob);
    // body
    g.fillStyle = t.friend ? "#2b2f4a" : "#15151f"; g.strokeStyle = "#fff"; g.lineWidth = 3;
    g.beginPath(); g.roundRect(-30, 42, 60, 90, 22); g.fill(); g.stroke();
    // head
    g.beginPath(); g.arc(0, 20, 22, 0, 7); g.fillStyle = t.friend ? "#fff" : "#14141c"; g.fill(); g.stroke();
    if (t.friend) { g.fillStyle = "#222"; g.beginPath(); g.arc(-8, 16, 2.6, 0, 7); g.arc(8, 16, 2.6, 0, 7); g.fill(); g.strokeStyle = "#222"; g.lineWidth = 2.4; g.beginPath(); g.arc(0, 22, 9, 0.15, Math.PI - 0.15); g.stroke(); if (t.phase === "stay") { g.fillStyle = "#fff"; g.strokeStyle = "#fff"; g.lineWidth = 3; g.beginPath(); g.moveTo(-30, 56); g.lineTo(-44, 36 + Math.sin(clock * 0.3) * 6); g.moveTo(30, 56); g.lineTo(44, 36 + Math.cos(clock * 0.3) * 6); g.stroke(); } }
    else {
      g.fillStyle = "#ff3b4d"; g.beginPath(); g.moveTo(-14, 14); g.lineTo(-4, 18); g.lineTo(-14, 20); g.fill(); g.beginPath(); g.moveTo(14, 14); g.lineTo(4, 18); g.lineTo(14, 20); g.fill();
      if (t.phase === "stay") { const k = 1 - t.stay / stayTime(); g.strokeStyle = `rgba(255,70,90,${0.3 + 0.7 * k})`; g.lineWidth = 3; g.beginPath(); g.arc(0, 20, 28 + k * 4, -Math.PI / 2, -Math.PI / 2 + 6.283 * k); g.stroke(); }
    }
    g.restore();
  }

  function gun() {
    const ang = Math.max(-0.35, Math.min(0.35, Math.atan2(aim.x - W / 2, 620 - aim.y) * 0.5));
    g.save(); g.translate(W / 2, H + 10 + recoil * 14); g.rotate(ang);
    // forearms
    const skin = g.createLinearGradient(0, -80, 0, 60); skin.addColorStop(0, "#f1c9a2"); skin.addColorStop(1, "#d79e73");
    g.fillStyle = skin; g.strokeStyle = "#2a1a0c"; g.lineWidth = 3;
    g.beginPath(); g.moveTo(-120, 0); g.lineTo(-52, -92); g.lineTo(-14, -80); g.lineTo(-40, 0); g.closePath(); g.fill(); g.stroke();
    g.beginPath(); g.moveTo(120, 0); g.lineTo(52, -92); g.lineTo(14, -80); g.lineTo(40, 0); g.closePath(); g.fill(); g.stroke();
    // gloves
    const gl = g.createLinearGradient(0, -150, 0, -70); gl.addColorStop(0, "#4a505c"); gl.addColorStop(1, "#262a33");
    g.fillStyle = gl; g.beginPath(); g.roundRect(-62, -142, 52, 78, 16); g.fill(); g.stroke(); g.beginPath(); g.roundRect(10, -142, 52, 78, 16); g.fill(); g.stroke();
    // pistol
    const mt = g.createLinearGradient(-16, 0, 16, 0); mt.addColorStop(0, "#3a3f4a"); mt.addColorStop(0.5, "#8b93a3"); mt.addColorStop(1, "#3a3f4a");
    g.fillStyle = mt; g.beginPath(); g.roundRect(-14, -230 - recoil * 6, 28, 110, 7); g.fill(); g.stroke();
    g.fillStyle = "#1a1d24"; g.fillRect(-4, -222 - recoil * 6, 8, 70); g.fillStyle = "#c9d0e0"; g.fillRect(-2, -236 - recoil * 6, 4, 8);
    if (muzzle > 0.1) { g.save(); g.translate(0, -240); g.globalAlpha = muzzle; const fl = g.createRadialGradient(0, 0, 2, 0, 0, 40); fl.addColorStop(0, "#fff"); fl.addColorStop(0.4, "#ffd36b"); fl.addColorStop(1, "rgba(255,120,0,0)"); g.fillStyle = fl; g.beginPath(); g.arc(0, 0, 40, 0, 7); g.fill(); g.restore(); }
    g.restore();
  }

  function draw() {
    g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, W, H);
    g.save(); if (shake > 0.3) g.translate((rnd() - 0.5) * shake, (rnd() - 0.5) * shake);
    const bg = g.createLinearGradient(0, 0, 0, H); bg.addColorStop(0, "#241a4d"); bg.addColorStop(0.5, "#16102f"); bg.addColorStop(1, "#08060f");
    g.fillStyle = bg; g.fillRect(-10, -10, W + 20, H + 20);
    // dusk glow behind the wall
    const sun = g.createRadialGradient(W / 2, WALL_Y - 60, 10, W / 2, WALL_Y - 60, 230); sun.addColorStop(0, "rgba(255,140,80,.5)"); sun.addColorStop(1, "rgba(255,140,80,0)"); g.fillStyle = sun; g.fillRect(0, 0, W, H);
    for (const t of targets) figure(t);
    g.drawImage(wall, 0, WALL_Y, W, H - WALL_Y);
    for (const h of holes) { g.fillStyle = `rgba(0,0,0,${h.life * 0.6})`; g.beginPath(); g.arc(h.x, h.y, 3, 0, 7); g.fill(); }
    for (const p of parts) { g.fillStyle = p.col; g.globalAlpha = Math.max(0, p.life); g.beginPath(); g.arc(p.x, p.y, p.s * p.life, 0, 7); g.fill(); g.globalAlpha = 1; }
    gun();
    // crosshair
    const cx = aim.x, cy = aim.y; g.strokeStyle = "rgba(255,120,140,.95)"; g.lineWidth = 2.2; g.beginPath(); g.arc(cx, cy, 13 - muzzle * 4, 0, 7); g.moveTo(cx - 20, cy); g.lineTo(cx - 7, cy); g.moveTo(cx + 7, cy); g.lineTo(cx + 20, cy); g.moveTo(cx, cy - 20); g.lineTo(cx, cy - 7); g.moveTo(cx, cy + 7); g.lineTo(cx, cy + 20); g.stroke();
    for (const t of texts) { g.globalAlpha = Math.min(1, t.life * 1.5); g.fillStyle = t.col; g.font = "900 17px system-ui"; g.textAlign = "center"; g.shadowColor = "#000"; g.shadowBlur = 5; g.fillText(t.t, t.x, t.y); g.shadowBlur = 0; g.globalAlpha = 1; }
    g.restore();
    if (flash > 0.02) { g.fillStyle = `rgba(255,240,200,${flash * 0.35})`; g.fillRect(0, 0, W, H); }
    if (red > 0.02) { g.fillStyle = `rgba(255,40,60,${red * 0.4})`; g.fillRect(0, 0, W, H); }
  }

  function loop(ts) { if (!alive) return; acc += Math.min(50, ts - (last || ts)); last = ts; while (acc >= 16.667) { acc -= 16.667; step(); } draw(); raf = requestAnimationFrame(loop); }
  const pos = (e) => { const r = cv.getBoundingClientRect(); return { x: Math.max(0, Math.min(W, (e.clientX - r.left) * W / r.width)), y: Math.max(0, Math.min(H, (e.clientY - r.top) * H / r.height)) }; };
  const down = (e) => { if (e.target.closest("button")) return; aim = pos(e); shoot(aim.x, aim.y); };
  const move = (e) => { if (e.buttons || e.pointerType === "touch") aim = pos(e); };
  host.addEventListener("pointerdown", down); host.addEventListener("pointermove", move); host.style.touchAction = "none";
  setUI(); raf = requestAnimationFrame(loop);
  window.__shoot = { state: () => ({ score, lives, over, targets: targets.length }), shoot, aimAt: (x, y) => (aim = { x, y }), targets: () => targets.map((t) => ({ x: SLOTS[t.slot], t: t.t, friend: t.friend })) };
  return () => { alive = false; cancelAnimationFrame(raf); host.removeEventListener("pointerdown", down); host.removeEventListener("pointermove", move); };
}
