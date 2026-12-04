// Staunton-style pieces drawn as SVG (viewBox 100x100, no image assets). Cylindrical shading comes from the gradients,
// the specular streak and the soft floor shadow; everything else is plain paths.
const FOOT = `<path d="M22 91Q22 83 31 81H69Q78 83 78 91Z"/><rect x="28" y="74" width="44" height="8" rx="4"/>`;
export const ART = {
  1: `<circle cx="50" cy="27" r="11.5"/><rect x="36" y="37" width="28" height="7" rx="3.5"/><path d="M41 44Q39 62 31 75H69Q61 62 59 44Z"/>${FOOT}`,
  2: `<path d="M30 75C29 58 35 47 43 39C37 40 33 43 29 48L23 43C27 34 33 27 41 23L42 13L50 20C65 21 76 32 74 50C73 60 69 66 71 75Z"/>${FOOT}`,
  3: `<circle cx="50" cy="11" r="4.6"/><path d="M50 16C63 27 67 38 59 47C57 50 59 52 61 54H39C41 52 43 50 41 47C33 38 37 27 50 16Z"/><rect x="35" y="54" width="30" height="7" rx="3.5"/><path d="M42 61H58L65 75H35Z"/>${FOOT}`,
  4: `<path d="M28 16H38V25H45V16H55V25H62V16H72V36H28Z"/><path d="M33 40H67L63 66H37Z"/><path d="M30 66H70L73 75H27Z"/>${FOOT}`,
  5: `<path d="M26 30L35 49L40 27L46 47L50 23L54 47L60 27L65 49L74 30L70 56H30Z"/><circle cx="26" cy="28" r="3.4"/><circle cx="40" cy="24" r="3.4"/><circle cx="50" cy="20" r="3.4"/><circle cx="60" cy="24" r="3.4"/><circle cx="74" cy="28" r="3.4"/><rect x="31" y="55" width="38" height="7" rx="3.5"/><path d="M37 62H63L68 75H32Z"/>${FOOT}`,
  6: `<path d="M47 4H53V10H59V16H53V22H47V16H41V10H47Z"/><path d="M50 25C65 25 71 36 67 46L64 55H36L33 46C29 36 35 25 50 25Z"/><rect x="31" y="55" width="38" height="7" rx="3.5"/><path d="M37 62H63L68 75H32Z"/>${FOOT}`,
};
const SPEC = { 1: "M42 48Q40 62 35 72", 2: "M40 28Q33 36 33 50M36 60Q35 68 35 72", 3: "M44 24Q38 34 42 44M42 62L38 72", 4: "M36 44L38 62M32 22V32", 5: "M31 34L34 52M36 63L34 72", 6: "M38 34Q34 42 36 52M37 63L34 72" };
const DETAIL = { 2: `<circle cx="54" cy="31" r="2.4" class="ch-eye"/><circle cx="30" cy="46" r="1.5" class="ch-eye"/><path d="M52 22C60 28 64 40 60 54" class="ch-cut" fill="none"/>`, 3: `<path d="M47 27L57 41" class="ch-cut" fill="none"/>` };
export const DEFS = `<svg width="0" height="0" style="position:absolute" aria-hidden="true"><defs>
<linearGradient id="chg-w" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#fffefa"/><stop offset=".32" stop-color="#f1e8d2"/><stop offset=".7" stop-color="#cdbf9d"/><stop offset="1" stop-color="#8c7d5f"/></linearGradient>
<linearGradient id="chg-b" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#9380d6"/><stop offset=".3" stop-color="#53428f"/><stop offset=".7" stop-color="#1c1342"/><stop offset="1" stop-color="#07041a"/></linearGradient></defs></svg>`;
export const pieceSvg = (t, col, flat = false) =>
  `<svg viewBox="0 0 100 100" class="ch-p ${col > 0 ? "w" : "b"}">${flat ? "" : `<ellipse class="ch-sh" cx="50" cy="91" rx="31" ry="5.5"/>`}<g fill="url(#chg-${col > 0 ? "w" : "b"})" stroke-linejoin="round">${ART[t]}</g><path class="ch-spec" d="${SPEC[t]}"/>${DETAIL[t] || ""}</svg>`;
