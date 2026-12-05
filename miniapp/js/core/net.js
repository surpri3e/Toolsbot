// Online play: queue -> room -> relay of small JSON messages. The server rolls dice; everything else is peer logic.
import { API } from "../config.js";

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function call(path, body, { timeout = 30000 } = {}) {
  const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), timeout);
  try {
    const r = await fetch(API + path, body === undefined ? { signal: ctl.signal } : { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), signal: ctl.signal });
    return await r.json();
  } finally { clearTimeout(t); }
}
const initData = () => { try { return window.Telegram?.WebApp?.initData || ""; } catch { return ""; } };

// Starts searching. Returns {cancel(), result: Promise<{net, opp}|null>, onWait(cb)}; null result = cancelled.
export function search(game, { name, emoji, photo }, onStatus = () => {}) {
  let cancelled = false, ticket = null;
  const result = (async () => {
    onStatus("wake");
    let j;
    for (let i = 0; i < 3 && !cancelled; i++) {
      try { j = await call("/api/join", { game, name, emoji, photo: photo || "", initData: initData() }, { timeout: 60000 }); break; } catch { await sleep(1500); }
    }
    if (cancelled) return null;
    if (!j) throw new Error("offline");
    if (!j.ok) throw new Error(j.error || "join failed");
    ticket = j.ticket; onStatus("search");
    let fails = 0;
    while (!cancelled) {
      try {
        const m = await call(`/api/match?ticket=${ticket}&wait=12`, undefined, { timeout: 25000 });
        fails = 0;
        if (m.status === "matched") return { net: makeNet(ticket, m.seat), opp: m.opp };
        if (m.status === "gone") throw new Error("gone");
      } catch (e) { if (e.message === "gone" || ++fails > 6) throw e; await sleep(1200); }
    }
    return null;
  })();
  return {
    result,
    cancel() { cancelled = true; if (ticket) call("/api/cancel", { ticket }).catch(() => {}); },
  };
}

function makeNet(ticket, seat) {
  const queue = [], waiters = [];
  let n = 0, closed = false, failSince = 0;
  const deliver = (m) => { const w = waiters.shift(); w ? w(m) : queue.push(m); };
  (async function pump() {
    while (!closed) {
      try {
        const r = await call(`/api/poll?ticket=${ticket}&after=${n}&wait=20`, undefined, { timeout: 30000 });
        failSince = 0;
        for (const it of r.msgs || []) { n = it.i + 1; if (it.seat !== seat) deliver(it.msg); }
        if (r.gone || r.ok === false) { deliver({ t: "resign", gone: true }); break; }
      } catch {
        failSince ||= Date.now();
        if (Date.now() - failSince > 40000) { deliver({ t: "resign", gone: true }); break; }
        await sleep(1500);
      }
    }
  })();
  return {
    seat,
    send(msg) { call("/api/send", { ticket, msg }).catch(() => {}); },
    async roll(kind) { try { const r = await call("/api/roll", { ticket, kind }); return r.ok ? r.v : 0; } catch { return 0; } },
    next() { return queue.length ? Promise.resolve(queue.shift()) : closed ? Promise.resolve(null) : new Promise((r) => waiters.push(r)); },
    leave() { closed = true; call("/api/leave", { ticket }).catch(() => {}); waiters.splice(0).forEach((w) => w(null)); },
    close() { closed = true; waiters.splice(0).forEach((w) => w(null)); },
  };
}
