// Game engine: time, demand, flights, economy, levels, autopilot, advisor. No DOM here.
(() => {
const HOUR = 36e5, DAY = 864e5, SLOT = 18e5, STEP = 3e5;
const AP = new Map(), AC = new Map();
const addAirport = a => AP.set(a[0], { icao: a[0], iata: a[1], city: a[2], country: a[3], lat: a[4], lon: a[5], size: a[6], wealth: a[7] });
AIRPORTS.forEach(addAirport);
AIRCRAFT.forEach(a => AC.set(a[0], { id: a[0], maker: a[1], name: a[2], cap: a[3], range: a[4], speed: a[5], burn: a[6], price: a[7], check: a[8], lvl: a[9], kind: a[10] || 'pax' }));

function hash(s) { let h = 2166136261; s = String(s); for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } h ^= h >>> 13; h = Math.imul(h, 2246822507); h ^= h >>> 16; return (h >>> 0) / 4294967296; }
const rad = x => x * Math.PI / 180;
function distKm(a, b) {
  const dLat = rad(b.lat - a.lat), dLon = rad(b.lon - a.lon);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLon / 2) ** 2;
  return Math.round(12742 * Math.asin(Math.sqrt(h)));
}
const dist = (x, y) => distKm(AP.get(x), AP.get(y));

// Daily passenger demand between two airports (both directions share it).
function rawDemand(x, y) {
  const a = AP.get(x), b = AP.get(y); if (!a || !b || x === y) return { y: 0, j: 0, f: 0, c: 0, d: 0 };
  const d = distKm(a, b);
  if (d < 150) return { y: 0, j: 0, f: 0, c: 0, d };
  const df = d < 400 ? 0.45 : d < 800 ? 0.75 : d < 7000 ? 1 : d < 10000 ? 0.85 : 0.65;
  const jit = 0.7 + 0.6 * hash([x, y].sort().join('-'));
  const w = (a.wealth + b.wealth) / 2;
  const Y = Math.round(48 * a.size * b.size * df * jit);
  const C = Math.round(10 * a.size * b.size * df * (0.7 + 0.6 * hash('c' + [x, y].sort().join('-'))) * (0.8 + 0.2 * w));
  return { y: Y, j: Math.round(Y * (0.1 + 0.07 * w)), f: Math.round(Y * (0.025 + 0.035 * w)), c: C, d };
}
// Rivals and events change the demand you can actually sell.
const compFactor = n => Math.max(0.55, Math.pow(0.85, n));
const pairKey = (a, b) => [a, b].sort().join('-');
const rivalsOn = (a, b) => { if (!G || !G.rivals) return []; const k = pairKey(a, b); return G.rivals.filter(r => r.routes.includes(k)); };
const activeEvents = () => (G && G.events || []).filter(e => e.start <= G.t && e.end > G.t);
function demand(x, y) {
  const d = rawDemand(x, y); if (!G) return d;
  const c = compFactor(rivalsOn(x, y).filter(r => !allied(r)).length); let Y = d.y * c, J = d.j * c, F = d.f * c, Cg = d.c * c; const k = pairKey(x, y);
  for (const e of activeEvents()) {
    if (e.type === 'boost' && pairKey(e.a, e.b) === k) { if (e.cls === 'y') Y += e.add; else if (e.cls === 'j') J += e.add; else F += e.add; }
    else if (e.type === 'festival' && (x === e.ap || y === e.ap)) Y *= 1.4;
    else if (e.type === 'strike' && (x === e.ap || y === e.ap)) { Y *= 0.5; J *= 0.5; F *= 0.5; Cg *= 0.5; }
  }
  const lo = G.loyal && G.loyal[k]; if (lo) { Y += lo.y || 0; J += lo.j || 0; F += lo.f || 0; }
  { const cb = connBonus(x, y); Y += cb.y; J += cb.j; F += cb.f; const sf = (seasonAt(x) + seasonAt(y)) / 2, hj = hajjFactor(x, y); Y *= sf * hj; J *= 1 + (sf - 1) * 0.4; F *= 1 + (sf - 1) * 0.6; Cg *= 1 + (sf - 1) * 0.3;
    if (partnerHub(x) || partnerHub(y)) { Y *= 1.08; J *= 1.08; F *= 1.08; } const cm = campMul(x, y); Y *= cm.y; J *= cm.p; F *= cm.p; const sm = satMul(); Y *= sm; J *= sm; F *= sm; }
  if (G.service) { const sv = SERVICE[G.service] || SERVICE.standard, cab = 1 + 0.015 * ((G.train && G.train.service) || 0), lg = 1 + (LOUNGE[Math.max(loungeEff(x), loungeEff(y))] || { boost: 0 }).boost; Y *= sv.demand * cab; J *= sv.demand * cab * lg; F *= sv.demand * cab * lg; }
  return { y: Math.round(Y), j: Math.round(J), f: Math.round(F), c: Math.round(Cg), d: d.d };
}
const cargoPrice = d => Math.floor(2.4 * d + 1200);
const prices = d => [Math.floor((0.4 * d + 170) * 1.1), Math.floor((0.8 * d + 560) * 1.08), Math.floor((1.2 * d + 1200) * 1.06)];
const priceFactor = m => m <= 1 ? 1 : Math.max(0, 1 - (m - 1) * 3.3);
const hoursFor = (ac, d) => d / (ac.speed * 1.5);

// Fuel and CO2 market: a new price every 30 minutes, known in advance (like real price tables).
function fuelPrice(slot) { const r = hash('fuel' + slot); return Math.round((r < 0.12 ? 300 + r / 0.12 * 400 : 700 + (r - 0.12) / 0.88 * 2300) / 10) * 10; }
function co2Price(slot) { const r = hash('co2' + slot); return Math.round(r < 0.18 ? 100 + r / 0.18 * 20 : 120 + (r - 0.18) / 0.82 * 80); }

const xpNeed = L => Math.round(100 * Math.pow(L - 1, 1.7));
const levelOf = xp => { let L = 1; while (xp >= xpNeed(L + 1) && L < 99) L++; return L; };
const opsSlots = L => L < 10 ? 0 : L < 12 ? 5 : L < 15 ? 10 : L < 20 ? 20 : L < 25 ? 50 : 9999;
const maxHubs = L => 1 + Math.floor(L / 5);
const tankCap = L => 2000000 + L * 500000;
const fuelCap = () => tankCap(G.level) + ((G.tanks && G.tanks.fuel) || 0) * 1000000;
const co2Cap = () => tankCap(G.level) + ((G.tanks && G.tanks.co2) || 0) * 1000000;
const tankPrice = n => Math.round(2000000 * Math.pow(1.25, n));
// Onboard service levels: catering cost per passenger-hour, demand and fare effects
const SERVICE = { basic: { name: 'Basic (snacks)', cost: 2, demand: 0.95, fare: 1 }, standard: { name: 'Standard meals', cost: 7, demand: 1, fare: 1 }, premium: { name: 'Premium dining', cost: 16, demand: 1.06, fare: 1.03 } };
const LOUNGE = [null, { name: 'Lounge', build: 3000000, upkeep: 40000, boost: 0.1, lvl: 3 }, { name: 'Business lounge', build: 8000000, upkeep: 90000, boost: 0.2, lvl: 6 }, { name: 'Flagship lounge', build: 18000000, upkeep: 180000, boost: 0.3, lvl: 10 }];
const TRAIN = { skill: 'Pilot skill', service: 'Cabin service', mgmt: 'Management' };
const trainPrice = l => 2000000 * Math.pow(2, l);
const WAGE = { pilot: 8000, cabin: 2000, eng: 3000 };
// ---- Crew ----
const WIDE_FAM = new Set(['a300', 'a330', 'a340', 'a350', 'a380', 'b767', 'b777', 'b787', 'b747']);
const isWide = ac => { const m = window.PlaneArt && PlaneArt.MODELS && PlaneArt.MODELS[ac.id]; return m ? WIDE_FAM.has(m[0]) : ac.cap > 300; };
const CREWLVL = { min: { name: 'Minimum', fare: 0.97, sales: 0.95 }, rec: { name: 'Recommended', fare: 1, sales: 1 }, extra: { name: 'Extra', fare: 1.03, sales: 1.15 } };
const RATING_DAYS = 3, ratingPrice = () => 3000000 * Math.max(1, (G.ratings || []).length);
// One plane's crew: several crew sets (shifts) so it can keep flying while others rest.
function planeCrew(p) {
  const ac = AC.get(p.ac), sets = isWide(ac) ? 4 : 3, cargo = ac.kind === 'cargo';
  const seats = cargo ? 0 : ((p.cfg.y + p.cfg.j + p.cfg.f) || ac.cap);
  const min = cargo ? 0 : Math.ceil(seats / 50), rec = cargo ? 0 : Math.max(min, Math.ceil(p.cfg.y / 50 + p.cfg.j / 20 + p.cfg.f / 8));
  const lvl = cargo ? 'rec' : (p.crew || 'rec'), per = lvl === 'min' ? min : lvl === 'extra' ? Math.ceil(rec * 1.25) : rec;
  return { sets, pilots: 2 * sets, cabin: per * sets, min: min * sets, rec: rec * sets, extra: Math.ceil(rec * 1.25) * sets, lvl, maker: ac.maker, perSet: { pilots: 2, cabin: per } };
}
function crewNeeds() {
  const pilots = { Airbus: 0, Boeing: 0 }; let cabin = 0;
const own = G.planes.filter(p => p.st !== 'leased');
  for (const p of own) { const c = planeCrew(p); pilots[c.maker] = (pilots[c.maker] || 0) + c.pilots; cabin += c.cabin; }
  return { pilots: pilots.Airbus + pilots.Boeing, byMaker: pilots, cabin, eng: Math.ceil(own.length / 2) };
}
const crewCount = () => G.realism ? { pilots: (G.staff.pilots.Airbus || 0) + (G.staff.pilots.Boeing || 0), byMaker: G.staff.pilots, cabin: G.staff.cabin, eng: G.staff.eng } : crewNeeds();
function crewWages() {
  if (G.realism && G.people) {
    const t = G.train || {}, jobs = G.trainJob || {}, lift = 1 + 0.05 * ((t.skill || 0) + (t.service || 0) + (t.mgmt || 0)) / 3, ot = { pilot: jobs.skill ? 1.1 : 1, cabin: jobs.service ? 1.1 : 1, eng: jobs.mgmt ? 1.1 : 1 };
    return Math.round(lift * G.people.reduce((a, x) => a + (x.sal || 0) * ot[x.r], 0));
  }
  const n = crewCount(), t = G.train || {}, jobs = G.trainJob || {}, lift = 1 + 0.05 * ((t.skill || 0) + (t.service || 0) + (t.mgmt || 0)) / 3;
  const makers = Math.max(1, (G.ratings || []).length), pw = WAGE.pilot * (1 + 0.04 * (makers - 1));
  return Math.round(lift * (n.pilots * pw * (jobs.skill ? 1.1 : 1) + n.cabin * WAGE.cabin * (jobs.service ? 1.1 : 1) + n.eng * WAGE.eng * (jobs.mgmt ? 1.1 : 1)));
}
// Realism mode: which planes have a full crew from the people you hired
function staffedIds() {
  if (!G.realism) return null; const pool = { Airbus: G.staff.pilots.Airbus || 0, Boeing: G.staff.pilots.Boeing || 0, cabin: G.staff.cabin, eng: G.staff.eng * 2 }, ok = new Set();
  for (const p of G.planes) { if (p.st === 'leased') continue; const c = planeCrew(p); if (pool[c.maker] >= c.pilots && pool.cabin >= c.cabin && pool.eng >= 1) { pool[c.maker] -= c.pilots; pool.cabin -= c.cabin; pool.eng -= 1; ok.add(p.id); } }
  return ok;
}
const HIRE_FEE = { pilot: 50000, cabin: 10000, eng: 20000 };
const JOIN_FEE = { pilot: 5000, cabin: 1000, eng: 2000 };
const ROLE = { pilot: 'Pilot', cabin: 'Cabin crew', eng: 'Engineer' };
// ---- People (Realism mode): every crew member is a person with a portrait, salary and training bond ----
const PCACHE = new Map();
let Q = { skill: 3, service: 3 };
function profile(x) {
  // x is a stored record {s (seed), r (role), m (maker), ...}; static details come from the seed
  const k = x.s + x.r + (x.m || '') + (x.lo ? 'L' : ''); let b = PCACHE.get(k);
  if (!b) { b = Staff.make(n => hash(G.seed + 'pp' + x.s + '-' + n), x.r, x.m, 0, !!x.lo); PCACHE.set(k, b); if (PCACHE.size > 6000) PCACHE.clear(); }
  return Object.assign({}, b, x, { id: x.id, role: x.r, maker: x.m });
}
const marketPay = role => WAGE[role];
function newRec(role, maker, extra) {
  G.pseq = (G.pseq || 0) + 1; const x = { id: 'm' + G.pseq.toString(36), s: G.pseq, r: role }; if (G.localOnly) x.lo = 1;
  if (role === 'pilot') x.m = maker; return Object.assign(x, extra || {});
}
function syncStaff() {
  const st = { pilots: { Airbus: 0, Boeing: 0 }, cabin: 0, eng: 0 }; let ps = 0, pn = 0, cs = 0, cn = 0;
  for (const x of G.people || []) {
    if (x.r === 'pilot') { st.pilots[x.m] = (st.pilots[x.m] || 0) + 1; ps += profile(x).skill; pn++; }
    else if (x.r === 'cabin') { st.cabin++; cs += profile(x).service; cn++; } else st.eng++;
  }
  G.staff = st; Q = { skill: pn ? ps / pn : 3, service: cn ? cs / cn : 3 };
}
const qWear = () => G.realism ? 1.12 - 0.05 * Q.skill : 1;
const qFare = () => G.realism ? 0.985 + 0.007 * Q.service : 1;
const qSales = () => G.realism ? 0.9 + 0.04 * Q.service : 1;
function addPeople(role, n, maker, viaAgency) {
  for (let i = 0; i < n; i++) { const x = newRec(role, maker, { j: G.t, debt: 0 }); x.sal = profile(x).ask; x.ag = viaAgency ? 1 : undefined; G.people.push(x); }
}
function hire(kind, n, maker) {
  if (!G.realism) err('Turn on Realism mode to hire crew yourself'); n = Math.round(n);
  if (kind === 'pilot' && !['Airbus', 'Boeing'].includes(maker)) err('Choose Airbus or Boeing pilots');
  if (n > 0) { const c = n * HIRE_FEE[kind]; if (G.cash < c) err(`Hiring costs ${money(c)}`); G.cash -= c; book('out', 'recruitment', c); addPeople(kind, n, maker, true); }
  else if (n < 0) { // let go the newest hires of that group first
    let left = -n; for (let i = G.people.length - 1; i >= 0 && left > 0; i--) { const x = G.people[i]; if (x.r === kind && (kind !== 'pilot' || x.m === maker)) { G.people.splice(i, 1); left--; dropLetter(x.id); } }
  }
  syncStaff();
}
const severance = x => Math.round((x.sal || marketPay(x.r)) * 5);
function letGo(id) {
  const i = G.people.findIndex(x => x.id === id); if (i < 0) err('This person no longer works here');
  const x = G.people[i], c = severance(x); if (G.cash < c) err(`Severance pay is ${money(c)}`);
  G.cash -= c; book('out', 'recruitment', c); G.people.splice(i, 1); dropLetter(id); syncStaff();
  log(`${profile(x).name} (${ROLE[x.r]}) was let go with ${money(c)} severance pay. Their training bond is cancelled.`, 'bad');
}
function dropLetter(id) { if (G.letters) G.letters = G.letters.filter(l => l.id !== id); }
// Job applications
const APP_MAX = 30, APP_DAYS = 4;
function shortage() {
  const n = crewNeeds(), c = G.staff || { pilots: {}, cabin: 0, eng: 0 };
  return { Airbus: Math.max(0, (n.byMaker.Airbus || 0) - (c.pilots.Airbus || 0)), Boeing: Math.max(0, (n.byMaker.Boeing || 0) - (c.pilots.Boeing || 0)), cabin: Math.max(0, n.cabin - c.cabin), eng: Math.max(0, n.eng - c.eng) };
}
function appsHalf(k) {
  if (!G.realism) return; G.apps = G.apps || []; G.rejected = G.rejected || [];
  G.apps = G.apps.filter(a => a.end > G.t);
  // rejected people come back
  for (let i = G.rejected.length - 1; i >= 0; i--) { const r = G.rejected[i]; if (r.back <= G.t && G.apps.length < APP_MAX) { G.rejected.splice(i, 1); G.apps.push(Object.assign(r, { t: G.t, end: G.t + APP_DAYS * DAY, back: undefined, again: (r.again || 0) + 1 })); } }
  const H = x => hash(G.seed + 'ap' + k + '-' + x), sh = shortage(), tot = sh.Airbus + sh.Boeing + sh.cabin + sh.eng;
  const n = 2 + Math.floor(H(0) * 2) + Math.min(3, Math.ceil(tot / 6));
  const makers = (G.ratings && G.ratings.length ? G.ratings : ['Airbus']);
  const opts = makers.map(m => ['pilot', m, 1 + sh[m] * 0.6]).concat([['cabin', undefined, 2 + sh.cabin * 0.3], ['eng', undefined, 0.8 + sh.eng * 0.6]]);
  const W = opts.reduce((t, o) => t + o[2], 0);
  for (let i = 0; i < n && G.apps.length < APP_MAX; i++) {
    let w = H('r' + i) * W, o = opts[0]; for (const q of opts) { if ((w -= q[2]) <= 0) { o = q; break; } }
    const x = newRec(o[0], o[1], { t: G.t, end: G.t + APP_DAYS * DAY }); x.ask = profile(x).ask; G.apps.push(x);
  }
}
function acceptApp(id) {
  if (!G.realism) err('Turn on Realism mode first');
  const i = (G.apps || []).findIndex(a => a.id === id); if (i < 0) err('This application is no longer open');
  const a = G.apps[i], fee = JOIN_FEE[a.r]; if (G.cash < fee) err(`Onboarding costs ${money(fee)}`);
  G.cash -= fee; book('out', 'recruitment', fee); G.apps.splice(i, 1);
  G.people.push({ id: a.id, s: a.s, r: a.r, m: a.m, lo: a.lo, j: G.t, sal: a.ask, debt: 0 }); syncStaff();
  log(`Welcome aboard: ${profile(a).name} joined as ${a.r === 'pilot' ? a.m + ' pilot' : ROLE[a.r].toLowerCase()} on ${money(a.ask)} a day.`, 'good');
}
function rejectApp(id) {
  const i = (G.apps || []).findIndex(a => a.id === id); if (i < 0) err('This application is no longer open');
  const a = G.apps.splice(i, 1)[0], again = a.again || 0, H = hash(G.seed + 'rj' + a.id + again);
  // They will try again later, often asking for a little less
  a.back = G.t + (2 + again + H * 3) * DAY; a.ask = Math.max(Math.round(marketPay(a.r) * 0.7 / 50) * 50, Math.round(a.ask * (0.95 + H * 0.05) / 50) * 50);
  G.rejected = G.rejected || []; G.rejected.push(a); if (G.rejected.length > 80) G.rejected.shift();
}
// Resignation letters with training bond
const LETTER_DAYS = 3;
function lettersDay(day) {
  if (!G.realism || !G.people.length) return; G.letters = G.letters || [];
  for (const l of G.letters.slice()) if (l.due <= G.t) resign(l.id, true);
  if (G.letters.length >= 8) return;
  for (const x of G.people) {
    if (G.letters.length >= 8) break; if (G.letters.some(l => l.id === x.id) || x.stay > G.t || G.t - (x.j || 0) < 2 * DAY) continue;
    const low = (x.sal || 0) < marketPay(x.r) * 0.95, p = 0.0012 + (low ? 0.004 : 0);
    if (hash(G.seed + 'rs' + x.id + day) < p) {
      const L = Staff.letter(profile(x), G.name, n => hash(G.seed + 'lt' + x.id + day + '-' + n));
      if (low && L.kind !== 'salary' && hash(G.seed + 'lk' + x.id + day) < 0.6) Object.assign(L, Staff.letter(profile(x), G.name, n => n === 1 ? 0 : 0.5));
      G.letters.push({ id: x.id, t: G.t, due: G.t + LETTER_DAYS * DAY, kind: L.kind, reason: L.reason, body: L.body }); emit('letter', profile(x).name);
    }
  }
}
function resign(id, auto) {
  const i = G.people.findIndex(x => x.id === id); dropLetter(id); if (i < 0) return;
  const x = G.people[i], d = Math.round(x.debt || 0); G.people.splice(i, 1);
  if (d) { G.cash += d; book('in', 'bond', d); }
  syncStaff();
  log(`${profile(x).name} (${x.r === 'pilot' ? x.m + ' pilot' : ROLE[x.r].toLowerCase()}) left the airline${auto ? ' at the end of the notice period' : ''}.${d ? ` They repaid ${money(d)} of training costs under their bond.` : ''}`, 'event');
}
function counterOffer(id, pct) {
  const l = (G.letters || []).find(q => q.id === id), x = G.people.find(q => q.id === id); if (!l || !x) err('This letter is no longer open');
  if (l.offered) err('You already made an offer');
  const raise = Math.round(x.sal * pct / 100 / 50) * 50, chance = l.kind === 'salary' ? (pct >= 20 ? 0.85 : 0.55) : (pct >= 20 ? 0.3 : 0.12);
  if (hash(G.seed + 'co' + id + l.t + pct) < chance) {
    x.sal += raise; x.stay = G.t + 20 * DAY; dropLetter(id); syncStaff();
    log(`${profile(x).name} accepted your offer of +${pct}% (${money(x.sal)} a day) and is staying.`, 'good'); return true;
  }
  l.offered = pct; log(`${profile(x).name} thanked you but declined the +${pct}% offer.`, 'bad'); return false;
}
// Training is paid by the airline; each person in the trained group owes an equal share under their bond
const TRAIN_ROLE = { skill: 'pilot', service: 'cabin', mgmt: 'eng' };
function addBond(track, c) {
  if (!G.realism) return; const grp = G.people.filter(x => x.r === TRAIN_ROLE[track]); if (!grp.length) return;
  const each = c / grp.length; for (const x of grp) { x.debt = (x.debt || 0) + each; (x.tr = x.tr || []).push(track); }
}
function setRealism(on) {
  G.realism = !!on;
  if (on) {
    G.people = G.people || []; G.apps = G.apps || []; G.rejected = G.rejected || []; G.letters = G.letters || [];
    if (!G.people.length) { const n = crewNeeds(); addPeople('pilot', n.byMaker.Airbus || 0, 'Airbus'); addPeople('pilot', n.byMaker.Boeing || 0, 'Boeing'); addPeople('cabin', n.cabin); addPeople('eng', n.eng); }
    syncStaff(); if (!G.apps.length) appsHalf(G.half || 0);
    log('Realism mode on: every crew member is now a real person. Read job applications and resignation letters in the Staff tab.', 'good');
  } else log('Realism mode off: crew are hired automatically again.', 'good');
}
function setCrew(p, lvl) { if (!CREWLVL[lvl]) err('Unknown crew level'); if (AC.get(p.ac).kind === 'cargo') err('Freighters have no cabin crew'); p.crew = lvl; }
const ratingPending = maker => G.ratingJob && G.ratingJob[maker] && G.ratingJob[maker] > G.t;
const loungeAt = icao => (G && G.lounges && G.lounges[icao]) || 0;
const loungeUpkeep = () => Object.values(G.lounges || {}).reduce((t, l) => t + (l ? LOUNGE[l].upkeep : 0), 0);
// Finance ledger: one entry per game day
function book(type, cat, amt) { if (!G || !amt) return; const d = Math.floor(G.t / DAY); G.fin = G.fin || {}; const e = G.fin[d] = G.fin[d] || { in: {}, out: {}, inv: {} }; e[type][cat] = (e[type][cat] || 0) + Math.round(amt); }
function dayTick(day) {
  const w = crewWages(), u = loungeUpkeep();
  if (w) { G.cash -= w; book('out', 'crew', w); }
  lettersDay(day); leaseDay(); loanDay(); satDay(); charterDay(day); missionsDay(day);
  for (const r of G.routes) if (r.h) for (const k of Object.keys(r.h)) if (+k < day - 30) delete r.h[k];
  for (const p of G.planes) if (p.h) for (const k of Object.keys(p.h)) if (+k < day - 30) delete p.h[k];
  snapshot(day); if (!G.repNext) G.repNext = day + 7; if (day >= G.repNext) { makeReport(day); G.repNext = day + 7; }
  if (u) { G.cash -= u; book('out', 'lounges', u); }
  if (G.fin) for (const k of Object.keys(G.fin)) if (+k < day - 40) delete G.fin[k];
}
const OPS_LEVEL = 10, OPS_FEE = 0.03;

let G = null; // game state
const listeners = [];
let quiet = false;
const emit = (type, data) => { if (!quiet) listeners.forEach(f => { try { f(type, data); } catch (e) {} }); };
const log = (msg, kind = '') => { G.log.unshift({ t: G.t, msg, kind }); if (G.log.length > 120) G.log.length = 120; };

function newGame(name) {
  const t = Date.now();
  G = { v: 1, name: name || 'SriLankan Airlines', ulName: true, ulName2: true, t, real: t, speed: 1, cash: 20000000, fuel: 1500000, co2: 1500000, xp: 0, level: 1,
    hubs: ['VCBI'], routes: [], planes: [], pool: {}, log: [], seq: 0, checkins: 4,
    ops: { on: true, depart: true, repair: true, repairAt: 25, check: true, seats: true, fuel: true, fuelAt: 600, co2: true, co2At: 120 },
    stats: { flights: 0, pax: 0, revenue: 0, autoFees: 0 }, est: { fuel: 900, co2: 140 } };
  G.gid = t;
  initWorld();
  log(`Welcome to Ceylon Skies, ${G.name}! Your hub is Colombo (CMB). Buy a plane in the Shop, or let the Advisor pick your first route.`, 'good');
  return G;
}

const rt = id => G.routes.find(r => r.id === id);
const planesOn = id => G.planes.filter(p => p.route === id).length;
const uid = p => p + (++G.seq).toString(36);
function regFor(n) { const L = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'; return '4R-' + L[Math.floor(n / 676) % 26] + L[Math.floor(n / 26) % 26] + L[n % 26]; }

function poolOf(r) {
  const day = Math.floor(G.t / DAY); let p = G.pool[r.id];
  if (!p || p.day !== day) { const d = demand(r.a, r.b); p = G.pool[r.id] = { day, y: d.y, j: d.j, f: d.f, c: d.c }; }
  if (p.c === undefined) p.c = demand(r.a, r.b).c;
  return p;
}

// ---- Estimates used by the advisor, seat optimiser and shop ----
function tripsPerDay(ac, d, auto, stops = 0) { const h = hoursFor(ac, d) + STOP_H * stops; const max = Math.max(1, Math.floor(24 / (h + 0.25))); return auto ? max : Math.min(G.checkins, max); }
function bestCfg(ac, dm, d, n, trips) {
  const P = prices(d), U = [1, 2, 3], dem = [dm.y, dm.j, dm.f].map(v => v / (trips * Math.max(1, n)));
  const order = [0, 1, 2].sort((a, b) => P[b] / U[b] - P[a] / U[a]);
  const s = [0, 0, 0]; let rem = ac.cap;
  for (const i of order) { const k = Math.max(0, Math.min(Math.floor(dem[i]), Math.floor(rem / U[i]))); s[i] = k; rem -= k * U[i]; }
  s[0] += rem;
  return { y: s[0], j: s[1], f: s[2] };
}
function estimate(ac, a, b, n = 1, auto = opsUnlocked(), via) {
  if (via && via.length) return chainEst(ac, [a, ...via, b], n, auto);
  const dm = demand(a, b), d = dm.d;
  if (!d || d > ac.range) return null;
  const trips = tripsPerDay(ac, d, auto);
  if (ac.kind === 'cargo') {
    const per = dm.c / (trips * n), load = Math.min(ac.cap, per), rev = load * cargoPrice(d), h = hoursFor(ac, d);
    const cost = ac.burn * d * G.est.fuel / 1000 + d * load * 0.9 * G.est.co2 / 1000 + ac.price * 0.009 * 0.08 + ac.price * 0.012 * h / ac.check + (auto ? rev * OPS_FEE : 0);
    const pf = rev - cost, pd = pf * trips;
    return { ac, a, b, d, dm, trips, cfg: { y: 0, j: 0, f: 0 }, cargo: true, load, rev, pf, pd, h, maxN: Math.max(1, Math.floor(dm.c / (ac.cap * trips))), pax: 0, payback: pd > 0 ? (ac.price + extraCost(ac)) / pd : Infinity };
  }
  const cfg = bestCfg(ac, dm, d, n, trips), P = prices(d);
  const per = [dm.y, dm.j, dm.f].map(v => v / (trips * n));
  const pax = [Math.min(cfg.y, per[0]), Math.min(cfg.j, per[1]), Math.min(cfg.f, per[2])];
  const rev = pax[0] * P[0] + pax[1] * P[1] + pax[2] * P[2];
  const units = pax[0] + 2 * pax[1] + 3 * pax[2], seats = cfg.y + cfg.j + cfg.f, h = hoursFor(ac, d);
  const cost = ac.burn * d * G.est.fuel / 1000 + d * (units + seats) * 0.1 * G.est.co2 / 1000 + ac.price * 0.009 * 0.08 + ac.price * 0.012 * h / ac.check + (auto ? rev * OPS_FEE : 0);
  const pf = rev - cost, pd = pf * trips;
  const maxN = Math.max(1, Math.floor((dm.y + 2 * dm.j + 3 * dm.f) / (ac.cap * trips)));
  return { ac, a, b, d, dm, trips, cfg, rev, pf, pd, h, maxN, pax: pax[0] + pax[1] + pax[2], payback: pd > 0 ? (ac.price + extraCost(ac)) / pd : Infinity };
}
// Aircraft maker filter for every suggestion: all, Airbus, Boeing or the makers your pilots already fly
const makerOk = ac => { const f = G.makerPref || 'all'; return f === 'all' || (f === 'fleet' ? (G.ratings && G.ratings.length ? G.ratings.includes(ac.maker) : true) : ac.maker === f); };
const unlockedModels = (kind = 'pax') => [...AC.values()].filter(ac => ac.lvl <= G.level && ac.kind === kind && makerOk(ac));
function bestPlane(a, b, n = 1, by = 'payback', models = unlockedModels(), via) {
  let best = null;
  for (const ac of models) { const e = estimate(ac, a, b, n, opsUnlocked(), via); if (!e || e.pd <= 0) continue;
    if (!best || (by === 'profit' ? e.pd > best.pd : e.payback < best.payback)) best = e; }
  return best;
}
// want: which purchase risks to allow, e.g. ['ok'] or ['ok','warn']; null = any
function advise(hub, sort = 'profit', limit = 30, want = null) {
  const flown = new Set(G.routes.filter(r => r.a === hub || r.b === hub).map(r => r.a === hub ? r.b : r.a));
  const out = [], models = unlockedModels(sort === 'cargo' ? 'cargo' : 'pax'), R = want ? risk() : null;
  const lvl = (ac, fee) => { const x = planeWages(ac.id), left = G.cash - ac.price - extraCost(ac) - fee; return left < 0 ? 'cant' : left < R.fixed + x ? 'danger' : left < R.reserve + 2 * x ? 'warn' : 'ok'; };
  for (const ap of AP.values()) {
    if (ap.icao === hub || flown.has(ap.icao)) continue;
    const dm = demand(hub, ap.icao);
    if (sort === 'cargo' ? dm.c < 25 : dm.y + 2 * dm.j + 3 * dm.f < 150) continue;
    const fee = routeFee(dm.d), ms = want ? models.filter(ac => want.includes(lvl(ac, fee))) : models; if (!ms.length) continue;
    const e = bestPlane(hub, ap.icao, 1, sort === 'payback' ? 'payback' : 'profit', ms); if (!e) continue;
    out.push(e);
  }
  const key = { cargo: e => -e.pd, profit: e => -e.pd, pax: e => -(e.dm.y + e.dm.j + e.dm.f), payback: e => e.payback }[sort] || (e => -e.pd);
  return out.sort((x, y) => key(x) - key(y)).slice(0, limit);
}

// ---- World: rivals and events ----
const TOP = new Map();
function topDest(hub, n = 40) {
  if (!TOP.has(hub)) { const out = []; for (const ap of AP.values()) { if (ap.icao === hub) continue; const d = rawDemand(hub, ap.icao); if (d.d < 300) continue; out.push([ap.icao, d.y + 2 * d.j + 3 * d.f]); }
    TOP.set(hub, out.sort((a, b) => b[1] - a[1]).slice(0, 60).map(x => x[0])); }
  return TOP.get(hub).slice(0, n);
}
function makeRivals() {
  return AIRLINES.filter(a => AP.has(a[2]) && a[0] !== 'UL').map(([iata, name, hub, color, tier], i) => {
    const top = topDest(hub, 30), routes = [], want = 3 + tier * 3;
    for (let k = 0; routes.length < want && k < top.length; k++) if (hash(G.seed + iata + k) < 0.75) routes.push(pairKey(hub, top[k]));
    if (distKm(AP.get(hub), AP.get('VCBI')) < 9000 && tier >= 3 && hash(G.seed + iata + 'cmb') < 0.6) routes.push(pairKey(hub, 'VCBI'));
    return { id: iata, iata, name, hub, color, tier, routes: [...new Set(routes)], value: Math.round(25e6 * Math.pow(tier, 1.7) * (0.8 + 0.4 * hash(G.seed + iata + 'v'))), planes: tier * 6 + Math.floor(hash(G.seed + iata + 'p') * 8) };
  });
}
function initWorld() {
  G.seed = G.seed || Math.floor(Math.random() * 1e9);
  G.livery = G.livery || { tail: '#0b3a75', accent: '#c8102e' };
  G.events = G.events || [];
  if (G.half === undefined) G.half = Math.floor(G.t / (DAY / 2));
  G.tanks = G.tanks || { fuel: 0, co2: 0 }; G.service = G.service || 'standard'; G.sales = G.sales !== undefined ? G.sales : true; G.lounges = G.lounges || {}; G.train = G.train || { skill: 0, service: 0, mgmt: 0 }; G.fin = G.fin || {}; G.trainJob = G.trainJob || {}; G.ratingJob = G.ratingJob || {};
  if (!G.ratings) { G.ratings = [...new Set(G.planes.map(p => AC.get(p.ac).maker))]; }
  if (G.realism && !G.people) { // older Realism saves: turn crew counts into people
    const st = G.staff || crewNeeds(); G.people = []; G.apps = []; G.rejected = []; G.letters = [];
    const pm = st.pilots || st.byMaker || {}; addPeople('pilot', pm.Airbus || 0, 'Airbus'); addPeople('pilot', pm.Boeing || 0, 'Boeing'); addPeople('cabin', st.cabin || 0); addPeople('eng', st.eng || 0); appsHalf(G.half || 0);
  }
  if (G.realism) syncStaff();
  if (G.sat == null) G.sat = 60; G.ot = G.ot || []; G.loans = G.loans || []; G.stats.charters = G.stats.charters || 0;
  if (!G.mis || G.mis.day !== Math.floor(G.t / DAY)) missionsDay(Math.floor(G.t / DAY)); if (!G.charters) { G.charters = []; charterDay(Math.floor(G.t / DAY)); }
  if (!G.achV) { G.ach = G.ach || {}; let xp = 0, n = 0; for (const [id, , , test, x] of ACH) { let ok = false; try { ok = test(G); } catch (e) {} if (ok) { G.ach[id] = G.t; xp += x; n++; } }
    G.achV = 1; if (n) { G.xp += xp; G.level = Math.max(G.level, levelOf(G.xp)); log(`${n} achievement${n > 1 ? 's' : ''} unlocked from your progress so far: +${xp} XP.`, 'level'); } }
  agentState(); G.wk = G.wk || {}; G.camps = G.camps || []; if (!G.sh || !G.sh.length) { G.sh = []; snapshot(Math.floor(G.t / DAY)); } if (!G.repNext) G.repNext = Math.floor(G.t / DAY) + 7;
  if (!G.typesFlown) G.typesFlown = [...new Set(G.planes.map(p => p.ac))];
  if (!G.xpPairs) G.xpPairs = G.routes.map(r => chainOf(r, 0).join('>'));
  if (G.rivalsV !== 2) { G.rivals = makeRivals(); G.rivalsV = 2; }
  if (!G.ulName2) { G.name = 'SriLankan Airlines'; G.livery = { tail: '#0b3a75', accent: '#c8102e' }; G.ulName2 = true; G.ulName = true; }
}
function rivalDay(day) {
  for (const r of G.rivals) {
    const h = hash(G.seed + r.id + 'd' + day);
    r.value = Math.round(r.value * (1.004 + h * 0.016));
    if (h < 0.12 + (r.tier || 3) * 0.06) {
      let pick = null;
      if (hash(G.seed + r.id + 'h' + day) < 0.12 && distKm(AP.get(r.hub), AP.get(G.hubs[0])) < 9000) { const hb = G.hubs[Math.floor(hash(G.seed + r.id + 'x' + day) * G.hubs.length)]; if (hb && hb !== r.hub && dist(hb, r.hub) >= 300 && !r.routes.includes(pairKey(hb, r.hub))) pick = hb; }
      if (!pick) { const top = topDest(r.hub, 40).filter(x => !r.routes.includes(pairKey(r.hub, x))); if (top.length) pick = top[Math.floor(hash(G.seed + r.id + 'c' + day) * Math.min(12, top.length))]; }
      if (pick) { const k = pairKey(r.hub, pick); r.routes.push(k); r.planes++;
        const mine = G.routes.find(x => pairKey(x.a, x.b) === k);
        if (mine) log(`${r.name} now flies ${AP.get(mine.a).iata}–${AP.get(mine.b).iata} too. Expect fewer passengers there.`, 'bad');
        else if (G.hubs.includes(pick)) log(`${r.name} opened ${AP.get(r.hub).iata}–${AP.get(pick).iata} into your hub.`, 'event'); }
    }
  }
}
const EVENT_TEXT = { y: 'Economy', j: 'Business', f: 'First' };
function genEvent(k) {
  const H = x => hash(G.seed + 'e' + k + x); if (H(0) > 0.85 || !G.hubs.length) return;
  const start = k * DAY / 2, t = H(1); let e = null;
  if (t < 0.6) {
    const hub = G.hubs[Math.floor(H(2) * G.hubs.length)];
    const cands = [...AP.values()].filter(a => a.size >= 3 && a.icao !== hub && (d => d >= 800 && d <= 12000)(distKm(AP.get(hub), a)));
    if (!cands.length) return; const b = cands[Math.floor(H(3) * cands.length)];
    const cls = H(4) < 0.5 ? 'y' : H(4) < 0.85 ? 'j' : 'f', base = rawDemand(hub, b.icao)[cls];
    const add = Math.max(40, Math.round(base * (0.6 + H(5) * 1.2))), days = 6 + Math.floor(H(6) * 7);
    e = { type: 'boost', a: hub, b: b.icao, cls, add, start, end: start + days * DAY, title: `${EVENT_TEXT[cls]} demand up by ${add.toLocaleString()} a day on ${AP.get(hub).iata}–${b.iata}` };
  } else if (t < 0.85) {
    const cands = [...AP.values()].filter(a => a.size >= 2 && !G.hubs.includes(a.icao) && G.hubs.some(h => distKm(AP.get(h), a) <= 7000));
    if (!cands.length) return; const a = cands[Math.floor(H(7) * cands.length)];
    e = { type: 'festival', ap: a.icao, start, end: start + 5 * DAY, title: `Festival season in ${a.city}: Economy demand +40% on every route there` };
  } else {
    const flown = [...new Set(G.routes.map(r => r.b))], pool = flown.length ? flown.map(i => AP.get(i)).filter(Boolean) : [...AP.values()].filter(a => a.size >= 3);
    const a = pool[Math.floor(H(8) * pool.length)]; if (!a) return;
    e = { type: 'strike', ap: a.icao, start, end: start + DAY, title: `Airport strike in ${a.city}: demand halved for a day` };
  }
  e.id = 'ev' + k; G.events.push(e);
  for (const r of G.routes) { const p = G.pool[r.id]; if (!p || p.day !== Math.floor(G.t / DAY)) continue;
    if (e.type === 'boost' && pairKey(r.a, r.b) === pairKey(e.a, e.b)) p[e.cls] += e.add;
    if (e.type === 'festival' && (r.a === e.ap || r.b === e.ap)) p.y = Math.round(p.y * 1.4);
    if (e.type === 'strike' && (r.a === e.ap || r.b === e.ap)) ['y', 'j', 'f'].forEach(c => p[c] = Math.round(p[c] * 0.5)); }
  log(e.title + '.', 'event'); emit('event', e.title); wk('events', 1);
  G.events = G.events.filter(x => x.end > G.t - DAY).slice(-30);
}
// When a demand boost ends, 30% of the extra passengers stay with you if you were flying that market
const LOYAL = 0.3;
const servesPair = (a, b) => G.routes.some(r => planesOn(r.id) && (c => c.includes(a) && c.includes(b))(chainOf(r, 0)));
function endEvents() {
  for (const ev of G.events) { if (ev.done || ev.end > G.t) continue; ev.done = 1;
    if (ev.type === 'boost' && servesPair(ev.a, ev.b)) { const k = pairKey(ev.a, ev.b), add = Math.round(ev.add * LOYAL); G.loyal = G.loyal || {}; const lo = G.loyal[k] = G.loyal[k] || { y: 0, j: 0, f: 0 }; lo[ev.cls] += add;
      log(`Event over on ${AP.get(ev.a).iata}–${AP.get(ev.b).iata}: ${add} ${EVENT_TEXT[ev.cls]} passengers a day stay as your regular customers.`, 'good'); }
  }
}
function worldTick() {
  endEvents();
  for (const [k, j] of Object.entries(G.trainJob || {})) if (G.t >= j.end) { G.train[k] = j.lvl; delete G.trainJob[k]; log(`${TRAIN[k]} training finished: level ${j.lvl}.`, 'good'); }
  for (const [m, end] of Object.entries(G.ratingJob || {})) if (G.t >= end) { delete G.ratingJob[m]; log(`${m} pilots are type-rated. Your ${m} aircraft can fly.`, 'good'); }
  const hk = Math.floor(G.t / (DAY / 2)); let n = 0;
  while (G.half < hk && n++ < 200) { G.half++; genEvent(G.half); appsHalf(G.half); if (G.half % 2 === 0) { rivalDay(G.half / 2); dayTick(G.half / 2); } }
  if (G.half < hk) G.half = hk;
  if (G.t % (30 * 60000) === 0) { try { agentTick(); } catch (e) {} }
  checkAch();
}
function playerValue() { return Math.round(G.cash + G.planes.reduce((t, p) => { const ac = AC.get(p.ac); return t + ac.price * Math.max(0.3, 0.7 - p.wear / 300); }, 0)); }

// ---- Actions ----
function err(msg) { const e = new Error(msg); e.game = true; throw e; }
// ---- Stopover routes: one flight that lands on the way (1 or 2 stops) ----
const STOP_H = 0.75, STOP_FEE = 4000, THRU = [1, 0.75, 0.55]; // ground time per stop, landing fee, share of passengers happy with 0/1/2 stops
const chainOf = (r, dir) => { const c = [r.a, ...(r.via || []), r.b]; return dir ? c.reverse() : c; };
const stopsOf = r => (r.via || []).length;
const maxLeg = r => { const c = chainOf(r, 0); let m = 0; for (let i = 1; i < c.length; i++) m = Math.max(m, dist(c[i - 1], c[i])); return m; };
const chainDist = c => { let s = 0; for (let i = 1; i < c.length; i++) s += dist(c[i - 1], c[i]); return s; };
const routeHours = (ac, r) => hoursFor(ac, r.d) + STOP_H * stopsOf(r);
const landingFee = (ac, cfg, stops) => stops * (STOP_FEE + Math.round((ac.kind === 'cargo' ? ac.cap * 3 : cfg.y + cfg.j + cfg.f) * 12));
function markets(c) { const L = c.length - 1, out = []; for (let i = 0; i < L; i++) for (let j = i + 1; j <= L; j++) out.push({ i, j, x: c[i], y: c[j], s: j - i - 1, d: dist(c[i], c[j]) }); return out; }
// Shares out the seats on every leg: the best-paying passengers per leg they use go first
function allocChain(c, cap, avail, pm, cargo) {
  const L = c.length - 1, mk = markets(c), res = { pax: { y: 0, j: 0, f: 0 }, cargo: 0, rev: 0, leg: Array.from({ length: L }, () => ({ y: 0, j: 0, f: 0, c: 0 })), by: [] };
  for (const k of cargo ? ['c'] : ['y', 'j', 'f']) {
    const ki = { y: 0, j: 1, f: 2, c: 0 }[k], left = Array(L).fill(cap[k]), m2 = pm ? (cargo ? pm.y : pm[k]) : 1;
    const price = m => cargo ? cargoPrice(m.d) : prices(m.d)[ki];
    for (const m of mk.slice().sort((a, b) => price(b) / (b.j - b.i) - price(a) / (a.j - a.i))) {
      let room = Infinity; for (let l = m.i; l < m.j; l++) room = Math.min(room, left[l]);
      const take = Math.max(0, Math.min(Math.floor(avail(m, k)), room)); if (!take) continue;
      for (let l = m.i; l < m.j; l++) { left[l] -= take; res.leg[l][k] += take; }
      res.rev += take * price(m) * m2; if (cargo) res.cargo += take; else res.pax[k] += take; res.by.push({ m, k, take });
    }
  }
  return res;
}
function marketPool(x, y) {
  const dr = G.routes.find(q => !stopsOf(q) && ((q.a === x && q.b === y) || (q.a === y && q.b === x))); if (dr) return poolOf(dr);
  const day = Math.floor(G.t / DAY), key = 'm:' + pairKey(x, y); let p = G.pool[key];
  if (!p || p.day !== day) { const d = demand(x, y); p = G.pool[key] = { day, y: d.y, j: d.j, f: d.f, c: d.c }; }
  return p;
}
function chainEst(ac, c, n = 1, auto = opsUnlocked()) {
  for (let i = 1; i < c.length; i++) { const d = dist(c[i - 1], c[i]); if (!d || d > ac.range || d < 150) return null; }
  const stops = c.length - 2, d = chainDist(c), trips = tripsPerDay(ac, d, auto, stops), cargo = ac.kind === 'cargo', mk = markets(c), L = c.length - 1, share = trips * Math.max(1, n);
  const dm = {}; mk.forEach(m => { dm[m.x + m.y] = demand(m.x, m.y); });
  const legDem = Array.from({ length: L }, () => ({ y: 0, j: 0, f: 0, c: 0 }));
  mk.forEach(m => { const q = dm[m.x + m.y]; for (let l = m.i; l < m.j; l++) for (const k of ['y', 'j', 'f', 'c']) legDem[l][k] += q[k] * THRU[m.s]; });
  const peak = legDem.reduce((a, b) => (b.y + 2 * b.j + 3 * b.f + b.c > a.y + 2 * a.j + 3 * a.f + a.c ? b : a));
  const cfg = cargo ? { y: 0, j: 0, f: 0 } : bestCfg(ac, peak, d, n, trips);
  const S = allocChain(c, cargo ? { c: ac.cap } : cfg, (m, k) => dm[m.x + m.y][k] * THRU[m.s] / share, null, cargo);
  const h = hoursFor(ac, d) + STOP_H * stops, seats = cfg.y + cfg.j + cfg.f, units = S.pax.y + 2 * S.pax.j + 3 * S.pax.f;
  const co2 = S.leg.reduce((t, q, l) => t + dist(c[l], c[l + 1]) * (cargo ? q.c * 0.9 : (q.y + 2 * q.j + 3 * q.f + seats) * 0.1), 0);
  const cost = ac.burn * d * G.est.fuel / 1000 + co2 * G.est.co2 / 1000 + ac.price * 0.009 * 0.08 * (1 + 0.5 * stops) + ac.price * 0.012 * hoursFor(ac, d) / ac.check + landingFee(ac, cfg, stops) + (auto ? S.rev * OPS_FEE : 0);
  const pf = S.rev - cost, pd = pf * trips, need = cargo ? peak.c : peak.y + 2 * peak.j + 3 * peak.f;
  return { ac, a: c[0], b: c[c.length - 1], via: c.slice(1, -1), d, dm: { y: Math.round(peak.y), j: Math.round(peak.j), f: Math.round(peak.f), c: Math.round(peak.c), d }, trips, cfg, cargo, rev: S.rev, pf, pd, h, maxN: Math.max(1, Math.floor(need / (ac.cap * trips))), pax: S.pax.y + S.pax.j + S.pax.f + S.cargo, payback: pd > 0 ? (ac.price + extraCost(ac)) / pd : Infinity, markets: mk.length };
}
// Best places to stop on the way from a to b (cached for an hour of game time)
const STOPC = new Map();
function suggestStops(a, b, stops = 1, limit = 6) {
  const key = [a, b, stops, G.level, G.makerPref || 'all', (G.ratings || []).join(), Math.floor(G.t / HOUR)].join('|'); if (STOPC.has(key)) return STOPC.get(key);
  const D = dist(a, b), models = unlockedModels(), out = [];
  const cand = [...AP.values()].map(x => x.icao).filter(s => s !== a && s !== b).map(s => { const da = dist(a, s), db = dist(s, b); return { s, da, db, det: (da + db) / D, t: da / (da + db) }; })
    .filter(o => o.det <= (stops === 1 ? 1.25 : 1.3) && o.da >= 300 && o.db >= 300)
    .map(o => { const q1 = rawDemand(a, o.s), q2 = rawDemand(o.s, b); o.score = q1.y + 2 * q1.j + 3 * q1.f + q2.y + 2 * q2.j + 3 * q2.f; return o; }).sort((x, y) => y.score - x.score);
  let chains;
  if (stops === 1) chains = cand.slice(0, 40).map(o => [o.s]);
  else { const top = cand.slice(0, 22); chains = []; for (const p of top) for (const q of top) if (p.t < q.t - 0.08 && chainDist([a, p.s, q.s, b]) <= D * 1.3 && dist(p.s, q.s) >= 300) chains.push([p.s, q.s]); }
  for (const via of chains) { let best = null; for (const ac of models) { const e = chainEst(ac, [a, ...via, b], 1); if (e && e.pd > 0 && (!best || e.payback < best.payback)) best = e; } if (best) out.push(best); }
  const res = out.sort((x, y) => y.pd - x.pd).slice(0, limit); STOPC.set(key, res); if (STOPC.size > 40) STOPC.clear(); return res;
}
function departVia(p, auto) {
  const r = rt(p.route), ac = AC.get(p.ac), c = chainOf(r, p.dir), stops = c.length - 2, cargo = ac.kind === 'cargo';
  if (auto && G.ops.seats && !cargo) optimiseSeats(p);
  const tfx = cargo ? 1 : timeFactor(c[0]) * liveryBoost(p);
  const S = allocChain(c, cargo ? { c: ac.cap } : p.cfg, (m, k) => marketPool(m.x, m.y)[k] * THRU[m.s] * priceFactor(cargo ? r.pm.y : r.pm[k]) * tfx, r.pm, cargo);
  for (const { m, k, take } of S.by) { const q = marketPool(m.x, m.y); q[k] = Math.max(0, q[k] - take); }
  const seats = p.cfg.y + p.cfg.j + p.cfg.f, units = S.pax.y + 2 * S.pax.j + 3 * S.pax.f, npax = S.pax.y + S.pax.j + S.pax.f;
  const co2 = Math.ceil(S.leg.reduce((t, q, l) => t + dist(c[l], c[l + 1]) * (cargo ? q.c * 0.9 : (q.y + 2 * q.j + 3 * q.f + seats) * 0.1), 0));
  G.fuel -= fuelNeed(p, r);
  let extra = 0; if (G.co2 >= co2) G.co2 -= co2; else { extra = Math.round((co2 - G.co2) * co2Price(slotNow()) * 1.5 / 1000); G.co2 = 0; }
  const fh = hoursFor(ac, r.d), h = fh + STOP_H * stops; let rev = S.rev, cater = 0, sales = 0;
  if (!cargo) { const sv = SERVICE[G.service] || SERVICE.standard, cl = CREWLVL[p.crew || 'rec'] || CREWLVL.rec; rev *= sv.fare * cl.fare * qFare(); const ph = fh / (stops + 1) * 1.4;
    cater = Math.round(npax * sv.cost * (1 + ph * 0.3)); sales = G.sales ? Math.round(npax * (20 + ph * 12) * (1 + 0.08 * ((G.train && G.train.service) || 0)) * cl.sales * qSales()) : 0; }
  rev = Math.round(rev); const fee = auto ? Math.round(rev * OPS_FEE) : 0, landF = landingFee(ac, p.cfg, stops);
  G.cash += rev - fee - extra - cater + sales - landF;
  book('in', cargo ? 'cargo' : 'tickets', rev); book('in', 'onboard', sales); book('out', 'catering', cater); book('out', 'opsfee', fee); book('out', 'co2', extra); book('out', 'landing', landF);
  r.rev = (r.rev || 0) + rev + sales; r.flights = (r.flights || 0) + 1; r.pax = (r.pax || 0) + npax;
  p.wear = Math.min(100, p.wear + (0.4 + hash(p.id + G.t) * 1.0) * (1 + 0.6 * stops) * (1 - 0.06 * ((G.train && G.train.skill) || 0)) * qWear()); p.hrs += fh;
  p.willBreak = p.wear > 50 && hash('b' + p.id + G.t) < (p.wear - 50) / 150;
  p.st = 'air'; p.dep = G.t; p.arr = G.t + h * HOUR; p.flights++; p.earned += rev - fee; p.leg = { c, t: [0, ...c.slice(1).map((x, i) => chainDist(c.slice(0, i + 2)))].map((km, i) => (hoursFor(ac, km) + STOP_H * Math.max(0, i - 1)) * HOUR) };
  const comp = applyDelay(p, c[0], c[c.length - 1], npax); recPlane(p, rev + sales - fee, r); recRoute(r, rev + sales, fuelNeed(p, r) * fuelPrice(slotNow()) / 1000 + cater + fee + extra + landF + comp, npax);
  track('flights', 1); track('pax', npax); track('prem', S.pax.j + S.pax.f); track('rev', rev); if (r.d > 5000) track('long', 1);
  flyXp(Math.round((cargo ? S.cargo / 3 : units / 15) + r.d / 800) + 1 + stops);
  G.stats.flights++; G.stats.pax += npax; if (cargo) G.stats.cargo = (G.stats.cargo || 0) + S.cargo; G.stats.revenue += rev; G.stats.autoFees += fee;
  const off = c.slice(1, -1).map((s, i) => { const k = S.by.filter(x => x.m.j === i + 1).reduce((t, x) => t + x.take, 0); return `${AP.get(s).iata} ${k} off`; }).join(', ');
  log(`${p.reg} ${c.map(x => AP.get(x).iata).join('→')}: ${cargo ? S.cargo + ' t cargo' : npax + ' pax'} (${off}), ${money(rev)}${fee ? ` (Ops fee ${money(fee)})` : ''}, landing fees ${money(landF)}${extra ? `, extra CO₂ ${money(extra)}` : ''}.`);
  return { pax: S.pax, rev, fee };
}
function buyPlane(acId, routeId) {
  const ac = AC.get(acId); if (!ac) err('Unknown aircraft');
  if (ac.lvl > G.level) err(`Reach level ${ac.lvl} to buy the ${ac.name}`);
  const needRating = G.ratings.length && !G.ratings.includes(ac.maker), rc = needRating ? ratingPrice() : 0;
  if (G.cash < ac.price + rc) err(`You need ${money(ac.price + rc - G.cash)} more${rc ? ` (includes ${money(rc)} to type-rate ${ac.maker} pilots)` : ''}`);
  G.cash -= ac.price; book('inv', 'planes', ac.price);
  if (!G.ratings.length) G.ratings.push(ac.maker);
  else if (needRating) { G.cash -= rc; book('inv', 'ratings', rc); G.ratings.push(ac.maker); G.ratingJob[ac.maker] = G.t + RATING_DAYS * DAY; log(`Started a ${ac.maker} type-rating programme for ${money(rc)}. ${ac.maker} aircraft can fly in ${RATING_DAYS} days.`, 'event'); }
  const p = { id: uid('p'), reg: regFor(G.planes.length + (G.sold || 0)), ac: acId, route: null, cfg: ac.kind === 'cargo' ? { y: 0, j: 0, f: 0 } : { y: ac.cap, j: 0, f: 0 }, wear: 0, hrs: 0, st: 'idle', dep: 0, arr: 0, dir: 0, auto: opsUnlocked() && autoCount() < opsSlots(G.level), flights: 0, earned: 0 };
  G.planes.push(p);
  if (routeId) assign(p, routeId);
  const firstType = !(G.typesFlown || []).includes(ac.id), bx = Math.round(4 + ac.price / 1e6) + (firstType ? 10 : 0);
  G.typesFlown = [...(G.typesFlown || []), ...(firstType ? [ac.id] : [])]; p.xpb = bx; p.bt = G.t;
  log(`Bought ${ac.name} ${p.reg} for ${money(ac.price)}. +${bx} XP${firstType ? ' (new type in your fleet)' : ''}.`, 'good'); addXp(bx);
  return p;
}
function sellPlane(p) {
  if (p.st === 'air') err('Wait until it lands'); if (p.st === 'leased') err(`Leased to ${p.lease.by} until the contract ends`);
  const ac = AC.get(p.ac), back = Math.round(ac.price * Math.max(0.3, 0.7 - p.wear / 300));
  G.cash += back; book('inv', 'planes', -back); G.planes = G.planes.filter(x => x !== p); G.sold = (G.sold || 0) + 1;
  let lost = 0; if (p.xpb && G.t - (p.bt || 0) < 3 * DAY) { lost = Math.min(p.xpb, G.xp - xpNeed(G.level)); G.xp -= lost; }
  log(`Sold ${p.reg} for ${money(back)}.${lost ? ` The ${lost} XP from buying it was taken back (sold within 3 days).` : ''}`);
}
function routeFee(d) { return Math.round(d * 40 + 5000); }
function createRoute(a, b, via = []) {
  if (!G.hubs.includes(a)) err('Routes must start at one of your hubs');
  if (!AP.get(b) || a === b) err('Pick a destination airport');
  via = (via || []).filter(Boolean); if (via.length > 2) err('At most 2 stops');
  const c = [a, ...via, b]; if (new Set(c).size !== c.length) err('Each stop must be a different airport');
  for (const s of via) if (!AP.get(s)) err('Unknown stop airport');
  for (let i = 1; i < c.length; i++) if (dist(c[i - 1], c[i]) < 150) err(`${AP.get(c[i - 1]).iata}–${AP.get(c[i]).iata} is too short: each leg needs at least 150 km`);
  const same = r => { const x = chainOf(r, 0).join(), y = c.join(), z = c.slice().reverse().join(); return x === y || x === z; };
  if (G.routes.some(same)) err('You already fly this route');
  const d = chainDist(c);
  const fee = routeFee(d); if (G.cash < fee) err(`Opening this route costs ${money(fee)}`);
  G.cash -= fee; book('out', 'routes', fee);
  const r = { id: uid('r'), a, b, d, pm: { y: 1, j: 1, f: 1 } }; if (via.length) r.via = via;
  G.routes.push(r); G.xpPairs = G.xpPairs || []; const pk = c.join('>'), pk2 = c.slice().reverse().join('>');
  if (!G.xpPairs.includes(pk) && !G.xpPairs.includes(pk2)) { G.xpPairs.push(pk); addXp(5); }
  log(`Opened route ${c.map(x => AP.get(x).iata).join(via.length ? '→' : '–')} (${d.toLocaleString()} km${via.length ? `, ${via.length} stop${via.length > 1 ? 's' : ''}` : ''}) for ${money(fee)}.`, 'good');
  return r;
}
function deleteRoute(r) { if (planesOn(r.id)) err('Move or sell the planes on this route first'); G.routes = G.routes.filter(x => x !== r); delete G.pool[r.id]; }
function assign(p, routeId) {
  if (p.st === 'air') err('Wait until it lands'); if (p.st === 'leased') err(`Leased to ${p.lease.by} until the contract ends`);
  if (!routeId) { p.route = null; return; }
  const r = rt(routeId), ac = AC.get(p.ac);
  if (!r) err('Unknown route'); if (maxLeg(r) > ac.range) err(`${ac.name} range is ${ac.range.toLocaleString()} km, ${stopsOf(r) ? 'the longest leg' : 'route'} is ${maxLeg(r).toLocaleString()} km`);
  p.route = routeId; p.dir = 0; optimiseSeats(p);
}
function optimiseSeats(p) {
  const r = rt(p.route); if (!r) return; const ac = AC.get(p.ac); if (ac.kind === 'cargo') return;
  if (stopsOf(r)) { const e = chainEst(ac, chainOf(r, 0), planesOn(r.id), p.auto && opsActive()); if (e) p.cfg = e.cfg; return; }
  const d0 = demand(r.a, r.b), q = r.adj || {}, dm = { ...d0, j: d0.j * (q.j || 1), f: d0.f * (q.f || 1) };
  p.cfg = bestCfg(ac, dm, r.d, planesOn(r.id), tripsPerDay(ac, r.d, p.auto && opsActive()));
}
function setSeats(p, y, j, f) {
  const ac = AC.get(p.ac); if (ac.kind === 'cargo') err('Freighters carry cargo, not seats'); y = Math.max(0, Math.floor(y) || 0); j = Math.max(0, Math.floor(j) || 0); f = Math.max(0, Math.floor(f) || 0);
  if (y + 2 * j + 3 * f > ac.cap) err(`Too many seats: Y + 2×J + 3×F must be at most ${ac.cap}`);
  p.cfg = { y, j, f };
}
function fuelNeed(p, r) { return Math.ceil(AC.get(p.ac).burn * r.d * (1 - 0.01 * ((G.train && G.train.skill) || 0))); }
function whyNot(p) {
  if (p.st === 'leased') return `Leased to ${p.lease.by}`;
  if (p.hold && p.hold > G.t) return 'Weather hold';
  if (p.st === 'air') return 'In flight'; if (p.st === 'broken') return 'Broken down';
  const r = rt(p.route); if (!r) return 'No route';
  const ac = AC.get(p.ac); if (p.hrs >= ac.check) return 'A-check due';
  if (ratingPending(ac.maker)) return `${ac.maker} pilots in training`;
  if (G.realism) { const s = staffedIds(); if (!s.has(p.id)) return 'Not enough crew'; }
  if (G.fuel < fuelNeed(p, r)) return 'Not enough fuel';
  return '';
}
function expectedLoad(p) {
  const r = rt(p.route); if (!r) return 0; const ac = AC.get(p.ac);
  if (stopsOf(r)) { const c = chainOf(r, p.dir), cargo = ac.kind === 'cargo', S = allocChain(c, cargo ? { c: ac.cap } : p.cfg, (m, k) => marketPool(m.x, m.y)[k] * THRU[m.s], null, cargo); return S.leg.reduce((t, q) => t + (cargo ? q.c : q.y + 2 * q.j + 3 * q.f), 0) / (ac.cap * S.leg.length); }
  const pool = poolOf(r);
  if (ac.kind === 'cargo') return Math.min(ac.cap, pool.c) / ac.cap;
  return (Math.min(p.cfg.y, pool.y) + 2 * Math.min(p.cfg.j, pool.j) + 3 * Math.min(p.cfg.f, pool.f)) / ac.cap;
}
function depart(p, auto = false) {
  const why = whyNot(p); if (why) err(why);
  { const r0 = rt(p.route), c0 = chainOf(r0, p.dir), wh = weatherHold(p, c0[0], c0[c0.length - 1]); if (wh) return wh; }
  if (stopsOf(rt(p.route))) return departVia(p, auto);
  const r = rt(p.route), ac = AC.get(p.ac), pool = poolOf(r), P = prices(r.d), K = ['y', 'j', 'f'];
  if (ac.kind === 'cargo') {
    const fac = priceFactor(r.pm.y), take = Math.min(ac.cap, Math.floor(pool.c * fac)); pool.c -= take;
    let rev = Math.round(take * cargoPrice(r.d) * r.pm.y);
    const fuel = fuelNeed(p, r), co2 = Math.ceil(r.d * take * 0.9); G.fuel -= fuel;
    let extra = 0; if (G.co2 >= co2) G.co2 -= co2; else { extra = Math.round((co2 - G.co2) * co2Price(slotNow()) * 1.5 / 1000); G.co2 = 0; }
    const fee = auto ? Math.round(rev * OPS_FEE) : 0; G.cash += rev - fee - extra; book('in', 'cargo', rev); book('out', 'opsfee', fee); book('out', 'co2', extra); r.rev = (r.rev || 0) + rev; r.flights = (r.flights || 0) + 1;
    const h = hoursFor(ac, r.d); p.wear = Math.min(100, p.wear + (0.4 + hash(p.id + G.t) * 1.0) * (1 - 0.06 * ((G.train && G.train.skill) || 0)) * qWear()); p.hrs += h;
    p.willBreak = p.wear > 50 && hash('b' + p.id + G.t) < (p.wear - 50) / 150;
    p.st = 'air'; p.dep = G.t; p.arr = G.t + h * HOUR; p.flights++; p.earned += rev - fee;
    flyXp(Math.round(take / 3 + r.d / 800) + 1); G.stats.flights++; G.stats.cargo = (G.stats.cargo || 0) + take; G.stats.revenue += rev; G.stats.autoFees += fee;
    const [from, to] = p.dir ? [r.b, r.a] : [r.a, r.b];
    applyDelay(p, from, to, 0); recRoute(r, rev, fuel * fuelPrice(slotNow()) / 1000 + fee + extra, 0); recPlane(p, rev - fee, r); track('flights', 1); track('rev', rev); if (r.d > 5000) track('long', 1);
    log(`${p.reg} ${AP.get(from).iata}→${AP.get(to).iata}: ${take} t cargo, ${money(rev)}${fee ? ` (Ops fee ${money(fee)})` : ''}${extra ? `, extra CO₂ ${money(extra)}` : ''}.`);
    return { cargo: take, rev, fee };
  }
  if (auto && G.ops.seats) optimiseSeats(p);
  const pax = {}; let rev = 0;
  const tfx = timeFactor(p.dir ? r.b : r.a) * liveryBoost(p);
  K.forEach((k, i) => { const fac = priceFactor(r.pm[k]) * tfx; const take = Math.min(p.cfg[k], Math.floor(pool[k] * fac)); pax[k] = take; pool[k] = Math.max(0, pool[k] - take); rev += take * P[i] * r.pm[k]; });
  recSales(r, p.cfg, pax, pool);
  const units = pax.y + 2 * pax.j + 3 * pax.f, seats = p.cfg.y + p.cfg.j + p.cfg.f;
  const fuel = fuelNeed(p, r), co2 = Math.ceil(r.d * (units + seats) * 0.1);
  G.fuel -= fuel;
  let extra = 0; if (G.co2 >= co2) G.co2 -= co2; else { extra = Math.round((co2 - G.co2) * co2Price(slotNow()) * 1.5 / 1000); G.co2 = 0; }
  const sv = SERVICE[G.service] || SERVICE.standard, h = hoursFor(ac, r.d), npax = pax.y + pax.j + pax.f;
  const cl = CREWLVL[p.crew || 'rec'] || CREWLVL.rec; rev *= sv.fare * cl.fare * qFare();
  const fee = auto ? Math.round(rev * OPS_FEE) : 0;
  const cater = Math.round(npax * sv.cost * (1 + h * 0.3)), sales = G.sales ? Math.round(npax * (20 + h * 12) * (1 + 0.08 * ((G.train && G.train.service) || 0)) * cl.sales * qSales()) : 0;
  rev = Math.round(rev); G.cash += rev - fee - extra - cater + sales;
  book('in', 'tickets', rev); book('in', 'onboard', sales); book('out', 'catering', cater); book('out', 'opsfee', fee); book('out', 'co2', extra);
  r.rev = (r.rev || 0) + rev + sales; r.flights = (r.flights || 0) + 1; r.pax = (r.pax || 0) + npax;
  p.wear = Math.min(100, p.wear + (0.4 + hash(p.id + G.t) * 1.0) * (1 - 0.06 * ((G.train && G.train.skill) || 0)) * qWear()); p.hrs += h;
  p.willBreak = p.wear > 50 && hash('b' + p.id + G.t) < (p.wear - 50) / 150;
  p.st = 'air'; p.dep = G.t; p.arr = G.t + h * HOUR; p.flights++; p.earned += rev - fee;
  const xp = Math.round(units / 15 + r.d / 800) + 1; flyXp(xp);
  G.stats.flights++; G.stats.pax += pax.y + pax.j + pax.f; G.stats.revenue += rev; G.stats.autoFees += fee;
  const [from, to] = p.dir ? [r.b, r.a] : [r.a, r.b];
  const comp = applyDelay(p, from, to, npax); recRoute(r, rev + sales, fuel * fuelPrice(slotNow()) / 1000 + cater + fee + extra + comp, npax); recPlane(p, rev + sales - fee, r);
  track('flights', 1); track('pax', npax); track('prem', pax.j + pax.f); track('rev', rev); if (r.d > 5000) track('long', 1);
  log(`${p.reg} ${AP.get(from).iata}→${AP.get(to).iata}: ${pax.y + pax.j + pax.f} pax, ${money(rev)}${fee ? ` (Ops fee ${money(fee)})` : ''}${extra ? `, extra CO₂ ${money(extra)}` : ''}.`);
  return { pax, rev, fee };
}
function land(p) {
  if (p.charter) { p.st = 'idle'; charterBack(p); emit('land', p.reg); return; }
  p.st = p.willBreak ? 'broken' : 'idle'; p.dir ^= 1; delete p.leg; emit('land', p.reg);
  if (p.willBreak) log(`${p.reg} has a technical fault after landing. Repair it before the next flight.`, 'bad');
  p.willBreak = false;
}
const mgmtCut = () => 1 - 0.04 * ((G.train && G.train.mgmt) || 0);
const repairCost = p => { const ac = AC.get(p.ac); return Math.round((ac.price * p.wear / 100 * 0.08 + (p.st === 'broken' ? ac.price * 0.01 : 0)) * mgmtCut()); };
const checkCost = p => Math.round(AC.get(p.ac).price * 0.012 * mgmtCut());

// A first aircraft from a new maker also pays for a pilot type-rating programme
const extraCost = ac => G && G.ratings && G.ratings.length && !G.ratings.includes(ac.maker) ? ratingPrice() : 0;
function calmEstimate(ac, a, b, n, eventId, via) {
  const keep = G.events; G.events = keep.filter(x => x.id !== eventId);
  try { return estimate(ac, a, b, n, opsUnlocked(), via); } finally { G.events = keep; }
}
// ---- Leasing out spare aircraft (dry lease: the other airline flies it with its own crew and fuel) ----
const LEASE = [{ days: 7, rate: 0.018 }, { days: 14, rate: 0.016 }, { days: 30, rate: 0.014 }], LEASE_WEAR = 0.15, LEASE_BREAK = 0.25;
function leaseOffers(p) {
  const ac = AC.get(p.ac), rv = (G.rivals || []).filter(r => r.name), pool = rv.length ? rv : AIRLINES.map(a => ({ name: a[1] }));
  return LEASE.map((L, i) => { const H = n => hash(G.seed + 'lo' + p.id + G.half + '-' + i + '-' + n);
    const by = pool[Math.floor(H(1) * pool.length)].name, daily = Math.round(ac.price * L.rate * (0.95 + H(2) * 0.1) * (1 - p.wear / 250) / 100) * 100;
    return { i, days: L.days, daily, total: daily * L.days, by }; });
}
function leaseOut(p, i) {
  if (p.st === 'air') err('Wait until it lands'); if (p.st === 'leased') err('Already leased'); if (p.st === 'broken') err('Repair it first: nobody leases a broken plane');
  const o = leaseOffers(p)[i]; if (!o) err('That offer is gone');
  p.route = null; p.auto = false; p.st = 'leased'; p.lease = { by: o.by, start: G.t, end: G.t + o.days * DAY, daily: o.daily, days: o.days, paid: 0 };
  G.stats.leases = (G.stats.leases || 0) + 1;
  log(`${p.reg} leased to ${o.by} for ${o.days} days at ${money(o.daily)} a day (${money(o.total)} in total).`, 'good');
}
function leaseDay() {
  for (const p of G.planes) { if (p.st !== 'leased') continue; const L = p.lease;
    if (L.paid < L.days) { G.cash += L.daily; book('in', 'leasing', L.daily); L.paid++; p.wear = Math.min(100, p.wear + LEASE_WEAR); }
    if (L.paid >= L.days) returnPlane(p, false); }
}
function returnPlane(p, early) { const L = p.lease; p.st = 'idle'; delete p.lease; log(`${p.reg} is back from ${L.by}${early ? ' (contract ended early)' : ' at the end of its lease'}. It earned ${money(L.daily * L.paid)}. Give it a route or lease it again.`, 'good'); }
const leasePenalty = p => p.lease ? Math.round(Math.max(0, p.lease.days - p.lease.paid) * p.lease.daily * LEASE_BREAK) : 0;
function endLease(p) {
  if (p.st !== 'leased') err('Not leased'); const c = leasePenalty(p); if (G.cash < c) err(`Ending early costs ${money(c)}`);
  G.cash -= c; book('out', 'leasing', c); returnPlane(p, true); if (c) log(`Paid ${money(c)} to end ${p.reg}'s lease early.`, 'bad');
}
const leasedIncome = () => G.planes.reduce((t, p) => t + (p.st === 'leased' ? p.lease.daily : 0), 0);
// ======== Seasons, Hajj, weather ========
const monthNow = () => new Date(G.t).getUTCMonth();
function regionOf(a) {
  const { lat, lon } = a;
  if (lat < -10 && lon > 100) return 'oceania';
  if (lat > 34 && lon > -25 && lon < 45) return 'europe';
  if (lat > 12 && lon >= 34 && lon < 63) return 'mideast';
  if (lon >= 63 && lon < 92 && lat < 37) return 'southasia';
  if (lon >= 92 && lat >= 18) return 'eastasia';
  if (lon >= 92) return 'seasia';
  if (lon < -30 && lat > 15) return 'namerica';
  if (lon < -30) return 'samerica';
  return 'africa';
}
const REGION_NAME = { europe: 'Europe', namerica: 'North America', eastasia: 'East Asia', seasia: 'Southeast Asia', southasia: 'South Asia', mideast: 'Middle East', oceania: 'Australia & Pacific', africa: 'Africa', samerica: 'South America' };
// Demand factor per month (Jan..Dec)
const SEASON = {
  europe: [.85, .85, .95, 1.05, 1.1, 1.2, 1.3, 1.3, 1.1, 1, .9, 1.15],
  namerica: [.9, .9, 1, 1, 1.05, 1.15, 1.25, 1.25, 1, 1, 1, 1.15],
  eastasia: [1.2, 1.15, .95, 1, 1.05, 1, 1.1, 1.15, 1, 1.1, .95, 1],
  seasia: [1.1, 1.05, 1, 1.05, .95, .95, 1.05, 1.05, .9, .95, 1, 1.15],
  southasia: [1.15, 1.05, 1, 1.1, 1, .9, .9, .95, .95, 1, 1.05, 1.2],
  mideast: [1.05, 1, 1.05, 1, .95, .9, .9, .9, 1, 1.05, 1.1, 1.1],
  oceania: [1.2, 1.05, 1, 1.05, .95, .9, 1, .95, 1, 1, 1.05, 1.2],
  africa: [1.05, 1, 1, 1, .95, 1, 1.1, 1.1, 1, 1, 1, 1.15],
  samerica: [1.2, 1.15, 1, .95, .95, .95, 1.1, 1, .95, 1, 1, 1.15]
};
const SEASON_WHY = { europe: ['winter', 'winter', '', 'spring', 'spring', 'summer holidays', 'summer holidays', 'summer holidays', '', '', '', 'Christmas'], namerica: ['', '', '', '', '', 'summer', 'summer', 'summer', '', '', 'Thanksgiving', 'holidays'], eastasia: ['Lunar New Year', 'Lunar New Year', '', '', 'Golden Week', '', 'summer', 'summer', '', 'Golden Week', '', ''], seasia: ['', '', '', 'Songkran', 'rainy season', '', '', '', 'rainy season', '', '', 'holidays'], southasia: ['tourist season', '', '', 'New Year', '', 'monsoon', 'monsoon', '', '', '', 'Diwali', 'tourist season'], mideast: ['', '', '', '', '', 'summer heat', 'summer heat', 'summer heat', '', '', 'winter sun', 'winter sun'], oceania: ['summer holidays', '', '', 'Easter', '', 'winter', '', '', '', '', '', 'summer holidays'], africa: ['', '', '', '', '', '', 'safari season', 'safari season', '', '', '', 'holidays'], samerica: ['summer', 'Carnival', '', '', '', '', 'winter holidays', '', '', '', '', 'summer'] };
const seasonAt = icao => { const a = AP.get(icao); return a ? (SEASON[regionOf(a)] || [])[monthNow()] || 1 : 1; };
// Hajj (8 Dhul Hijjah, approximate) moves about 11 days earlier every year
const HAJJ = { 2025: '2025-06-04', 2026: '2026-05-25', 2027: '2027-05-15', 2028: '2028-05-03', 2029: '2029-04-23', 2030: '2030-04-12' };
const hajjDate = y => HAJJ[y] ? Date.parse(HAJJ[y]) : Date.parse(HAJJ[2030]) - (y - 2030) * 10.9 * DAY;
function hajjDays() { const y = new Date(G.t).getUTCFullYear(); for (const yy of [y - 1, y, y + 1]) { const d = (G.t - hajjDate(yy)) / DAY; if (d > -21 && d < 14) return d; } return null; }
const HAJJ_AP = new Set(['OEJN', 'OEMA']);
const hajjFactor = (x, y) => (HAJJ_AP.has(x) || HAJJ_AP.has(y)) && hajjDays() !== null ? 1.9 : 1;
function seasonInfo(icao) {
  const a = AP.get(icao); if (!a) return { f: 1, label: 'Normal season' }; const reg = regionOf(a), m = monthNow(), f = (SEASON[reg] || [])[m] || 1, why = (SEASON_WHY[reg] || [])[m] || '';
  const label = f >= 1.12 ? 'Peak season' : f >= 1.03 ? 'Busy season' : f <= 0.92 ? 'Low season' : 'Normal season';
  return { f, label, why, region: REGION_NAME[reg] || reg, hajj: HAJJ_AP.has(icao) && hajjDays() !== null };
}
const WX = {
  southasia: m => m >= 5 && m <= 8 ? [0.22, 'Monsoon rain'] : m >= 10 ? [0.1, 'Northeast monsoon'] : [0.04, ''],
  seasia: m => m >= 5 && m <= 9 ? [0.16, 'Monsoon storms'] : [0.05, ''],
  eastasia: m => m >= 6 && m <= 8 ? [0.15, 'Typhoon'] : m <= 1 || m === 11 ? [0.08, 'Snow'] : [0.04, ''],
  europe: m => m === 11 || m <= 1 ? [0.16, 'Fog and snow'] : [0.05, ''],
  namerica: m => m === 11 || m <= 1 ? [0.15, 'Winter storm'] : m >= 7 && m <= 9 ? [0.08, 'Hurricane'] : [0.05, ''],
  mideast: m => m >= 5 && m <= 8 ? [0.08, 'Sandstorm'] : [0.03, ''],
  oceania: m => m <= 2 ? [0.07, 'Cyclone'] : [0.04, ''],
  africa: m => [0.05, ''], samerica: m => m <= 2 ? [0.07, 'Thunderstorms'] : [0.04, '']
};
function weatherAt(icao) {
  const a = AP.get(icao); if (!a) return { risk: 0.03, kind: 'Clear', bad: false };
  const [base, kind] = (WX[regionOf(a)] || WX.africa)(monthNow()), h = hash(G.seed + 'wx' + icao + Math.floor(G.t / DAY));
  const bad = !!kind && h < 0.4; return { risk: bad ? base * 1.2 : base * 0.3, kind: bad ? kind : 'Clear', bad };
}
// A flight may be held on the ground by bad weather; returns a result object when it is held
function weatherHold(p, from, to) {
  const w1 = weatherAt(from), w2 = weatherAt(to), w = w1.risk >= w2.risk ? w1 : w2, where = w === w1 ? from : to;
  if (!w.bad || hash(G.seed + 'cx' + p.id + G.t) >= w.risk * 0.18) return null;
  p.hold = G.t + 2 * HOUR; wk('holds', 1); log(`${p.reg} could not leave: ${w.kind.toLowerCase()} at ${AP.get(where).iata}. Waiting 2 hours for the weather to clear.`, 'bad'); emit('delay', p.reg);
  return { held: true };
}
// Delays push the departure back; long delays cost compensation and hurt the on-time record
function applyDelay(p, from, to, npax) {
  const w1 = weatherAt(from), w2 = weatherAt(to), w = w1.risk >= w2.risk ? w1 : w2;
  const chance = Math.max(0.01, w.risk + p.wear / 300 + ((p.crew || 'rec') === 'min' ? 0.05 : 0) - 0.015 * ((G.train && G.train.mgmt) || 0));
  const h = hash(G.seed + 'dl' + p.id + G.t), late = h < chance;
  G.ot = G.ot || []; G.ot.push(late ? 0 : 1); if (G.ot.length > 100) G.ot.shift();
  if (!late) { track('ontime', 1); return 0; }
  const min = Math.round(30 + hash(G.seed + 'dm' + p.id + G.t) * (w.bad ? 210 : 120)); p.dep += min * 60000; p.arr += min * 60000;
  wk('delays', 1); let comp = 0; if (min >= 180 && npax) { comp = npax * 60; wk('comp', comp); G.cash -= comp; book('out', 'delays', comp); }
  const why = w.bad ? `${w.kind.toLowerCase()} at ${AP.get(w === w1 ? from : to).iata}` : p.wear > 30 ? 'a technical check' : 'a late crew';
  log(`${p.reg} delayed ${Math.floor(min / 60) ? Math.floor(min / 60) + 'h ' : ''}${min % 60}m by ${why}.${comp ? ` Compensation paid: ${money(comp)}.` : ''}`, 'bad');
  return comp;
}
const onTime = () => G.ot && G.ot.length >= 5 ? G.ot.reduce((a, b) => a + b, 0) / G.ot.length : null;

// ======== Passenger satisfaction ========
function satParts() {
  const parts = [['Base', 55]], add = (k, v) => { if (Math.abs(v) >= 0.05) parts.push([k, Math.round(v * 10) / 10]); };
  add('Onboard service', { basic: -8, standard: 0, premium: 8 }[G.service || 'standard'] || 0);
  add('Lounges at your hubs', Math.min(9, G.hubs.reduce((t, h) => t + 3 * loungeAt(h), 0)));
  add('Cabin crew training', 2.5 * ((G.train && G.train.service) || 0));
  const pl = G.planes.filter(p => p.st !== 'leased');
  if (pl.length) { add('Cabin crew numbers', pl.reduce((t, p) => t + ({ min: -5, rec: 0, extra: 4 }[p.crew || 'rec'] || 0), 0) / pl.length); const w = pl.reduce((t, p) => t + p.wear, 0) / pl.length; if (w > 25) add('Worn aircraft', -(w - 25) * 0.4); }
  const ot = onTime(); if (ot !== null) add(`On-time flights (${Math.round(ot * 100)}%)`, (ot - 0.8) * 60);
  if (G.realism) add('Cabin crew service stars', (Q.service - 3) * 3);
  if (G.alliance) add('Alliance benefits', 3);
  return parts;
}
const satTarget = () => Math.max(5, Math.min(99, satParts().reduce((t, x) => t + x[1], 0)));
const satNow = () => G.sat == null ? 60 : G.sat;
const satMul = () => 0.88 + 0.24 * satNow() / 100;
function satDay() { const t = satTarget(); G.sat = Math.round((satNow() + (t - satNow()) * 0.35) * 10) / 10; }

// ======== Connecting passengers at your hubs ========
const CONN = new Map(); let connKey = '';
function connBonus(x, y) {
  const z = { y: 0, j: 0, f: 0 }; if (!G || !G.hubs) return z;
  const H = G.hubs.includes(x) ? x : G.hubs.includes(y) ? y : null; if (!H) return z; const X = H === x ? y : x;
  const key = G.routes.length + ':' + ((G.routes[G.routes.length - 1] || {}).id || '') + ':' + Math.floor(G.t / DAY) + ':' + (G.alliance || ''); if (key !== connKey) { CONN.clear(); connKey = key; }
  const k = H + X; if (CONN.has(k)) return CONN.get(k);
  for (const r of G.routes) {
    if (r.via && r.via.length) continue; const Y = r.a === H ? r.b : r.b === H ? r.a : null; if (!Y || Y === X) continue;
    const dXY = dist(X, Y); if (dXY < 500) continue; const det = (dist(X, H) + dist(H, Y)) / dXY, geo = det <= 1.15 ? 1 : det <= 1.4 ? 0.6 : det <= 2 ? 0.25 : 0.05;
    const q = rawDemand(X, Y); z.y += q.y * 0.07 * geo; z.j += q.j * 0.07 * geo; z.f += q.f * 0.07 * geo;
  }
  z.y = Math.round(z.y); z.j = Math.round(z.j); z.f = Math.round(z.f); CONN.set(k, z); return z;
}

// ======== Alliances ========
const ALLIANCES = {
  oneworld: { name: 'Oneworld', fee: 5e6, lvl: 4, color: '#8c1d40', members: ['AA', 'BA', 'CX', 'AY', 'IB', 'JL', 'MH', 'QF', 'QR', 'RJ', 'AS', 'FJ', 'AT', 'WY'] },
  star: { name: 'Star Alliance', fee: 6e6, lvl: 5, color: '#111', members: ['UA', 'LH', 'NH', 'SQ', 'TK', 'AC', 'CA', 'OZ', 'NZ', 'LX', 'OS', 'LO', 'SK', 'TP', 'ET', 'MS', 'AI', 'TG', 'BR', 'ZH', 'A3', 'OU', 'CM', 'SA', 'SN'] },
  skyteam: { name: 'SkyTeam', fee: 5e6, lvl: 4, color: '#0b3a75', members: ['DL', 'AF', 'KL', 'KE', 'MU', 'CI', 'AM', 'AR', 'SV', 'VN', 'ME', 'GA', 'KQ', 'RO', 'VS', 'UX', 'MF', 'AZ'] }
};
const allied = r => !!(G.alliance && ALLIANCES[G.alliance] && ALLIANCES[G.alliance].members.includes(r.iata || r.id));
const partnerHub = icao => !!(G.alliance && (G.rivals || []).some(r => allied(r) && r.hub === icao));
const loungeEff = icao => Math.max(loungeAt(icao), partnerHub(icao) ? 1 : 0);
function joinAlliance(id) {
  const A = ALLIANCES[id]; if (!A) err('Unknown alliance'); if (G.alliance === id) err(`You are already in ${A.name}`);
  if (G.level < A.lvl) err(`${A.name} accepts airlines from level ${A.lvl}`); if (G.cash < A.fee) err(`Joining costs ${money(A.fee)}`);
  G.cash -= A.fee; book('inv', 'alliance', A.fee); const old = G.alliance; G.alliance = id; G.allianceAt = G.t;
  log(`${old ? `Left ${ALLIANCES[old].name} and joined` : 'Joined'} ${A.name}! Partner routes no longer take your passengers, partners feed you passengers at their hubs, and your passengers can use partner lounges.`, 'good'); emit('reward', `Welcome to ${A.name}`);
}
function leaveAlliance() { if (!G.alliance) err('You are not in an alliance'); log(`Left ${ALLIANCES[G.alliance].name}.`, 'bad'); G.alliance = null; }

// ======== Bank loans ========
const LOAN_TERMS = [{ days: 10, rate: 0.05 }, { days: 20, rate: 0.09 }, { days: 30, rate: 0.13 }];
const loanDebt = () => (G.loans || []).reduce((t, l) => t + l.left * l.amount / l.days, 0);
const loanDaily = () => (G.loans || []).reduce((t, l) => t + l.daily, 0);
const creditLimit = () => Math.round(Math.max(10e6, playerValue() * 0.6 + G.level * 2e6) / 1e6) * 1e6;
const loanQuote = (amount, ti) => { const T = LOAN_TERMS[ti]; const total = Math.round(amount * (1 + T.rate)); return { ...T, amount, total, daily: Math.ceil(total / T.days / 100) * 100, interest: total - amount }; };
function takeLoan(amount, ti) {
  amount = Math.round((+amount || 0) / 1e5) * 1e5; const T = LOAN_TERMS[ti]; if (!T) err('Pick how long to borrow for');
  if (amount < 1e6) err('The smallest loan is $1M'); const room = creditLimit() - loanDebt(); if (amount > room) err(`You can borrow up to ${money(Math.max(0, room))} more`);
  const q = loanQuote(amount, ti); G.loans = G.loans || [];
  G.loans.push({ id: uid('l'), amount, rate: T.rate, days: T.days, daily: q.daily, left: T.days, start: G.t });
  G.cash += amount; book('inv', 'loans', -amount); log(`Borrowed ${money(amount)} for ${T.days} days: ${money(q.daily)} a day, ${money(q.interest)} interest in total.`, 'good');
}
function loanDay() {
  for (const l of (G.loans || []).slice()) {
    const prin = l.amount / l.days, intr = l.daily - prin; G.cash -= l.daily; book('out', 'interest', Math.round(intr)); book('inv', 'loans', Math.round(prin)); l.left--;
    if (l.left <= 0) { G.loans = G.loans.filter(x => x !== l); log(`Loan of ${money(l.amount)} fully repaid.`, 'good'); }
  }
}
const repayCost = l => Math.round(l.left * l.amount / l.days * 1.02);
function repayLoan(id) {
  const l = (G.loans || []).find(x => x.id === id); if (!l) err('That loan is gone'); const c = repayCost(l); if (G.cash < c) err(`Repaying now costs ${money(c)}`);
  G.cash -= c; book('inv', 'loans', Math.round(l.left * l.amount / l.days)); book('out', 'interest', c - Math.round(l.left * l.amount / l.days)); G.loans = G.loans.filter(x => x !== l);
  log(`Repaid a ${money(l.amount)} loan early for ${money(c)} (2% early fee, no more interest).`, 'good');
}

// ======== Fuel contracts ========
const HEDGE = [{ days: 7, prem: 0.04 }, { days: 14, prem: 0.07 }, { days: 30, prem: 0.11 }];
function hedgeBase() { const s = slotNow(); let t = 0; for (let i = 0; i < 48; i++) t += fuelPrice(s + i); return Math.round(t / 48 * 0.9 / 10) * 10; }
function hedgeQuote(lbs, ti) { const H = HEDGE[ti], price = hedgeBase(); lbs = Math.round((+lbs || 0) / 1e5) * 1e5; return { ...H, lbs, price, fee: Math.round(lbs * price / 1000 * H.prem) }; }
function buyHedge(lbs, ti) {
  const q = hedgeQuote(lbs, ti); if (!HEDGE[ti]) err('Pick a contract length'); if (q.lbs < 1e6) err('Contracts start at 1,000,000 lbs');
  if (G.hedge && G.hedge.end > G.t && G.hedge.left > 0) err('You already have a fuel contract running'); if (G.cash < q.fee) err(`The contract fee is ${money(q.fee)}`);
  G.cash -= q.fee; book('out', 'hedge', q.fee); G.hedge = { price: q.price, left: q.lbs, total: q.lbs, end: G.t + q.days * DAY, days: q.days, saved: 0 };
  log(`Fuel contract signed: up to ${q.lbs.toLocaleString()} lbs at no more than $${q.price} for ${q.days} days (fee ${money(q.fee)}).`, 'good');
}
const hedgeActive = () => G.hedge && G.hedge.end > G.t && G.hedge.left > 0 ? G.hedge : null;

// ======== Charters ========
const CHARTER_T = [
  { t: 'Sri Lanka cricket team to {c} for a test series', to: ['YMML', 'YSSY', 'EGLL', 'FAOR', 'OPKC', 'VIDP', 'NZAA', 'TBPB'], pax: [45, 70], cls: 1 },
  { t: 'Ceylon tea shipment to {c}', to: ['OMDB', 'EGLL', 'OERK', 'UUEE', 'HECA', 'LTFM', 'OIIE'], cargo: [20, 60] },
  { t: 'Hajj pilgrims to {c}', to: ['OEJN', 'OEMA'], pax: [150, 300], cls: 0, hajj: true },
  { t: 'Buddhist pilgrims to {c}', to: ['VEGY', 'VIBN', 'VTBS', 'VYYY', 'RJBB', 'VNKT'], pax: [90, 180], cls: 0 },
  { t: 'Film crew shooting in {c}', to: ['VIDP', 'VABB', 'EGLL', 'KLAX', 'LFPG', 'VTBS'], pax: [30, 60], cls: 1 },
  { t: 'Tour group from {c} to Sri Lanka', to: ['EDDF', 'EGLL', 'UUEE', 'LFPG', 'LIRF', 'EHAM', 'ZBAA', 'RJTT'], pax: [120, 220], cls: 0 },
  { t: 'Medical supplies to {c}', to: ['VRMM', 'VNKT', 'OPKC', 'HKJK', 'VGHS', 'OYSN'], cargo: [10, 35] },
  { t: 'Wedding party to {c}', to: ['VRMM', 'WSSS', 'VTBS', 'OMDB', 'WMKK'], pax: [60, 130], cls: 0 },
  { t: 'Business delegation to {c}', to: ['WSSS', 'ZSPD', 'RJTT', 'OMDB', 'KJFK', 'EGLL'], pax: [20, 40], cls: 2 },
  { t: 'Music band world tour stop in {c}', to: ['EGLL', 'KJFK', 'YSSY', 'RJTT', 'WSSS'], pax: [40, 70], cls: 1 },
  { t: 'Football team to {c} for a cup match', to: ['OTHH', 'OMDB', 'VIDP', 'WSSS', 'VTBS'], pax: [40, 60], cls: 1 },
  { t: 'Spices and garments cargo to {c}', to: ['EGLL', 'EDDF', 'OMDB', 'LFPG', 'KJFK'], cargo: [25, 70] }
];
function charterDay(day) {
  G.charters = (G.charters || []).filter(c => c.until > G.t && !c.taken);
  if (!G.hubs.length) return; const H = x => hash(G.seed + 'ch' + day + '-' + x), n = 2 + Math.floor(H(0) * 2);
  for (let i = 0; i < n && G.charters.length < 5; i++) {
    const T = CHARTER_T[Math.floor(H('t' + i) * CHARTER_T.length)]; if (T.hajj && hajjDays() === null) continue;
    const a = G.hubs[Math.floor(H('h' + i) * G.hubs.length)], opts = T.to.filter(c => AP.get(c) && c !== a && dist(a, c) >= 500); if (!opts.length) continue;
    const b = opts[Math.floor(H('b' + i) * opts.length)], d = dist(a, b), cargo = !!T.cargo, rng = T.cargo || T.pax, need = Math.round(rng[0] + H('n' + i) * (rng[1] - rng[0]));
    const pay = Math.round((cargo ? need * cargoPrice(d) : need * prices(d)[T.cls]) * 2 * 1.35 / 1000) * 1000;
    G.charters.push({ id: 'c' + day + '-' + i, title: T.t.replace('{c}', AP.get(b).city), a, b, d, cargo, need, cls: T.cls || 0, pay, xp: Math.round(10 + d / 600), until: G.t + (1.5 + H('u' + i)) * DAY });
  }
}
function charterFit(c, p) {
  const ac = AC.get(p.ac); if (p.st !== 'idle' || (p.hold && p.hold > G.t)) return 'Must be on the ground and ready';
  if (ac.range < c.d) return `Range ${ac.range.toLocaleString()} km is too short`;
  if (c.cargo) { if (ac.kind !== 'cargo') return 'Needs a freighter'; if (ac.cap < c.need) return `Carries only ${ac.cap} t`; }
  else { if (ac.kind === 'cargo') return 'Needs a passenger plane'; const s = p.cfg.y + p.cfg.j + p.cfg.f; if (s < c.need) return `Only ${s} seats`; }
  if (p.hrs + hoursFor(ac, c.d) * 2 > ac.check) return 'A-check due first';
  if (G.fuel < Math.ceil(ac.burn * c.d * 2)) return 'Not enough fuel';
  return '';
}
function flyCharter(cid, pid) {
  const c = (G.charters || []).find(x => x.id === cid && !x.taken), p = G.planes.find(x => x.id === pid); if (!c) err('This charter is gone'); if (!p) err('Pick a plane');
  const why = charterFit(c, p); if (why) err(why); const ac = AC.get(p.ac), fh = hoursFor(ac, c.d);
  G.fuel -= Math.ceil(ac.burn * c.d * 2); c.taken = 1; p.st = 'air'; p.dep = G.t; p.arr = G.t + (fh * 2 + 1) * HOUR; p.hrs += fh * 2;
  p.leg = { c: [c.a, c.b, c.a], t: [0, fh * HOUR, (fh * 2) * HOUR] }; p.charter = { title: c.title, pay: c.pay, xp: c.xp, b: c.b };
  log(`${p.reg} left on a charter: ${c.title}. Back in ${Math.round(fh * 2 + 1)} hours with ${money(c.pay)}.`, 'good');
}
function charterBack(p) {
  const c = p.charter; delete p.charter; delete p.leg; G.cash += c.pay; book('in', 'charter', c.pay); addXp(c.xp); p.earned += c.pay; p.flights++;
  p.wear = Math.min(100, p.wear + 1.6 * qWear()); G.stats.charters = (G.stats.charters || 0) + 1; track('charter', 1); recPlane(p, c.pay); wk('charters', 1); wk('charterPay', c.pay);
  log(`${p.reg} is back from its charter (${c.title}): +${money(c.pay)}, +${c.xp} XP.`, 'good'); emit('reward', `Charter done: +${money(c.pay)}`);
}

// ======== Daily missions ========
const MISSION_T = [
  { id: 'flights', text: n => `Fly ${n} flights`, n: L => 6 + L * 2 },
  { id: 'pax', text: n => `Carry ${n.toLocaleString()} passengers`, n: L => 300 + L * 220 },
  { id: 'prem', text: n => `Carry ${n.toLocaleString()} Business and First passengers`, n: L => 60 + L * 30 },
  { id: 'rev', text: n => `Earn ${money(n)} from tickets`, n: L => 1.5e6 + L * 1.2e6 },
  { id: 'long', text: n => `Fly ${n} flights longer than 5,000 km`, n: L => 3 + L },
  { id: 'cheapfuel', text: n => `Buy ${n.toLocaleString()} lbs of fuel at under $800`, n: L => 400000 + L * 150000 },
  { id: 'ontime', text: n => `Make ${n} on-time departures`, n: L => 5 + L * 2 },
  { id: 'charter', text: () => 'Fly a charter', n: () => 1 }
];
function missionsDay(day) {
  const L = G.level, H = x => hash(G.seed + 'ms' + day + x), pool = MISSION_T.slice(), list = [];
  while (list.length < 3 && pool.length) { const T = pool.splice(Math.floor(H(list.length) * pool.length), 1)[0]; const n = Math.round(T.n(L)); list.push({ id: T.id, n, got: 0, done: false, xp: 8 + L * 2, cash: Math.round((150000 + L * 120000) / 10000) * 10000 }); }
  G.mis = { day, list };
}
function track(id, v) {
  const m = G.mis; if (!m || !v) return;
  for (const x of m.list) { if (x.id !== id || x.done) continue; x.got += v;
    if (x.got >= x.n) { x.done = true; x.got = x.n; addXp(x.xp); G.cash += x.cash; book('in', 'bonus', x.cash); G.stats.missions = (G.stats.missions || 0) + 1; wk('missions', 1);
      const T = MISSION_T.find(t => t.id === x.id); log(`Daily mission complete: ${T.text(x.n)}. +${x.xp} XP, +${money(x.cash)}.`, 'level'); emit('reward', 'Mission complete!'); } }
}

// ======== Achievements ========
const rankNow = () => G.rivals && G.rivals.length ? 1 + G.rivals.filter(r => r.value > playerValue()).length : 999;
const ACH = [
  ['route1', 'First route', 'Open your first route', g => g.routes.length >= 1, 10, 5e5],
  ['fleet5', 'Growing fleet', 'Own 5 aircraft', g => g.planes.length >= 5, 25, 2e6],
  ['fleet10', 'Ten in the sky', 'Own 10 aircraft', g => g.planes.length >= 10, 50, 5e6],
  ['fleet25', 'Big airline', 'Own 25 aircraft', g => g.planes.length >= 25, 100, 15e6],
  ['fleet50', 'Global carrier', 'Own 50 aircraft', g => g.planes.length >= 50, 200, 40e6],
  ['pax10k', '10,000 passengers', 'Carry 10,000 passengers', g => g.stats.pax >= 1e4, 30, 3e6],
  ['pax100k', '100,000 passengers', 'Carry 100,000 passengers', g => g.stats.pax >= 1e5, 80, 10e6],
  ['pax1m', 'A million passengers', 'Carry 1,000,000 passengers', g => g.stats.pax >= 1e6, 250, 50e6],
  ['wide', 'First wide-body', 'Buy a wide-body aircraft', g => g.planes.some(p => isWide(AC.get(p.ac))), 40, 5e6],
  ['long', 'Long-haul pioneer', 'Open a route of 8,000 km or more', g => g.routes.some(r => r.d >= 8000), 30, 3e6],
  ['cargo', 'Cargo carrier', 'Own a freighter', g => g.planes.some(p => AC.get(p.ac).kind === 'cargo'), 30, 3e6],
  ['stop', 'Island hopper', 'Open a route with a stop', g => g.routes.some(r => r.via && r.via.length), 20, 2e6],
  ['hub2', 'Second hub', 'Open a second hub', g => g.hubs.length >= 2, 40, 4e6],
  ['lounge', 'VIP welcome', 'Build a lounge', g => Object.values(g.lounges || {}).some(v => v > 0), 20, 2e6],
  ['lvl5', 'Level 5', 'Reach level 5', g => g.level >= 5, 0, 2e6],
  ['lvl10', 'Level 10', 'Reach level 10', g => g.level >= 10, 0, 10e6],
  ['lvl20', 'Level 20', 'Reach level 20', g => g.level >= 20, 0, 40e6],
  ['val100', 'Worth $100M', 'Company value of $100M', g => playerValue() >= 1e8, 50, 0],
  ['val1b', 'Worth $1 billion', 'Company value of $1B', g => playerValue() >= 1e9, 300, 0],
  ['sat80', 'Loved by passengers', 'Reach 80% passenger satisfaction', g => satNow() >= 80, 40, 5e6],
  ['top50', 'Top 50 airline', 'Reach the top 50 on the leaderboard', g => rankNow() <= 50, 60, 8e6],
  ['top10', 'Top 10 airline', 'Reach the top 10 on the leaderboard', g => rankNow() <= 10, 200, 50e6],
  ['charter1', 'Charter pilot', 'Fly your first charter', g => (g.stats.charters || 0) >= 1, 20, 1e6],
  ['lease1', 'Landlord', 'Lease out an aircraft', g => (g.stats.leases || 0) >= 1, 15, 1e6],
  ['ally', 'Alliance member', 'Join an alliance', g => !!g.alliance, 40, 0],
  ['missions10', 'Mission master', 'Complete 10 daily missions', g => (g.stats.missions || 0) >= 10, 50, 5e6],
  ['livery', 'Flying colours', 'Paint a plane in a special livery', g => (g.stats.liveries || 0) >= 1, 20, 1e6],
  ['camp', 'Mad men', 'Run your first marketing campaign', g => (g.stats.camps || 0) >= 1, 15, 1e6],
  ['ontime', 'Like clockwork', 'Keep 95% of your last 100 flights on time', g => (g.ot || []).length >= 100 && onTime() >= 0.95, 60, 6e6]
];
function checkAch() {
  G.ach = G.ach || {};
  for (const [id, name, , test, xp, cash] of ACH) { if (G.ach[id]) continue; let ok = false; try { ok = test(G); } catch (e) {} if (!ok) continue;
    G.ach[id] = G.t; if (xp) addXp(xp); if (cash) { G.cash += cash; book('in', 'bonus', cash); }
    log(`Achievement unlocked: ${name}!${xp ? ` +${xp} XP` : ''}${cash ? ` +${money(cash)}` : ''}`, 'level'); emit('ach', name); }
}

// ======== Route history ========
// Seats offered and sold per class on each route, per game day (last 7 days). so = flights where the class sold out with passengers left over
function recSales(r, cfg, pax, pool) {
  const d = Math.floor(G.t / DAY); r.ld = r.ld || {}; const x = r.ld[d] = r.ld[d] || { o: [0, 0, 0], s: [0, 0, 0], so: [0, 0, 0], n: 0 };
  KCL.forEach((k, i) => { x.o[i] += cfg[k]; x.s[i] += pax[k]; if (cfg[k] > 0 && pax[k] >= cfg[k] && pool[k] >= 1) x.so[i]++; }); x.n++;
  for (const k of Object.keys(r.ld)) if (+k < d - 7) delete r.ld[k];
}
function salesStats(r, days = 3) {
  const d = Math.floor(G.t / DAY), o = [0, 0, 0], sd = [0, 0, 0], so = [0, 0, 0]; let n = 0;
  for (let i = 0; i < days; i++) { const x = (r.ld || {})[d - i]; if (!x) continue; n += x.n; for (let c = 0; c < 3; c++) { o[c] += x.o[c]; sd[c] += x.s[c]; so[c] += x.so[c]; } }
  return { n, o, s: sd, lf: o.map((v, c) => v ? sd[c] / v : null), so: so.map(v => n ? v / n : 0) };
}
const CLS = ['Economy', 'Business', 'First'], KCL = ['y', 'j', 'f'];
// Seats per class each route offers per day with its current planes
function offeredDaily(r) { const o = { y: 0, j: 0, f: 0 }; for (const p of G.planes) if (p.route === r.id && p.st !== 'leased') { const t = tripsPerDay(AC.get(p.ac), r.d, managedByOps(p)); for (const k of KCL) o[k] += (p.cfg[k] || 0) * t; } return o; }
// Season factor for Economy on a route in a given month (both airports count, as in demand())
const seasonRoute = (r, m) => { const f = icao => { const a = AP.get(icao); return a ? (SEASON[regionOf(a)] || [])[m] || 1 : 1; }; return (f(r.a) + f(r.b)) / 2; };
function seasonTurn() {
  const now = new Date(G.t), m = now.getUTCMonth(), next = (m + 1) % 12, end = Date.UTC(now.getUTCFullYear(), m + 1, 1), left = end - G.t;
  const ch = G.routes.filter(r => !stopsOf(r)).map(r => ({ r, ch: seasonRoute(r, next) / seasonRoute(r, m) - 1, n: planesOn(r.id) })).filter(x => Math.abs(x.ch) >= 0.05).sort((a, b) => a.ch - b.ch);
  return { left, next, ch };
}
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
// Once a day: learn from real sales (seat mix) and set prices by demand
function agentDaily(A) {
  for (const r of G.routes) { if (stopsOf(r)) continue; const nm = `${AP.get(r.a).iata}–${AP.get(r.b).iata}`, st = salesStats(r);
    if (A.auto.seats && st.n >= 4 && !(r.pmT > G.t - 2 * DAY)) { r.adj = r.adj || { j: 1, f: 1 }; const why = [];
      for (const [k, c] of [['j', 1], ['f', 2]]) { const lf = st.lf[c], old = r.adj[k]; if (lf === null) continue; let v = old;
        if (lf < 0.7) { v = old * Math.max(0.8, lf / 0.85); why.push(`${CLS[c]} only ${Math.round(lf * 100)}% full`); }
        else if (st.so[c] >= 0.6 && lf >= 0.9) { v = old * 1.1; why.push(`${CLS[c]} sold out on ${Math.round(st.so[c] * st.n)} of ${st.n} flights`); }
        else v = 1 + (old - 1) * 0.67;
        r.adj[k] = Math.max(0.5, Math.min(1.6, v)); }
      if (why.length) agentLog('auto', `${nm}: ${why.join(', ')} in the last days, so the next seat re-tunes ${r.adj.j < 0.97 || r.adj.f < 0.97 ? 'move seats to classes that sell' : 'add more of the classes that sell out'}`, 0); }
    if (A.auto.price && !(r.pmT > G.t - 2 * DAY)) { const dm = demand(r.a, r.b), off = offeredDaily(r), pm = { ...r.pm }, chg = [];
      for (const [k, c] of [['y', 0], ['j', 1], ['f', 2]]) { const cur = r.pm[k]; if (cur < 1 || !off[k]) continue; const full = st.n >= 4 && st.so[c] >= 0.5 && st.lf[c] >= 0.95;
        if (cur < 1.1 && full && dm[k] * priceFactor(1.1) >= off[k]) pm[k] = 1.1; else if (cur > 1 && dm[k] * priceFactor(cur) < off[k] * 0.95) pm[k] = 1;
        if (pm[k] !== cur) chg.push(`${CLS[c]} ${Math.round(cur * 100)}% → ${Math.round(pm[k] * 100)}% (${pm[k] > cur ? 'still sells out at the higher price' : 'would no longer fill at the higher price'})`); }
      if (chg.length) { r.pm = pm; r.pmT = G.t; agentLog('auto', `${nm} (${seasonInfo(r.b).label.toLowerCase()}): ticket prices ${chg.join('; ')}`, 0); } }
  }
}
function recRoute(r, inc, cost, pax) {
  const d = Math.floor(G.t / DAY); r.h = r.h || {}; const x = r.h[d] = r.h[d] || [0, 0, 0, 0];
  x[0] += Math.round(inc); x[1] += Math.round(cost); x[2]++; x[3] += pax || 0;
}
function routeHist(r, n = 14) { const d = Math.floor(G.t / DAY), out = []; for (let i = n - 1; i >= 0; i--) { const x = (r.h || {})[d - i] || [0, 0, 0, 0]; out.push({ day: d - i, inc: x[0], cost: x[1], profit: x[0] - x[1], flights: x[2], pax: x[3] }); } return out; }

// ======== Local time: passengers prefer sensible departure hours ========
const localHour = icao => { const a = AP.get(icao); return (((G.t / HOUR) + (a ? a.lon / 15 : 0)) % 24 + 24) % 24; };
const timeFactor = icao => { const h = localHour(icao); return h < 5 ? 0.75 : h < 6 ? 0.9 : (h < 9 || (h >= 17 && h < 21)) ? 1.06 : 1; };
const timeLabel = icao => { const h = localHour(icao); return h < 5 ? 'night' : h < 6 ? 'early' : (h < 9 || (h >= 17 && h < 21)) ? 'popular' : 'normal'; };
function sunPoint() {
  const d = new Date(G.t), doy = (Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()) - Date.UTC(d.getUTCFullYear(), 0, 0)) / DAY;
  const decl = -23.44 * Math.cos(2 * Math.PI / 365 * (doy + 10)), hrs = (G.t / HOUR) % 24; return { lat: decl, lon: ((12 - hrs) * 15 + 540) % 360 - 180 };
}

// ======== Special liveries ========
const LIVERIES = {
  cricket: { name: 'Cricket World Cup', tail: '#1d4fd8', accent: '#f5c400', months: [1, 2, 9, 10], boost: 0.08, peak: 0.15 },
  vesak: { name: 'Vesak lanterns', tail: '#ff9f1c', accent: '#2563eb', months: [4], boost: 0.06, peak: 0.18 },
  avurudu: { name: 'Sinhala and Tamil New Year', tail: '#c81d25', accent: '#f2c14e', months: [3], boost: 0.06, peak: 0.16 },
  perahera: { name: 'Kandy Esala Perahera', tail: '#5b2a86', accent: '#e8a317', months: [6, 7], boost: 0.06, peak: 0.16 }
};
const LIVERY_COST = 750000, LIVERY_DAYS = 10;
const liveryOn = p => p.special && p.special.end > G.t ? LIVERIES[p.special.id] : null;
const liveryBoost = p => { const L = liveryOn(p); return L ? 1 + (L.months.includes(monthNow()) ? L.peak : L.boost) : 1; };
function paintLivery(p, id) {
  const L = LIVERIES[id]; if (!L) err('Pick a livery'); if (p.st === 'air') err('Wait until it lands'); if (p.st === 'leased') err('It is leased out');
  if (G.cash < LIVERY_COST) err(`Painting costs ${money(LIVERY_COST)}`); G.cash -= LIVERY_COST; book('out', 'marketing', LIVERY_COST);
  p.special = { id, end: G.t + LIVERY_DAYS * DAY }; G.stats.liveries = (G.stats.liveries || 0) + 1; wk('liveries', 1);
  log(`${p.reg}${p.name ? ' "' + p.name + '"' : ''} now flies in the ${L.name} livery for ${LIVERY_DAYS} days: ${Math.round((liveryBoost(p) - 1) * 100)}% more passengers choose it.`, 'good');
}

// ======== Plane names and history ========
function renamePlane(p, name) { p.name = String(name || '').replace(/[<>]/g, '').trim().slice(0, 30) || undefined; }
function recPlane(p, inc, r) { const d = Math.floor(G.t / DAY); p.h = p.h || {}; const x = p.h[d] = p.h[d] || [0, 0]; x[0]++; x[1] += Math.round(inc); if (r) { p.rf = p.rf || {}; p.rf[r.id] = (p.rf[r.id] || 0) + 1; } }
function planeHist(p, n = 14) { const d = Math.floor(G.t / DAY), out = []; for (let i = n - 1; i >= 0; i--) { const x = (p.h || {})[d - i] || [0, 0]; out.push({ day: d - i, flights: x[0], inc: x[1] }); } return out; }

// ======== Fleet shortcuts ========
const checkable = () => G.planes.filter(p => p.st !== 'air' && p.st !== 'leased' && p.hrs >= AC.get(p.ac).check * 0.85);
const checkAllCost = () => checkable().reduce((t, p) => t + checkCost(p), 0);
function checkAll() {
  const list = checkable().sort((a, b) => b.hrs / AC.get(b.ac).check - a.hrs / AC.get(a.ac).check); if (!list.length) err('No plane on the ground is close to its A-check');
  let n = 0, c = 0, skip = 0; for (const p of list) { const k = checkCost(p); if (G.cash < k) { skip++; continue; } aCheck(p); n++; c += k; } if (!n) err('Not enough cash for any A-check'); return { n, c, skip };
}
const originOf = p => { const r = rt(p.route); return r ? chainOf(r, p.dir)[0] : null; };
function smartPlan() { const go = [], skip = []; for (const p of G.planes) { if (whyNot(p)) continue; const L = expectedLoad(p), o = originOf(p);
    if (L < 0.5) skip.push({ p, why: `only ${Math.round(L * 100)}% full` }); else if (o && localHour(o) < 5) skip.push({ p, why: `night at ${AP.get(o).iata}` }); else go.push(p); } return { go, skip }; }
function departSmart() { const { go, skip } = smartPlan(); let n = 0, held = 0; for (const p of go) { try { const x = depart(p); if (x && x.held) held++; else n++; } catch (e) {} } return { n, held, skip }; }

// ======== Marketing campaigns ========
const CAMPAIGNS = {
  route: { name: 'Route campaign', desc: '+20% passengers on one route for 7 days', days: 7, boost: 0.2, cost: r => Math.round((400000 + (r ? r.d : 5000) * 80) / 10000) * 10000 },
  hub: { name: 'Hub campaign', desc: '+10% passengers on every route from one hub for 7 days', days: 7, boost: 0.1, cost: () => 2.5e6 + G.routes.length * 150000 },
  premium: { name: 'Premium campaign', desc: '+25% Business and First passengers on all routes for 5 days', days: 5, boost: 0.25, cost: () => 3e6 + G.routes.length * 200000 },
  lanka: { name: '"Visit Sri Lanka" campaign', desc: '+15% Economy passengers on every Colombo route for 7 days', days: 7, boost: 0.15, cost: () => 2e6 + G.routes.length * 100000 }
};
const campsActive = () => (G.camps || []).filter(c => c.end > G.t);
function campMul(x, y) {
  let my = 1, mp = 1; const k = pairKey(x, y);
  for (const c of G.camps || []) { if (c.end <= G.t) continue;
    if (c.type === 'route' && c.keys.includes(k)) { my += 0.2; mp += 0.2; }
    else if (c.type === 'hub' && (x === c.target || y === c.target)) { my += 0.1; mp += 0.1; }
    else if (c.type === 'premium') mp += 0.25;
    else if (c.type === 'lanka' && (x === 'VCBI' || y === 'VCBI')) my += 0.15; }
  return { y: my, p: mp };
}
function campaignCost(type, target) { const C = CAMPAIGNS[type]; return C ? Math.round(C.cost(type === 'route' ? rt(target) : null)) : 0; }
function startCampaign(type, target) {
  const C = CAMPAIGNS[type]; if (!C) err('Pick a campaign'); if (campsActive().length >= 3) err('At most 3 campaigns can run at once');
  let keys = [], label = C.name;
  if (type === 'route') { const r = rt(target); if (!r) err('Pick a route'); const c = chainOf(r, 0); for (let i = 0; i < c.length; i++) for (let j = i + 1; j < c.length; j++) keys.push(pairKey(c[i], c[j])); label += ` on ${c.map(x => AP.get(x).iata).join('–')}`; }
  if (type === 'hub') { if (!G.hubs.includes(target)) err('Pick one of your hubs'); label += ` at ${AP.get(target).iata}`; }
  if (type === 'lanka' && !G.hubs.includes('VCBI')) err('Needs your Colombo hub');
  if (campsActive().some(c => c.type === type && (c.target || '') === (target || ''))) err('That campaign is already running');
  const cost = campaignCost(type, target); if (G.cash < cost) err(`This campaign costs ${money(cost)}`);
  G.cash -= cost; book('out', 'marketing', cost); G.camps = (G.camps || []).filter(c => c.end > G.t - DAY);
  G.camps.push({ type, target: target || '', keys, start: G.t, end: G.t + C.days * DAY, label }); G.stats.camps = (G.stats.camps || 0) + 1; wk('campaigns', 1);
  // today's remaining seats grow straight away too
  const day = Math.floor(G.t / DAY), hit = r => type === 'premium' || (type === 'route' && keys.includes(pairKey(r.a, r.b))) || (type === 'hub' && (r.a === target || r.b === target)) || (type === 'lanka' && (r.a === 'VCBI' || r.b === 'VCBI'));
  for (const r of G.routes) { const p = G.pool[r.id]; if (!p || p.day !== day || !hit(r)) continue; const b = 1 + C.boost; if (type !== 'premium') p.y = Math.round(p.y * b); if (type !== 'lanka') { p.j = Math.round(p.j * b); p.f = Math.round(p.f * b); } }
  log(`${label} started: ${C.desc.replace(/^\+/, '+')} (${money(cost)}).`, 'good');
}

// ======== Weekly counters ========
function wk(k, v) { G.wk = G.wk || {}; G.wk[k] = (G.wk[k] || 0) + v; }

// ======== Statistics history ========
function snapshot(day) {
  G.sh = G.sh || []; if (G.sh.length && G.sh[G.sh.length - 1].d === day) return;
  G.sh.push({ d: day, fleet: G.planes.length, routes: G.routes.length, pax: G.stats.pax, flights: G.stats.flights, value: playerValue(), rank: rankNow() < 999 ? rankNow() : null, sat: satNow(), cash: Math.round(G.cash), lvl: G.level, m: G.stats.missions || 0, ch: G.stats.charters || 0 });
  if (G.sh.length > 180) G.sh.shift();
}

// ======== Level 5 Flight Desk Agent (separate from the level 10 Ops Center autopilot) ========
const AGENT_LEVEL = 5;
const agentUnlocked = () => G.level >= AGENT_LEVEL;
const AGENT_AUTO = { repair: 'Repair worn or broken planes', check: 'Do A-checks before they are due', fuel: 'Keep fuel and CO₂ topped up at good prices', seats: 'Re-tune seats on planes waiting on the ground', crew: 'Accept good-value job applicants when crew is short (Realism mode)', idle: 'Give idle planes a route, or lease them out', charter: 'Fly charters with planes that have nothing better to do', extracrew: 'Keep Extra cabin crew on every passenger plane', price: 'Set ticket prices by demand (110% when seats sell out, back to 100% when they stop)' };
function agentState() { G.agent = G.agent || { on: true, auto: { repair: true, check: true, fuel: true, seats: true, crew: false, idle: false, charter: false }, budget: 3e6, spent: 0, day: Math.floor(G.t / DAY), log: [], scans: 0 }; return G.agent; }
const managedByOps = p => p.auto && opsActive();
function agentLog(kind, text, cost = 0, saved = 0) {
  const A = agentState(); A.log.unshift({ t: G.t, kind, text, cost: Math.round(cost), saved: Math.round(saved) }); if (A.log.length > 80) A.log.length = 80;
  wk('agentActions', 1); if (cost) { A.spent += cost; wk('agentSpent', Math.round(cost)); } if (saved) wk('agentSaved', Math.round(saved));
}
const fuelDayNeed = () => { let t = 0; for (const p of G.planes) { const r = p.route && rt(p.route); if (r && p.st !== 'leased') t += fuelNeed(p, r) * tripsPerDay(AC.get(p.ac), r.d, managedByOps(p), stopsOf(r)); } return t; };
const co2DayNeed = () => { let t = 0; for (const p of G.planes) { const r = p.route && rt(p.route); if (r && p.st !== 'leased') { const s = p.cfg.y + p.cfg.j + p.cfg.f; t += r.d * (AC.get(p.ac).kind === 'cargo' ? AC.get(p.ac).cap * 0.9 : s * 0.18) * tripsPerDay(AC.get(p.ac), r.d, managedByOps(p), stopsOf(r)); } } return t; };
const avgFuel48 = () => { const s = slotNow(); let t = 0; for (let i = 0; i < 48; i++) t += fuelPrice(s + i); return t / 48; };
function routeWithRoom(p) {
  const ac = AC.get(p.ac); let best = null;
  for (const r of G.routes) { if (maxLeg(r) > ac.range) continue; const e = estimate(ac, r.a, r.b, planesOn(r.id) + 1, managedByOps(p), r.via); if (e && e.pd > 0 && planesOn(r.id) + 1 <= e.maxN && (!best || e.pd > best.e.pd)) best = { r, e }; }
  return best;
}
// What the agent sees: risks and chances, each with an optional one-tap fix
function agentScan() {
  const out = [], A = agentState(), R = risk(), fp = fuelPrice(slotNow()), add = (sev, title, why, fix) => out.push({ sev, title, why, fix });
  if (R.level === 'danger') add('high', 'Cash may not cover tonight\'s wages', `You have ${money(G.cash)} and the next payday is ${money(R.fixed)}.`, { label: `Borrow ${money(Math.max(1e6, Math.ceil((R.reserve - G.cash) / 1e6) * 1e6))} for 10 days`, code: 'loan:' + Math.max(1e6, Math.ceil((R.reserve - G.cash) / 1e6) * 1e6) });
  else if (R.level === 'warn') add('med', 'Cash is below your safety reserve', `Keep at least ${money(R.reserve)} for wages, fuel and checks. Avoid big purchases until it recovers.`, null);
  const fd = fuelDayNeed(); if (fd > 0) { const days = G.fuel / fd; if (days < 0.5) add('high', 'Fuel runs out within half a day', `${Math.round(G.fuel).toLocaleString()} lbs left, about ${days.toFixed(1)} days of flying.`, { label: `Buy fuel now ($${fp})`, code: 'fuel' }); else if (days < 1 && fp <= (G.ops.fuelAt || 900)) add('med', 'Fuel is low and cheap right now', `Price is $${fp}; you have ${days.toFixed(1)} days left.`, { label: 'Buy fuel', code: 'fuel' }); }
  const cd = co2DayNeed(); if (cd > 0 && G.co2 / cd < 0.5) add('med', 'CO₂ quotas are running low', 'Flights without quotas pay 50% extra for CO₂.', { label: 'Buy CO₂', code: 'co2' });
  const broken = G.planes.filter(p => p.st === 'broken'); if (broken.length) add('high', `${broken.length} plane${broken.length > 1 ? 's are' : ' is'} broken down`, broken.map(p => p.reg).join(', ') + ' cannot fly until repaired.', { label: 'Repair all', code: 'repairall' });
  const worn = G.planes.filter(p => p.st === 'idle' && p.wear >= 35); if (worn.length) add('med', `${worn.length} plane${worn.length > 1 ? 's are' : ' is'} worn (35%+)`, 'Worn planes break down and cause delays, which lowers satisfaction.', { label: 'Repair all', code: 'repairall' });
  const chk = checkable(); if (chk.length) add(chk.some(p => p.hrs >= AC.get(p.ac).check) ? 'high' : 'low', `${chk.length} A-check${chk.length > 1 ? 's' : ''} due soon`, chk.map(p => p.reg).join(', '), { label: 'A-check all', code: 'checkall' });
  const idle = G.planes.filter(p => p.st === 'idle' && !p.route); for (const p of idle) { const w = routeWithRoom(p); add('med', `${p.reg} has no route`, w ? `It could earn about ${money(w.e.pd)} a day on ${AP.get(w.r.a).iata}–${AP.get(w.r.b).iata}.` : 'No route has room for it. Leasing it out earns money while you decide.', w ? { label: `Assign to ${AP.get(w.r.a).iata}–${AP.get(w.r.b).iata}`, code: `assign:${p.id}:${w.r.id}` } : { label: 'Lease out (best offer)', code: 'lease:' + p.id }); }
  const s = satNow(), t = satTarget(); if (s < 55 || t < s - 3) add(s < 45 ? 'high' : 'med', `Passenger satisfaction ${s < 55 ? 'is low' : 'is falling'} (${Math.round(s)}%)`, 'It changes demand on every route.', G.service !== 'premium' ? { label: 'Serve premium meals', code: 'premium' } : ((G.train && G.train.service) || 0) < 5 && !(G.trainJob || {}).service ? { label: 'Train cabin service', code: 'trainservice' } : null);
  for (const r of G.routes) { const h = routeHist(r, 3), pr = h.reduce((a, x) => a + x.profit, 0), fl = h.reduce((a, x) => a + x.flights, 0); if (fl >= 3 && pr < 0) add('med', `${AP.get(r.a).iata}–${AP.get(r.b).iata} is losing money`, `${money(pr)} over the last 3 days. Move a plane, lower costs or try a route campaign.`, null); }
  if (G.realism) { const sh = shortage(), n = sh.Airbus + sh.Boeing + sh.cabin + sh.eng; if (n) add('high', `${n} crew short`, 'Some planes cannot fly. Accept applicants in Staff & services.', { label: 'Hire best applicants', code: 'hire' }); }
  const pay = (G.letters || []).filter(l => l.kind === 'salary' && !l.offered); if (pay.length) add('low', `${pay.length} resignation letter${pay.length > 1 ? 's' : ''} about pay`, 'A 20% raise usually keeps them.', null);
  for (const c of (G.charters || []).filter(c => !c.taken && c.until > G.t)) { const p = G.planes.find(p => !charterFit(c, p) && (!p.route || expectedLoad(p) < 0.15)); if (p) { add('low', `Charter fits ${p.reg}: ${c.title}`, `Pays ${money(c.pay)} for a round trip.`, { label: 'Fly it', code: `charter:${c.id}:${p.id}` }); break; } }
  { const me = missionsEnding(); if (me.length) { const ready = readyCount(), dep = me.some(x => MIS_DEPART.includes(x.id)), h = Math.floor(me[0].left / HOUR), m = Math.floor(me[0].left % HOUR / 60000);
    add('med', `${me.length > 1 ? 'Missions end' : 'A mission ends'} in ${h}h ${m}m`, me.map(x => `${MISSION_T.find(t => t.id === x.id).text(x.n)}: ${x.id === 'rev' ? money(x.got) + ' of ' + money(x.n) : x.got.toLocaleString() + ' of ' + x.n.toLocaleString()}`).join('; ') + '.', dep && ready ? { label: `Depart ${ready} ready plane${ready > 1 ? 's' : ''}`, code: 'departall' } : null); } }
  { const st = seasonTurn(); if (st.left <= 3 * DAY && st.ch.length) { const down = st.ch.filter(x => x.ch < 0), up = st.ch.filter(x => x.ch > 0).reverse(), nm = r => `${AP.get(r.a).iata}–${AP.get(r.b).iata}`, pc = x => `${x.ch > 0 ? '+' : ''}${Math.round(x.ch * 100)}%`;
    let fix = null; const from = down.find(x => x.n >= 2 && x.ch <= -0.08);
    if (from) for (const to of up) { const p = G.planes.filter(p => p.route === from.r.id && p.st !== 'leased' && !managedByOps(p) && AC.get(p.ac).range >= to.r.d).sort((a, b) => (a.st === 'air') - (b.st === 'air'))[0]; if (p) { fix = { label: `Move ${p.reg} to ${nm(to.r)}`, code: `assign:${p.id}:${to.r.id}` }; break; } }
    add('low', `Seasons change in ${Math.max(1, Math.ceil(st.left / DAY))} day${st.left > DAY ? 's' : ''}`, `In ${MONTHS[st.next]}: ${st.ch.map(x => `${nm(x.r)} ${pc(x)}`).join(', ')} Economy demand.${fix ? ' Moving a plane from a route that drops to one that rises keeps it full.' : ''}`, fix); } }
  const hd = hedgeActive(); if (!hd && fp > 2200 && fd > 0 && G.fuel / fd < 2) add('low', 'Fuel prices are high', `The market is $${fp}. A fuel contract would cap what you pay.`, null);
  if ((G.loans || []).length && R.safe > loanDebt() * 1.5) add('low', 'You could repay your loans early', 'Repaying early saves the remaining interest.', null);
  A.scans++; A.lastScan = G.t; return out.sort((a, b) => ({ high: 0, med: 1, low: 2 })[a.sev] - ({ high: 0, med: 1, low: 2 })[b.sev]);
}
function agentFix(code, auto) {
  const [k, a, b] = code.split(':'); let cost = 0, text = '';
  if (k === 'loan') { takeLoan(+a, 0); text = `Borrowed ${money(+a)} for 10 days to cover wages`; }
  else if (k === 'fuel') { const need = Math.max(0, Math.min(fuelCap() - G.fuel, fuelDayNeed() * 1.5 - G.fuel)), lbs = Math.min(need, Math.floor(G.cash * 0.5 / fuelPrice(slotNow()) * 1000)); if (lbs < 1000) err('No fuel needed'); const r = buyFuel(lbs); cost = r.c; text = `Bought ${r.lbs.toLocaleString()} lbs of fuel for ${money(r.c)}`; }
  else if (k === 'co2') { const need = Math.max(0, Math.min(co2Cap() - G.co2, co2DayNeed() * 1.5 - G.co2)), q = Math.min(need, Math.floor(G.cash * 0.3 / co2Price(slotNow()) * 1000)); if (q < 1000) err('No CO₂ needed'); const r = buyCo2(q); cost = r.c; text = `Bought ${r.q.toLocaleString()} CO₂ quotas for ${money(r.c)}`; }
  else if (k === 'repairall') { const r = repairAll(); cost = r.c; text = `Repaired ${r.n} plane${r.n > 1 ? 's' : ''}`; }
  else if (k === 'checkall') { const r = checkAll(); cost = r.c; text = `Did ${r.n} A-check${r.n > 1 ? 's' : ''}`; }
  else if (k === 'assign') { const p = G.planes.find(x => x.id === a); assign(p, b); const r = rt(b); text = `Put ${p.reg} on ${AP.get(r.a).iata}–${AP.get(r.b).iata}`; }
  else if (k === 'lease') { const p = G.planes.find(x => x.id === a), o = leaseOffers(p)[0]; leaseOut(p, 0); text = `Leased ${p.reg} to ${o.by} for ${o.days} days`; }
  else if (k === 'premium') { setService('premium'); text = 'Switched to premium meals'; }
  else if (k === 'trainservice') { cost = trainPrice((G.train && G.train.service) || 0); train('service'); text = 'Started cabin service training'; }
  else if (k === 'hire') { const sh = shortage(); let n = 0; for (const app of (G.apps || []).slice().sort((x, y) => (profile(y).skill + profile(y).service) - (profile(x).skill + profile(x).service))) { const need = app.r === 'pilot' ? sh[app.m] : sh[app.r]; if (need > 0 && G.cash > JOIN_FEE[app.r] * 3) { acceptApp(app.id); cost += JOIN_FEE[app.r]; n++; if (app.r === 'pilot') sh[app.m]--; else sh[app.r]--; } } if (!n) err('No suitable applicants yet'); text = `Hired ${n} applicant${n > 1 ? 's' : ''}`; }
  else if (k === 'departall') { const n = departReady(); if (!n) err('No planes are ready to depart'); text = `Departed ${n} ready plane${n > 1 ? 's' : ''} to finish a mission`; }
  else if (k === 'charter') { const p = G.planes.find(x => x.id === b), c = (G.charters || []).find(x => x.id === a); flyCharter(a, b); text = `Sent ${p.reg} on a charter (${c.title})`; }
  else err('Unknown fix');
  agentLog(auto ? 'auto' : 'fix', text, cost); return text;
}
// Automatic housekeeping, only what you switched on, within the daily budget and only when cash is safe
function agentTick() {
  if (!agentUnlocked()) return; const A = agentState(); if (!A.on) return; const day = Math.floor(G.t / DAY); if (A.day !== day) { A.day = day; A.spent = 0; try { agentDaily(A); } catch (e) {} }
  const room = () => A.budget - A.spent, safe = c => c <= room() && spendRisk(c).level === 'ok';
  const doIt = (code, cost) => { try { agentFix(code, true); return true; } catch (e) { return false; } };
  for (const p of G.planes) { if (p.st === 'air' || p.st === 'leased' || managedByOps(p)) continue; const ac = AC.get(p.ac);
    if (A.auto.repair && (p.st === 'broken' || p.wear >= 35)) { const c = repairCost(p); if (safe(c) || (p.st === 'broken' && c <= room() && G.cash > c + risk().fixed)) { repair(p); agentLog('auto', `Repaired ${p.reg} (${Math.round(p.wear)}% wear fixed)`, c); } }
    if (A.auto.extracrew && !G.realism && ac.kind !== 'cargo' && (p.crew || 'rec') !== 'extra') { const was = CREWLVL[p.crew || 'rec'].name; setCrew(p, 'extra'); agentLog('auto', `Set ${p.reg} to Extra cabin crew (was ${was})`, 0); }
    if (A.auto.check && p.hrs >= ac.check * 0.92) { const c = checkCost(p); if (safe(c)) { aCheck(p); agentLog('auto', `A-check done on ${p.reg}`, c); } }
    if (A.auto.seats && p.route && ac.kind !== 'cargo' && p.st === 'idle') { const before = JSON.stringify(p.cfg); optimiseSeats(p); if (JSON.stringify(p.cfg) !== before) agentLog('auto', `Re-tuned seats on ${p.reg} to F ${p.cfg.f} / J ${p.cfg.j} / Y ${p.cfg.y}`); } }
  if (A.auto.fuel) { const fd = fuelDayNeed(), fp = fuelPrice(slotNow()), avg = avgFuel48();
    if (fd > 0 && G.fuel < fd * 1.5 && (fp <= (G.ops.fuelAt || 900) || G.fuel < fd * 0.35)) { const lbs = Math.min(fuelCap() - G.fuel, Math.max(0, (G.fuel < fd * 0.35 && fp > (G.ops.fuelAt || 900) ? fd * 0.6 : fd * 1.5) - G.fuel)), c = lbs * fp / 1000;
      if (lbs > 1000 && c <= room() && G.cash - c > risk().fixed) { const r = buyFuel(lbs); agentLog('auto', `Bought ${r.lbs.toLocaleString()} lbs of fuel at $${fp}`, r.c, Math.max(0, (avg - fp) * r.lbs / 1000)); } }
    const cd = co2DayNeed(), cp = co2Price(slotNow()); if (cd > 0 && G.co2 < cd * 1.5 && (cp <= (G.ops.co2At || 130) || G.co2 < cd * 0.35)) { const q = Math.min(co2Cap() - G.co2, Math.max(0, cd * 1.5 - G.co2)), c = q * cp / 1000; if (q > 1000 && c <= room() && G.cash - c > risk().fixed) { const r = buyCo2(q); agentLog('auto', `Bought ${r.q.toLocaleString()} CO₂ quotas at $${cp}`, r.c); } } }
  if (A.auto.crew && G.realism) { const sh = shortage(); if (sh.Airbus + sh.Boeing + sh.cabin + sh.eng > 0) { const good = (G.apps || []).filter(a => (a.r === 'pilot' ? sh[a.m] : sh[a.r]) > 0 && a.ask <= marketPay(a.r) * 1.05); if (good.length && safe(JOIN_FEE[good[0].r])) doIt('hire'); } }
  if (A.auto.idle) for (const p of G.planes.filter(p => p.st === 'idle' && !p.route)) { const w = routeWithRoom(p); doIt(w ? `assign:${p.id}:${w.r.id}` : `lease:${p.id}`); }
  if (A.auto.charter) for (const c of (G.charters || []).filter(c => !c.taken && c.until > G.t)) { const p = G.planes.find(p => !managedByOps(p) && !charterFit(c, p) && (!p.route || expectedLoad(p) < 0.15)); if (p) doIt(`charter:${c.id}:${p.id}`); }
}

// ======== Weekly report ========
function makeReport(day) {
  const from = day - 7, sumO = o => Object.values(o || {}).reduce((a, b) => a + b, 0), fin = (a, b) => { let i = 0, o = 0; const cats = {}; for (let d = a; d < b; d++) { const e = (G.fin || {})[d]; if (!e) continue; i += sumO(e.in); o += sumO(e.out); for (const [k, v] of Object.entries(e.out)) cats[k] = (cats[k] || 0) + v; } return { i, o, p: i - o, cats }; };
  const now = fin(from, day), prev = fin(from - 7, from), sh = G.sh || [], s0 = sh.find(x => x.d >= from) || sh[0] || {}, s1 = sh[sh.length - 1] || {};
  const rts = G.routes.map(r => { let p = 0, f = 0; for (let d = from; d < day; d++) { const x = (r.h || {})[d]; if (x) { p += x[0] - x[1]; f += x[2]; } } return { name: chainOf(r, 0).map(x => AP.get(x).iata).join('–'), profit: Math.round(p), flights: f, r }; }).filter(x => x.flights);
  const best = rts.slice().sort((a, b) => b.profit - a.profit).slice(0, 3), worst = rts.slice().sort((a, b) => a.profit - b.profit).filter(x => !best.includes(x) || x.profit < 0).slice(0, 3);
  const ach = ACH.filter(a => G.ach && G.ach[a[0]] >= from * DAY && G.ach[a[0]] < day * DAY).map(a => a[1]);
  const w = G.wk || {}, ot = onTime(), tips = [];
  if (satNow() < 55) tips.push(`Satisfaction is ${Math.round(satNow())}%. Premium meals, cabin service training or extra cabin crew will raise it.`);
  if (ot !== null && ot < 0.85) tips.push(`Only ${Math.round(ot * 100)}% of flights left on time. Keep wear under 25% and avoid Minimum cabin crew.`);
  const lose = rts.filter(x => x.profit < 0); if (lose.length) tips.push(`${lose.map(x => x.name).join(', ')} lost money this week. Move a plane to a better route or run a route campaign.`);
  if (now.o > 0 && (now.cats.fuel || 0) / now.o > 0.45) tips.push(`Fuel was ${Math.round(now.cats.fuel / now.o * 100)}% of your costs. Buy when the price is green, or sign a fuel contract.`);
  const idle = G.planes.filter(p => p.st === 'idle' && !p.route); if (idle.length) tips.push(`${idle.map(p => p.reg).join(', ')} had no route. Give ${idle.length > 1 ? 'them' : 'it'} a route or lease ${idle.length > 1 ? 'them' : 'it'} out.`);
  if (risk().level !== 'ok') tips.push('Your cash is below the safety reserve. Hold off on big purchases for a day or two.');
  if (!G.alliance && G.level >= 4) tips.push('Join an alliance (Airline tab): partners stop taking your passengers and feed you more.');
  if (!agentUnlocked()) tips.push(`At level ${AGENT_LEVEL} your Flight Desk Agent unlocks: it spots risks early and can do safe housekeeping for you.`);
  const A = G.agent, alog = A ? A.log.filter(x => x.t >= from * DAY && x.t < day * DAY) : [];
  const rep = { day, from, inc: now.i, cost: now.o, profit: now.p, prev: prev.p, cats: now.cats, flights: (s1.flights || 0) - (s0.flights || 0), pax: (s1.pax || 0) - (s0.pax || 0), fleet: [s0.fleet || 0, G.planes.length], routes: [s0.routes || 0, G.routes.length], value: [s0.value || 0, playerValue()], rank: [s0.rank || null, rankNow() < 999 ? rankNow() : null], sat: [s0.sat || satNow(), satNow()], level: [s0.lvl || G.level, G.level], ot, best: best.map(({ name, profit, flights }) => ({ name, profit, flights })), worst: worst.map(({ name, profit, flights }) => ({ name, profit, flights })), ach, wk: w, agent: { on: !!(A && agentUnlocked()), n: alog.length, auto: alog.filter(x => x.kind === 'auto').length, spent: alog.reduce((t, x) => t + x.cost, 0), saved: alog.reduce((t, x) => t + x.saved, 0), top: alog.slice(0, 6).map(x => x.text) }, tips: tips.slice(0, 5) };
  G.reports = [rep, ...(G.reports || [])].slice(0, 8); G.wk = {}; G.repNew = true;
  log(`Your weekly report is ready: ${money(rep.profit)} profit this week.`, 'level'); emit('reward', 'Your weekly report is ready');
}

// ---- Financial risk: what you must keep in cash to pay the next days' bills ----
function risk(extraFixed = 0) {
  const fixed = crewWages() + loungeUpkeep() + loanDaily() + extraFixed, fp = fuelPrice(slotNow()), cp = co2Price(slotNow());
  let fuelDay = 0, co2Day = 0, checks = 0;
  for (const p of G.planes) {
    const r = p.route && rt(p.route); if (!r) continue; const ac = AC.get(p.ac), n = tripsPerDay(ac, r.d, p.auto && opsActive(), stopsOf(r)), seats = p.cfg.y + p.cfg.j + p.cfg.f;
    fuelDay += fuelNeed(p, r) * n; co2Day += (ac.kind === 'cargo' ? r.d * ac.cap * 0.9 : r.d * seats * 1.8 * 0.1) * n;
    const hpd = hoursFor(ac, r.d) * n; fuelDay += 0; if (ac.check - p.hrs <= hpd * 2) checks += checkCost(p);
  }
  const fuelBuy = Math.max(0, fuelDay * 1.5 - G.fuel) * fp / 1000, co2Buy = Math.max(0, co2Day * 1.5 - G.co2) * cp / 1000;
  const days = finDays(8).slice(0, 7), sum = o => Object.values(o).reduce((a, b) => a + b, 0), act = days.filter(x => sum(x.e.in) || sum(x.e.out));
  const incomeDay = act.length ? act.reduce((a, x) => a + sum(x.e.in), 0) / act.length : 0;
  const maintDay = act.length ? act.reduce((a, x) => a + (x.e.out.maintenance || 0), 0) / act.length : 0;
  const repairs = G.planes.reduce((a, p) => a + (p.wear > 40 || p.st === 'broken' ? repairCost(p) : 0), 0);
  const reserve = Math.round(fixed * 2 + fuelBuy + co2Buy + checks + repairs + maintDay);
  const burn = fixed + fuelDay * fp / 1000 + maintDay, runway = burn > 0 ? G.cash / burn : Infinity;
  const nextPay = DAY - (G.t % DAY);
  return { fixed, fuelDay, fuelBuy: Math.round(fuelBuy), co2Buy: Math.round(co2Buy), checks, repairs, maintDay: Math.round(maintDay), reserve, safe: Math.round(G.cash - reserve), incomeDay: Math.round(incomeDay), burn: Math.round(burn), runway, nextPay, fp, cp,
    level: G.cash < fixed ? 'danger' : G.cash < reserve ? 'warn' : 'ok' };
}
// Extra daily crew wages a new aircraft would add
function planeWages(acId) {
  const ac = AC.get(acId), c = planeCrew({ ac: acId, cfg: ac.kind === 'cargo' ? { y: 0, j: 0, f: 0 } : { y: ac.cap, j: 0, f: 0 } });
  return Math.round(c.pilots * WAGE.pilot + c.cabin * WAGE.cabin + WAGE.eng / 2);
}
// How safe a purchase is: ok = keeps the full reserve, warn = covers the next payday, danger = can't pay the next wages
function spendRisk(cost, extraFixed = 0) {
  const R = risk(extraFixed), left = G.cash - cost;
  return { left: Math.round(left), need: R.reserve, fixed: R.fixed, level: left < 0 ? 'cant' : left < R.fixed ? 'danger' : left < R.reserve ? 'warn' : 'ok' };
}function repair(p) {
  if (p.st === 'air') err('Wait until it lands'); if (p.st === 'leased') err('The airline leasing it looks after it'); const c = repairCost(p); if (G.cash < c) err(`Repair costs ${money(c)}`);
  G.cash -= c; book('out', 'maintenance', c); p.wear = 0; if (p.st === 'broken') p.st = 'idle'; log(`${p.reg} repaired for ${money(c)}.`);
}
// Repair every plane on the ground, most worn first, as far as the cash goes
const repairable = () => G.planes.filter(p => p.st !== 'air' && p.st !== 'leased' && (p.wear >= 0.5 || p.st === 'broken'));
const repairAllCost = () => repairable().reduce((t, p) => t + repairCost(p), 0);
function repairAll() {
  const list = repairable().sort((a, b) => (b.st === 'broken') - (a.st === 'broken') || b.wear - a.wear); if (!list.length) err('No plane on the ground needs a repair');
  let n = 0, c = 0, skip = 0; for (const p of list) { const k = repairCost(p); if (G.cash < k) { skip++; continue; } repair(p); n++; c += k; }
  if (!n) err('Not enough cash for any repair'); return { n, c, skip };
}
function aCheck(p) {
  if (p.st === 'air') err('Wait until it lands'); if (p.st === 'leased') err('The airline leasing it looks after it'); const c = checkCost(p); if (G.cash < c) err(`A-check costs ${money(c)}`);
  G.cash -= c; book('out', 'checks', c); p.hrs = 0; log(`${p.reg} A-check done for ${money(c)}.`);
}
const slotNow = () => Math.floor(G.t / SLOT);
function buyFuel(lbs) {
  lbs = Math.max(0, Math.min(Math.floor(lbs), fuelCap() - G.fuel)); const mp = fuelPrice(slotNow()), h = hedgeActive(); let c, viaH = 0;
  if (h && mp > h.price) { viaH = Math.min(lbs, h.left); c = Math.round((viaH * h.price + (lbs - viaH) * mp) / 1000); } else c = Math.round(lbs * mp / 1000);
  if (c > G.cash) err('Not enough cash'); G.cash -= c; book('out', 'fuel', c); G.fuel += lbs;
  if (viaH) { h.left -= viaH; h.saved += Math.round(viaH * (mp - h.price) / 1000); } if (mp < 800) track('cheapfuel', lbs);
  return { lbs, c, hedged: viaH };
}
function buyCo2(q) { q = Math.max(0, Math.min(Math.floor(q), co2Cap() - G.co2)); const c = Math.round(q * co2Price(slotNow()) / 1000); if (c > G.cash) err('Not enough cash'); G.cash -= c; book('out', 'co2', c); G.co2 += q; return { q, c }; }
function buyHub(icao) {
  if (G.hubs.includes(icao)) err('Already a hub'); if (!AP.get(icao)) err('Unknown airport');
  if (G.hubs.length >= maxHubs(G.level)) err(`Next hub unlocks at level ${G.hubs.length * 5}`);
  const c = 3000000 * G.hubs.length; if (G.cash < c) err(`A new hub costs ${money(c)}`);
  G.cash -= c; book('inv', 'hubs', c); G.hubs.push(icao); log(`New hub opened at ${AP.get(icao).city} (${AP.get(icao).iata}).`, 'good');
}
function buyTank(kind) {
  if (kind !== 'fuel' && kind !== 'co2') err('Unknown tank'); const n = G.tanks[kind] || 0, c = tankPrice(n);
  if (G.cash < c) err(`Expansion costs ${money(c)}`); G.cash -= c; book('inv', 'tanks', c); G.tanks[kind] = n + 1;
  log(`${kind === 'fuel' ? 'Fuel tank' : 'CO₂ storage'} expanded by 1,000,000 for ${money(c)}.`, 'good');
}
function buildLounge(icao) {
  if (!G.hubs.includes(icao)) err('Lounges can only be built at your hubs');
  const cur = loungeAt(icao), next = LOUNGE[cur + 1]; if (!next) err('This lounge is already the best level');
  if (G.level < next.lvl) err(`${next.name} unlocks at level ${next.lvl}`); if (G.cash < next.build) err(`${next.name} costs ${money(next.build)}`);
  G.cash -= next.build; book('inv', 'lounges', next.build); G.lounges[icao] = cur + 1;
  log(`${next.name} opened at ${AP.get(icao).iata}. Business and First demand +${Math.round(next.boost * 100)}% on routes there.`, 'good');
}
function train(track) {
  if (!TRAIN[track]) err('Unknown training'); const l = G.train[track] || 0; if (l >= 5) err('Already at the top level');
  if (G.trainJob[track]) err('This training is already running');
  const c = trainPrice(l); if (G.cash < c) err(`Training costs ${money(c)}`);
  const days = 3 + l; G.cash -= c; book('inv', 'training', c); addBond(track, c); G.trainJob[track] = { lvl: l + 1, end: G.t + days * DAY };
  log(`${TRAIN[track]} training to level ${l + 1} started (${money(c)}). It takes ${days} days; meanwhile other crew work overtime (+10% wages for that group).`, 'event');
}
function setService(v) { if (!SERVICE[v]) err('Unknown service level'); G.service = v; }
function finDays(n) { const today = Math.floor(G.t / DAY), out = []; for (let d = today - n + 1; d <= today; d++) out.push({ d, e: (G.fin && G.fin[d]) || { in: {}, out: {}, inv: {} } }); return out; }
// XP earned from flying, kept per game day (last 8 days) to estimate the daily rate
function flyXp(n) { const d = Math.floor(G.t / DAY); G.fx = G.fx || {}; G.fx[d] = (G.fx[d] || 0) + n; for (const k of Object.keys(G.fx)) if (+k < d - 7) delete G.fx[k]; addXp(n); }
function flyXpRate() {
  const d = Math.floor(G.t / DAY), fx = G.fx || {}, past = [d - 1, d - 2, d - 3].filter(k => fx[k] != null);
  if (past.length) return { xp: Math.round(past.reduce((t, k) => t + fx[k], 0) / past.length), how: 'last ' + (past.length > 1 ? past.length + ' days' : 'day') };
  const frac = (G.t % DAY) / DAY; if (frac >= 0.25 && fx[d]) return { xp: Math.round(fx[d] / frac), how: 'today so far' };
  let t = 0; for (const p of G.planes) { const r = p.route && rt(p.route); if (!r || p.st === 'leased') continue; const ac = AC.get(p.ac); t += tripsPerDay(ac, r.d, managedByOps(p)) * ((ac.kind === 'cargo' ? ac.cap * 0.8 / 3 : ac.cap * 0.8 / 15) + r.d / 800 + 1); }
  return { xp: Math.round(t), how: 'estimate' };
}
// Best plane to add to one of your routes: only aircraft the route still has demand for.
// why: 'ok' found one, 'full' your planes already carry the demand, 'loss' no aircraft would make a profit, 'range' none can reach
function nextPlane(r, by = 'payback', models = unlockedModels()) {
  const n = planesOn(r.id); let best = null, full = false, any = false;
  for (const ac of models) { const e = estimate(ac, r.a, r.b, n + 1, opsUnlocked(), r.via); if (!e) continue; any = true; if (e.pd <= 0) continue;
    if (n + 1 > e.maxN) { full = true; continue; }
    if (!best || (by === 'profit' ? e.pd > best.pd : e.payback < best.payback)) best = e; }
  return { e: best, n, why: best ? 'ok' : full ? 'full' : any ? 'loss' : 'range' };
}
const buyXp = ac => Math.round(4 + ac.price / 1e6) + ((G.typesFlown || []).includes(ac.id) ? 0 : 10);
const MIS_DEPART = ['flights', 'pax', 'prem', 'rev', 'long', 'ontime'];
// Missions that are at least half done and end within 3 hours
function missionsEnding() { if (!G.mis) return []; const left = DAY - (G.t % DAY); if (left > 3 * HOUR) return []; return G.mis.list.filter(x => !x.done && x.got / x.n >= 0.5).map(x => ({ ...x, left })); }
const readyCount = () => G.planes.filter(p => p.st !== 'air' && !managedByOps(p) && !whyNot(p)).length;
function departReady() { let n = 0; for (const p of G.planes) { if (p.st === 'air' || managedByOps(p) || whyNot(p)) continue; try { depart(p); n++; } catch (e) {} } return n; }
// Quick ways to earn XP right now, biggest first
function xpWays() {
  const out = [], R = risk();
  for (const x of (G.mis ? G.mis.list : [])) if (!x.done) { const T = MISSION_T.find(t => t.id === x.id); out.push({ kind: 'mission', xp: x.xp, text: `Finish the mission "${T.text(x.n)}"`, note: x.id === 'rev' ? `${money(x.got)} of ${money(x.n)}` : `${x.got.toLocaleString()} of ${x.n.toLocaleString()}`, tab: 'goals' }); }
  for (const c of (G.charters || []).filter(c => !c.taken && c.until > G.t)) { if (G.planes.some(p => !charterFit(c, p))) out.push({ kind: 'charter', xp: c.xp, text: `Fly the charter "${c.title}"`, note: `pays ${money(c.pay)}`, tab: 'goals' }); }
  let bp = null; for (const r of G.routes) { const q = nextPlane(r); if (!q.e) continue; const lv = spendRisk(q.e.ac.price + extraCost(q.e.ac)).level; if (lv !== 'ok') continue; if (!bp || q.e.payback < bp.e.payback) bp = { r, e: q.e }; }
  if (bp) out.push({ kind: 'buy', xp: buyXp(bp.e.ac), text: `Buy a new ${bp.e.ac.name} for ${AP.get(bp.r.a).iata}–${AP.get(bp.r.b).iata}`, note: `${money(bp.e.ac.price)}, marked Safe`, tab: 'advisor' });
  out.push({ kind: 'route', xp: 5, text: 'Open a route to a new airport', note: 'every new destination', tab: 'advisor' });
  return out.sort((a, b) => b.xp - a.xp);
}
function addXp(n) {
  G.xp += n; const L = levelOf(G.xp);
  while (G.level < L) {
    G.level++; const bonus = G.level * 250000; G.cash += bonus; book('in', 'bonus', bonus);
    log(`Level ${G.level}! Bonus ${money(bonus)}.${G.level === OPS_LEVEL ? ' Ops Center unlocked: your autopilot program can now run planes for you.' : ''}`, 'level');
    emit('level', G.level);
  }
}
const opsUnlocked = () => G && G.level >= OPS_LEVEL;
const opsActive = () => opsUnlocked() && G.ops.on;
const autoCount = () => G.planes.filter(p => p.auto).length;
function setAuto(p, on) {
  if (on && !opsUnlocked()) err(`Ops Center unlocks at level ${OPS_LEVEL}`);
  if (on && p.st === 'leased') err('This plane is leased out');
  if (on && !p.auto && autoCount() >= opsSlots(G.level)) err(`All ${opsSlots(G.level)} autopilot slots are used. More slots at higher levels.`);
  p.auto = !!on;
}

// ---- Autopilot program (Ops Center) ----
function autoStep() {
  if (!opsActive()) return;
  const o = G.ops, managed = G.planes.filter(p => p.auto).slice(0, opsSlots(G.level));
  if (o.fuel && fuelPrice(slotNow()) <= o.fuelAt && G.fuel < fuelCap() * 0.95) { try { const room = fuelCap() - G.fuel, afford = Math.floor(G.cash * 0.4 / fuelPrice(slotNow()) * 1000); const r = buyFuel(Math.min(room, afford)); if (r.lbs > 0) log(`Ops Center bought ${r.lbs.toLocaleString()} lbs fuel at $${fuelPrice(slotNow())}.`, 'auto'); } catch (e) {} }
  if (o.co2 && co2Price(slotNow()) <= o.co2At && G.co2 < co2Cap() * 0.95) { try { const room = co2Cap() - G.co2, afford = Math.floor(G.cash * 0.2 / co2Price(slotNow()) * 1000); const r = buyCo2(Math.min(room, afford)); if (r.q > 0) log(`Ops Center bought ${r.q.toLocaleString()} CO₂ quotas at $${co2Price(slotNow())}.`, 'auto'); } catch (e) {} }
  for (const p of managed) {
    if (p.st === 'air') continue;
    try {
      if (o.repair && (p.st === 'broken' || p.wear >= o.repairAt) && G.cash >= repairCost(p)) repair(p);
      const ac = AC.get(p.ac);
      if (o.check && p.hrs >= ac.check * 0.97 && G.cash >= checkCost(p)) aCheck(p);
      if (o.depart && !whyNot(p)) { if (G.ops.seats) optimiseSeats(p); if (expectedLoad(p) >= 0.15) depart(p, true); }
    } catch (e) {}
  }
}

// ---- Time ----
function advance(target) {
  let guard = 0;
  while (G.t < target && guard++ < 500000) {
    let next = Math.min(target, (Math.floor(G.t / STEP) + 1) * STEP);
    for (const p of G.planes) if (p.st === 'air' && p.arr < next) next = Math.max(p.arr, G.t);
    G.t = next;
    for (const p of G.planes) if (p.st === 'air' && p.arr <= G.t) land(p);
    if (G.t % STEP === 0) { worldTick(); autoStep(); }
    if (next === target) break;
  }
}
function catchUp() {
  const away = Math.min(Math.max(0, Date.now() - (G.real || Date.now())), 14 * DAY);
  if (away < 60000) return null;
  const before = { cash: G.cash, flights: G.stats.flights, level: G.level };
  quiet = true; try { advance(G.t + away); } finally { quiet = false; }
  return { away, cash: G.cash - before.cash, flights: G.stats.flights - before.flights, levels: G.level - before.level };
}

const money = v => { const a = Math.abs(v), s = v < 0 ? '−$' : '$'; return a >= 1e9 ? s + (a / 1e9).toFixed(2) + 'B' : a >= 1e6 ? s + (a / 1e6).toFixed(2) + 'M' : a >= 1e4 ? s + Math.round(a / 1e3) + 'k' : s + Math.round(a).toLocaleString(); };

// ---- Saves and extra airports ----
const SAVE = 'skyhub-save-v1', EXTRA = 'skyhub-airports-v1';
// Saving: the main save every few seconds, plus automatic backups (newest per airline, up to 3 airlines)
const BAK = 'skyhub-backups-v1', BROKEN = 'skyhub-save-broken';
let lastBak = 0, loadError = null, saveError = null;
function save() {
  if (!G) return; G.real = Date.now(); let s = null;
  try { s = JSON.stringify(G); localStorage.setItem(SAVE, s); saveError = null; } catch (e) { saveError = String(e && e.message || e); }
  if (s && G.planes.length && Date.now() - lastBak > 15 * 60000) backupNow(s);
}
function backups() { try { return JSON.parse(localStorage.getItem(BAK) || '[]'); } catch (e) { return []; } }
function backupNow(s = JSON.stringify(G)) {
  const meta = { gid: G.gid, at: Date.now(), name: G.name, level: G.level, planes: G.planes.length, routes: G.routes.length, cash: Math.round(G.cash), s };
  let list = backups().filter(b => b.gid !== G.gid); list.unshift(meta); list = list.slice(0, 3);
  for (let n = list.length; n > 0; n--) { try { localStorage.setItem(BAK, JSON.stringify(list.slice(0, n))); lastBak = Date.now(); return true; } catch (e) {} }
  return false;
}
function loadFrom(str) {
  const s = typeof str === 'string' ? JSON.parse(str) : str; if (!s || s.v !== 1 || !Array.isArray(s.planes)) throw new Error('This is not a Ceylon Skies save');
  const keep = G; G = s; try { initWorld(); } catch (e) { G = keep; throw e; } if (!G.gid) G.gid = G.t || Date.now(); lastBak = 0; save(); return true;
}
function load() {
  const raw = localStorage.getItem(SAVE); if (!raw) return false;
  try { const s = JSON.parse(raw); if (!s || s.v !== 1) throw new Error('Unknown save version'); G = s; initWorld(); if (!G.gid) G.gid = G.t || Date.now(); lastBak = Date.now() - 14 * 60000; return true; }
  catch (e) { loadError = String(e && e.stack || e); try { localStorage.setItem(BROKEN, raw); } catch (x) {} G = null; return 'broken'; }
}
function markBroken(x) { loadError = String(x && x.stack || x); try { const raw = localStorage.getItem(SAVE); if (raw) localStorage.setItem(BROKEN, raw); } catch (y) {} G = null; }
const brokenSave = () => { try { return localStorage.getItem(BROKEN); } catch (e) { return null; } };
function restoreBackup(i) { const b = backups()[i]; if (!b) err('That backup is gone'); loadFrom(b.s); log(`Restored the backup from ${new Date(b.at).toLocaleString()}.`, 'good'); }
function loadExtraAirports() { try { const x = JSON.parse(localStorage.getItem(EXTRA)); if (Array.isArray(x)) { x.forEach(a => { if (!AP.has(a[0])) addAirport(a); }); return x.length; } } catch (e) {} return 0; }
const RICH = new Set('US CA GB FR DE NL BE CH AT DK SE NO FI IE IT ES PT JP KR SG AU NZ AE QA KW BH SA IL HK TW LU IS'.split(' '));
const MID = new Set('CN MY TH TR MX BR AR CL RU PL CZ HU RO GR ZA OM JO KZ AZ MU SC MV UY PA CR BG HR RS SK SI EE LV LT CY MT'.split(' '));
function parseCsv(text) {
  const rows = []; let row = [], cur = '', q = false;
  for (let i = 0; i < text.length; i++) { const c = text[i];
    if (q) { if (c === '"') { if (text[i + 1] === '"') { cur += '"'; i++; } else q = false; } else cur += c; }
    else if (c === '"') q = true; else if (c === ',') { row.push(cur); cur = ''; } else if (c === '\n') { row.push(cur); rows.push(row); row = []; cur = ''; } else if (c !== '\r') cur += c; }
  if (cur || row.length) { row.push(cur); rows.push(row); }
  return rows;
}
function importAirports(text) {
  const rows = parseCsv(text), h = rows.shift() || [], ix = n => h.indexOf(n);
  const I = { type: ix('type'), name: ix('name'), lat: ix('latitude_deg'), lon: ix('longitude_deg'), c: ix('iso_country'), city: ix('municipality'), s: ix('scheduled_service'), icao: ix('ident'), gps: ix('gps_code'), iata: ix('iata_code') };
  if (I.type < 0 || I.lat < 0 || I.iata < 0) err('This does not look like the OurAirports airports.csv file');
  const out = [];
  for (const r of rows) {
    const type = r[I.type]; if (type !== 'large_airport' && type !== 'medium_airport') continue;
    if (r[I.s] !== 'yes' || !/^[A-Z]{3}$/.test(r[I.iata] || '')) continue;
    const icao = /^[A-Z]{4}$/.test(r[I.gps] || '') ? r[I.gps] : r[I.icao]; if (!/^[A-Z]{4}$/.test(icao) || AP.has(icao)) continue;
    const c = r[I.c], lat = +r[I.lat], lon = +r[I.lon]; if (!isFinite(lat) || !isFinite(lon)) continue;
    out.push([icao, r[I.iata], (r[I.city] || r[I.name]).slice(0, 40), c, Math.round(lat * 100) / 100, Math.round(lon * 100) / 100, type === 'large_airport' ? 3 : 1, RICH.has(c) ? 3 : MID.has(c) ? 2 : 1]);
  }
  out.forEach(addAirport);
  let prev = []; try { prev = JSON.parse(localStorage.getItem(EXTRA)) || []; } catch (e) {}
  try { localStorage.setItem(EXTRA, JSON.stringify(prev.concat(out))); } catch (e) { err('Imported, but the browser could not store the list; it will be lost on reload'); }
  TOP.clear(); if (G) G.rivalsV = G.rivalsV;
  return out.length;
}

window.Engine = { HOUR, DAY, SLOT, AP, AC, get G() { return G; }, set G(v) { G = v; }, newGame, save, load, catchUp, advance, demand, dist, prices, priceFactor, hoursFor,
  fuelPrice, co2Price, slotNow, xpNeed, levelOf, opsSlots, maxHubs, tankCap, OPS_LEVEL, OPS_FEE, rt, planesOn, poolOf, estimate, bestPlane, advise, unlockedModels,
  buyPlane, sellPlane, routeFee, createRoute, deleteRoute, assign, optimiseSeats, setSeats, whyNot, depart, repair, aCheck, repairCost, checkCost, buyFuel, buyCo2,
  buyHub, setAuto, localHour, timeFactor, timeLabel, sunPoint, LIVERIES, LIVERY_COST, LIVERY_DAYS, liveryOn, liveryBoost, paintLivery, renamePlane, planeHist, checkable, checkAllCost, checkAll, smartPlan, departSmart,
  CAMPAIGNS, campsActive, campaignCost, startCampaign, AGENT_LEVEL, AGENT_AUTO, agentUnlocked, agentState, agentScan, agentFix, agentTick, makeReport, fuelDayNeed,
  repairAll, repairAllCost, repairable, seasonInfo, weatherAt, hajjDays, satParts, satTarget, satNow, onTime, connBonus, ALLIANCES, joinAlliance, leaveAlliance, allied, partnerHub,
  flyXpRate, nextPlane, buyXp, MIS_DEPART, missionsEnding, departReady, readyCount, xpWays, salesStats, seasonTurn, LOAN_TERMS, loanQuote, takeLoan, repayLoan, repayCost, loanDebt, loanDaily, creditLimit, HEDGE, hedgeQuote, buyHedge, hedgeActive, charterFit, flyCharter, MISSION_T, ACH, rankNow, routeHist, regionOf,
  leaseOffers, leaseOut, endLease, leasePenalty, leasedIncome, LEASE_WEAR, backups, backupNow, loadFrom, markBroken, brokenSave, restoreBackup, loadErr: () => loadError, saveErr: () => saveError, makerOk, calmEstimate, LOYAL, chainEst, suggestStops, chainOf, stopsOf, maxLeg, chainDist, routeHours, STOP_H, THRU, marketPool, risk, spendRisk, extraCost, planeWages, profile, acceptApp, rejectApp, resign, counterOffer, letGo, severance, shortage, marketPay, JOIN_FEE, ROLE, APP_DAYS, LETTER_DAYS, quality: () => Q, qFare, qSales, qWear, syncStaff, appsHalf, lettersDay, expectedLoad, planeCrew, crewCount, CREWLVL, setCrew, hire, setRealism, staffedIds, HIRE_FEE, ratingPrice, ratingPending, RATING_DAYS, isWide, fuelCap, co2Cap, tankPrice, buyTank, SERVICE, LOUNGE, TRAIN, trainPrice, crewNeeds, crewWages, loungeAt, loungeUpkeep, buildLounge, train, setService, finDays, WAGE, rivalsOn, activeEvents, compFactor, cargoPrice, playerValue, pairKey, rawDemand, initWorld, opsUnlocked, opsActive, autoCount, money, importAirports, loadExtraAirports, on: f => listeners.push(f), hash, tripsPerDay, fuelNeed };
})();
