// Side-view aircraft drawings built from real dimensions (metres) and each family's details,
// painted in the player's livery. Pure SVG, no images.
(() => {
// Family templates. nose: [length as × fuselage height, tip height as share of fuselage height, style]
const FAM = {
  a320: { Hf: 4.14, clr: 1.55, nose: [1.05, 0.40, 'airbus'], cone: 'airbus', fin: [0.765, 0.16, 34], wing: 0.36, eng: [2.0, 4.4], tip: 'fence', gear: 2, cock: 'airbus', doors: 'n' },
  a220: { Hf: 3.70, clr: 1.30, nose: [1.25, 0.36, 'pointed'], cone: 'airbus', fin: [0.77, 0.16, 36], wing: 0.38, eng: [2.15, 4.5], tip: 'winglet', gear: 2, cock: 'boeing', doors: 'n' },
  b737: { Hf: 4.01, clr: 1.05, nose: [1.25, 0.33, 'b737'], cone: 'b737', fin: [0.78, 0.15, 38], wing: 0.37, eng: [1.9, 4.2], flat: true, tip: 'blended', gear: 2, cock: 'b737', doors: 'n', dorsal: true },
  b717: { Hf: 3.61, clr: 1.35, nose: [1.45, 0.32, 'pointed'], cone: 'b737', fin: [0.80, 0.14, 45], wing: 0.42, eng: [1.6, 4.0], rear: true, ttail: true, tip: 'none', gear: 2, cock: 'b737', doors: 'n' },
  b757: { Hf: 4.10, clr: 1.85, nose: [1.35, 0.30, 'b737'], cone: 'b737', fin: [0.79, 0.14, 38], wing: 0.38, eng: [2.25, 5.2], tip: 'blended', gear: 2, cock: 'b737', doors: 'n' },
  b767: { Hf: 5.41, clr: 2.0, nose: [1.15, 0.38, 'boeing'], cone: 'b737', fin: [0.78, 0.15, 38], wing: 0.38, eng: [2.8, 5.6], tip: 'blended', gear: 2, cock: 'boeing', doors: 'w' },
  b777: { Hf: 6.20, clr: 2.3, nose: [1.05, 0.40, 'boeing'], cone: 'blade', fin: [0.79, 0.14, 38], wing: 0.38, eng: [3.4, 7.3], tip: 'none', gear: 3, cock: 'boeing', doors: 'w' },
  b787: { Hf: 5.97, clr: 2.2, nose: [1.25, 0.40, 'smooth'], cone: 'airbus', fin: [0.79, 0.14, 40], wing: 0.38, eng: [3.2, 5.6], chev: true, tip: 'raked', gear: 2, cock: 'b787', doors: 'w' },
  b747: { Hf: 7.0, clr: 2.5, nose: [1.0, 0.36, 'boeing'], cone: 'b747', fin: [0.80, 0.14, 40], wing: 0.36, eng: [2.7, 5.0], quad: true, tip: 'winglet', gear: 2, bogies: 2, cock: 'b747', doors: 'w', hump: 0.33 },
  a300: { Hf: 5.64, clr: 2.0, nose: [1.0, 0.40, 'airbus'], cone: 'airbus', fin: [0.78, 0.15, 36], wing: 0.38, eng: [2.7, 5.3], tip: 'fence', gear: 2, cock: 'airbus', doors: 'w' },
  a330: { Hf: 5.64, clr: 2.1, nose: [1.0, 0.40, 'airbus'], cone: 'airbus', fin: [0.79, 0.14, 38], wing: 0.38, eng: [2.9, 5.6], tip: 'winglet', gear: 2, cock: 'airbus', doors: 'w' },
  a340: { Hf: 5.64, clr: 2.1, nose: [1.0, 0.40, 'airbus'], cone: 'airbus', fin: [0.80, 0.13, 38], wing: 0.38, eng: [2.2, 4.9], quad: true, tip: 'winglet', gear: 2, center: true, cock: 'airbus', doors: 'w' },
  a350: { Hf: 6.09, clr: 2.2, nose: [1.15, 0.42, 'smooth'], cone: 'airbus', fin: [0.80, 0.14, 38], wing: 0.38, eng: [3.4, 6.0], tip: 'curved', gear: 2, cock: 'a350', doors: 'w' },
  a380: { Hf: 8.41, clr: 2.3, nose: [0.85, 0.38, 'airbus'], cone: 'airbus', fin: [0.765, 0.17, 40], wing: 0.34, eng: [3.2, 5.5], quad: true, tip: 'fence', gear: 2, bogies: 2, cock: 'airbus', doors: 'w', double: true }
};
// Model: [family, length m, total height m, overrides]
const M = {
  'a318': ['a320', 31.44, 12.56], 'a319': ['a320', 33.84, 11.76], 'a320': ['a320', 37.57, 11.76], 'a321': ['a320', 44.51, 11.76, { wing: 0.39 }],
  'a319neo': ['a320', 33.84, 11.76, { eng: [2.35, 4.7], tip: 'sharklet' }], 'a320neo': ['a320', 37.57, 11.76, { eng: [2.35, 4.7], tip: 'sharklet' }],
  'a321neo': ['a320', 44.51, 11.76, { wing: 0.39, eng: [2.35, 4.7], tip: 'sharklet' }], 'a321xlr': ['a320', 44.51, 11.76, { wing: 0.39, eng: [2.35, 4.7], tip: 'sharklet' }],
  'a321p2f': ['a320', 44.51, 11.76, { wing: 0.39, tip: 'sharklet' }],
  'a220-100': ['a220', 35.0, 11.5], 'a220-300': ['a220', 38.7, 11.5],
  'b737-700': ['b737', 33.6, 12.5], 'b737-800': ['b737', 39.5, 12.5], 'b737-900er': ['b737', 42.1, 12.5], 'b737-800bcf': ['b737', 39.5, 12.5],
  'b737max8': ['b737', 39.5, 12.3, { eng: [2.05, 4.6], tip: 'scimitar', max: true }], 'b737max9': ['b737', 42.2, 12.3, { eng: [2.05, 4.6], tip: 'scimitar', max: true }],
  'b737max10': ['b737', 43.8, 12.3, { eng: [2.05, 4.6], tip: 'scimitar', max: true }],
  'b717': ['b717', 37.8, 8.9],
  'b757-200': ['b757', 47.3, 13.6], 'b757-300': ['b757', 54.4, 13.6, { wing: 0.4 }], 'b757-200f': ['b757', 47.3, 13.6],
  'b767-300er': ['b767', 54.9, 15.85], 'b767-400er': ['b767', 61.4, 16.8, { tip: 'raked' }], 'b767-300f': ['b767', 54.9, 15.85],
  'b777-200er': ['b777', 63.7, 18.5], 'b777-200lr': ['b777', 63.7, 18.6, { eng: [3.9, 7.3], tip: 'raked' }], 'b777-300er': ['b777', 73.9, 18.5, { eng: [3.9, 7.3], tip: 'raked' }],
  'b777-9': ['b777', 76.7, 19.7, { eng: [4.0, 7.6], tip: 'raked' }], 'b777f': ['b777', 63.7, 18.6, { eng: [3.9, 7.3], tip: 'raked' }],
  'b787-8': ['b787', 56.7, 16.9], 'b787-9': ['b787', 62.8, 17.0], 'b787-10': ['b787', 68.3, 17.0],
  'b747-400': ['b747', 70.7, 19.4], 'b747-400f': ['b747', 70.7, 19.4, { hump: 0.25 }], 'b747-8': ['b747', 76.3, 19.4, { eng: [3.0, 5.6], tip: 'raked', hump: 0.37 }],
  'b747-8f': ['b747', 76.3, 19.4, { eng: [3.0, 5.6], tip: 'raked', hump: 0.25 }],
  'a300-600r': ['a300', 54.1, 16.5], 'a310-300': ['a300', 46.7, 15.8, { wing: 0.37 }],
  'a330-200': ['a330', 58.8, 17.4], 'a330-300': ['a330', 63.7, 16.8], 'a330-900': ['a330', 63.7, 16.8, { eng: [3.2, 5.8], tip: 'sharklet' }], 'a330-200f': ['a330', 58.8, 16.9, { blister: true }],
  'a340-300': ['a340', 63.7, 16.9], 'a340-500': ['a340', 67.9, 17.1, { eng: [2.7, 5.5] }], 'a340-600': ['a340', 75.4, 17.2, { eng: [2.7, 5.5] }],
  'a350-900': ['a350', 66.8, 17.05], 'a350-1000': ['a350', 73.8, 17.1, { gear: 3 }],
  'a380': ['a380', 72.7, 24.1]
};
const K = 5, cache = new Map();
const f = v => (Math.round(v * 10) / 10).toString();
const esc = s => String(s).replace(/[<&>"]/g, '');

function art(id, liv = {}) {
  const tail = liv.tail || '#0b3a75', accent = liv.accent || '#c8102e', cargo = !!liv.cargo;
  const name = (String(liv.name || '').toUpperCase().slice(0, 22) + (cargo ? ' CARGO' : '')).trim();
  const key = [id, tail, accent, name, cargo].join('|'); if (cache.has(key)) return cache.get(key);
  const m = M[id] || ['a320', 37.6, 11.8], P = Object.assign({}, FAM[m[0]], m[3] || {}), L = m[1], Ht = m[2];
  const { Hf, clr } = P, yb = clr, yt = clr + Hf, nl = P.nose[0] * Hf, tipY = yb + Hf * P.nose[1];
  const top = Math.max(Ht, yt + (P.hump ? 1.9 : 0)) + 0.8, X = x => f((L + 2.2 - x) * K), Y = y => f((top - y) * K);
  const pt = (x, y) => `${X(x)} ${Y(y)}`, o = [];
  const gray = '#c9d1d6', line = '#9aa6ae', dark = '#1e2a33', white = '#fbfcfc';

  const ngx = Math.max(nl * 0.9, L * 0.11);
  // ---- far wing tip & far horizontal stabiliser (behind body)
  const wx = L * P.wing, wy = yb + Hf * 0.2, chord = Math.max(4, L * 0.16), span = L * 0.42;
  o.push(`<path d="M${pt(wx + span * 0.55, wy + Hf * 0.45)} L${pt(wx + span * 0.62, wy + Hf * 0.52)} L${pt(wx + span * 0.66, wy + Hf * 0.5)} Z" fill="${gray}"/>`);
  const hsx = L * (P.ttail ? 0.86 : 0.83), hsy = yb + Hf * 0.55;
  if (!P.ttail) o.push(`<path d="M${pt(hsx, hsy)} L${pt(L * 0.955, hsy + Hf * 0.32)} L${pt(L * 0.985, hsy + Hf * 0.3)} L${pt(L * 0.95, hsy - 0.05)} Z" fill="${gray}"/>`);

  // ---- vertical fin
  const [fle, fch, sw0] = P.fin, sw = sw0 + 4, f0 = L * (fle + 0.015), rc = L * fch + 0.6, fh = Ht - yt + 0.3, tsx = f0 + fh * Math.tan(sw * Math.PI / 180), tc = rc * (P.ttail ? 0.55 : 0.36);
  const finTE = Math.min(L - 0.4, f0 + rc);
  o.push(`<path d="M${pt(f0 - 1.2, yt - 0.05)} C${pt(f0 + 0.2, yt)} ${pt(f0 + 0.4, yt + 0.4)} ${pt(f0 + 0.9, yt + 1.0)} L${pt(tsx, Ht)} L${pt(tsx + tc, Ht)} L${pt(finTE, yt - (P.cone === 'blade' ? 0.5 : Hf * 0.22))} L${pt(f0, yt - Hf * 0.05)} Z" fill="${tail}"/>`);
  if (P.dorsal) o.push(`<path d="M${pt(f0 - L * 0.08, yt)} C${pt(f0 - L * 0.03, yt)} ${pt(f0, yt + 0.6)} ${pt(f0 + 0.9, yt + 1.4)} L${pt(f0 + 1.2, yt)} Z" fill="${tail}"/>`);
  // tail logo: initial in a circle
  const lx = (tsx + tc * 0.5 + f0 + rc * 0.5) / 2, ly = (Ht + yt) / 2 + 0.3, lr = Math.min(fh * 0.2, rc * 0.18);
  const ini = esc((String(liv.name || '') || 'S')[0].toUpperCase());
  o.push(`<circle cx="${X(lx)}" cy="${Y(ly)}" r="${f(lr * K)}" fill="#fff" opacity=".93"/><text x="${X(lx)}" y="${Y(ly - lr * 0.42)}" font-size="${f(lr * 1.25 * K)}" font-weight="800" text-anchor="middle" fill="${tail}" font-family="Overpass,system-ui,sans-serif">${ini}</text>`);
  if (P.ttail) o.push(`<path d="M${pt(tsx - 1.2, Ht - 0.2)} L${pt(tsx + tc + 1.4, Ht + 0.15)} L${pt(tsx + tc + 1.2, Ht - 0.35)} L${pt(tsx - 1, Ht - 0.5)} Z" fill="${gray}" stroke="${line}" stroke-width=".6"/>`);

  // ---- fuselage
  const N = P.nose[2], u = { airbus: [0.42, 0.02, 0.80, 0.12, 0.30], pointed: [0.55, 0.05, 0.66, 0.10, 0.35], b737: [0.58, 0.06, 0.62, 0.08, 0.38], boeing: [0.5, 0.04, 0.74, 0.12, 0.32], smooth: [0.62, 0.08, 0.70, 0.12, 0.36] }[N];
  let cone;
  if (P.cone === 'blade') cone = `L${pt(L * 0.82, yt)} C${pt(L * 0.92, yt - 0.05)} ${pt(L, yb + Hf * 0.9)} ${pt(L, yb + Hf * 0.84)} L${pt(L, yb + Hf * 0.52)} C${pt(L * 0.92, yb + Hf * 0.35)} ${pt(L * 0.84, yb + Hf * 0.06)} ${pt(L * 0.75, yb)}`;
  else if (P.cone === 'b737') cone = `L${pt(L * 0.82, yt)} C${pt(L * 0.92, yt - 0.1)} ${pt(L, yb + Hf * 0.8)} ${pt(L, yb + Hf * 0.68)} L${pt(L * 0.985, yb + Hf * 0.58)} C${pt(L * 0.92, yb + Hf * 0.42)} ${pt(L * 0.84, yb + Hf * 0.08)} ${pt(L * 0.76, yb)}`;
  else if (P.cone === 'b747') cone = `L${pt(L * 0.82, yt)} C${pt(L * 0.92, yt - 0.2)} ${pt(L, yb + Hf * 0.72)} ${pt(L, yb + Hf * 0.6)} L${pt(L * 0.97, yb + Hf * 0.52)} C${pt(L * 0.9, yb + Hf * 0.35)} ${pt(L * 0.84, yb + Hf * 0.06)} ${pt(L * 0.77, yb)}`;
  else cone = `L${pt(L * 0.8, yt)} C${pt(L * 0.9, yt - 0.05)} ${pt(L * 0.97, yb + Hf * 0.86)} ${pt(L - 0.3, yb + Hf * 0.74)} L${pt(L - 0.3, yb + Hf * 0.62)} C${pt(L * 0.93, yb + Hf * 0.5)} ${pt(L * 0.84, yb + Hf * 0.1)} ${pt(L * 0.74, yb)}`;
  const body = `M${pt(nl, yt)} ${cone} L${pt(nl * 0.95, yb)} C${pt(nl * u[4], yb)} ${pt(0, yb + Hf * u[3])} ${pt(0, tipY)} C${pt(0, yb + Hf * u[2] * 0.98)} ${pt(nl * u[1] + nl * 0.1, yt)} ${pt(nl * (u[0] + 0.25), yt)} Z`;
  o.push(`<path d="${body}" fill="url(#csfus)" stroke="${line}" stroke-width=".7"/>`);
  if (!P.double) o.push(`<path d="M${pt(nl * 0.7, yb + Hf * 0.28)} L${pt(L * 0.82, yb + Hf * 0.28)} L${pt(L * 0.8, yb)} L${pt(nl * 0.95, yb)} C${pt(nl * 0.6, yb)} ${pt(nl * 0.45, yb + Hf * 0.1)} ${pt(nl * 0.7, yb + Hf * 0.28)} Z" fill="#e3e8eb"/>`);
  // 747 hump
  const hx = L * (P.hump || 0);
  if (P.hump) o.push(`<path d="M${pt(nl * 0.32, yb + Hf * 0.92)} C${pt(nl * 0.55, yt + 1.6)} ${pt(nl * 1.1, yt + 1.9)} ${pt(nl * 1.5, yt + 1.9)} L${pt(hx - 3, yt + 1.9)} C${pt(hx, yt + 1.9)} ${pt(hx + 2, yt + 0.4)} ${pt(hx + 5, yt - 0.02)} L${pt(nl, yt - 0.02)} Z" fill="url(#csfus)" stroke="${line}" stroke-width=".7"/>`);
  if (P.blister) o.push(`<path d="M${pt(ngx - 1.5, yb + 0.1)} C${pt(ngx - 0.5, yb - 0.55)} ${pt(ngx + 2.5, yb - 0.55)} ${pt(ngx + 4, yb + 0.1)} Z" fill="${white}" stroke="${line}" stroke-width=".6"/>`);
  // belly fairing
  o.push(`<path d="M${pt(wx - 1.5, yb + 0.15)} C${pt(wx, yb - 0.35)} ${pt(wx + chord, yb - 0.35)} ${pt(wx + chord + 2.5, yb + 0.15)} Z" fill="#e3e8eb" stroke="${line}" stroke-width=".5"/>`);

  if (!P.ttail) { const s0 = L * 0.84, sy0 = yb + Hf * 0.5, sl = Math.max(3.5, L * 0.13); o.push(`<path d="M${pt(s0, sy0 + 0.1)} L${pt(s0 + sl * 0.78, sy0 + Hf * 0.2)} L${pt(s0 + sl * 1.02, sy0 + Hf * 0.2)} L${pt(s0 + sl * 0.92, sy0 - 0.15)} Z" fill="#dde3e7" stroke="${line}" stroke-width=".6"/>`); }
  // ---- livery stripe
  const sy = yb + Hf * (P.double ? 0.2 : 0.3);
  o.push(`<path d="M${pt(nl * 0.55, sy + 0.08)} L${pt(L * 0.86, sy + 0.08)} L${pt(L * 0.84, sy - Hf * 0.07)} L${pt(nl * 0.6, sy - Hf * 0.07)} Z" fill="${accent}"/>`);

  // ---- windows and doors
  const wsz = Hf > 5 ? 0.42 : 0.33, pitch = Hf > 5 ? 0.62 : 0.53, w0 = nl + 2.4, w1 = L * 0.8 - 1;
  const doorsAt = P.doors === 'w' ? [nl + 0.6, L * 0.3, L * 0.56, L * 0.79] : [nl + 0.4, L * 0.79];
  const rowsY = P.double ? [yb + Hf * 0.36, yb + Hf * 0.7] : [yb + Hf * 0.56];
  if (!cargo) for (const ry of rowsY) for (let x = w0; x < w1; x += pitch) { if (doorsAt.some(d => Math.abs(x - d - 0.5) < 1.2)) continue; o.push(`<rect x="${X(x + wsz * 0.75)}" y="${Y(ry + wsz * 0.65)}" width="${f(wsz * 0.75 * K)}" height="${f(wsz * 1.3 * K)}" rx="${f(wsz * 0.35 * K)}" fill="#26333c"/>`); }
  if (P.hump && !cargo) for (let x = nl * 1.55; x < hx - 2.5; x += pitch) o.push(`<rect x="${X(x + wsz * 0.75)}" y="${Y(yt + 1.25)}" width="${f(wsz * 0.75 * K)}" height="${f(wsz * 1.3 * K)}" rx="${f(wsz * 0.35 * K)}" fill="#26333c"/>`);
  const dh = P.double ? Hf * 0.3 : Hf * 0.46, dw = Hf > 5 ? 1.07 : 0.85;
  for (const d of (cargo ? [nl + 0.4] : doorsAt)) for (const dy of (P.double ? [yb + Hf * 0.2, yb + Hf * 0.55] : [yb + Hf * 0.3])) o.push(`<rect x="${X(d + dw)}" y="${Y(dy + dh)}" width="${f(dw * K)}" height="${f(dh * K)}" rx="${f(0.25 * K)}" fill="none" stroke="${line}" stroke-width=".8"/>`);
  if (cargo) { const cx = P.hump ? L * 0.68 : nl + 2.5, cw = Hf > 5 ? 3.6 : 3.4; o.push(`<rect x="${X(cx + cw)}" y="${Y(yb + Hf * 0.88)}" width="${f(cw * K)}" height="${f(Hf * 0.56 * K)}" rx="${f(0.3 * K)}" fill="none" stroke="${line}" stroke-width=".9"/>`);
    if (P.hump) o.push(`<path d="M${pt(nl * 0.75, yb + Hf * 0.12)} L${pt(nl * 0.75, yb + Hf * 0.88)}" stroke="${line}" stroke-width=".9"/>`); }

  // ---- cockpit
  const c = P.cock, cy0 = yb + Hf * 0.66, cy1 = yb + Hf * 0.8;
  if (c === 'a350') o.push(`<path d="M${pt(nl * 0.22, cy0 - 0.15)} C${pt(nl * 0.3, cy1 + 0.25)} ${pt(nl * 0.55, cy1 + 0.25)} ${pt(nl * 0.85, cy1)} C${pt(nl * 1.05, cy1 - 0.15)} ${pt(nl * 1.05, cy0 - 0.2)} ${pt(nl * 0.85, cy0 - 0.25)} Z" fill="#0d1216"/>`);
  else if (c === 'b787') o.push(`<path d="M${pt(nl * 0.26, cy0)} C${pt(nl * 0.32, cy1 + 0.1)} ${pt(nl * 0.5, cy1 + 0.18)} ${pt(nl * 0.66, cy1 + 0.1)} L${pt(nl * 0.66, cy0 + 0.05)} Z" fill="${dark}"/>`);
  else if (c === 'b747') o.push(`<path d="M${pt(nl * 0.62, yt + 1.15)} L${pt(nl * 0.78, yt + 1.6)} L${pt(nl * 1.02, yt + 1.6)} L${pt(nl * 1.02, yt + 1.18)} Z" fill="${dark}"/>`);
  else if (c === 'b737') o.push(`<path d="M${pt(nl * 0.3, cy0 - 0.1)} L${pt(nl * 0.44, cy1 + 0.05)} L${pt(nl * 0.68, cy1 + 0.12)} L${pt(nl * 0.7, cy0 + 0.05)} Z" fill="${dark}"/><path d="M${pt(nl * 0.52, cy1 + 0.1)} L${pt(nl * 0.52, cy0)}" stroke="${white}" stroke-width=".7"/>`);
  else if (c === 'boeing') o.push(`<path d="M${pt(nl * 0.26, cy0)} L${pt(nl * 0.42, cy1 + 0.05)} L${pt(nl * 0.66, cy1 + 0.1)} L${pt(nl * 0.67, cy0 + 0.05)} Z" fill="${dark}"/>`);
  else o.push(`<path d="M${pt(nl * 0.2, cy0)} L${pt(nl * 0.36, cy1 + 0.02)} L${pt(nl * 0.62, cy1 + 0.06)} L${pt(nl * 0.66, cy0 + 0.02)} Z" fill="${dark}"/><path d="M${pt(nl * 0.47, cy1 + 0.05)} L${pt(nl * 0.47, cy0)}" stroke="${white}" stroke-width=".7"/>`);

  // ---- airline name
  if (name) { const ny = P.double ? yb + Hf * 0.48 : yb + Hf * 0.7, fs = Math.min(Hf * (P.double ? 0.14 : 0.2), (L * 0.42) / (name.length * 0.62));
    o.push(`<text x="${X(nl + 3.2)}" text-anchor="end" y="${Y(ny)}" font-size="${f(fs * K)}" font-weight="800" letter-spacing=".3" fill="${tail}" font-family="Overpass,system-ui,sans-serif">${esc(name)}</text>`); }

  // ---- near wing (side view: a thin sliver rising aft) and wingtip device
  const tx = wx + span * 0.6, ty = wy + Hf * 0.34, tch = chord * 0.3;
  o.push(`<path d="M${pt(wx - 0.5, wy + 0.2)} L${pt(tx, ty)} L${pt(tx + tch, ty - 0.15)} L${pt(wx + chord * 1.05, wy - Hf * 0.16)} L${pt(wx + chord * 0.4, wy - Hf * 0.2)} Z" fill="${gray}" stroke="${line}" stroke-width=".6"/>`);
  for (let i = 1; i <= 3; i++) { const fx = wx + chord * 0.5 + i * (tx - wx) * 0.22; o.push(`<path d="M${pt(fx, wy - Hf * 0.12 + i * (ty - wy) * 0.2)} L${pt(fx + 1.6, wy - Hf * 0.2 + i * (ty - wy) * 0.2)}" stroke="${line}" stroke-width="${f(0.35 * K)}" stroke-linecap="round"/>`); }
  const tip = P.tip, tc2 = tch * 0.9;
  if (tip === 'sharklet') o.push(`<path d="M${pt(tx + 0.1, ty)} C${pt(tx + 0.4, ty + 0.4)} ${pt(tx + 0.9, ty + 1.6)} ${pt(tx + 1.6, ty + 2.4)} L${pt(tx + 2.4, ty + 2.4)} C${pt(tx + 1.9, ty + 1.5)} ${pt(tx + tc2, ty + 0.5)} ${pt(tx + tc2, ty - 0.1)} Z" fill="${tail}"/>`);
  else if (tip === 'scimitar') o.push(`<path d="M${pt(tx, ty)} L${pt(tx + 1.4, ty + 2.6)} L${pt(tx + 2.1, ty + 2.6)} L${pt(tx + tc2, ty)} Z" fill="${tail}"/><path d="M${pt(tx + 0.3, ty - 0.1)} L${pt(tx + 1.2, ty - 1.3)} L${pt(tx + 1.6, ty - 1.3)} L${pt(tx + tc2, ty - 0.1)} Z" fill="${tail}"/>`);
  else if (tip === 'blended') o.push(`<path d="M${pt(tx, ty)} C${pt(tx + 0.5, ty + 0.3)} ${pt(tx + 0.9, ty + 1.6)} ${pt(tx + 1.2, ty + 2.5)} L${pt(tx + 1.9, ty + 2.5)} C${pt(tx + 1.7, ty + 1.4)} ${pt(tx + tc2, ty + 0.4)} ${pt(tx + tc2, ty - 0.1)} Z" fill="${tail}"/>`);
  else if (tip === 'winglet') o.push(`<path d="M${pt(tx + 0.2, ty)} L${pt(tx + 1.6, ty + 2.7)} L${pt(tx + 2.5, ty + 2.7)} L${pt(tx + tc2, ty - 0.1)} Z" fill="${tail}"/>`);
  else if (tip === 'curved') o.push(`<path d="M${pt(tx, ty)} C${pt(tx + 1.2, ty + 0.2)} ${pt(tx + 2.4, ty + 1.2)} ${pt(tx + 3.2, ty + 2.6)} L${pt(tx + 3.8, ty + 2.5)} C${pt(tx + 3, ty + 1)} ${pt(tx + tc2 + 0.6, ty + 0.1)} ${pt(tx + tc2, ty - 0.1)} Z" fill="${gray}" stroke="${line}" stroke-width=".5"/>`);
  else if (tip === 'fence') o.push(`<path d="M${pt(tx + 0.2, ty - 0.6)} L${pt(tx + 0.7, ty + 1.1)} L${pt(tx + 1.3, ty + 1.1)} L${pt(tx + 1.4, ty - 0.6)} Z" fill="${tail}"/>`);
  else if (tip === 'raked') o.push(`<path d="M${pt(tx, ty)} L${pt(tx + 3.2, ty + 0.35)} L${pt(tx + tc2, ty - 0.1)} Z" fill="${gray}" stroke="${line}" stroke-width=".5"/>`);

  // ---- engines
  const [ed, el] = P.eng;
  const engine = (ex, ey) => {
    const r = ed / 2, out = [];
    out.push(`<path d="M${pt(ex + el * 0.45, ey + r * 0.8)} L${pt(ex + el * 0.75, wy + 0.25)} L${pt(ex + el * 1.05, wy)} L${pt(ex + el * 0.95, ey + r * 0.5)} Z" fill="${gray}" stroke="${line}" stroke-width=".5"/>`);
    const bot = P.flat ? `L${pt(ex + el * 0.9, ey - r * 0.75)} L${pt(ex + el * 0.1, ey - r * 0.75)} C${pt(ex - 0.15, ey - r * 0.75)} ${pt(ex - 0.15, ey - r * 0.5)} ${pt(ex, ey - r * 0.3)}` : `C${pt(ex + el * 0.9, ey - r * 0.95)} ${pt(ex + el * 0.2, ey - r * 1.02)} ${pt(ex + 0.2, ey - r)} C${pt(ex - 0.12, ey - r)} ${pt(ex - 0.12, ey - r * 0.6)} ${pt(ex, ey - r * 0.4)}`;
    out.push(`<path d="M${pt(ex, ey + r * 0.4)} C${pt(ex - 0.12, ey + r)} ${pt(ex + 0.2, ey + r)} ${pt(ex + 0.5, ey + r)} L${pt(ex + el * 0.82, ey + r * 0.85)} L${pt(ex + el, ey + r * 0.35)} L${pt(ex + el, ey - r * 0.35)} ${bot} Z" fill="#eef1f3" stroke="${line}" stroke-width=".7"/>`);
    out.push(`<rect x="${X(ex + el * 0.3)}" y="${Y(ey + r * 0.98)}" width="${f(el * 0.12 * K)}" height="${f(ed * (P.flat ? 0.86 : 0.98) * K)}" fill="${accent}"/>`);
    out.push(`<path d="M${pt(ex + el, ey + r * 0.3)} L${pt(ex + el + Math.max(0.6, el * 0.16), ey)} L${pt(ex + el, ey - r * 0.3)} Z" fill="#5f6b74"/>`);
    out.push(`<ellipse cx="${X(ex + 0.03)}" cy="${Y(ey)}" rx="${f(0.16 * K)}" ry="${f(r * 0.8 * K)}" fill="#3a454d"/>`);
    if (P.chev) for (let i = -1; i <= 1; i++) out.push(`<path d="M${pt(ex + el * 0.98, ey + i * r * 0.3 + r * 0.12)} L${pt(ex + el * 1.04, ey + i * r * 0.3)} L${pt(ex + el * 0.98, ey + i * r * 0.3 - r * 0.12)}" fill="none" stroke="${line}" stroke-width=".6"/>`);
    return out.join('');
  };
  if (P.rear) { const ex = L * 0.7, ey = yb + Hf * 0.72; o.push(`<path d="M${pt(ex + el * 0.4, ey + ed * 0.3)} L${pt(ex + el * 0.8, yb + Hf * 0.78)} L${pt(ex + el * 0.9, ey)} Z" fill="${gray}"/>`); o.push(engine(ex, ey)); }
  else {
    const ey = yb - (Hf > 5 ? 0.15 : 0.05) - ed / 2 + (P.max ? 0.3 : 0), ex = wx - el * (P.max ? 0.78 : 0.62);
    if (P.quad) { o.push(engine(ex + span * 0.32, ey + 1.1)); }
    o.push(engine(ex, ey));
  }

  const vx = -1.2 * K + X(-1.2) * 0 + 0, vw = (L + 3.4) * K, vh = (top + 0.3) * K;
  const svg = `<svg viewBox="0 0 ${f(vw)} ${f(vh)}" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Side view of the aircraft"><defs><linearGradient id="csfus" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffffff"/><stop offset=".55" stop-color="#f6f8f9"/><stop offset="1" stop-color="#d9e0e4"/></linearGradient></defs>${o.join('')}</svg>`;
  cache.set(key, svg); return svg;
}
window.PlaneArt = { art, MODELS: M };
})();
