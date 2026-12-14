// Game screens. Reads and changes state only through Engine.
(() => {
const E = Engine, AP = E.AP, AC = E.AC, $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const PHOTOS = {};
const pic = (id, cls = '') => { const ph = PHOTOS[id], ac = Engine.AC.get(id);
  if (ph) return `<figure class="pic photo ${cls}"><img src="${ph.url}" alt="Photo of the ${esc(ac ? ac.name : id)}">${ph.credit && cls !== 'thumb' ? `<figcaption>${esc(ph.credit)}</figcaption>` : ''}</figure>`;
  const g = G(), l = (g && g.livery) || {}; return `<div class="pic ${cls}">${PlaneArt.art(id, { name: g ? g.name : '', tail: l.tail, accent: l.accent, cargo: ac && ac.kind === 'cargo' })}</div>`; };
// Your own aircraft photos, kept in this browser (IndexedDB).
const photoDb = (() => { let p = null; const open = () => p || (p = new Promise((res, rej) => { try { const r = indexedDB.open('ceylon-skies', 1); r.onupgradeneeded = () => r.result.createObjectStore('photos'); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); } catch (e) { rej(e); } }));
  const tx = async (mode, fn) => { const db = await open(); return new Promise((res, rej) => { const t = db.transaction('photos', mode), s = t.objectStore('photos'), q = fn(s); t.oncomplete = () => res(q && q.result); t.onerror = () => rej(t.error); }); };
  return { all: async () => { const db = await open(); return new Promise((res, rej) => { const out = {}, c = db.transaction('photos').objectStore('photos').openCursor(); c.onsuccess = () => { const cur = c.result; if (cur) { out[cur.key] = cur.value; cur.continue(); } else res(out); }; c.onerror = () => rej(c.error); }); },
    put: (k, v) => tx('readwrite', s => s.put(v, k)), del: k => tx('readwrite', s => s.delete(k)) }; })();
const FS = { ok: typeof window.showSaveFilePicker === 'function', h: null, last: 0, name: '', err: '' };
const FS_TYPES = [{ description: 'Ceylon Skies save', accept: { 'application/json': ['.json'] } }];
async function loadPhotos() { try { const all = await photoDb.all(); for (const [k, v] of Object.entries(all)) if (v && v.blob) PHOTOS[k] = { url: URL.createObjectURL(v.blob), credit: v.credit || '', crop: v.crop }; if (Object.keys(PHOTOS).length) render(); } catch (e) {} }
async function addPhoto(id, file, quiet) {
  try {
    const bmp = await createImageBitmap(file), w = Math.min(id.startsWith('crew:') ? 480 : 900, bmp.width), hgt = Math.round(bmp.height * w / bmp.width), c = document.createElement('canvas'); c.width = w; c.height = hgt; c.getContext('2d').drawImage(bmp, 0, 0, w, hgt);
    const blob = await new Promise(r => c.toBlob(r, 'image/jpeg', 0.84)); const credit = (PHOTOS[id] && PHOTOS[id].credit) || '';
    if (PHOTOS[id]) URL.revokeObjectURL(PHOTOS[id].url); PHOTOS[id] = { url: URL.createObjectURL(blob), credit };
    try { await photoDb.put(id, { blob, credit }); if (!quiet) toast('Photo added'); } catch (e) { toast('Photo shown, but this browser could not store it; it will be gone after reload', 'bad'); }
    if (!quiet) render();
  } catch (e) { toast(`${file.name} could not be read as a picture`, 'bad'); }
}
const keyOf = s => String(s).toLowerCase().replace(/\.[a-z0-9]+$/, '').replace(/[^a-z0-9]/g, '');
async function addPhotos(files) {
  const map = new Map(); for (const ac of AC.values()) { map.set(keyOf(ac.id), ac.id); map.set(keyOf(ac.name), ac.id); }
  const done = [], miss = [];
  for (const f of files) { const id = map.get(keyOf(f.name)); if (id) { await addPhoto(id, f, true); done.push(AC.get(id).name); } else miss.push(f.name); }
  UI.bulkMsg = `Added ${done.length} photo${done.length === 1 ? '' : 's'}${done.length ? ': ' + done.join(', ') : ''}.${miss.length ? ' Not matched (rename the file to the model, e.g. a340-500.jpg): ' + miss.join(', ') : ''}`;
  render(); toast(`Added ${done.length} aircraft photos`);
}
async function addCrewPhotos(cat, files) {
  let n = 0; for (const f of files) { await addPhoto(`crew:${cat}:${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`, f, true); n++; }
  render(); toast(`Added ${n} ${CREWCAT[cat].toLowerCase()} photo${n === 1 ? '' : 's'}`);
}
// Sort a dropped batch by words in the file or folder name; everything else goes to the group you picked
function guessCat(f, fallback) {
  const n = ((f.webkitRelativePath || '') + ' ' + f.name).toLowerCase();
  if (/pilot|captain|first.?officer|\bfo\b|cockpit/.test(n)) return 'pilot';
  if (/engineer|\beng\b|mechanic|technician|hangar/.test(n)) return 'eng';
  if (/(^|[^a-z])(male|men|man|steward|boy|gents?)([^a-z]|$)/.test(n) && !/female|women|woman/.test(n)) return 'mcab';
  if (/female|women|woman|stewardess|hostess|saree|lady|girl/.test(n)) return 'fcab';
  return fallback;
}
async function dropCrew(files, fallback) {
  const imgs = files.filter(f => /^image\//.test(f.type) || /\.(jpe?g|png|webp|gif|avif)$/i.test(f.name)); if (!imgs.length) { toast('No pictures found in what you dropped', 'bad'); return; }
  const count = {}; UI.crewMsg = `Adding ${imgs.length} photos…`; render();
  for (const f of imgs) { const cat = guessCat(f, fallback); count[cat] = (count[cat] || 0) + 1; await addPhoto(`crew:${cat}:${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`, f, true); }
  UI.crewMsg = 'Added ' + Object.entries(count).map(([c, n]) => `${n} to ${CREWCAT[c].toLowerCase()}`).join(', ') + '. Click any photo to frame the face.';
  render(); toast(`Added ${imgs.length} crew photos`);
}
async function saveCrop(k) { const ph = PHOTOS[k]; if (!ph) return; try { const all = await photoDb.all(); if (all[k]) await photoDb.put(k, Object.assign({}, all[k], { crop: ph.crop })); } catch (e) {} }
async function moveCrew(k, cat) { const ph = PHOTOS[k]; if (!ph) return; try { const all = await photoDb.all(), v = all[k]; if (!v) return; const nk = `crew:${cat}:${k.split(':')[2]}`; await photoDb.put(nk, v); await photoDb.del(k); PHOTOS[nk] = ph; delete PHOTOS[k]; UI.crewEdit = nk; render(); } catch (e) {} }
async function removePhoto(id) { if (PHOTOS[id]) URL.revokeObjectURL(PHOTOS[id].url); delete PHOTOS[id]; try { await photoDb.del(id); } catch (e) {} render(); }
async function setCredit(id, credit) { if (!PHOTOS[id]) return; PHOTOS[id].credit = credit.slice(0, 120); try { const all = await photoDb.all(); if (all[id]) await photoDb.put(id, { blob: all[id].blob, credit: PHOTOS[id].credit }); } catch (e) {} }
const fm = E.money, num = v => Math.round(v).toLocaleString();
const G = () => E.G;
const hm = ms => { const m = Math.max(0, Math.round(ms / 6e4)); return Math.floor(m / 60) + 'h ' + String(m % 60).padStart(2, '0') + 'm'; };
const code = i => { const a = AP.get(i); return a ? a.iata : i; };
const place = i => { const a = AP.get(i); return a ? `${a.city}, ${a.country}` : i; };
const rname = r => `${code(r.a)}–${code(r.b)}${r.via && r.via.length ? ` via ${r.via.map(code).join(', ')}` : ''}`;
const chainName = (a, via, b) => [a, ...(via || []), b].map(code).join(' → ');
const TABS = [['map', 'Map'], ['fleet', 'Fleet'], ['routes', 'Routes'], ['shop', 'Shop'], ['advisor', 'Advisor'], ['goals', 'Goals'], ['market', 'Fuel & CO₂'], ['finance', 'Finance'], ['reports', 'Reports'], ['staff', 'Staff & services'], ['agent', 'Agent'], ['ops', 'Ops Center'], ['airline', 'Airline']];
const UI = { staffSub: 'apps', appRole: 'all', rosRole: 'all', rosSort: 'new', rosPage: 0, appIdx: 0, tab: 'map', sel: null, seats: null, hub: 'VCBI', sort: 'profit', maker: 'all', kind: 'pax', rivalView: 'compete', shopRoute: '', newHub: '', dest: '' };

function toast(msg, kind = '') { const box = $('toasts'); if (kind === 'level') { const old = box.querySelector('.toast.level'); if (old) { old.textContent = msg; return; } } while (box.children.length >= 3) box.firstChild.remove(); const t = document.createElement('div'); t.className = 'toast ' + kind; t.textContent = msg; box.appendChild(t); setTimeout(() => t.remove(), kind === 'level' ? 6000 : 3500); }
function act(fn) { try { const r = fn(); E.save(); render(); return r; } catch (e) { toast(e.message || String(e), 'bad'); if (!e.game) console.error(e); } }

// ---------- Top bar ----------
function renderTop() {
  const g = G(), cap = E.fuelCap(), L = g.level, a = E.xpNeed(L), b = E.xpNeed(L + 1);
  $('brand').innerHTML = `${esc(g.name)}<small>Ceylon Skies · airline tycoon</small>`;
  $('s-cash').textContent = fm(g.cash); { const R = E.risk(); $('s-cash').style.color = R.level === 'danger' ? 'var(--bad)' : R.level === 'warn' ? 'var(--warn)' : ''; $('s-cash').title = `Safe to spend ${fm(Math.max(0, R.safe))} · next wages ${fm(R.fixed)}`; }
  $('s-fuel').textContent = (g.fuel / 1e6).toFixed(2) + 'M lbs';
  $('s-co2').textContent = (g.co2 / 1e6).toFixed(2) + 'M';
  $('s-lvl').textContent = L; $('s-xp').style.width = Math.min(100, (g.xp - a) / (b - a) * 100) + '%';
  $('s-xpt').textContent = `${num(g.xp - a)} / ${num(b - a)} XP`; $('s-lvlbox').title = `${num(b - g.xp)} XP to level ${L + 1}. Every flight earns XP: more passengers and longer routes earn more.`;
  $('s-time').textContent = new Date(g.t).toLocaleString([], { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
  document.querySelectorAll('[data-speed]').forEach(x => x.classList.toggle('on', +x.dataset.speed === g.speed));
  $('s-fuel').style.color = g.fuel < cap * 0.1 ? 'var(--bad)' : '';
}
function renderNav() {
  $('nav').innerHTML = TABS.map(([k, l]) => `<a href="#${k}" class="${UI.tab === k ? 'on' : ''}">${l}${k === 'agent' ? (E.agentUnlocked() ? (n => n ? ` <span class="cnt bad">${n}</span>` : '')(scanNow().filter(a => a.sev === 'high').length) : ` <span class="lock">L${E.AGENT_LEVEL}</span>`) : ''}${k === 'reports' && G().repNew ? ' <span class="cnt">New</span>' : ''}${k === 'ops' && !E.opsUnlocked() ? ` <span class="lock">L${E.OPS_LEVEL}</span>` : ''}${k === 'goals' ? (n => n ? ` <span class="cnt">${n}</span>` : '')((G().charters || []).filter(c => !c.taken && c.until > G().t).length + (G().mis ? G().mis.list.filter(x => !x.done).length * 0 : 0)) : ''}${k === 'staff' && G().realism && ((G().apps || []).length + (G().letters || []).length) ? ` <span class="cnt${(G().letters || []).length ? ' bad' : ''}">${(G().apps || []).length + (G().letters || []).length}</span>` : ''}</a>`).join('');
}

// ---------- Map ----------
const S = 4, P = (lat, lon) => [(lon + 180) * S, (90 - lat) * S];
let VB = null;
const ratio = () => { const s = $('map'); return s && s.clientWidth ? s.clientHeight / s.clientWidth : 0.5; };
function resetView() { const s = $('map'), cw = s ? s.clientWidth : 800, w = Math.min(800, Math.max(300, cw * 1.1)), h = w * ratio(), [cx, cy] = P(AP.get(G().hubs[0]).lat, AP.get(G().hubs[0]).lon); VB = { x: cx - w * 0.45, y: cy - h * 0.55, w, h }; }
function slerp(a, b, f) {
  const r = Math.PI / 180, la1 = a.lat * r, lo1 = a.lon * r, la2 = b.lat * r, lo2 = b.lon * r;
  const v1 = [Math.cos(la1) * Math.cos(lo1), Math.cos(la1) * Math.sin(lo1), Math.sin(la1)], v2 = [Math.cos(la2) * Math.cos(lo2), Math.cos(la2) * Math.sin(lo2), Math.sin(la2)];
  const d = Math.acos(Math.min(1, Math.max(-1, v1[0] * v2[0] + v1[1] * v2[1] + v1[2] * v2[2]))); if (d < 1e-6) return { lat: a.lat, lon: a.lon };
  const A = Math.sin((1 - f) * d) / Math.sin(d), B = Math.sin(f * d) / Math.sin(d), v = [0, 1, 2].map(i => A * v1[i] + B * v2[i]);
  return { lat: Math.atan2(v[2], Math.hypot(v[0], v[1])) / r, lon: Math.atan2(v[1], v[0]) / r };
}
function arcPath(a, b) {
  let d = '', prev = null;
  for (let i = 0; i <= 40; i++) { const q = slerp(a, b, i / 40), [x, y] = P(q.lat, q.lon); d += (prev === null || Math.abs(x - prev) > 180 * S ? 'M' : 'L') + x.toFixed(1) + ' ' + y.toFixed(1); prev = x; }
  return d;
}
const WORLD = { path: null, status: 'loading', labels: null };
// Fallback country label points [name, lon, lat, size in square degrees] (used until/unless the detailed map loads)
const COUNTRY_PTS = [['Russia',95,62,3000],['Canada',-100,58,2000],['United States',-99,39,1200],['Brazil',-52,-10,800],['Australia',134,-25,800],['China',103,35,900],['India',79,22,300],['Argentina',-64,-35,300],['Kazakhstan',67,48,350],['Algeria',2,28,220],['DR Congo',23,-3,200],['Saudi Arabia',45,24,180],['Mexico',-102,23,180],['Indonesia',114,-1,160],['Sudan',30,15,170],['Libya',18,27,150],['Iran',54,32,150],['Mongolia',103,46,200],['Peru',-75,-9,100],['Chad',18,15,110],['Niger',9,17,110],['Angola',18,-12,105],['Mali',-2,17,110],['South Africa',24,-29,100],['Colombia',-73,4,95],['Ethiopia',39,8,95],['Bolivia',-64,-17,95],['Mauritania',-10,20,90],['Egypt',30,26,90],['Tanzania',35,-6,80],['Nigeria',8,9,80],['Venezuela',-66,7,80],['Pakistan',69,30,75],['Namibia',17,-22,75],['Mozambique',35,-17,70],['Turkey',35,39,75],['Chile',-71,-33,60],['Zambia',27,-14,65],['Myanmar',96,21,60],['Afghanistan',66,34,65],['Somalia',46,6,55],['Kenya',38,0,50],['France',2.5,46.5,55],['Ukraine',31,49,65],['Madagascar',46.5,-19,50],['Botswana',24,-22,50],['Spain',-3.7,40,50],['Thailand',101,15,45],['Sweden',16,62,70],['Japan',138,36,40],['Germany',10.4,51,40],['Iraq',44,33,40],['Norway',9,61,40],['Finland',26,64,45],['Poland',19,52,35],['Italy',12.5,42.8,30],['Philippines',122,12,25],['Malaysia',102,4,25],['Vietnam',106,16,25],['United Kingdom',-2,53.5,30],['Oman',57,21,30],['Yemen',47,15.5,40],['New Zealand',172,-42,30],['Ecuador',-78,-1.5,22],['Uzbekistan',64,41,40],['Nepal',84,28,15],['Bangladesh',90,24,12],['Sri Lanka',80.7,7.6,6],['Maldives',73.5,3.2,0.5],['Greece',22,39,13],['Portugal',-8,39.6,9],['Ireland',-8,53,9],['Netherlands',5.5,52.2,4],['Belgium',4.6,50.6,3],['Switzerland',8.2,46.8,4],['Austria',14.5,47.5,9],['Romania',25,46,25],['Morocco',-6,32,45],['Tunisia',9.5,34,15],['Ghana',-1.2,8,22],['Senegal',-14.5,14.5,17],['Ivory Coast',-5.5,7.6,28],['Uganda',32.4,1.3,20],['Rwanda',30,-2,2],['Cuba',-79,21.6,10],['Taiwan',121,23.7,3],['South Korea',128,36,10],['North Korea',127,40,12],['Cambodia',105,12.6,15],['Laos',103,19,22],['Singapore',103.8,1.35,0.1],['Qatar',51.2,25.3,1],['United Arab Emirates',54.3,23.8,7],['Kuwait',47.7,29.3,1.5],['Jordan',36.5,31,8],['Israel',35,31.5,2],['Lebanon',35.8,33.9,1],['Syria',38.5,35,17],['Bahrain',50.6,26,0.1],['Iceland',-19,65,30],['Denmark',9.5,56,6],['Czechia',15.4,49.8,10],['Hungary',19.5,47.2,10],['Belarus',28,53.5,30],['Azerbaijan',47.5,40.3,9],['Georgia',43.5,42.2,7],['Paraguay',-58,-23,40],['Uruguay',-56,-33,17],['Panama',-80,8.5,7],['Papua New Guinea',145,-6.5,40],['Fiji',178,-17.8,1.5],['Mauritius',57.6,-20.3,0.2],['Seychelles',55.5,-4.7,0.05]];
const SEAS = [['Indian Ocean',80,-22,0],['Pacific Ocean',-150,5,0],['Pacific Ocean',165,20,0],['Atlantic Ocean',-35,20,0],['Atlantic Ocean',-20,-25,0],['Arabian Sea',64,14,1],['Bay of Bengal',88,14,1],['South China Sea',114,13,1],['Mediterranean Sea',18,35,1],['Red Sea',38,20,2],['Persian Gulf',51.5,27,2],['Laccadive Sea',76,7,2],['Caribbean Sea',-75,15,1],['Gulf of Mexico',-90,25,1],['Tasman Sea',160,-38,1],['Coral Sea',155,-17,1],['Southern Ocean',60,-55,0],['Arctic Ocean',0,82,0],['North Sea',3,56,2],['Black Sea',34,43,2],['Caspian Sea',51,41.5,2],['Mozambique Channel',41,-18,2],['Philippine Sea',132,18,1],['Sea of Japan',135,40,2],['Andaman Sea',96,11,2],['Java Sea',111,-5,2]];
function buildWorld(gj) {
  if (!gj || !Array.isArray(gj.features) || gj.features.length < 50) return null;
  let d = '', pts = 0; const labels = [];
  for (const ft of gj.features) {
    const g = ft.geometry; if (!g) continue; let best = null, total = 0;
    const polys = g.type === 'Polygon' ? [g.coordinates] : g.type === 'MultiPolygon' ? g.coordinates : [];
    for (const poly of polys) for (const ring of poly) {
      if (!Array.isArray(ring) || ring.length < 3) continue; let last = null, seg = '';  let k = 0;
      for (const c of ring) { const lon = +c[0], lat = +c[1]; if (!(Math.abs(lon) <= 180.5 && Math.abs(lat) <= 90.5)) return null;
        if (last && Math.abs(lon - last[0]) < 0.12 && Math.abs(lat - last[1]) < 0.12) continue; last = [lon, lat];
        const [x, y] = P(lat, lon); seg += (k++ ? 'L' : 'M') + x.toFixed(1) + ' ' + y.toFixed(1); }
      if (k >= 3) { d += seg + 'Z'; pts += k; }
      if (ring === poly[0]) { let a = 0, cx = 0, cy = 0; for (let i = 0, n = ring.length; i < n - 1; i++) { const [x0, y0] = ring[i], [x1, y1] = ring[i + 1], cr = x0 * y1 - x1 * y0; a += cr; cx += (x0 + x1) * cr; cy += (y0 + y1) * cr; }
        a /= 2; if (Math.abs(a) > 1e-9) { const A = Math.abs(a); total += A; if (!best || A > best.a) best = { a: A, lon: cx / (6 * a), lat: cy / (6 * a) }; } }
    }
    const nm = ft.properties && (ft.properties.name || ft.properties.NAME || ft.properties.admin);
    if (best && nm && /^[\x20-\x7e\u00c0-\u024f]+$/.test(nm) && nm !== 'Antarctica') labels.push([nm, best.lon, best.lat, total]);
  }
  return pts > 2000 ? { path: d, labels: labels.length > 50 ? labels : null } : null;
}
function decodeEcharts(j) {
  if (!j || !j.UTF8Encoding) return j; const sc = j.UTF8Scale || 1024;
  const ring = (s, off) => { const out = []; let px = off[0], py = off[1]; for (let i = 0; i < s.length; i += 2) { let x = s.charCodeAt(i) - 64, y = s.charCodeAt(i + 1) - 64; x = (x >> 1) ^ -(x & 1); y = (y >> 1) ^ -(y & 1); x += px; y += py; px = x; py = y; out.push([x / sc, y / sc]); } return out; };
  for (const f of j.features) { const g = f.geometry, en = g.encodeOffsets;
    if (g.type === 'Polygon') g.coordinates = g.coordinates.map((c, i) => typeof c === 'string' ? ring(c, en[i]) : c);
    else if (g.type === 'MultiPolygon') g.coordinates = g.coordinates.map((poly, i) => poly.map((c, k) => typeof c === 'string' ? ring(c, en[i][k]) : c)); }
  return j;
}
const loadScript = src => new Promise((res, rej) => { const s = document.createElement('script'); s.src = src; s.onload = res; s.onerror = rej; document.head.appendChild(s); });
async function loadWorld() {
  const sources = [
    async () => (await import('https://cdn.jsdelivr.net/npm/@amcharts/amcharts5-geodata@5/worldLow.js')).default,
    async () => (await import('https://cdn.jsdelivr.net/npm/@amcharts/amcharts5-geodata@5/worldLow/+esm')).default,
    async () => { const had = window.echarts; window.echarts = { registerMap: (n, j) => { window.__csWorld = j; } }; try { await loadScript('https://cdn.jsdelivr.net/npm/echarts@4.9.0/map/js/world.js'); } finally { window.echarts = had; } return decodeEcharts(window.__csWorld); }
  ];
  for (const src of sources) { try { const built = buildWorld(await src()); if (built) { WORLD.path = built.path; WORLD.labels = built.labels; WORLD.status = 'real'; applyWorld(); return; } } catch (e) {} }
  WORLD.status = 'simple'; applyWorld();
}
function applyWorld() { const el = $('m-land'); if (el && WORLD.path) { el.setAttribute('d', WORLD.path); if ($('map')) drawMap(); } const n = $('m-note'); if (n) n.textContent = noteText(); }
const noteText = () => WORLD.status === 'simple' ? 'Simple map (the detailed map needs an internet connection) · drag · zoom · tap an airport' : 'Drag to move · scroll or +/− to zoom · tap an airport';
const landPath = LAND.map(poly => 'M' + poly.map(([lon, lat]) => P(lat, lon).map(v => v.toFixed(1)).join(' ')).join('L') + 'Z').join('');
function gratPath() { let d = ''; for (let lon = -180; lon <= 180; lon += 30) d += `M${P(85, lon)}L${P(-85, lon)}`; for (let lat = -60; lat <= 60; lat += 30) d += `M${P(lat, -180)}L${P(lat, 180)}`; return d.replace(/,/g, ' '); }
const GRAT = gratPath();
function mapMarkup() {
  return `<div class="mapwrap" id="mapwrap"><svg id="map" role="img" aria-label="World map with your routes and flights" preserveAspectRatio="xMidYMid meet">
  <rect x="-2000" y="-1000" width="5440" height="2720" fill="var(--sea)"/>
  <path d="${GRAT}" stroke="var(--brown)" stroke-opacity=".18" stroke-width="0.6" fill="none" vector-effect="non-scaling-stroke"/>
  <path id="m-land" d="${WORLD.path || landPath}" fill="var(--land)" stroke="var(--brown)" stroke-opacity=".5" stroke-width=".8" vector-effect="non-scaling-stroke" stroke-linejoin="round"/>
  <path id="m-night" d="" fill="#0a1a2a" fill-opacity=".22" style="pointer-events:none"/>
  <g id="m-names" style="pointer-events:none"></g><g id="m-rivals"></g><g id="m-routes"></g><g id="m-aps"></g><g id="m-planes"></g></svg>
  <div class="map-note" id="m-note">${noteText()}</div>
  <div class="zoom"><button data-act="zoom" data-z="0.7" aria-label="Zoom in">+</button><button data-act="zoom" data-z="1.4" aria-label="Zoom out">−</button><button data-act="zoom" data-z="0" aria-label="Show Colombo" style="font-size:12px">CMB</button></div>
  <div class="legend" id="legend"></div></div>`;
}
function drawMap() {
  const svg = $('map'); if (!svg) return; if (!VB) resetView(); VB.h = VB.w * ratio(); const g = G(), k = VB.w / (svg.clientWidth || 800);
  svg.setAttribute('viewBox', `${VB.x} ${VB.y} ${VB.w} ${VB.h}`);
  const mine = new Set(g.routes.map(r => E.pairKey(r.a, r.b))), myHubs = new Set(g.hubs);
  $('m-rivals').innerHTML = UI.rivalView === 'none' ? '' : g.rivals.flatMap(rv => rv.routes.filter(k => UI.rivalView === 'all' || mine.has(k) || k.split('-').some(x => myHubs.has(x))).map(k => { const [a, b] = k.split('-'); return AP.get(a) && AP.get(b) ? `<path d="${arcPath(AP.get(a), AP.get(b))}" fill="none" stroke="${rv.color}" stroke-width="1" stroke-opacity=".45" stroke-dasharray="4 4" vector-effect="non-scaling-stroke"/>` : ''; })).join('');
  const evAps = new Set(E.activeEvents().flatMap(e => e.type === 'boost' ? [e.b] : [e.ap]));
  $('m-routes').innerHTML = g.routes.map(r => { const c = E.chainOf(r, 0); return c.slice(1).map((x, i) => `<path d="${arcPath(AP.get(c[i]), AP.get(x))}" fill="none" stroke="var(--mag)" stroke-width="${1.6}" stroke-opacity=".75" ${c.length > 2 ? 'stroke-dasharray="5 3"' : ''} vector-effect="non-scaling-stroke"/>`).join(''); }).join('');
  const sel = UI.sel, hubs = new Set(g.hubs), flown = new Set(g.routes.flatMap(r => [r.a, r.b]));
  let aps = '';
  for (const a of AP.values()) {
    const [x, y] = P(a.lat, a.lon); if (x < VB.x - 20 || x > VB.x + VB.w + 20 || y < VB.y - 20 || y > VB.y + VB.h + 20) continue;
    const hub = hubs.has(a.icao), r = (hub ? 5 : 1.6 + a.size * 0.55) * k;
    aps += `<g data-ap="${a.icao}" style="cursor:pointer"><circle cx="${x}" cy="${y}" r="${(r + 5 * k).toFixed(2)}" fill="transparent"/>${hub ? `<circle cx="${x}" cy="${y}" r="${(r + 3 * k).toFixed(2)}" fill="none" stroke="var(--mag)" stroke-width="2" vector-effect="non-scaling-stroke"/>` : ''}${evAps.has(a.icao) ? `<circle class="evring" cx="${x}" cy="${y}" r="${(r + 6 * k).toFixed(2)}" fill="none" stroke="#f0a020" stroke-width="2.5" vector-effect="non-scaling-stroke"/>` : ''}<circle cx="${x}" cy="${y}" r="${r.toFixed(2)}" fill="${hub ? 'var(--mag)' : flown.has(a.icao) ? 'var(--ink)' : 'var(--brown)'}" fill-opacity="${hub || flown.has(a.icao) ? 1 : 0.7}" stroke="${a.icao === sel ? 'var(--mag)' : 'var(--paper)'}" stroke-width="${a.icao === sel ? 3 : 1}" vector-effect="non-scaling-stroke"/>${(a.size >= 4 && k < 1.1) || hub || a.icao === sel || (k < 0.5 && a.size >= 2) || k < 0.25 ? `<text x="${x + r + 2 * k}" y="${y + 3.5 * k}" font-size="${(11 * k).toFixed(2)}" font-weight="${hub ? 800 : 600}" fill="var(--ink)" paint-order="stroke" stroke="var(--land)" stroke-width="${3 * k}">${a.iata}</text>` : ''}</g>`;
  }
  $('m-aps').innerHTML = aps; drawNames(k); drawPlanes(); const nt = $('m-night'); if (nt) nt.setAttribute('d', nightPath());
}
// Country and sea names: bigger countries first, more appear as you zoom in; overlapping labels are skipped.
function drawNames(k) {
  const el = $('m-names'); if (!el) return;
  const list = (WORLD.labels || COUNTRY_PTS).slice().sort((a, b) => b[3] - a[3]), boxes = [], out = [], fsC = 10.5 * k, fsS = 11.5 * k;
  const fits = (x, y, w, h) => { const b = [x - w / 2, y - h / 2, x + w / 2, y + h / 2]; if (boxes.some(o => b[0] < o[2] && b[2] > o[0] && b[1] < o[3] && b[3] > o[1])) return false; boxes.push(b); return true; };
  const vis = (x, y) => x > VB.x - 40 && x < VB.x + VB.w + 40 && y > VB.y - 20 && y < VB.y + VB.h + 20;
  for (const [n, lon, lat, tier] of SEAS) { if (tier > (k < 0.35 ? 2 : k < 0.8 ? 1 : 0)) continue; const [x, y] = P(lat, lon); if (!vis(x, y)) continue; const w = n.length * fsS * 0.6;
    if (fits(x, y, w, fsS * 1.6)) out.push(`<text x="${x.toFixed(1)}" y="${y.toFixed(1)}" text-anchor="middle" font-size="${fsS.toFixed(2)}" font-style="italic" letter-spacing="${(0.12 * fsS).toFixed(2)}" fill="var(--brown)" fill-opacity=".55">${esc(n)}</text>`); }
  for (const [n, lon, lat, area] of list) {
    const px2 = area * (S / k) * (S / k); if (px2 < 1500) continue;
    const [x, y] = P(lat, lon); if (!vis(x, y)) continue; const label = n.toUpperCase(), w = label.length * fsC * 0.68 + 2 * k;
    if (!fits(x, y, w, fsC * 1.5)) continue;
    out.push(`<text x="${x.toFixed(1)}" y="${(y + fsC * 0.35).toFixed(1)}" text-anchor="middle" font-size="${fsC.toFixed(2)}" font-weight="600" letter-spacing="${(0.14 * fsC).toFixed(2)}" fill="var(--brown)" fill-opacity=".8" paint-order="stroke" stroke="var(--land)" stroke-width="${(2.5 * k).toFixed(2)}">${esc(label)}</text>`);
  }
  el.innerHTML = out.join('');
}
function drawPlanes() {
  const el = $('m-planes'), svg = $('map'); if (!el || !VB) return; const g = G(), k = VB.w / (svg.clientWidth || 800);
  el.innerHTML = g.planes.filter(p => p.st === 'air').map(p => {
    const r = E.rt(p.route) || (p.leg ? { a: p.leg.c[0], b: p.leg.c[1] } : null); if (!r) return ''; let [A, B] = p.dir ? [AP.get(r.b), AP.get(r.a)] : [AP.get(r.a), AP.get(r.b)], f = Math.min(1, Math.max(0, (g.t - p.dep) / (p.arr - p.dep)));
    if (p.leg && p.leg.c.length > 2) { const el2 = g.t - p.dep, T = p.leg.t, stopH = E.STOP_H * 3600000; let i = 0; while (i < T.length - 2 && el2 > T[i + 1]) i++; A = AP.get(p.leg.c[i]); B = AP.get(p.leg.c[i + 1]); const st = T[i] + (i ? stopH : 0), en = T[i + 1]; f = Math.min(1, Math.max(0, (el2 - st) / Math.max(1, en - st))); }
    const q = slerp(A, B, f), q2 = slerp(A, B, Math.min(1, f + 0.01)), [x, y] = P(q.lat, q.lon), [x2, y2] = P(q2.lat, q2.lon);
    const ang = Math.atan2(y2 - y, x2 - x) * 180 / Math.PI;
    return `<g transform="translate(${x.toFixed(2)} ${y.toFixed(2)}) rotate(${ang.toFixed(1)}) scale(${(k * 1.15).toFixed(3)})"><path d="M7 0 L-5 -5 L-3 0 L-5 5 Z" fill="var(--mag)" stroke="var(--paper)" stroke-width="1.2"/></g>`;
  }).join('');
}
function legend() {
  const g = G(), el = $('legend'); if (!el) return;
  if (UI.sel && AP.get(UI.sel)) { el.innerHTML = airportCard(UI.sel); return; }
  const air = g.planes.filter(p => p.st === 'air');
  el.innerHTML = `<h3>Operations</h3><p class="note" style="margin:0 0 8px">${g.planes.length} aircraft · ${air.length} in the air · ${g.routes.length} routes</p>
  ${g.planes.length ? '' : `<div class="note" style="margin:8px 0"><b style="color:var(--ink)">Start here:</b> open the <a href="#advisor">Advisor</a> for your best first route from Colombo, or tap any airport on the map.</div>`}
  ${air.slice(0, 6).map(p => { const r = E.rt(p.route), to = p.charter ? p.charter.b : r ? (p.dir ? r.a : r.b) : ''; return `<div class="row" style="margin:4px 0;justify-content:space-between"><span><b>${esc(p.reg)}</b> → ${code(to)}</span><span class="note" data-eta="${p.arr}">${hm(p.arr - g.t)}</span></div>`; }).join('')}
  ${E.activeEvents().length ? `<h3 style="margin-top:12px">Events now <span class="note">(orange rings)</span></h3>${E.activeEvents().slice(0, 3).map(e => `<p class="note" style="margin:4px 0;color:var(--ink)">• ${esc(e.title)} <span class="note">· ends in ${hm(e.end - g.t)}</span></p>`).join('')}<p style="margin:4px 0"><a href="#advisor">See the best plane for each event</a></p>` : ''}
  <p class="note" style="margin:8px 0 0">The shaded part of the map is night. Passengers avoid departures between midnight and 5am local time and like early mornings and evenings.</p>
  <label style="margin-top:10px">Rival airline routes (dashed)<select data-ch="rivalview"><option value="compete" ${UI.rivalView === 'compete' ? 'selected' : ''}>Only ones touching your network</option><option value="all" ${UI.rivalView === 'all' ? 'selected' : ''}>All ${G().rivals.length} airlines (busy)</option><option value="none" ${UI.rivalView === 'none' ? 'selected' : ''}>Hide</option></select></label>
  <h3 style="margin-top:12px">Latest</h3><ul class="log">${g.log.slice(0, 8).map(logItem).join('')}</ul>`;
}
const logItem = l => `<li class="${l.kind}"><time>${new Date(l.t).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</time>${esc(l.msg)}</li>`;
function airportCard(icao) {
  const g = G(), a = AP.get(icao), hub = g.hubs.includes(icao);
  const dots = n => '●'.repeat(n) + '○'.repeat(5 - n);
  let h = `<div class="row" style="justify-content:space-between;margin:0"><h3 style="margin:0">${esc(a.city)} <span class="note">${esc(a.iata)} · ${esc(a.icao)}</span></h3><button class="sm" data-act="unsel" aria-label="Close">✕</button></div>
  <p class="note" style="margin:2px 0 8px">${esc(a.country)} · market <span title="passenger market size">${dots(a.size)}</span> · premium ${'$'.repeat(a.wealth)}</p>`;
  const based = g.rivals.filter(r => r.hub === icao); if (based.length) h += `<p class="note" style="margin:0 0 6px">Home of ${based.map(r => esc(r.name)).join(', ')}</p>`;
  if (hub) h += `<p><span class="chip c-air">Your hub</span> ${g.routes.filter(r => r.a === icao).length} routes start here.</p>`;
  for (const hb of g.hubs) {
    if (hb === icao) continue;
    const dm = E.demand(hb, icao), r = g.routes.find(r => (r.a === hb && r.b === icao) || (r.b === hb && r.a === icao));
    h += `<div style="border-top:1px solid var(--line);padding-top:8px;margin-top:8px"><b>From ${code(hb)}</b> · ${num(dm.d)} km<div class="note">Daily demand Y ${num(dm.y)} · J ${num(dm.j)} · F ${num(dm.f)} · Cargo ${num(dm.c)} t</div>`;
    if (r) h += `<p style="margin:6px 0"><span class="chip c-ok">You fly this</span> ${E.planesOn(r.id)} planes</p>`;
    else {
      const e = E.bestPlane(hb, icao, 1, 'profit');
      const rv = E.rivalsOn(hb, icao); h += rv.length ? `<p class="note" style="margin:4px 0">Competition: ${rv.map(x => esc(x.name)).join(', ')} (−${Math.round((1 - Math.pow(0.8, rv.length)) * 100)}% demand)</p>` : '';
      h += e ? `${pic(e.ac.id, 'mid')}<p style="margin:6px 0">Best: <b>${esc(e.ac.name)}</b>, about <b>${fm(e.pd)}</b>/day, pays back in ${e.payback.toFixed(1)} days.</p><div class="row"><button class="sm" data-act="openroute" data-a="${hb}" data-b="${icao}">Open route ${fm(E.routeFee(dm.d))}</button><button class="sm pri" data-act="openbuy" data-a="${hb}" data-b="${icao}" data-ac="${e.ac.id}">Open + buy ${esc(e.ac.name)} ${fm(e.ac.price + E.routeFee(dm.d))}</button></div>` : `<p class="note">No aircraft you can buy yet can fly this profitably${dm.d > 0 ? '' : ''}.</p>`;
    }
    h += '</div>';
  }
  if (!hub && g.hubs.length < E.maxHubs(g.level)) h += `<div class="row" style="margin-top:12px"><button class="sm" data-act="buyhub" data-ap="${icao}">Make this a hub · ${fm(3000000 * g.hubs.length)}</button></div>`;
  return h;
}
function bindMap() {
  const svg = $('map'); if (!svg) return; let down = null;
  const toWorld = (cx, cy) => { const b = svg.getBoundingClientRect(), s = Math.max(VB.w / b.width, VB.h / b.height), ox = (b.width * s - VB.w) / 2, oy = (b.height * s - VB.h) / 2; return [VB.x - ox + (cx - b.left) * s, VB.y - oy + (cy - b.top) * s, s]; };
  svg.addEventListener('pointerdown', e => { down = { x: e.clientX, y: e.clientY, vx: VB.x, vy: VB.y, moved: false, t: e.target }; svg.setPointerCapture(e.pointerId); });
  svg.addEventListener('pointermove', e => { if (!down) return; const [, , s] = toWorld(0, 0), dx = e.clientX - down.x, dy = e.clientY - down.y; if (Math.abs(dx) + Math.abs(dy) > 4) { down.moved = true; svg.classList.add('drag'); } if (down.moved) { VB.x = down.vx - dx * s; VB.y = down.vy - dy * s; svg.setAttribute('viewBox', `${VB.x} ${VB.y} ${VB.w} ${VB.h}`); } });
  svg.addEventListener('pointerup', e => { if (!down) return; svg.classList.remove('drag'); const d = down; down = null;
    if (d.moved) { drawMap(); return; } const t = d.t.closest && d.t.closest('[data-ap]'); UI.sel = t ? t.dataset.ap : null; drawMap(); legend(); });
  svg.addEventListener('wheel', e => { e.preventDefault(); zoomAt(e.deltaY > 0 ? 1.2 : 1 / 1.2, ...toWorld(e.clientX, e.clientY)); }, { passive: false });
}
function zoomAt(f, wx, wy) {
  const w = Math.min(1440, Math.max(60, VB.w * f)), h = w * ratio(); if (wx === undefined) { wx = VB.x + VB.w / 2; wy = VB.y + VB.h / 2; }
  VB = { x: wx - (wx - VB.x) * (w / VB.w), y: wy - (wy - VB.y) * (h / VB.h), w, h }; drawMap();
}

// ---------- Fleet ----------
function statusCell(p) {
  const g = G();
  if (p.st === 'air' && p.charter) return `<span class="chip c-air">Charter → ${code(p.charter.b)}</span> <span class="note" data-eta="${p.arr}">${hm(p.arr - g.t)}</span>`;
  if (p.st === 'air') { const r = E.rt(p.route), to = p.dir ? r.a : r.b; return `<span class="chip c-air">→ ${code(to)}</span> <span class="note" data-eta="${p.arr}">${hm(p.arr - g.t)}</span>`; }
  if (p.st === 'broken') return '<span class="chip c-bad">Broken down</span>';
  if (p.st === 'leased') { const L = p.lease; return `<span class="chip c-air">Leased to ${esc(L.by)}</span> <span class="note">${fm(L.daily)}/day · ${Math.max(0, L.days - L.paid)} days left</span>`; }
  const why = E.whyNot(p); return why ? `<span class="chip c-warn">${esc(why)}</span>` : E.expectedLoad(p) < 0.15 ? '<span class="chip c-warn">Ready · few passengers left today</span>' : (o => { const t = o ? E.timeLabel(o) : 'normal'; return t === 'night' ? `<span class="chip c-warn">Ready · night at ${code(o)}</span>` : t === 'popular' ? '<span class="chip c-ok">Ready · popular time</span>' : '<span class="chip c-ok">Ready</span>'; })(E.rt(p.route) && E.chainOf(E.rt(p.route), p.dir)[0]);
}
function fleetView() {
  const g = G(); if (!g.planes.length) return `<div class="sheet"><h2 style="margin-top:0">No aircraft yet</h2><p>Buy your first plane in the <a href="#shop">Shop</a>, or let the <a href="#advisor">Advisor</a> open a route and buy the best plane in one tap.</p></div>`;
  const ready = g.planes.filter(p => !E.whyNot(p)).length;
  const rows = g.planes.map(p => {
    const ac = AC.get(p.ac), wearC = p.wear >= 60 ? 'var(--bad)' : p.wear >= 30 ? 'var(--warn)' : 'var(--ok)', chk = p.hrs / ac.check;
    const opts = `<option value="">No route</option>` + g.routes.filter(r => E.maxLeg(r) <= ac.range).map(r => `<option value="${r.id}" ${p.route === r.id ? 'selected' : ''}>${rname(r)} · ${num(r.d)} km</option>`).join('');
    const leaseRow = UI.lease === p.id && p.st !== 'leased' ? (() => { const best = g.routes.filter(r => E.maxLeg(r) <= ac.range).map(r => E.estimate(ac, r.a, r.b, E.planesOn(r.id) + (p.route === r.id ? 0 : 1), undefined, r.via)).filter(Boolean).sort((x, y) => y.pd - x.pd)[0];
      return `<tr><td colspan="10"><div class="sheet" style="margin:6px 0"><div class="row" style="justify-content:space-between;margin:0"><b>Lease ${esc(p.reg)} to another airline</b><button class="sm" data-act="leaseopen" data-id="" aria-label="Close">✕</button></div>
       <p class="note" style="margin:4px 0 10px">A dry lease: the other airline flies it with its own crew and fuel and pays you every day at midnight. You need no crew for it, and it wears about ${E.LEASE_WEAR}% a day. Ending a lease early costs 25% of the payments still to come.${best ? ` For comparison, flying it on ${rname(g.routes.find(r => r.a === best.a && r.b === best.b && (r.via || []).join() === (best.via || []).join()) || { a: best.a, b: best.b })} would earn about <b>${fm(best.pd)}/day</b>.` : ''}</p>
       <div class="grid">${E.leaseOffers(p).map(o => `<div class="sheet" style="margin:0"><div class="note">${esc(o.by)}</div><div class="big">${fm(o.daily)}<span class="note"> /day</span></div><p style="margin:4px 0 10px">${o.days} days · ${fm(o.total)} in total</p><button class="sm pri" data-act="leasego" data-id="${p.id}" data-i="${o.i}">Lease for ${o.days} days</button></div>`).join('')}</div>
       <p class="note" style="margin:8px 0 0">New offers come every 12 game hours. Offers are lower for worn planes.</p></div></td></tr>`; })() : '';
    const seatRow = UI.seats === p.id ? `<tr><td colspan="10"><div class="seatedit"><label>First<input id="se-f" type="number" min="0" value="${p.cfg.f}"></label><label>Business<input id="se-j" type="number" min="0" value="${p.cfg.j}"></label><label>Economy<input id="se-y" type="number" min="0" value="${p.cfg.y}"></label><button class="sm" data-act="seatopt" data-id="${p.id}">Best for route</button><button class="sm pri" data-act="seatsave" data-id="${p.id}">Save</button></div><p class="note" style="margin:6px 0 0">Space: Economy 1, Business 2, First 3 units. Total must be at most ${ac.cap}.</p></td></tr>` : '';
    return `<tr><td>${planePic(p)}<button class="linkbtn" data-act="planeopen" data-id="${p.id}" title="Name and history"><b>${esc(p.reg)}</b>${p.name ? ` <span style="font-weight:400">“${esc(p.name)}”</span>` : ''}</button><div class="note">${esc(ac.name)}${E.liveryOn(p) ? ' · ' + esc(E.liveryOn(p).name) : ''}${p.auto ? ' · <span style="color:var(--brown)">autopilot</span>' : ''}</div></td>
    <td><select data-ch="assign" data-id="${p.id}" aria-label="Route for ${esc(p.reg)}" ${p.st === 'air' || p.st === 'leased' ? 'disabled' : ''}>${opts}</select></td>
    <td>${statusCell(p)}</td>
    <td class="n"><span class="meter"><i style="width:${p.wear}%;background:${wearC}"></i></span>${p.wear.toFixed(1)}%</td>
    <td class="n" style="color:${chk >= 0.9 ? 'var(--bad)' : ''}">${Math.round(p.hrs)} / ${ac.check} h</td>
    <td>${ac.kind === 'cargo' ? `<span class="chip c-mute">Cargo ${ac.cap} t</span>` : `<button class="sm" data-act="seats" data-id="${p.id}">${p.cfg.f} / ${p.cfg.j} / ${p.cfg.y}</button>`}</td>
    <td>${ac.kind === 'cargo' ? '<span class="note">—</span>' : (() => { const c = E.planeCrew(p); return `<select data-ch="crew" data-id="${p.id}" aria-label="Cabin crew for ${esc(p.reg)}" style="width:auto">${['min', 'rec', 'extra'].map(l => `<option value="${l}" ${c.lvl === l ? 'selected' : ''}>${E.CREWLVL[l].name} (${c[l]})</option>`).join('')}</select>`; })()}</td>
    <td class="n">${fm(p.earned)}</td>
    <td><div class="row" style="margin:0;gap:4px">
      <button class="sm pri" data-act="depart" data-id="${p.id}" ${E.whyNot(p) ? 'disabled' : ''}>Depart</button>
      <button class="sm" data-act="repair" data-id="${p.id}" ${p.st === 'air' || p.st === 'leased' || p.wear < 0.5 ? 'disabled' : ''}>Repair ${fm(E.repairCost(p))}</button>
      <button class="sm" data-act="check" data-id="${p.id}" ${p.st === 'air' || p.st === 'leased' || p.hrs < 1 ? 'disabled' : ''}>A-check ${fm(E.checkCost(p))}</button>
      ${p.st === 'leased' ? `<button class="sm" data-act="leaseend" data-id="${p.id}">End lease early${E.leasePenalty(p) ? ` (${fm(E.leasePenalty(p))})` : ''}</button>` : `<button class="sm" data-act="leaseopen" data-id="${p.id}" ${p.st === 'air' || p.st === 'broken' ? 'disabled' : ''}>Lease out</button>`}
      <button class="sm" data-act="sell" data-id="${p.id}" ${p.st === 'air' || p.st === 'leased' ? 'disabled' : ''}>Sell</button></div></td></tr>${seatRow}${leaseRow}${UI.plane === p.id ? planePanel(p) : ''}`;
  }).join('');
  const idle = g.planes.filter(p => !p.route && p.st === 'idle'), leased = g.planes.filter(p => p.st === 'leased');
  const leaseNote = idle.length ? `<div class="sheet" style="margin:14px 0 0;border-color:var(--warn)"><b>${idle.length} plane${idle.length > 1 ? 's have' : ' has'} no route and earn${idle.length > 1 ? '' : 's'} nothing:</b> ${idle.map(p => esc(p.reg)).join(', ')}. Give ${idle.length > 1 ? 'them' : 'it'} a route, or tap <b>Lease out</b> to rent ${idle.length > 1 ? 'them' : 'it'} to another airline.</div>` : '';
  return `${leaseNote}${leased.length ? `<p class="note" style="margin:10px 0 0">${leased.length} leased out, earning ${fm(E.leasedIncome())} a day.</p>` : ''}<div class="row" style="margin-top:18px;justify-content:space-between"><h2 style="margin:0">Fleet · ${g.planes.length} aircraft</h2><div class="row" style="margin:0;gap:6px">${(() => { const rp = E.repairable(), rc = E.repairAllCost(); return `<button data-act="repairall" ${rp.length ? '' : 'disabled'} title="Repairs every plane on the ground, most worn first">Repair all${rp.length ? ` (${rp.length}) · ${fm(rc)}` : ''}</button>`; })()}${(() => { const ck = E.checkable(); return `<button data-act="checkall" ${ck.length ? '' : 'disabled'} title="A-checks every plane on the ground at 85% or more of its hours">A-check all${ck.length ? ` (${ck.length}) · ${fm(E.checkAllCost())}` : ''}</button>`; })()}${(() => { const sp = E.smartPlan(); return `<button data-act="smartdepart" ${sp.go.length ? '' : 'disabled'} title="${esc(sp.skip.length ? 'Skips: ' + sp.skip.map(x => x.p.reg + ' (' + x.why + ')').join(', ') : 'Departs every ready plane that will be at least half full')}">Smart depart (${sp.go.length})${sp.skip.length ? ` · skips ${sp.skip.length}` : ''}</button>`; })()}<button class="pri" data-act="departall" ${ready ? '' : 'disabled'}>Depart all ready (${ready})</button></div></div>
  <div class="scroll"><table class="stack"><thead><tr><th>Aircraft</th><th>Route</th><th>Status</th><th class="n">Wear</th><th class="n">Since A-check</th><th>Seats F/J/Y</th><th>Cabin crew</th><th class="n">Earned</th><th>Actions</th></tr></thead><tbody>${rows}</tbody></table></div>
  <p class="note">Wear rises about 0.4–1.4% each flight. Above 50% planes may break down after landing. A plane can't fly once its A-check hours are reached. ${E.opsUnlocked() ? 'Turn on autopilot per plane in the Ops Center.' : `From level ${E.OPS_LEVEL}, the Ops Center can repair, check and depart planes for you.`}</p>`;
}

// ---------- Routes ----------
function resolveAirport(v) { v = String(v || '').trim(); if (!v) return null; const up = v.toUpperCase().split(/\s|·/)[0]; for (const a of AP.values()) if (a.icao === up || a.iata === up) return a.icao; const low = v.toLowerCase(); for (const a of AP.values()) if (a.city.toLowerCase() === low) return a.icao; return null; }
const datalist = () => `<datalist id="aplist">${[...AP.values()].map(a => `<option value="${a.iata}">${esc(a.city)}, ${esc(a.country)}</option>`).join('')}</datalist>`;
// What the "Add another plane" column says for one route
function moreCell(q) {
  if (q.e) return `${esc(q.e.ac.name)} <span class="note">+${fm(q.e.pd)}/day</span>`;
  const t = { full: ['Full', 'Your planes already carry all the daily demand. Seats left today count down as they fly'], loss: ['No profitable plane', 'No aircraft you can buy would make a profit as another plane here'], range: ['Out of range', 'None of your unlocked aircraft can reach'] }[q.why];
  return `<span class="note"><b>${t[0]}</b><br>${t[1]}</span>`;
}
function routesView() {
  const g = G(), b = resolveAirport(UI.dest), hub = g.hubs.includes(UI.hub) ? UI.hub : g.hubs[0];
  let prev = '<p class="note">Type a destination (IATA code or city) to see its demand and the best aircraft.</p>';
  const stops = UI.stops || 0;
  if (b && b !== hub && stops) {
    const man = [UI.via1, UI.via2].slice(0, stops).map(v => resolveAirport(v || '')), manOk = man.every(Boolean) && new Set([hub, ...man, b]).size === stops + 2;
    const sug = E.suggestStops(hub, b, stops, 6), D = E.dist(hub, b);
    const row = e => { const c = [hub, ...e.via, b], legs = c.slice(1).map((x, i) => num(E.dist(c[i], x))).join(' + '), fee = E.routeFee(e.d);
      return `<tr><td><b>${chainName(hub, e.via, b)}</b><div class="note">${legs} km · +${Math.round((e.d / D - 1) * 100)}% distance · ${e.markets} markets</div></td><td>${pic(e.ac.id, 'thumb')}<b>${esc(e.ac.name)}</b><div class="note">F ${e.cfg.f} / J ${e.cfg.j} / Y ${e.cfg.y}</div></td><td class="n">${fm(e.pd)}</td><td class="n">${e.payback.toFixed(1)} d</td><td class="n">${e.h.toFixed(1)} h</td>
       <td><div class="row" style="margin:0;gap:6px;flex-wrap:nowrap"><button class="sm" data-act="openroute" data-a="${hub}" data-b="${b}" data-via="${e.via.join(',')}">Open ${fm(fee)}</button><button class="sm pri" data-act="openbuy" data-a="${hub}" data-b="${b}" data-via="${e.via.join(',')}" data-ac="${e.ac.id}">Open + buy ${fm(fee + e.ac.price)}</button></div></td></tr>`; };
    let manRow = ''; if (manOk) { const e = E.bestPlane(hub, b, 1, 'profit', undefined, man); manRow = e ? `<h3 style="margin:14px 0 4px">Your stops</h3><div class="scroll"><table class="stack"><tbody>${row(e)}</tbody></table></div>` : `<p class="note">None of your unlocked aircraft can fly ${chainName(hub, man, b)} profitably. Each leg must be within range.</p>`; }
    prev = `<p><b>${esc(place(b))}</b> · ${num(D)} km non-stop. A stopover lets smaller planes reach further and sells seats on every pair of airports along the way: ${stops === 1 ? `${code(hub)}–stop, stop–${code(b)} and ${code(hub)}–${code(b)}` : 'six markets with two stops'}. Fewer people choose a flight with stops (${Math.round(E.THRU[1] * 100)}% with one stop, ${Math.round(E.THRU[2] * 100)}% with two), and each stop adds landing fees, ${E.STOP_H * 60} minutes on the ground and extra wear.</p>
     <div class="grid" style="grid-template-columns:repeat(${stops},minmax(0,220px));margin-bottom:6px">${[1, 2].slice(0, stops).map(i => `<label>Stop ${i} (optional)<input id="via${i}" list="aplist" value="${esc(UI['via' + i] || '')}" placeholder="e.g. DXB" autocomplete="off"></label>`).join('')}</div>${manRow}
     <h3 style="margin:14px 0 4px">Best ${stops === 1 ? 'one-stop' : 'two-stop'} routings</h3>${sug.length ? `<div class="scroll"><table class="stack"><thead><tr><th>Routing</th><th>Best aircraft</th><th class="n">Profit/day</th><th class="n">Payback</th><th class="n">Flight time</th><th></th></tr></thead><tbody>${sug.map(row).join('')}</tbody></table></div>` : '<p class="note">No profitable stopovers found with your unlocked aircraft.</p>'}`;
  } else if (b && b !== hub) { const dm = E.demand(hub, b), e = E.bestPlane(hub, b, 1, 'profit'), fee = E.routeFee(dm.d);
    prev = `<p><b>${esc(place(b))}</b> · ${num(dm.d)} km · daily demand Y ${num(dm.y)} / J ${num(dm.j)} / F ${num(dm.f)} · opening fee ${fm(fee)}</p>${e ? `<p>Best aircraft: <b>${esc(e.ac.name)}</b>, seats F ${e.cfg.f} / J ${e.cfg.j} / Y ${e.cfg.y}, about ${fm(e.pd)}/day, pays back in ${e.payback.toFixed(1)} days.</p>` : '<p class="note">None of your unlocked aircraft can fly this profitably yet.</p>'}<div class="row"><button data-act="openroute" data-a="${hub}" data-b="${b}">Open route</button>${e ? `<button class="pri" data-act="openbuy" data-a="${hub}" data-b="${b}" data-ac="${e.ac.id}">Open + buy ${esc(e.ac.name)} (${fm(fee + e.ac.price)})</button>` : ''}</div>`; }
  const rows = g.routes.map(r => {
    const n = E.planesOn(r.id), more = E.nextPlane(r), P = E.prices(r.d);
    if (r.via && r.via.length) { const c = E.chainOf(r, 0), mk = []; for (let i = 0; i < c.length; i++) for (let j = i + 1; j < c.length; j++) mk.push([c[i], c[j], j - i - 1]);
      const pm = r.pm.y, opts = [0.9, 1, 1.1, 1.2].map(m => `<option value="${m}" ${pm === m ? 'selected' : ''}>${Math.round(m * 100)}%</option>`).join('');
      return `<tr><td><b>${chainName(r.a, r.via, r.b)}</b><div class="note">${r.via.length} stop${r.via.length > 1 ? 's' : ''} · longest leg ${num(E.maxLeg(r))} km</div><button class="sm" data-act="rhist" data-id="${r.id}" style="margin-top:4px">History</button></td><td class="n">${num(r.d)} km</td>
      <td class="n" colspan="3"><div class="mkts">${mk.map(([x, y, s]) => { const q = E.marketPool(x, y), d = E.demand(x, y); return `<div><span>${code(x)}–${code(y)}${s ? ` <span class="note">thru</span>` : ''}</span><span>${num(q.y)} / ${num(q.j)} / ${num(q.f)} <span class="note">of ${num(d.y)} / ${num(d.j)} / ${num(d.f)}</span></span></div>`; }).join('')}</div></td>
      <td><select data-ch="price" data-id="${r.id}" aria-label="Ticket price for ${rname(r)}" style="width:auto">${opts}</select></td>
      <td class="n">${n}</td><td>${moreCell(more)}</td>
      <td><button class="sm" data-act="delroute" data-id="${r.id}" ${n ? 'disabled' : ''}>Close</button></td></tr>${UI.rhist === r.id ? routeHistRow(r, 9) : ''}`; }
    const pool = E.poolOf(r), dm = E.demand(r.a, r.b);
    const pm = r.pm.y, mixed = r.pm.j !== r.pm.y || r.pm.f !== r.pm.y; const opts = [0.9, 1, 1.1, 1.2].map(m => `<option value="${m}" ${pm === m && !mixed ? 'selected' : ''}>${Math.round(m * 100)}%</option>`).join('') + (mixed ? `<option selected disabled>Y ${Math.round(r.pm.y * 100)} / J ${Math.round(r.pm.j * 100)} / F ${Math.round(r.pm.f * 100)}%</option>` : '');
    const si = E.seasonInfo(r.b), cb = E.connBonus(r.a, r.b);
    return `<tr><td><b>${rname(r)}</b><div class="note">${esc(AP.get(r.b).city)}${si.f >= 1.03 || si.f <= 0.92 || si.hajj ? ` · <span style="color:${si.f >= 1 || si.hajj ? 'var(--ok)' : 'var(--warn)'}">${si.hajj ? 'Hajj season' : esc(si.label)}</span>` : ''}${cb.y + cb.j + cb.f ? ` · +${num(cb.y + cb.j + cb.f)} connecting` : ''}</div><button class="sm" data-act="rhist" data-id="${r.id}" style="margin:4px 0">History</button>${E.rivalsOn(r.a, r.b).map(x => `<span class="chip" style="color:${x.color}">vs ${esc(x.name)}</span>`).join(' ')}</td><td class="n">${num(r.d)} km</td>
    <td class="n">${num(pool.y)} / ${num(pool.j)} / ${num(pool.f)}<div class="note">of ${num(dm.y)} / ${num(dm.j)} / ${num(dm.f)}</div></td><td class="n">${num(pool.c ?? dm.c)} t<div class="note">of ${num(dm.c)} t</div></td>
    <td class="n">$${num(P[0] * pm)} / $${num(P[1] * pm)} / $${num(P[2] * pm)}</td>
    <td><select data-ch="price" data-id="${r.id}" aria-label="Ticket price for ${rname(r)}" style="width:auto">${opts}</select></td>
    <td class="n">${n}</td><td>${moreCell(more)}</td>
    <td><button class="sm" data-act="delroute" data-id="${r.id}" ${n ? 'disabled' : ''}>Close</button></td></tr>${UI.rhist === r.id ? routeHistRow(r, 9) : ''}`;
  }).join('');
  return `<div class="sheet"><h2 style="margin-top:0">Open a new route</h2>
  <div class="grid" style="grid-template-columns:minmax(0,200px) minmax(0,230px) minmax(0,1fr)"><label>From hub<select data-ch="hub">${g.hubs.map(h => `<option value="${h}" ${h === hub ? 'selected' : ''}>${code(h)} · ${esc(AP.get(h).city)}</option>`).join('')}</select></label>${makerSel()}
  <label>To airport<input id="dest" list="aplist" value="${esc(UI.dest)}" placeholder="e.g. DXB, LHR, Singapore" autocomplete="off"></label></div>
  <div class="seg" role="radiogroup" aria-label="Stops">${['Non-stop', '1 stop', '2 stops'].map((l, i) => `<button role="radio" aria-checked="${(UI.stops || 0) === i}" class="${(UI.stops || 0) === i ? 'on' : ''}" data-act="stops" data-n="${i}">${l}</button>`).join('')}</div>${datalist()}<div id="destprev">${prev}</div></div>
  <h2>Your routes</h2>${g.routes.length ? `<div class="scroll"><table class="stack"><thead><tr><th>Route</th><th class="n">Distance</th><th class="n">Seats left today Y/J/F</th><th class="n">Cargo left</th><th class="n">Ticket Y/J/F</th><th>Price</th><th class="n">Planes</th><th>Add another plane</th><th></th></tr></thead><tbody>${rows}</tbody></table></div>
  <p class="note">Demand refills every game day at midnight and is shared by all planes on a route. Prices above 100% sell fewer seats; 100% is the best price for most routes.</p>` : '<p class="note">No routes yet.</p>'}${marketingCard()}`;
}

// ---------- Shop ----------
function shopView() {
  const g = G(), r = E.rt(UI.shopRoute);
  const list = [...AC.values()].filter(a => (UI.maker === 'all' || a.maker === UI.maker) && a.kind === UI.kind).sort((x, y) => x.lvl - y.lvl || x.price - y.price);
  const cards = list.map(ac => {
    const locked = ac.lvl > g.level, e = r ? E.estimate(ac, r.a, r.b, E.planesOn(r.id) + 1, undefined, r.via) : null, tooFar = r && E.maxLeg(r) > ac.range;
    return `<div class="sheet" style="margin:0;${locked ? 'opacity:.6' : ''}">${pic(ac.id, 'card')}<div class="row" style="justify-content:space-between;margin:0"><h3 style="margin:0">${esc(ac.name)}</h3><span class="note">${ac.maker}</span></div>
    <div class="kv"><div>${ac.kind === 'cargo' ? 'Payload' : 'Seats'}<b>${ac.cap}${ac.kind === 'cargo' ? ' t' : ''}</b></div><div>Range<b>${num(ac.range)} km</b></div><div>Speed<b>${ac.speed} km/h</b></div><div>Fuel<b>${ac.burn} lbs/km</b></div><div>A-check<b>${ac.check} h</b></div><div>Price<b>${fm(ac.price)}</b></div></div>
    ${g.ratings.length && !g.ratings.includes(ac.maker) ? `<p class="note" style="margin:8px 0 0">First ${ac.maker} aircraft: adds ${fm(E.ratingPrice())} and ${E.RATING_DAYS} days to type-rate ${ac.maker} pilots.</p>` : ''}${r ? (tooFar ? `<p class="note">Can't reach ${rname(r)}.</p>` : e ? `<p style="margin:8px 0 0">On ${rname(r)}: about <b>${fm(e.pd)}</b>/day, pays back in ${isFinite(e.payback) ? e.payback.toFixed(1) + ' days' : 'never'}.</p>` : '') : ''}
    <div class="row" style="margin:8px 0 0;gap:6px"><label class="sm photobtn">${PHOTOS[ac.id] ? 'Change photo' : 'Add your photo'}<input type="file" accept="image/*" data-photo="${ac.id}" hidden></label>${PHOTOS[ac.id] ? `<button class="sm" data-act="rmphoto" data-ac="${ac.id}">Remove photo</button><input data-ch="credit" data-id="${ac.id}" value="${esc(PHOTOS[ac.id].credit)}" placeholder="Photo credit, e.g. photographer, licence" aria-label="Photo credit" style="min-height:34px;font-size:14px">` : ''}</div>
    <div class="row" style="margin-bottom:0">${locked ? `<span class="chip c-warn">Unlocks at level ${ac.lvl}</span>` : `<button class="pri" data-act="buy" data-ac="${ac.id}" ${g.cash < ac.price || tooFar ? 'disabled' : ''}>Buy${r && !tooFar ? ' for ' + rname(r) : ''}</button>`}</div></div>`;
  }).join('');
  return `<div class="row" style="margin-top:18px;align-items:end"><label style="width:180px">Type<select data-ch="kind"><option value="pax">Passenger</option><option value="cargo" ${UI.kind === 'cargo' ? 'selected' : ''}>Cargo</option></select></label><label style="width:180px">Maker<select data-ch="maker"><option value="all">Airbus and Boeing</option><option value="Airbus" ${UI.maker === 'Airbus' ? 'selected' : ''}>Airbus</option><option value="Boeing" ${UI.maker === 'Boeing' ? 'selected' : ''}>Boeing</option></select></label>
  <label style="width:260px">Show profit on route<select data-ch="shoproute"><option value="">No route</option>${g.routes.map(x => `<option value="${x.id}" ${UI.shopRoute === x.id ? 'selected' : ''}>${rname(x)}</option>`).join('')}</select></label></div>
  <div class="grid" style="margin-top:12px">${cards}</div>`;
}

// ---------- Advisor ----------
function advisorView() {
  const g = G(), hub = g.hubs.includes(UI.hub) ? UI.hub : g.hubs[0], RW = { all: null, ok: ['ok'], okwarn: ['ok', 'warn'], warn: ['warn'], danger: ['danger'] }, bk = UI.riskF || 'all', list = E.advise(hub, UI.sort, 25, RW[bk]);
  const rows = list.map(e => `<tr><td><b>${code(e.a)}–${code(e.b)}</b><div class="note">${esc(place(e.b))}</div></td><td class="n">${num(e.d)} km</td><td class="n">${e.cargo ? num(e.dm.c) + ' t' : `${num(e.dm.y)} / ${num(e.dm.j)} / ${num(e.dm.f)}`}</td>
   <td>${pic(e.ac.id, 'thumb')}<b>${esc(e.ac.name)}</b><div class="note">${e.cargo ? `Carries about ${Math.round(e.load)} t a flight` : `F ${e.cfg.f} / J ${e.cfg.j} / Y ${e.cfg.y}`}</div></td><td class="n">${fm(e.pd)}</td><td class="n">${e.payback.toFixed(1)} d</td><td class="n">${e.maxN}</td>
   <td><div class="row" style="margin:0;gap:4px"><button class="sm" data-act="openroute" data-a="${e.a}" data-b="${e.b}">Open ${fm(E.routeFee(e.d))}</button><button class="sm pri" data-act="openbuy" data-a="${e.a}" data-b="${e.b}" data-ac="${e.ac.id}" ${g.cash < e.ac.price + E.routeFee(e.d) ? 'disabled' : ''}>Open + buy ${fm(e.ac.price + E.routeFee(e.d))}</button></div></td></tr>`).join('');
  const more = g.routes.map(r => { const q = E.nextPlane(r); return q.e ? { r, n: q.n, e: q.e } : null; }).filter(Boolean).sort((x, y) => x.e.payback - y.e.payback);
  return `<div class="row" style="margin-top:18px;align-items:end"><label style="width:200px">From hub<select data-ch="hub">${g.hubs.map(h => `<option value="${h}" ${h === hub ? 'selected' : ''}>${code(h)} · ${esc(AP.get(h).city)}</option>`).join('')}</select></label>
  ${makerSel()}<label style="width:230px">Show aircraft that are<select data-ch="riskf">${[['all', 'Any (best for each route)'], ['ok', 'Safe to buy'], ['okwarn', 'Safe or Tight'], ['warn', 'Tight'], ['danger', 'Risky']].map(([k, l]) => `<option value="${k}" ${bk === k ? 'selected' : ''}>${l}</option>`).join('')}</select></label><label style="width:220px">Rank by<select data-ch="sort"><option value="profit" ${UI.sort === 'profit' ? 'selected' : ''}>Best revenue</option><option value="pax" ${UI.sort === 'pax' ? 'selected' : ''}>Most passengers</option><option value="payback" ${UI.sort === 'payback' ? 'selected' : ''}>Fastest payback</option><option value="cargo" ${UI.sort === 'cargo' ? 'selected' : ''}>Best cargo routes</option></select></label></div>
  ${more.length ? `<h2>Add planes to your routes first</h2><p class="note">These routes still have unused demand. It's usually the cheapest way to grow.</p><div class="scroll"><table class="stack"><thead><tr><th>Route</th><th class="n">Planes now</th><th>Best extra plane</th><th class="n">Adds/day</th><th class="n">Payback</th><th></th></tr></thead><tbody>${more.slice(0, 8).map(x => `<tr><td><b>${rname(x.r)}</b></td><td class="n">${x.n}</td><td>${esc(x.e.ac.name)}</td><td class="n">${fm(x.e.pd)}</td><td class="n">${x.e.payback.toFixed(1)} d</td><td><button class="sm pri" data-act="buy" data-ac="${x.e.ac.id}" data-route="${x.r.id}" ${g.cash < x.e.ac.price ? 'disabled' : ''}>Buy ${fm(x.e.ac.price)}</button></td></tr>`).join('')}</tbody></table></div>` : ''}
  ${eventsBlock()}
  <h2>Best new routes from ${code(hub)}</h2><p class="note">Every airport is checked against every aircraft you can buy at level ${g.level}. Profit assumes ${E.opsActive() ? 'the autopilot flies as often as possible' : `you depart ${g.checkins}× a day (change in Airline)`}, fuel about $${g.est.fuel} and CO₂ about $${g.est.co2}.</p>
  <div class="scroll"><table class="stack"><thead><tr><th>Route</th><th class="n">Distance</th><th class="n">${UI.sort === 'cargo' ? 'Cargo/day' : 'Demand Y/J/F'}</th><th>Best aircraft</th><th class="n">Profit/day</th><th class="n">Payback</th><th class="n">Planes it fills</th><th></th></tr></thead><tbody>${rows}</tbody></table></div>${list.length ? '' : `<p class="note">No aircraft fits this choice right now. Depart your planes to earn more, or choose <b>Any</b> to see what to save up for.</p>`}`;
}

function eventsBlock() {
  const g = G(), ev = E.activeEvents(); if (!ev.length) return '<h2>Events</h2><p class="note">No events right now. New ones can start every 12 game hours.</p>';
  return `<h2>Events now</h2><p class="note">Extra demand for 6–12 days (or trouble). Each card counts both phases: the boosted days and normal demand after. If you're flying the route when a boost ends, 30% of the extra passengers stay as regulars.</p><div class="grid">${ev.map(e => {
    let body = '';
    if (e.type === 'boost') { const r = g.routes.find(x => E.pairKey(x.a, x.b) === E.pairKey(e.a, e.b)), days = (e.end - g.t) / E.DAY, n = r ? E.planesOn(r.id) + 1 : 1, fee = r ? 0 : E.routeFee(E.dist(e.a, e.b));
      // Two phases: boosted demand until the event ends, normal demand after it
      let best = null;
      for (const ac of AC.values()) { if (ac.lvl > g.level || ac.kind !== 'pax' || !E.makerOk(ac)) continue; const e1 = E.estimate(ac, e.a, e.b, n), e2 = E.calmEstimate(ac, e.a, e.b, n, e.id); if (!e1 || e1.pd <= 0) continue;
        const cost = ac.price + E.extraCost(ac) + fee, earn = e1.pd * days, pb = earn >= cost ? cost / e1.pd : e2 && e2.pd > 0 ? days + (cost - earn) / e2.pd : Infinity;
        const room = !r || n <= e1.maxN; if (room && (!best || pb < best.pb)) best = { ac, e1, e2, pb, cost }; }
      const loyal = Math.round(e.add * E.LOYAL), cls = { y: 'Economy', j: 'Business', f: 'First' }[e.cls];
      const verdict = !best ? '' : best.pb <= 7 ? '<span class="chip c-ok">Great buy</span>' : best.pb <= 12 ? '<span class="chip c-ok">Good buy</span>' : best.pb === Infinity ? '<span class="chip c-bad">Only pays during the event</span>' : '<span class="chip c-warn">Slow payback</span>';
      const plan = best ? `${pic(best.ac.id, 'mid')}<p>${verdict} <b>${esc(best.ac.name)}</b></p><table class="facts"><tr><th>During the event</th><td>${fm(best.e1.pd)}/day for ${days.toFixed(1)} days</td></tr><tr><th>After it ends</th><td>${best.e2 && best.e2.pd > 0 ? `${fm(best.e2.pd)}/day + ${loyal} regular ${cls} passengers` : 'Not profitable'}</td></tr><tr><th>Pays back in</th><td><b>${best.pb === Infinity ? 'never' : best.pb.toFixed(1) + ' days'}</b></td></tr></table>` : '';
      body = !best ? (r ? `<p><span class="chip c-ok">You fly this</span> Your planes already carry the extra passengers. Keep flying it: ${loyal} ${cls} passengers a day stay when it ends.</p>` : `<p class="note">None of your unlocked ${g.makerPref && g.makerPref !== 'all' ? (g.makerPref === 'fleet' ? (g.ratings || []).join(' / ') + ' ' : g.makerPref + ' ') : ''}aircraft can fly this route.</p>`)
        : r ? `<p><span class="chip c-ok">You fly this</span> ${E.planesOn(r.id)} plane${E.planesOn(r.id) > 1 ? 's' : ''}. Another one:</p>${plan}<div class="row"><button class="sm pri" data-act="buy" data-ac="${best.ac.id}" data-route="${r.id}" ${g.cash < best.cost ? 'disabled' : ''}>Buy ${esc(best.ac.name)} ${fm(best.ac.price)}</button></div>`
        : `${plan}<p class="note" style="margin:6px 0">Fly it until the event ends and ${loyal} of the extra ${cls} passengers stay with you for good.</p><div class="row"><button class="sm pri" data-act="openbuy" data-a="${e.a}" data-b="${e.b}" data-ac="${best.ac.id}" ${g.cash < best.cost ? 'disabled' : ''}>Open + buy ${fm(best.ac.price + fee)}</button></div>`; }
    else if (e.type === 'festival') body = `<p class="note">Every route to ${esc(place(e.ap))} sells 40% more Economy seats.</p>`;
    else body = `<p class="note">Routes to ${esc(place(e.ap))} sell half the seats until it ends.</p>`;
    return `<div class="sheet" style="margin:0;border-color:#f0a020"><div class="note">${e.type === 'strike' ? 'Trouble' : 'Event'} · ends in ${hm(e.end - g.t)}</div><h3>${esc(e.title)}</h3>${body}</div>`; }).join('')}</div>`;
}

// ---------- Market ----------
function marketView() {
  const g = G(), s = E.slotNow(), fp = E.fuelPrice(s), cp = E.co2Price(s), capF = E.fuelCap(), capC = E.co2Cap();
  const card = (k, label, have, price, unit, cap = k === 'fuel' ? capF : capC) => `<div class="sheet" style="margin:0"><div class="note">${label} · price per 1,000</div><div class="big" style="color:${(k === 'fuel' ? price <= g.ops.fuelAt : price <= g.ops.co2At) ? 'var(--ok)' : price > (k === 'fuel' ? 1800 : 170) ? 'var(--bad)' : 'var(--ink)'}">$${num(price)}</div>
   <p style="margin:6px 0"><span class="meter" style="width:140px"><i style="width:${have / cap * 100}%;background:var(--mag)"></i></span>${num(have)} / ${num(cap)} ${unit}</p>
   <div class="row"><input id="amt-${k}" type="number" min="0" step="10000" value="${Math.max(0, cap - have)}" style="width:160px" aria-label="Amount of ${label}"><button class="pri" data-act="buy${k}">Buy</button><button data-act="fill${k}">Fill up ${fm((cap - have) * price / 1000)}</button></div>
   <div class="row" style="margin-bottom:0"><button class="sm" data-act="tank" data-k="${k}">Expand by 1,000,000 · ${fm(E.tankPrice(g.tanks[k] || 0))}</button><span class="note">${g.tanks[k] || 0} expansion${(g.tanks[k] || 0) === 1 ? '' : 's'} bought</span></div></div>`;
  const rows = []; for (let i = 0; i < 48; i++) { const t = (s + i) * E.SLOT, f = E.fuelPrice(s + i), c = E.co2Price(s + i);
    rows.push(`<tr ${i === 0 ? 'style="background:color-mix(in srgb,var(--mag) 10%,transparent)"' : ''}><td>${new Date(t).toLocaleString([], { weekday: 'short', hour: '2-digit', minute: '2-digit' })}${i === 0 ? ' <span class="chip c-air">Now</span>' : ''}</td><td class="n" style="color:${f <= g.ops.fuelAt ? 'var(--ok)' : f > 1800 ? 'var(--bad)' : ''};font-weight:${f <= g.ops.fuelAt ? 800 : 400}">$${num(f)}</td><td class="n" style="color:${c <= g.ops.co2At ? 'var(--ok)' : c > 170 ? 'var(--bad)' : ''};font-weight:${c <= g.ops.co2At ? 800 : 400}">$${c}</td></tr>`); }
  return `<div class="grid" style="margin-top:18px">${card('fuel', 'Fuel', g.fuel, fp, 'lbs')}${card('co2', 'CO₂ quotas', g.co2, cp, 'quotas')}</div>${hedgeCard()}
  <h2>Next 24 hours</h2><p class="note">Prices change every 30 minutes of game time and are known ahead. Green is at or under your target in the Ops Center (fuel $${g.ops.fuelAt}, CO₂ $${g.ops.co2At}). Tanks grow by 500,000 every level; you can also buy expansions of 1,000,000 (each one costs 25% more than the last). A bigger tank lets you stock up when prices are low.</p>
  <div class="scroll"><table><thead><tr><th>Time</th><th class="n">Fuel</th><th class="n">CO₂</th></tr></thead><tbody>${rows.join('')}</tbody></table></div>`;
}

// ---------- Notifications: sounds, pop-ups and desktop alerts ----------
const NOTE_DEF = { sound: true, land: true, event: true, letter: true, reward: true, delay: false, desktop: false };
const nset = () => Object.assign({}, NOTE_DEF, (G() && G().notify) || {});
let AUD = null;
document.addEventListener('click', () => { try { if (!AUD) AUD = new (window.AudioContext || window.webkitAudioContext)(); if (AUD.state === 'suspended') AUD.resume(); } catch (e) {} }, { capture: true });
function tone(kind, force) {
  if (!force && !nset().sound) return; if (!AUD) return;
  try { const seq = { land: [660, 880], event: [523, 659, 784], letter: [440, 349], reward: [523, 659, 784, 1047], delay: [330, 262] }[kind] || [600]; let t = AUD.currentTime + 0.01;
    for (const f of seq) { const o = AUD.createOscillator(), v = AUD.createGain(); o.type = 'sine'; o.frequency.value = f; v.gain.setValueAtTime(0.0001, t); v.gain.exponentialRampToValueAtTime(0.14, t + 0.02); v.gain.exponentialRampToValueAtTime(0.0001, t + 0.2); o.connect(v).connect(AUD.destination); o.start(t); o.stop(t + 0.22); t += 0.12; } } catch (e) {}
}
function desk(body) { try { if (nset().desktop && document.hidden && 'Notification' in window && Notification.permission === 'granted') new Notification('Ceylon Skies', { body }); } catch (e) {} }
let landQ = [], landT = null;
function notify(type, v) {
  const s = nset();
  if (type === 'land') { if (!s.land) return; landQ.push(v); clearTimeout(landT); landT = setTimeout(() => { const n = landQ.length, msg = n === 1 ? `${landQ[0]} landed` : `${landQ[0]} and ${n - 1} more landed`; landQ = []; toast(msg); tone('land'); desk(msg); }, 1200); return; }
  if (type === 'event' && s.event) { toast(v); tone('event'); desk(v); }
  if (type === 'letter' && s.letter) { toast(`Resignation letter from ${v}`, 'bad'); tone('letter'); desk(`Resignation letter from ${v}`); }
  if ((type === 'reward' || type === 'ach') && s.reward) { toast(type === 'ach' ? `Achievement: ${v}` : v, 'level'); tone('reward'); desk(type === 'ach' ? `Achievement unlocked: ${v}` : v); }
  if (type === 'delay' && s.delay) { toast(`${v} held by weather`, 'bad'); tone('delay'); }
  if (type === 'level') tone('reward');
}
function notifyCard() {
  const s = nset(), box = (k, l) => `<label style="display:flex;gap:10px;align-items:center;min-height:40px;color:var(--ink)"><input type="checkbox" data-ch="notify" data-k="${k}" ${s[k] ? 'checked' : ''}>${l}</label>`;
  return `<h2>Notifications</h2><div class="sheet"><div class="grid">${box('sound', 'Play sounds')}${box('land', 'Planes landing')}${box('event', 'New events')}${box('letter', 'Resignation letters')}${box('reward', 'Missions, charters and achievements')}${box('delay', 'Weather holds')}${box('desktop', 'Desktop alerts when the game is in the background')}</div>
   <div class="row"><button class="sm" data-act="testsound">Test sound</button><span class="note">Several landings close together are grouped into one alert.</span></div></div>`;
}

// ---------- Passenger satisfaction and weather ----------
function satCard() {
  const g = G(), s = E.satNow(), t = E.satTarget(), ot = E.onTime(), col = s >= 70 ? 'var(--ok)' : s >= 45 ? 'var(--warn)' : 'var(--bad)', mul = (0.88 + 0.24 * s / 100 - 1) * 100;
  const wx = g.hubs.map(h => { const w = E.weatherAt(h); return `<span class="chip ${w.bad ? 'c-warn' : 'c-ok'}">${code(h)}: ${esc(w.kind)}</span>`; }).join(' ');
  return `<div class="sheet"><div class="row" style="justify-content:space-between;margin:0"><h3 style="margin:0">Passenger satisfaction</h3><span class="note">${ot === null ? 'On-time record starts after 5 flights' : `On time: ${Math.round(ot * 100)}% of the last ${g.ot.length} flights`}</span></div>
   <div class="grid" style="margin-top:10px"><div><div class="big" style="color:${col}">${Math.round(s)}%</div><div class="meter" style="width:100%"><i style="width:${s}%;background:${col}"></i></div><p class="note" style="margin:6px 0 0">${t > s + 0.5 ? `Rising towards ${Math.round(t)}%` : t < s - 0.5 ? `Falling towards ${Math.round(t)}%` : 'Steady'}. Demand ${mul >= 0 ? '+' : ''}${mul.toFixed(1)}% on every route.</p></div>
   <div><table class="facts">${E.satParts().map(([k, v]) => `<tr><th>${esc(k)}</th><td style="color:${k === 'Base' ? '' : v >= 0 ? 'var(--ok)' : 'var(--bad)'}">${k === 'Base' ? v : (v >= 0 ? '+' : '') + v}</td></tr>`).join('')}</table></div></div>
   <p class="note" style="margin:8px 0 0">Weather at your hubs today: ${wx}. Bad weather causes delays and sometimes 2-hour holds. Delays over 3 hours cost $60 compensation per passenger. Satisfaction moves a third of the way to its target every day.</p></div>`;
}

// "Fastest way to the next level": quick XP you can earn now, plus the daily rate from flying
function xpWaysBox() {
  const g = G(); if (g.level >= 99) return ''; const need = Math.max(0, E.xpNeed(g.level + 1) - g.xp), ways = E.xpWays(), rate = E.flyXpRate();
  const sum = ways.filter(w => w.kind !== 'route').reduce((t, w) => t + w.xp, 0), days = rate.xp > 0 ? need / rate.xp : Infinity;
  const tabName = { goals: 'Goals', advisor: 'Advisor' };
  return `<div class="sheet" style="margin-top:16px"><div class="row" style="justify-content:space-between;margin:0"><h3 style="margin:0">Fastest way to level ${g.level + 1}</h3><span class="note"><b>${num(need)} XP</b> to go</span></div>
   <div class="scroll"><table class="stack" style="margin-top:8px"><tbody>${ways.map(w => `<tr><td style="width:84px"><span class="chip c-air">+${w.xp} XP</span></td><td><b>${esc(w.text)}</b><div class="note">${esc(w.note)}</div></td><td><a class="linkbtn" href="#${w.tab}">${tabName[w.tab]}</a></td></tr>`).join('')}</tbody></table></div>
   <p style="margin:10px 0 0">${sum >= need && need > 0 ? `<b>The missions, charters and purchase above add up to ${num(sum)} XP, enough for level ${g.level + 1}.</b> ` : sum ? `The missions, charters and purchase above add up to ${num(sum)} XP. ` : ''}Your flights earn about <b>${num(rate.xp)} XP a day</b> <span class="note">(${rate.how})</span>${days < Infinity ? `, so flying alone reaches level ${g.level + 1} in about <b>${days < 1 ? Math.max(1, Math.round(days * 24)) + ' hours' : days.toFixed(1) + ' days'}</b> of game time` : ''}.</p></div>`;
}

// ---------- Goals: daily missions, charters and achievements ----------
function goalsView() {
  const g = G(), L = g.mis ? g.mis.list : [], left = E.DAY - (g.t % E.DAY), ending = E.missionsEnding().map(x => x.id);
  const ready = E.readyCount();
  const endNote = x => !ending.includes(x.id) ? '' : `<div class="note" style="color:var(--warn);margin-top:8px"><b>Ends in ${hm(left)}.</b> ${x.id === 'rev' ? fm(x.n - x.got) : num(x.n - x.got)} to go${E.MIS_DEPART.includes(x.id) ? (ready ? '' : ': no planes are ready right now') : x.id === 'charter' ? ': pick a charter below' : ': buy in the Fuel & CO₂ tab while it is under $800'}.</div>${E.MIS_DEPART.includes(x.id) && ready ? `<button class="sm pri" data-act="misdepart" style="margin-top:6px">Depart ${ready} ready plane${ready > 1 ? 's' : ''}</button>` : ''}`;
  const mis = L.map(x => { const T = E.MISSION_T.find(t => t.id === x.id), pct = Math.min(100, x.got / x.n * 100);
    return `<div class="sheet" style="margin:0;${x.done ? 'border-color:var(--ok)' : ''}"><div class="row" style="justify-content:space-between;margin:0;gap:8px"><b>${esc(T.text(x.n))}</b>${x.done ? '<span class="chip c-ok">Done</span>' : ''}</div>
     <div class="meter" style="width:100%;margin:10px 0 6px"><i style="width:${pct}%;background:${x.done ? 'var(--ok)' : 'var(--mag)'}"></i></div>
     <div class="row" style="justify-content:space-between;margin:0"><span class="note">${x.id === 'rev' ? fm(x.got) + ' of ' + fm(x.n) : num(x.got) + ' of ' + num(x.n)}</span><span class="note">+${x.xp} XP · ${fm(x.cash)}</span></div>${endNote(x)}</div>`; }).join('');
  const ch = (g.charters || []).filter(c => !c.taken && c.until > g.t);
  const need = c => c.cargo ? `a freighter on the ground carrying ${c.need} t` : `a passenger plane on the ground with ${c.need}+ seats`;
  const chCards = ch.map(c => { const fits = g.planes.filter(p => !E.charterFit(c, p)), pick = (UI.chPick || {})[c.id];
    return `<div class="sheet" style="margin:0"><div class="note">${c.cargo ? 'Cargo charter' : 'Passenger charter'} · offer closes in ${hm(c.until - g.t)}</div><h3 style="margin:4px 0 6px">${esc(c.title)}</h3>
     <p style="margin:0 0 8px">${code(c.a)} → ${code(c.b)} → ${code(c.a)} · ${num(c.d)} km each way · ${c.cargo ? c.need + ' t of cargo' : c.need + ' passengers'}</p>
     <div class="row" style="margin:0 0 10px;gap:6px"><span class="chip c-ok">Pays ${fm(c.pay)}</span><span class="chip c-air">+${c.xp} XP</span></div>
     ${fits.length ? `<div class="row" style="margin:0;gap:6px"><select data-ch="chpick" data-id="${c.id}" aria-label="Plane for this charter" style="width:auto;max-width:100%">${fits.map(p => { const ac = AC.get(p.ac), hrs = Math.round(c.d / (ac.speed * 1.5) * 2 + 1); return `<option value="${p.id}" ${pick === p.id ? 'selected' : ''}>${esc(p.reg)} · ${esc(ac.name)} · away ${hrs} h${p.route ? ', misses its route' : ''}</option>`; }).join('')}</select><button class="sm pri" data-act="charter" data-id="${c.id}">Fly charter</button></div>`
       : `<p class="note" style="margin:0">Needs ${need(c)} and ${num(c.d)} km range, with enough fuel for the round trip.</p>`}</div>`; }).join('');
  const got = Object.keys(g.ach || {}).length;
  const achCards = E.ACH.map(([id, name, desc, , xp, cash]) => { const at = (g.ach || {})[id];
    return `<div class="ach ${at ? 'on' : ''}"><div class="medal" aria-hidden="true">${at ? '★' : '☆'}</div><div><b>${esc(name)}</b><div class="note">${esc(desc)}</div><div class="note">${[xp ? '+' + xp + ' XP' : '', cash ? fm(cash) : ''].filter(Boolean).join(' · ') || 'Badge'}${at ? ' · unlocked ' + new Date(at).toLocaleDateString([], { day: 'numeric', month: 'short' }) : ''}</div></div></div>`; }).join('');
  return `<div class="row" style="justify-content:space-between;margin-top:18px"><h2 style="margin:0">Daily missions</h2><span class="note">New missions in ${hm(left)}</span></div><div class="grid" style="margin-top:10px">${mis}</div>${xpWaysBox()}
  <h2>Charter flights</h2><p class="note">One-off jobs that pay well. Pick a plane that is on the ground: it flies there and back, then returns to its normal work. New offers arrive every game day.</p>
  ${ch.length ? `<div class="grid">${chCards}</div>` : '<p class="note">No charter offers right now. Check again tomorrow.</p>'}
  <div class="row" style="justify-content:space-between"><h2 style="margin:18px 0 0">Achievements</h2><span class="note">${got} of ${E.ACH.length} unlocked</span></div><div class="achs">${achCards}</div>`;
}

// ---------- Fuel contracts ----------
function hedgeCard() {
  const g = G(), h = E.hedgeActive(), fp = E.fuelPrice(E.slotNow());
  if (h) return `<div class="sheet"><div class="row" style="justify-content:space-between;margin:0"><h3 style="margin:0">Fuel contract</h3><span class="chip c-ok">Active</span></div>
   <p>You pay at most <b>$${num(h.price)}</b> per 1,000 lbs for ${num(h.left)} more lbs (of ${num(h.total)}). It ends in ${hm(h.end - g.t)}.</p>
   <div class="meter" style="width:100%"><i style="width:${(1 - h.left / h.total) * 100}%;background:var(--mag)"></i></div>
   <p class="note" style="margin:8px 0 0">Saved so far: <b>${fm(h.saved)}</b>. When the market is cheaper than your contract, you simply pay the market price. Today's market: $${num(fp)}.</p></div>`;
  const amt = UI.hedgeAmt || 3e6, ti = UI.hedgeTerm ?? 1, q = E.hedgeQuote(amt, ti);
  return `<div class="sheet"><h3 style="margin-top:0">Fuel contract</h3><p class="note">Lock a maximum fuel price for days ahead. While it runs, every fuel purchase costs no more than the contract price, up to the amount you choose. It protects you from price spikes; you pay a fee up front.</p>
   <div class="row"><label>Amount<select data-ch="hedgeamt">${[1e6, 2e6, 3e6, 5e6, 10e6, 20e6].map(v => `<option value="${v}" ${amt === v ? 'selected' : ''}>${num(v)} lbs</option>`).join('')}</select></label>
   <label>Length<select data-ch="hedgeterm">${E.HEDGE.map((H, i) => `<option value="${i}" ${ti === i ? 'selected' : ''}>${H.days} days</option>`).join('')}</select></label></div>
   <p>Maximum price <b>$${num(q.price)}</b> per 1,000 lbs (market now $${num(fp)}) · fee <b>${fm(q.fee)}</b></p>
   <button class="pri" data-act="hedge" ${g.cash < q.fee ? 'disabled' : ''}>Sign contract · ${fm(q.fee)}</button></div>`;
}

// ---------- Bank loans ----------
function loansCard() {
  const g = G(), lim = E.creditLimit(), debt = E.loanDebt(), room = Math.max(0, lim - debt), loans = g.loans || [];
  const opts = [1e6, 2e6, 5e6, 10e6, 20e6, 30e6, 50e6, 100e6, 200e6].filter(v => v <= room); const amt = opts.includes(UI.loanAmt) ? UI.loanAmt : opts[Math.min(3, opts.length - 1)] || 0, ti = UI.loanTerm ?? 1;
  const q = amt ? E.loanQuote(amt, ti) : null;
  return `<div class="sheet"><div class="row" style="justify-content:space-between;margin:0"><h3 style="margin:0">Bank loans</h3><span class="note">Credit limit ${fm(lim)} · owed ${fm(debt)}</span></div>
   ${loans.length ? `<table style="margin:10px 0"><thead><tr><th>Loan</th><th class="n">Daily payment</th><th class="n">Days left</th><th></th></tr></thead><tbody>${loans.map(l => `<tr><td>${fm(l.amount)} <span class="note">· ${Math.round(l.rate * 100)}% interest</span></td><td class="n">${fm(l.daily)}</td><td class="n">${l.left}</td><td><button class="sm" data-act="repay" data-id="${l.id}" ${g.cash < E.repayCost(l) ? 'disabled' : ''}>Repay now ${fm(E.repayCost(l))}</button></td></tr>`).join('')}</tbody></table>` : ''}
   ${q ? `<p class="note" style="margin:10px 0">Borrow now and repay a fixed amount every midnight. Repayments count in your risk check, so plan for them. Paying back early costs 2% of what is left and saves the remaining interest.</p>
   <div class="row"><label>Amount<select data-ch="loanamt">${opts.map(v => `<option value="${v}" ${amt === v ? 'selected' : ''}>${fm(v)}</option>`).join('')}</select></label>
   <label>Repay over<select data-ch="loanterm">${E.LOAN_TERMS.map((T, i) => `<option value="${i}" ${ti === i ? 'selected' : ''}>${T.days} days · ${Math.round(T.rate * 100)}% interest</option>`).join('')}</select></label></div>
   <p>You get <b>${fm(q.amount)}</b> now and pay <b>${fm(q.daily)}</b> a day for ${q.days} days. Interest in total: <b>${fm(q.interest)}</b>.</p>
   <button class="pri" data-act="loan">Borrow ${fm(q.amount)}</button>` : '<p class="note">You have used your whole credit limit. It grows with your company value and level.</p>'}</div>`;
}

// ---------- Alliances ----------
function allianceCard() {
  const g = G();
  return `<h2>Alliances</h2><p class="note">Join one alliance. Partner airlines stop competing for your passengers on shared routes, feed you 8% more passengers to and from their hubs, and your passengers can use their lounges. Your satisfaction also gets +3.</p>
  <div class="grid">${Object.entries(E.ALLIANCES).map(([id, A]) => { const mem = g.rivals.filter(r => A.members.includes(r.iata || r.id)), on = g.alliance === id;
    return `<div class="sheet" style="margin:0;${on ? 'border-color:var(--ok)' : ''}"><div class="row" style="justify-content:space-between;margin:0"><h3 style="margin:0">${esc(A.name)}</h3>${on ? '<span class="chip c-ok">Your alliance</span>' : ''}</div>
     <p class="note" style="margin:6px 0">${mem.length} member airlines in the game: ${mem.slice(0, 8).map(r => esc(r.name)).join(', ')}${mem.length > 8 ? ' and more' : ''}.</p>
     <p style="margin:6px 0">Joins from level ${A.lvl} · fee ${fm(A.fee)}</p>
     ${on ? '<button class="sm" data-act="leaveally">Leave alliance</button>' : `<button class="sm pri" data-act="joinally" data-id="${id}" ${g.level < A.lvl || g.cash < A.fee ? 'disabled' : ''}>${g.alliance ? 'Switch to' : 'Join'} ${esc(A.name)}</button>`}</div>`; }).join('')}</div>
  <p class="note">The real SriLankan Airlines is a Oneworld member, with Qatar Airways, British Airways, Qantas, Cathay Pacific and others.</p>`;
}

// ---------- Route history ----------
function routeHistRow(r, cols) {
  const H = E.routeHist(r, 14), max = Math.max(1, ...H.map(x => Math.abs(x.profit))), tot = H.reduce((a, x) => ({ p: a.p + x.profit, f: a.f + x.flights, x: a.x + x.pax }), { p: 0, f: 0, x: 0 });
  const W = 700, Hh = 150, bw = W / 14, mid = Hh / 2;
  const bars = H.map((x, i) => { const h = Math.abs(x.profit) / max * (mid - 14), y = x.profit >= 0 ? mid - h : mid; return `<g><title>${new Date(x.day * E.DAY).toLocaleDateString([], { day: 'numeric', month: 'short' })}: ${fm(x.profit)} profit, ${x.flights} flights, ${num(x.pax)} passengers</title><rect x="${i * bw + 6}" y="${y}" width="${bw - 12}" height="${Math.max(1, h)}" rx="3" fill="${x.profit >= 0 ? 'var(--ok)' : 'var(--bad)'}"/><text x="${i * bw + bw / 2}" y="${Hh + 14}" text-anchor="middle" font-size="11" fill="currentColor" opacity=".7">${new Date(x.day * E.DAY).getUTCDate()}</text></g>`; }).join('');
  const sa = E.seasonInfo(r.b), sb = E.seasonInfo(r.a), cb = E.connBonus(r.a, r.b);
  return `<tr><td colspan="${cols}"><div class="sheet" style="margin:6px 0"><div class="row" style="justify-content:space-between;margin:0"><b>${rname(r)}: last 14 game days</b><button class="sm" data-act="rhist" data-id="" aria-label="Close">✕</button></div>
   <svg viewBox="0 0 ${W} ${Hh + 20}" style="width:100%;height:auto;margin-top:8px" role="img" aria-label="Daily profit chart"><line x1="0" x2="${W}" y1="${mid}" y2="${mid}" stroke="currentColor" opacity=".25"/>${bars}</svg>
   <div class="row" style="gap:18px"><span>Profit <b style="color:${tot.p >= 0 ? 'var(--ok)' : 'var(--bad)'}">${fm(tot.p)}</b></span><span>Flights <b>${tot.f}</b></span><span>Passengers <b>${num(tot.x)}</b></span></div>
   <p class="note" style="margin:6px 0 0">Profit here = tickets, cargo and onboard sales − fuel (at the price that day), catering, CO₂, fees and delay compensation. Seasons: ${esc(code(r.b))} ${esc(sa.label.toLowerCase())}${sa.why ? ' (' + esc(sa.why) + ')' : ''}${sa.hajj ? ', Hajj season' : ''}; ${esc(code(r.a))} ${esc(sb.label.toLowerCase())}${sb.why ? ' (' + esc(sb.why) + ')' : ''}.${cb.y + cb.j + cb.f ? ` Connecting passengers through your hub add ${num(cb.y)} / ${num(cb.j)} / ${num(cb.f)} a day.` : ''}</p></div></td></tr>`;
}

// ---------- Plane pictures with special liveries ----------
function planePic(p, cls = 'thumb') {
  const L = E.liveryOn(p); if (!L || PHOTOS[p.ac]) return pic(p.ac, cls);
  const ac = AC.get(p.ac); return `<div class="pic ${cls}" title="${esc(L.name)} livery">${PlaneArt.art(p.ac, { name: G().name, tail: L.tail, accent: L.accent, cargo: ac.kind === 'cargo' })}</div>`;
}
// ---------- Plane detail: name, history, livery ----------
function planePanel(p) {
  const g = G(), ac = AC.get(p.ac), H = E.planeHist(p, 14), max = Math.max(1, ...H.map(x => x.inc)), W = 700, Hh = 120, bw = W / 14, L = E.liveryOn(p);
  const bars = H.map((x, i) => { const h = x.inc / max * (Hh - 10); return `<g><title>${new Date(x.day * E.DAY).toLocaleDateString([], { day: 'numeric', month: 'short' })}: ${x.flights} flights, ${fm(x.inc)}</title><rect x="${i * bw + 6}" y="${Hh - h}" width="${bw - 12}" height="${Math.max(1, h)}" rx="3" fill="var(--mag)"/><text x="${i * bw + bw / 2}" y="${Hh + 14}" text-anchor="middle" font-size="11" fill="currentColor" opacity=".7">${new Date(x.day * E.DAY).getUTCDate()}</text></g>`; }).join('');
  const rf = Object.entries(p.rf || {}).sort((a, b) => b[1] - a[1]).slice(0, 5).map(([id, n]) => { const r = E.rt(id); return `${r ? esc(rname(r)) : 'closed route'} (${n})`; }).join(', ');
  const tot = H.reduce((a, x) => ({ f: a.f + x.flights, i: a.i + x.inc }), { f: 0, i: 0 });
  return `<tr><td colspan="10"><div class="sheet" style="margin:6px 0"><div class="row" style="justify-content:space-between;margin:0"><b>${esc(p.reg)} · ${esc(ac.name)}</b><button class="sm" data-act="planeopen" data-id="" aria-label="Close">✕</button></div>
   <div class="appgrid" style="margin-top:10px"><div>${planePic(p, 'card')}</div><div>
    <label>Aircraft name<input id="pname" data-id="${p.id}" value="${esc(p.name || '')}" maxlength="30" placeholder="e.g. City of Kandy"></label>
    <table class="facts" style="margin-top:8px"><tr><th>In your fleet since</th><td>${p.bt ? new Date(p.bt).toLocaleDateString([], { day: 'numeric', month: 'short', year: 'numeric' }) : 'the start'}</td></tr><tr><th>Flights</th><td>${num(p.flights)}</td></tr><tr><th>Money earned</th><td>${fm(p.earned)}</td></tr><tr><th>Last 14 days</th><td>${tot.f} flights · ${fm(tot.i)}</td></tr><tr><th>Most flown</th><td>${rf || '—'}</td></tr><tr><th>Wear · since A-check</th><td>${p.wear.toFixed(1)}% · ${Math.round(p.hrs)} / ${ac.check} h</td></tr></table></div></div>
   <svg viewBox="0 0 ${W} ${Hh + 20}" style="width:100%;height:auto;margin-top:10px" role="img" aria-label="Income per day">${bars}</svg>
   <h3 style="margin:10px 0 4px">Special livery</h3>${L ? `<p><span class="chip c-ok">${esc(L.name)}</span> for ${hm(p.special.end - g.t)} more · ${Math.round((E.liveryBoost(p) - 1) * 100)}% more passengers choose this plane.</p>`
     : `<p class="note" style="margin:0 0 8px">Paint it for ${E.LIVERY_DAYS} days (${fm(E.LIVERY_COST)}). More passengers choose a plane in a festival livery, most of all in the festival's own month.</p><div class="row" style="margin:0;gap:6px">${Object.entries(E.LIVERIES).map(([id, l]) => `<button class="sm" data-act="paint" data-id="${p.id}" data-l="${id}" ${p.st === 'air' || p.st === 'leased' || g.cash < E.LIVERY_COST ? 'disabled' : ''}><span style="display:inline-block;width:10px;height:10px;border-radius:2px;background:${l.tail};box-shadow:4px 0 0 ${l.accent};margin-right:8px"></span>${esc(l.name)}${l.months.includes(new Date(g.t).getUTCMonth()) ? ' · in season' : ''}</button>`).join('')}</div>`}
  </div></td></tr>`;
}

// ---------- Map: night shadow ----------
function nightPath() {
  const s = E.sunPoint(), dec = s.lat * Math.PI / 180, pts = [];
  if (Math.abs(s.lat) < 0.5) s.lat = s.lat < 0 ? -0.5 : 0.5;
  for (let lon = -180; lon <= 180; lon += 3) { const h = (lon - s.lon) * Math.PI / 180, lat = Math.atan(-Math.cos(h) / Math.tan(dec)) * 180 / Math.PI; pts.push(P(Math.max(-85, Math.min(85, lat)), lon)); }
  const pole = s.lat > 0 ? -85 : 85; pts.push(P(pole, 180), P(pole, -180));
  return 'M' + pts.map(([x, y]) => x.toFixed(1) + ' ' + y.toFixed(1)).join('L') + 'Z';
}

// ---------- Marketing ----------
function marketingCard() {
  const g = G(), act = E.campsActive(), type = UI.campType || 'route', tgts = type === 'route' ? g.routes.map(r => [r.id, rname(r)]) : type === 'hub' ? g.hubs.map(h => [h, code(h) + ' hub']) : [];
  const target = tgts.some(t => t[0] === UI.campTarget) ? UI.campTarget : (tgts[0] || [''])[0], cost = E.campaignCost(type, target), C = E.CAMPAIGNS[type];
  return `<h2>Marketing</h2><div class="sheet">${act.length ? `<p style="margin-top:0"><b>Running now:</b> ${act.map(c => `<span class="chip c-ok">${esc(c.label)} · ${hm(c.end - g.t)} left</span>`).join(' ')}</p>` : '<p class="note" style="margin-top:0">No campaigns running. Up to 3 can run at once.</p>'}
   <div class="row"><label>Campaign<select data-ch="camptype">${Object.entries(E.CAMPAIGNS).map(([k, c]) => `<option value="${k}" ${type === k ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}</select></label>
   ${tgts.length ? `<label>${type === 'route' ? 'Route' : 'Hub'}<select data-ch="camptarget">${tgts.map(([v, l]) => `<option value="${v}" ${v === target ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select></label>` : ''}</div>
   <p>${esc(C.desc)} · cost <b>${fm(cost)}</b></p><button class="pri" data-act="campaign" data-type="${type}" data-target="${target || ''}" ${g.cash < cost || act.length >= 3 || (type === 'route' && !g.routes.length) ? 'disabled' : ''}>Start campaign · ${fm(cost)}</button>
   <p class="note" style="margin:8px 0 0">Campaigns raise today's remaining seats straight away and every daily refill while they run. Best on routes where your planes still have empty seats.</p></div>`;
}

// ---------- Flight Desk Agent (level 5) ----------
let SCAN = { t: 0, list: [] };
const scanNow = () => { if (Date.now() - SCAN.t > 3000) SCAN = { t: Date.now(), list: E.agentUnlocked() ? E.agentScan() : [] }; return SCAN.list; };
function agentView() {
  const g = G();
  if (!E.agentUnlocked()) return `<div class="sheet locked" style="margin-top:18px"><div class="big">Flight Desk Agent · level ${E.AGENT_LEVEL}</div><p style="max-width:620px;margin:10px auto">Your own assistant that watches the whole airline: cash and wages, fuel, worn planes, A-checks, idle planes, satisfaction, crew and charters. It warns you early, offers one-tap fixes, and can do safe housekeeping by itself within a daily budget. Everything it does goes into your weekly report.</p><p class="note">It is separate from the Ops Center autopilot (level ${E.OPS_LEVEL}), which flies planes for you. You are level ${g.level}.</p></div>`;
  const A = E.agentState(), list = scanNow(), sevC = { high: 'c-bad', med: 'c-warn', low: 'c-air' }, sevL = { high: 'Urgent', med: 'Soon', low: 'Idea' };
  const day = A.log.filter(x => x.t >= Math.floor(g.t / E.DAY) * E.DAY);
  return `<div class="sheet" style="margin-top:18px"><div class="row" style="justify-content:space-between;margin:0"><h2 style="margin:0">Flight Desk Agent</h2><label style="display:flex;gap:8px;align-items:center;color:var(--ink)"><input type="checkbox" data-ch="agenton" ${A.on ? 'checked' : ''}>Automatic actions on</label></div>
   <p class="note" style="margin:6px 0 0">Checks your airline all the time. Today: ${day.length} action${day.length === 1 ? '' : 's'}, ${fm(A.spent)} spent of a ${fm(A.budget)} daily budget. It never spends when your cash is below the safety reserve, and it leaves planes on Ops Center autopilot alone.</p></div>
  <h2>Alerts and fixes</h2>${list.length ? `<div class="alerts">${list.map((a, i) => `<div class="sheet alert ${a.sev}" style="margin:0"><div class="row" style="justify-content:space-between;margin:0;gap:8px"><b>${esc(a.title)}</b><span class="chip ${sevC[a.sev]}">${sevL[a.sev]}</span></div><p style="margin:6px 0 ${a.fix ? '10px' : '0'}">${esc(a.why)}</p>${a.fix ? `<button class="sm pri" data-act="agentfix" data-code="${esc(a.fix.code)}">${esc(a.fix.label)}</button>` : ''}</div>`).join('')}</div>` : '<div class="sheet"><p style="margin:0">✓ All clear. Nothing needs your attention right now.</p></div>'}
  <h2>What it may do by itself</h2><div class="sheet"><div class="grid">${Object.entries(E.AGENT_AUTO).map(([k, l]) => `<label style="display:flex;gap:10px;align-items:center;color:var(--ink);min-height:40px"><input type="checkbox" data-ch="agentauto" data-k="${k}" ${A.auto[k] ? 'checked' : ''}>${esc(l)}</label>`).join('')}</div>
   <div class="row"><label>Daily budget<select data-ch="agentbudget">${[1e6, 2e6, 3e6, 5e6, 10e6, 20e6, 50e6].map(v => `<option value="${v}" ${A.budget === v ? 'selected' : ''}>${fm(v)}</option>`).join('')}</select></label></div>
   <p class="note" style="margin:0">It buys fuel and CO₂ at or under your Ops Center target prices (fuel $${g.ops.fuelAt}, CO₂ $${g.ops.co2At}) unless you are about to run out. With Extra cabin crew on, it moves every passenger plane to Extra when it is on the ground: more wages, but +4 satisfaction, fares +3% and onboard sales +15% (not in Realism mode, where you hire crew yourself). Every game day it also checks what really sold on each route: classes that run under 70% full get fewer seats at the next re-tune, classes that sell out get more. With prices by demand on, it sets each class to 110% only when seats would still sell out, and back to 100% when they would not. A few days before a new month it warns you which routes go into peak or low season. Big decisions such as buying aircraft, opening routes or taking loans are only suggested, never done automatically.</p></div>
  <h2>Activity</h2>${A.log.length ? `<div class="scroll"><table><thead><tr><th>When</th><th>What it did</th><th class="n">Cost</th><th class="n">Saved</th></tr></thead><tbody>${A.log.slice(0, 30).map(x => `<tr><td class="note">${new Date(x.t).toLocaleString([], { weekday: 'short', hour: '2-digit', minute: '2-digit' })}</td><td>${x.kind === 'auto' ? '<span class="chip c-air">auto</span> ' : ''}${esc(x.text)}</td><td class="n">${x.cost ? fm(x.cost) : '—'}</td><td class="n">${x.saved ? fm(x.saved) : '—'}</td></tr>`).join('')}</tbody></table></div>` : '<p class="note">Nothing yet.</p>'}
  <p class="note">A summary of everything it did goes into your <a href="#reports">weekly report</a>.</p>`;
}

// ---------- Reports: statistics and weekly reports ----------
function lineChart(title, pts, opt = {}) {
  const W = 640, H = 150, pad = 28; if (pts.length < 2) return `<div class="sheet" style="margin:0"><h3 style="margin:0 0 6px">${title}</h3><p class="note">Builds up from day to day.</p></div>`;
  const ys = pts.map(p => p[1]), lo = opt.min ?? Math.min(...ys), hi = Math.max(lo + 1, Math.max(...ys)), X = i => pad + i * (W - pad * 2) / (pts.length - 1), Y = v => opt.invert ? 10 + (v - lo) / (hi - lo) * (H - 30) : H - 20 - (v - lo) / (hi - lo) * (H - 30);
  const d = pts.map((p, i) => `${i ? 'L' : 'M'}${X(i).toFixed(1)} ${Y(p[1]).toFixed(1)}`).join(''), last = pts[pts.length - 1][1];
  return `<div class="sheet" style="margin:0"><div class="row" style="justify-content:space-between;margin:0"><h3 style="margin:0">${title}</h3><b>${opt.fmt ? opt.fmt(last) : num(last)}</b></div>
   <svg viewBox="0 0 ${W} ${H}" style="width:100%;height:auto" role="img" aria-label="${title} chart"><path d="${d} L${X(pts.length - 1)} ${H - 20} L${pad} ${H - 20}Z" fill="var(--mag)" opacity=".08"/><path d="${d}" fill="none" stroke="var(--mag)" stroke-width="2.5" stroke-linejoin="round"/>
   <text x="${pad}" y="${H - 4}" font-size="11" fill="currentColor" opacity=".6">${new Date(pts[0][0] * E.DAY).toLocaleDateString([], { day: 'numeric', month: 'short' })}</text><text x="${W - pad}" y="${H - 4}" font-size="11" text-anchor="end" fill="currentColor" opacity=".6">${new Date(pts[pts.length - 1][0] * E.DAY).toLocaleDateString([], { day: 'numeric', month: 'short' })}</text></svg></div>`;
}
function reportHtml(r, open) {
  const dd = d => new Date(d * E.DAY).toLocaleDateString([], { day: 'numeric', month: 'short' }), chg = (a, b, f = num, good = 1) => { const d = b - a; return a == null || b == null ? f(b ?? 0) : `${f(b)} <span style="color:${d * good >= 0 ? 'var(--ok)' : 'var(--bad)'}">(${d >= 0 ? '+' : '−'}${f(Math.abs(d))})</span>`; };
  const pct = r.prev ? Math.round((r.profit - r.prev) / Math.abs(r.prev) * 100) : null, w = r.wk || {};
  const hl = [[w.events, 'events'], [w.missions, 'missions completed'], [w.charters, `charters flown${w.charterPay ? ' (' + fm(w.charterPay) + ')' : ''}`], [w.campaigns, 'marketing campaigns'], [w.liveries, 'special liveries'], [w.delays, 'delays'], [w.holds, 'weather holds'], [w.comp ? 1 : 0, `delay compensation ${fm(w.comp || 0)}`]].filter(x => x[0]).map(x => x[1].startsWith('delay compensation') ? x[1] : `${x[0]} ${x[1]}`);
  return `<details class="report sheet" ${open ? 'open' : ''}><summary><b>Week of ${dd(r.from)} – ${dd(r.day - 1)}</b> · profit <b style="color:${r.profit >= 0 ? 'var(--ok)' : 'var(--bad)'}">${fm(r.profit)}</b>${pct !== null ? ` <span class="note">(${pct >= 0 ? '+' : ''}${pct}% vs the week before)</span>` : ''}</summary>
   <div class="grid" style="margin-top:12px">
    <div><div class="note">Income · costs</div><b>${fm(r.inc)}</b> · ${fm(r.cost)}</div><div><div class="note">Flights · passengers</div><b>${num(r.flights)}</b> · ${num(r.pax)}</div>
    <div><div class="note">Fleet · routes</div>${chg(r.fleet[0], r.fleet[1])} · ${chg(r.routes[0], r.routes[1])}</div><div><div class="note">Company value</div>${chg(r.value[0], r.value[1], fm)}</div>
    <div><div class="note">Leaderboard rank</div>${r.rank[1] ? '#' + chg(r.rank[0], r.rank[1], num, -1) : '—'}</div><div><div class="note">Satisfaction · on time</div>${chg(Math.round(r.sat[0]), Math.round(r.sat[1]), v => v + '%')} · ${r.ot != null ? Math.round(r.ot * 100) + '%' : '—'}</div></div>
   <div class="grid" style="margin-top:12px"><div><h3 style="margin:0 0 6px">Best routes</h3>${r.best.length ? r.best.map(x => `<div class="row" style="justify-content:space-between;margin:2px 0"><span>${esc(x.name)}</span><span style="color:var(--ok)">${fm(x.profit)}</span></div>`).join('') : '<p class="note">No flights.</p>'}</div>
    <div><h3 style="margin:0 0 6px">Weakest routes</h3>${r.worst.length ? r.worst.map(x => `<div class="row" style="justify-content:space-between;margin:2px 0"><span>${esc(x.name)}</span><span style="color:${x.profit >= 0 ? 'var(--ink)' : 'var(--bad)'}">${fm(x.profit)}</span></div>`).join('') : '<p class="note">None to worry about.</p>'}</div></div>
   ${r.ach.length ? `<h3 style="margin:12px 0 6px">Achievements unlocked</h3><p style="margin:0">${r.ach.map(a => `<span class="chip c-ok">★ ${esc(a)}</span>`).join(' ')}</p>` : ''}
   ${hl.length ? `<h3 style="margin:12px 0 6px">The week</h3><p style="margin:0">${hl.join(' · ')}.</p>` : ''}
   <h3 style="margin:12px 0 6px">Flight Desk Agent</h3>${r.agent.on ? `<p style="margin:0">${r.agent.n} actions (${r.agent.auto} automatic), ${fm(r.agent.spent)} spent${r.agent.saved ? `, about ${fm(r.agent.saved)} saved by buying fuel below the average price` : ''}.</p>${r.agent.top.length ? `<ul style="margin:6px 0 0;padding-left:20px">${r.agent.top.map(t => `<li>${esc(t)}</li>`).join('')}</ul>` : ''}` : `<p class="note" style="margin:0">Unlocks at level ${E.AGENT_LEVEL}.</p>`}
   ${r.tips.length ? `<h3 style="margin:12px 0 6px">What to fix next</h3><ul style="margin:0;padding-left:20px">${r.tips.map(t => `<li>${esc(t)}</li>`).join('')}</ul>` : '<p class="note">No problems found. Keep growing!</p>'}</details>`;
}
function reportsView() {
  const g = G(), sh = g.sh || [], reps = g.reports || []; if (g.repNew) { g.repNew = false; }
  const daily = sh.slice(1).map((x, i) => [x.d, Math.max(0, x.pax - sh[i].pax)]);
  return `<div class="row" style="justify-content:space-between;margin-top:18px"><h2 style="margin:0">Weekly reports</h2><span class="note">Next report in ${Math.max(0, (g.repNext || 0) - Math.floor(g.t / E.DAY))} game day${(g.repNext || 0) - Math.floor(g.t / E.DAY) === 1 ? '' : 's'}</span></div>
  ${reps.length ? reps.map((r, i) => reportHtml(r, i === 0)).join('') : '<div class="sheet"><p style="margin:0">Your first weekly report arrives after 7 game days. Use 10× or 60× speed to get there faster.</p></div>'}
  <h2>Statistics</h2><div class="grid">
   ${lineChart('Fleet size', sh.map(x => [x.d, x.fleet]), { min: 0 })}${lineChart('Passengers per day', daily, { min: 0 })}
   ${lineChart('Company value', sh.map(x => [x.d, x.value]), { fmt: fm })}${lineChart('Leaderboard rank', sh.filter(x => x.rank).map(x => [x.d, x.rank]), { invert: true, fmt: v => '#' + v })}
   ${lineChart('Passenger satisfaction', sh.map(x => [x.d, Math.round(x.sat)]), { min: 0, fmt: v => v + '%' })}${lineChart('Routes', sh.map(x => [x.d, x.routes || 0]), { min: 0 })}</div>
  <p class="note">One point per game day, up to 180 days. Rank goes up the chart as you climb.</p>`;
}

// ---------- Finance ----------
const IN = { tickets: 'Ticket sales', cargo: 'Cargo', onboard: 'Onboard sales', leasing: 'Aircraft leased out', charter: 'Charter flights', bond: 'Training bonds repaid', bonus: 'Bonuses and rewards' };
const OUT = { fuel: 'Fuel bought', co2: 'CO₂ bought', crew: 'Crew wages', catering: 'Catering', maintenance: 'Repairs', checks: 'A-checks', lounges: 'Lounge running costs', opsfee: 'Ops Center fee', routes: 'New route fees', leasing: 'Fees for ending leases early', landing: 'Landing fees at stops', recruitment: 'Recruitment', interest: 'Loan interest', hedge: 'Fuel contract fees', delays: 'Delay compensation' };
const INV = { planes: 'Aircraft (bought − sold)', hubs: 'New hubs', lounges: 'Lounges built', tanks: 'Tank expansions', training: 'Crew training', loans: 'Loans (repaid − borrowed)', alliance: 'Alliance membership' };
const sum = o => Object.values(o || {}).reduce((a, b) => a + b, 0);
function addUp(days) { const t = { in: {}, out: {}, inv: {} }; for (const { e } of days) for (const k of ['in', 'out', 'inv']) for (const [c, v] of Object.entries(e[k])) t[k][c] = (t[k][c] || 0) + v; return t; }
function financeView() {
  const g = G(), d14 = E.finDays(14), today = d14[13].e, yest = d14[12].e, w = addUp(d14.slice(7)), m = addUp(d14);
  const prof = e => sum(e.in) - sum(e.out), maxAbs = Math.max(1, ...d14.map(x => Math.abs(prof(x.e))));
  const bars = d14.map(({ d, e }) => { const p = prof(e), hgt = Math.abs(p) / maxAbs * 100; return `<div style="flex:1;display:flex;flex-direction:column;justify-content:flex-end;align-items:center;gap:4px;min-width:0" title="${fm(p)}"><span class="note" style="font-size:11px;white-space:nowrap">${Math.abs(p) >= 1e6 ? fm(p).replace('.00', '') : ''}</span><i style="display:block;width:70%;height:${Math.max(2, hgt)}%;background:${p >= 0 ? 'var(--ok)' : 'var(--bad)'};border-radius:4px 4px 0 0"></i><span class="note" style="font-size:11px">${new Date(d * E.DAY).toLocaleDateString([], { day: 'numeric', month: 'short' })}</span></div>`; }).join('');
  const row = (label, a, b, c, cls = '') => `<tr class="${cls}"><td>${label}</td><td class="n">${fm(a)}</td><td class="n">${fm(b)}</td><td class="n">${fm(c)}</td></tr>`;
  const lines = (M, key) => Object.entries(M).map(([k, l]) => [k, l, today[key][k] || 0, yest[key][k] || 0, w[key][k] || 0]).filter(r => r[2] || r[3] || r[4]).map(r => row(r[1], r[2], r[3], r[4])).join('');
  const spend = Object.entries(OUT).map(([k, l]) => [l, w.out[k] || 0]).filter(x => x[1] > 0).sort((a, b) => b[1] - a[1]), spTot = Math.max(1, sum(w.out));
  const routes = g.routes.filter(r => r.flights).map(r => ({ r, avg: r.rev / r.flights })).sort((a, b) => b.r.rev - a.r.rev);
  const value = E.playerValue(), op7 = prof(w);
  return `<div style="margin-top:18px">${riskCard()}</div>${loansCard()}<div class="grid">
   <div class="sheet" style="margin:0"><div class="note">Profit today (so far)</div><div class="big" style="color:${prof(today) >= 0 ? 'var(--ok)' : 'var(--bad)'}">${fm(prof(today))}</div><div class="note">Yesterday ${fm(prof(yest))}</div></div>
   <div class="sheet" style="margin:0"><div class="note">Profit last 7 days</div><div class="big" style="color:${op7 >= 0 ? 'var(--ok)' : 'var(--bad)'}">${fm(op7)}</div><div class="note">Average ${fm(op7 / 7)} a day</div></div>
   <div class="sheet" style="margin:0"><div class="note">Company value</div><div class="big">${fm(value)}</div><div class="note">Cash ${fm(g.cash)} + aircraft ${fm(value - g.cash)}</div></div></div>
  <div class="sheet"><h3>Daily profit, last 14 game days</h3><div style="display:flex;gap:4px;height:180px;align-items:stretch">${bars}</div><p class="note" style="margin:8px 0 0">Green days made money, red days lost money. Profit = income − running costs. Buying planes, hubs, lounges and training is shown separately as investment.</p></div>
  <h2>Profit and loss</h2><div class="scroll"><table><thead><tr><th></th><th class="n">Today</th><th class="n">Yesterday</th><th class="n">Last 7 days</th></tr></thead><tbody>
   <tr><td colspan="4"><b>Income</b></td></tr>${lines(IN, 'in') || row('No income yet', 0, 0, 0)}${row('<b>Total income</b>', sum(today.in), sum(yest.in), sum(w.in))}
   <tr><td colspan="4"><b>Running costs</b></td></tr>${lines(OUT, 'out') || row('No costs yet', 0, 0, 0)}${row('<b>Total costs</b>', sum(today.out), sum(yest.out), sum(w.out))}
   <tr style="background:color-mix(in srgb,var(--mag) 8%,transparent)"><td><b>Profit</b></td><td class="n"><b>${fm(prof(today))}</b></td><td class="n"><b>${fm(prof(yest))}</b></td><td class="n"><b>${fm(op7)}</b></td></tr>
   <tr><td colspan="4"><b>Investments</b></td></tr>${lines(INV, 'inv') || row('None', 0, 0, 0)}
  </tbody></table></div>
  <div class="grid" style="margin-top:16px"><div class="sheet" style="margin:0"><h3>Where the money goes (7 days)</h3>${spend.length ? spend.map(([l, v]) => `<div style="margin:8px 0"><div class="row" style="margin:0;justify-content:space-between"><span>${l}</span><b>${fm(v)}</b></div><div class="meter" style="width:100%;height:10px"><i style="width:${v / spTot * 100}%;background:var(--brown)"></i></div></div>`).join('') : '<p class="note">No costs yet.</p>'}
   <p class="note">Tip: fuel and CO₂ are usually the biggest costs. Buy them when the price is green in Fuel & CO₂.</p></div>
  <div class="sheet" style="margin:0"><h3>Routes by income</h3>${routes.length ? `<table class="stack"><thead><tr><th>Route</th><th class="n">Flights</th><th class="n">Income</th><th class="n">Per flight</th></tr></thead><tbody>${routes.slice(0, 12).map(x => `<tr><td><b>${rname(x.r)}</b></td><td class="n">${num(x.r.flights)}</td><td class="n">${fm(x.r.rev)}</td><td class="n">${fm(x.avg)}</td></tr>`).join('')}</tbody></table><p class="note">Since the route opened, including onboard sales. Routes near the bottom earn least per flight; move their planes to better routes.</p>` : '<p class="note">Fly some routes first.</p>'}</div></div>`;
}

// ---------- Staff & services ----------
// ---------- Aircraft maker filter (shared by Advisor, Routes and Shop) ----------
function makerSel() { const g = G(), f = g.makerPref || 'all', fl = (g.ratings || []).join(' + ') || 'none yet';
  return `<label style="width:230px">Aircraft maker<select data-ch="makerpref"><option value="all" ${f === 'all' ? 'selected' : ''}>Airbus and Boeing</option><option value="Airbus" ${f === 'Airbus' ? 'selected' : ''}>Airbus only</option><option value="Boeing" ${f === 'Boeing' ? 'selected' : ''}>Boeing only</option><option value="fleet" ${f === 'fleet' ? 'selected' : ''}>My pilots' types (${esc(fl)})</option></select></label>`; }
// ---------- Financial risk ----------
const RISK = { ok: ['c-ok', 'Safe'], warn: ['c-warn', 'Tight'], danger: ['c-bad', 'Risky'], cant: ['c-mute', "Can't afford"] };
const riskChip = (cost, extra = 0, note = '') => { const r = E.spendRisk(cost, extra), [c, l] = RISK[r.level]; return `<span class="chip ${c}" title="Leaves ${fm(r.left)}; your safety reserve is ${fm(r.need)}">${l}</span>${note ? ` <span class="note">${note}</span>` : ''}`; };
const planeCost = acId => { const ac = AC.get(acId), g = G(); return ac.price + (g.ratings.length && !g.ratings.includes(ac.maker) ? E.ratingPrice() : 0); };
// A purchase that would leave too little for wages and fuel needs a second tap
const riskKey = b => [b.dataset.act, b.dataset.ac, b.dataset.a, b.dataset.b, b.dataset.ap, b.dataset.k, b.dataset.route].join('|');
function riskText(r) { return r.level === 'danger' ? `⚠ Leaves ${fm(r.left)}, not enough for tonight's wages (${fm(r.fixed)}). Tap again to buy anyway` : `⚠ Leaves ${fm(r.left)}, below your ${fm(r.need)} safety reserve. Tap again to buy`; }
function riskGate(b, cost, extra = 0) {
  const r = E.spendRisk(cost, extra), k = riskKey(b); if (r.level === 'ok' || r.level === 'cant') return true;
  if (UI.riskSure && UI.riskSure.k === k && Date.now() < UI.riskSure.until) { UI.riskSure = null; return true; }
  UI.riskSure = { k, until: Date.now() + 8000, text: riskText(r) }; b.classList.add('risky'); b.textContent = UI.riskSure.text; return false;
}
function riskCard() {
  const g = G(), R = E.risk(), [c, l] = RISK[R.level];
  const line = (k, v, n = '') => v ? `<tr><td>${k}${n ? `<div class="note">${n}</div>` : ''}</td><td class="n">${fm(v)}</td></tr>` : '';
  return `<div class="sheet risk ${R.level}"><div class="row" style="justify-content:space-between;margin:0"><h3 style="margin:0">Financial risk check</h3><span class="chip ${c}">${R.level === 'ok' ? 'Healthy' : R.level === 'warn' ? 'Below reserve' : 'Can’t pay next wages'}</span></div>
   <div class="grid" style="margin-top:10px">
    <div><div class="note">Safe to spend now</div><div class="big" style="color:${R.safe > 0 ? 'var(--ok)' : 'var(--bad)'}">${fm(Math.max(0, R.safe))}</div><div class="note">Cash ${fm(g.cash)} − reserve ${fm(R.reserve)}</div></div>
    <div><div class="note">Next payday</div><div class="big">${fm(R.fixed)}</div><div class="note">Wages and lounges at midnight, in ${hm(R.nextPay)}</div></div>
    <div><div class="note">Cash lasts without income</div><div class="big">${R.runway === Infinity ? '—' : R.runway >= 30 ? '30+ days' : R.runway.toFixed(1) + ' days'}</div><div class="note">Spending about ${fm(R.burn)} a day</div></div>
    <div><div class="note">Average income</div><div class="big">${fm(R.incomeDay)}</div><div class="note">a day, last 7 days</div></div></div>
   <details style="margin-top:10px"><summary>What the safety reserve covers</summary><table style="margin-top:6px"><tbody>${line('Two days of wages and lounges', R.fixed * 2)}${line('Fuel to buy for the next 1.5 days', R.fuelBuy, `${num(R.fuelDay)} lbs a day at today's $${R.fp}`)}${line('CO₂ to buy for the next 1.5 days', R.co2Buy)}${line('A-checks due within 2 days', R.checks)}${line('Repairs for worn or broken planes', R.repairs)}${line('Usual daily maintenance', R.maintDay)}<tr><td><b>Safety reserve</b></td><td class="n"><b>${fm(R.reserve)}</b></td></tr></tbody></table></details>
   <p class="note" style="margin:8px 0 0">Every big purchase in the Shop, Advisor, Routes and Staff tabs is marked <span class="chip c-ok">Safe</span>, <span class="chip c-warn">Tight</span> or <span class="chip c-bad">Risky</span>. A Tight or Risky purchase asks you to tap twice.</p></div>`;
}

// ---------- People (Realism mode) ----------
const stars = v => `<span class="stars" aria-label="${v} of 5">${'★'.repeat(Math.round(v))}${'☆'.repeat(5 - Math.round(v))}</span> <span class="note">${v.toFixed(1)}</span>`;
const roleName = x => x.role === 'pilot' ? `${x.maker} pilot` : E.ROLE[x.role];
const CREWCAT = { fcab: 'Cabin crew (women)', mcab: 'Cabin crew (men)', pilot: 'Pilots', eng: 'Engineers' };
const crewCat = x => x.role === 'cabin' ? (x.female ? 'fcab' : 'mcab') : x.role;
const cropCss = c => { c = c || { z: 1, x: 50, y: 15 }; return `object-position:${c.x}% ${c.y}%;transform:scale(${c.z});transform-origin:${c.x}% ${c.y}%`; };
const crewPool = cat => Object.keys(PHOTOS).filter(k => k.startsWith('crew:' + cat + ':')).sort();
const face = (x, cls = '') => { const pool = crewPool(crewCat(x));
  if (pool.length) { const k = pool[Math.floor(E.hash(x.id + x.name) * pool.length)]; return `<div class="face ${cls} photo"><img src="${PHOTOS[k].url}" style="${cropCss(PHOTOS[k].crop)}" alt="Photo used for ${esc(x.name)}"></div>`; }
  return `<div class="face ${cls}">${Staff.portrait(x, G().livery, G().uniform || 'saree')}</div>`; };
const UNI_SAMPLE = { id: 'uni', name: 'Sample', female: true, role: 'cabin', age: 28, look: { skin: '#cc9066', hair: '#141110', style: 'bun', glasses: false, beard: false, cover: false, cap: false, bg: 0 } };
const payVs = (ask, role) => { const m = E.marketPay(role), d = Math.round((ask / m - 1) * 100); return `${fm(ask)} a day <span class="note">· market ${fm(m)} · ${d === 0 ? 'at market' : d > 0 ? `<span style="color:var(--warn)">${d}% above</span>` : `<span style="color:var(--ok)">${-d}% below</span>`}</span>`; };
const byRole = (list, f) => f === 'all' ? list : list.filter(x => x.r === f);
function roleFilter(key, list) {
  const n = r => r === 'all' ? list.length : list.filter(x => x.r === r).length;
  return `<div class="row" style="gap:6px;margin:10px 0">${[['all', 'All'], ['pilot', 'Pilots'], ['cabin', 'Cabin crew'], ['eng', 'Engineers']].map(([k, l]) => `<button class="sm ${UI[key] === k ? 'pri' : ''}" data-act="pf" data-key="${key}" data-k="${k}">${l} (${n(k)})</button>`).join('')}</div>`;
}
function coverLetter(x, g) {
  const job = x.role === 'pilot' ? `${x.maker} pilot` : x.role === 'cabin' ? 'cabin crew member' : 'aircraft maintenance engineer';
  const xp = x.exp ? `I have ${x.exp} year${x.exp > 1 ? 's' : ''} of experience, most recently at ${x.prev}${x.hours ? `, with ${num(x.hours)} flight hours` : ''}.` : `I have just finished my training and I am ready to start my career.`;
  return `Dear ${esc(g.name)} hiring team,

I would like to apply for the position of ${job}. ${xp} ${x.why} I speak ${x.langs.join(', ')}.

This job is worth ${fm(x.ask)} a day to me. I believe that is fair for the value I would bring to your crew.${x.again ? `

I applied before and I am still very interested. Please consider me again.` : ''}

Yours sincerely,
${x.name}`;
}
function appsView(g) {
  const list = byRole(g.apps || [], UI.appRole);
  if (!(g.apps || []).length) return '<div class="sheet"><p>No applications right now. New ones arrive about twice a game day, and more come in when you are short of crew.</p></div>';
  let i = list.findIndex(a => a.id === UI.appId); if (i < 0) i = Math.min(UI.appIdx || 0, list.length - 1); UI.appIdx = Math.max(0, i);
  const a = list[UI.appIdx]; if (!a) return roleFilter('appRole', g.apps) + '<p class="note">No applications in this group.</p>';
  UI.appId = a.id; const x = E.profile(a);
  const facts = [['Role', roleName(x)], ['Nationality', esc(x.nat)], ['Age', x.age], ['Experience', x.exp ? `${x.exp} years${x.prev ? ` · last at ${esc(x.prev)}` : ''}` : 'New graduate'], ...(x.hours ? [['Flight hours', num(x.hours)]] : []), ['Languages', x.langs.join(', ')], [x.role === 'cabin' ? 'Safety skill' : 'Skill', stars(x.skill)], ['Service', stars(x.service)], ['Expected salary', payVs(x.ask, x.role)]];
  const strip = list.map((q, k) => `<button class="mini ${k === UI.appIdx ? 'on' : ''}" data-act="appgo" data-i="${k}" aria-label="${esc(E.profile(q).name)}">${face(E.profile(q), 'xs')}</button>`).join('');
  return `${roleFilter('appRole', g.apps)}
  <div class="sheet app"><div class="appgrid">${face(x, 'lg')}<div>
   <div class="row" style="justify-content:space-between;margin:0"><h3 style="margin:0;font-size:22px">${esc(x.name)}</h3><span class="note">${UI.appIdx + 1} of ${list.length}</span></div>
   <div class="row" style="gap:6px;margin:6px 0 10px"><span class="chip c-air">${roleName(x)}</span>${a.again ? `<span class="chip c-warn">Applied before${a.again > 1 ? ` · ${a.again + 1}th try` : ''}</span>` : ''}<span class="chip c-mute">Closes in ${hm(a.end - g.t)}</span></div>
   <table class="facts">${facts.map(([k, v]) => `<tr><th>${k}</th><td>${v}</td></tr>`).join('')}</table></div></div>
   <h3 style="margin-top:14px">Cover letter</h3><div class="letter">${esc(coverLetter(x, g))}</div>
   <div class="row" style="justify-content:space-between;margin-top:14px"><div class="row" style="margin:0;gap:6px"><button data-act="appgo" data-i="${UI.appIdx - 1}" ${UI.appIdx ? '' : 'disabled'}>‹ Previous</button><button data-act="appgo" data-i="${UI.appIdx + 1}" ${UI.appIdx < list.length - 1 ? '' : 'disabled'}>Next ›</button></div>
   <div class="row" style="margin:0;gap:6px"><button class="bad" data-act="apprej" data-id="${a.id}">Reject</button><button class="pri" data-act="appok" data-id="${a.id}" ${g.cash < E.JOIN_FEE[a.r] ? 'disabled' : ''}>Accept · onboarding ${fm(E.JOIN_FEE[a.r])}</button></div></div></div>
  <div class="strip">${strip}</div>
  <p class="note">Applications stay open for ${E.APP_DAYS} days. People you reject may apply again a few days later, often asking a little less. Hiring here is far cheaper than the recruitment agency (${fm(E.HIRE_FEE.pilot)} per pilot).</p>`;
}
function lettersView(g) {
  const L = (g.letters || []).map(l => ({ l, p: g.people.find(x => x.id === l.id) })).filter(o => o.p);
  if (!L.length) return '<div class="sheet"><p>No resignation letters. Staff paid below the market rate are more likely to resign.</p></div>';
  return L.map(({ l, p }) => { const x = E.profile(p), d = Math.round(p.debt || 0), r10 = Math.round(p.sal * 0.1 / 50) * 50, r20 = Math.round(p.sal * 0.2 / 50) * 50;
    return `<div class="sheet app"><div class="appgrid">${face(x, 'md')}<div><h3 style="margin:0;font-size:20px">${esc(x.name)}</h3>
     <div class="row" style="gap:6px;margin:6px 0 10px"><span class="chip c-air">${roleName(x)}</span><span class="chip c-bad">Resigning: ${esc({ salary: 'pay', family: 'family', abroad: 'moving abroad', study: 'studies', career: 'career change', rest: 'health and rest' }[l.kind] || l.kind)}</span><span class="chip c-mute">Leaves in ${hm(l.due - g.t)}</span></div>
     <table class="facts"><tr><th>With you since</th><td>${Math.max(0, Math.floor((g.t - (p.j || 0)) / E.DAY))} days</td></tr><tr><th>Salary</th><td>${payVs(p.sal, p.r)}</td></tr><tr><th>Training bond</th><td>${d ? `<b style="color:var(--ok)">Repays ${fm(d)}</b> <span class="note">· their share of ${(p.tr || []).length} training${(p.tr || []).length > 1 ? 's' : ''} the airline paid for</span>` : '<span class="note">Nothing to repay: no airline-paid training yet</span>'}</td></tr></table></div></div>
     <div class="letter">${esc(l.body)}</div>
     <div class="row" style="justify-content:flex-end;margin-top:12px;gap:6px">${l.offered ? `<span class="note">Declined your +${l.offered}% offer.</span>` : `<button data-act="raise" data-id="${p.id}" data-n="10">Offer +10% (${fm(r10)} a day)</button><button data-act="raise" data-id="${p.id}" data-n="20">Offer +20% (${fm(r20)} a day)</button>`}<button class="pri" data-act="resign" data-id="${p.id}">Accept resignation${d ? ` · receive ${fm(d)}` : ''}</button></div></div>`; }).join('') +
   `<p class="note">If you do nothing, the resignation takes effect when the notice period ends and the training bond is repaid automatically. A raise works best when the reason is pay.</p>`;
}
function rosterView(g) {
  const PER = 24, all = byRole(g.people, UI.rosRole).slice();
  const sortF = { new: (a, b) => (b.j || 0) - (a.j || 0), skill: (a, b) => E.profile(b).skill - E.profile(a).skill, service: (a, b) => E.profile(b).service - E.profile(a).service, pay: (a, b) => b.sal - a.sal, bond: (a, b) => (b.debt || 0) - (a.debt || 0) }[UI.rosSort] || null;
  if (sortF) all.sort(sortF);
  const pages = Math.max(1, Math.ceil(all.length / PER)); UI.rosPage = Math.min(UI.rosPage || 0, pages - 1);
  const sel = UI.person && g.people.find(x => x.id === UI.person);
  let det = '';
  if (sel) { const x = E.profile(sel); det = `<div class="sheet app"><div class="appgrid">${face(x, 'md')}<div><div class="row" style="justify-content:space-between;margin:0"><h3 style="margin:0;font-size:20px">${esc(x.name)}</h3><button class="sm" data-act="person" data-id="" aria-label="Close">✕</button></div>
    <div class="row" style="gap:6px;margin:6px 0 10px"><span class="chip c-air">${roleName(x)}</span>${sel.ag ? '<span class="chip c-mute">Agency hire</span>' : ''}</div>
    <table class="facts"><tr><th>Nationality · age</th><td>${esc(x.nat)} · ${x.age}</td></tr><tr><th>Experience</th><td>${x.exp} years${x.hours ? ` · ${num(x.hours)} flight hours` : ''}</td></tr><tr><th>Skill</th><td>${stars(x.skill)}</td></tr><tr><th>Service</th><td>${stars(x.service)}</td></tr><tr><th>Salary</th><td>${payVs(sel.sal, sel.r)}</td></tr><tr><th>Training bond</th><td>${sel.debt ? fm(sel.debt) : '<span class="note">None</span>'}</td></tr><tr><th>With you since</th><td>${Math.max(0, Math.floor((g.t - (sel.j || 0)) / E.DAY))} days</td></tr></table>
    <div class="row" style="margin-top:10px"><button class="bad sm" data-act="letgo" data-id="${sel.id}">Let go · severance ${fm(E.severance(sel))}</button><span class="note">Their training bond is cancelled if you let them go.</span></div></div></div></div>`; }
  const cards = all.slice(UI.rosPage * PER, (UI.rosPage + 1) * PER).map(p => { const x = E.profile(p); return `<button class="pcard ${UI.person === p.id ? 'on' : ''}" data-act="person" data-id="${p.id}">${face(x, 'sm')}<span><b>${esc(x.name)}</b><br><span class="note">${roleName(x)} · ${fm(p.sal)}/day</span><br><span class="stars">${'★'.repeat(Math.round(p.r === 'cabin' ? x.service : x.skill))}</span>${p.debt ? ` <span class="note">· bond ${fm(p.debt)}</span>` : ''}</span></button>`; }).join('');
  const q = E.quality();
  return `${det}${roleFilter('rosRole', g.people)}
  <div class="row" style="gap:6px;margin:0 0 10px"><span class="note">Sort:</span>${[['new', 'Newest'], ['skill', 'Skill'], ['service', 'Service'], ['pay', 'Salary'], ['bond', 'Bond']].map(([k, l]) => `<button class="sm ${UI.rosSort === k ? 'pri' : ''}" data-act="rsort" data-k="${k}">${l}</button>`).join('')}</div>
  <p class="note">Average pilot skill ${q.skill.toFixed(1)} (planes wear ${Math.round((1 - E.qWear()) * 100)}% ${E.qWear() <= 1 ? 'slower' : 'faster'}) · average cabin service ${q.service.toFixed(1)} (fares ${((E.qFare() - 1) * 100).toFixed(1)}%, onboard sales ${Math.round((E.qSales() - 1) * 100)}%).</p>
  <div class="pgrid">${cards || '<p class="note">Nobody in this group.</p>'}</div>
  ${pages > 1 ? `<div class="row" style="justify-content:center;gap:6px"><button class="sm" data-act="rpage" data-n="${UI.rosPage - 1}" ${UI.rosPage ? '' : 'disabled'}>‹</button><span class="note">Page ${UI.rosPage + 1} of ${pages}</span><button class="sm" data-act="rpage" data-n="${UI.rosPage + 1}" ${UI.rosPage < pages - 1 ? '' : 'disabled'}>›</button></div>` : ''}`;
}
function staffView() {
  const g0 = G(), sub = UI.staffSub || 'apps', nA = (g0.apps || []).length, nL = (g0.letters || []).filter(l => g0.people && g0.people.some(p => p.id === l.id)).length;
  const tabs = `<div class="subnav">${[['apps', `Applications${g0.realism && nA ? ` <span class="cnt">${nA}</span>` : ''}`], ['letters', `Resignation letters${g0.realism && nL ? ` <span class="cnt bad">${nL}</span>` : ''}`], ['roster', `Roster${g0.realism ? ` <span class="note">${g0.people.length}</span>` : ''}`], ['crew', 'Crew & services']].map(([k, l]) => `<button class="${sub === k ? 'on' : ''}" data-act="ssub" data-k="${k}">${l}</button>`).join('')}</div>`;
  if (sub !== 'crew') {
    if (!g0.realism) return tabs + `<div class="sheet locked"><div class="big">People need Realism mode</div><p style="max-width:560px;margin:10px auto">In Realism mode every pilot, cabin crew member and engineer is a real person with a face, a salary and a training bond. You read job applications, accept or reject them, and answer resignation letters. Your current crew stays.</p><button class="pri" data-act="realismon">Turn on Realism mode</button></div>`;
    return tabs + (sub === 'apps' ? appsView(g0) : sub === 'letters' ? lettersView(g0) : rosterView(g0));
  }
  return tabs + crewView();
}
function crewView() {
  const g = G(), need = E.crewNeeds(), have = E.crewCount(), wages = E.crewWages(), t = g.train, jobs = g.trainJob || {};
  const tr = (k, what) => { const l = t[k] || 0, j = jobs[k]; return `<div class="sheet" style="margin:0"><div class="note">${E.TRAIN[k]}</div><div class="big">Level ${l}<span class="note" style="font-size:14px"> of 5</span></div><div class="meter" style="width:100%;height:8px;margin:6px 0"><i style="width:${l / 5 * 100}%;background:var(--mag)"></i></div><p style="margin:6px 0">${what(l)}</p>${j ? `<p style="margin:6px 0"><span class="chip c-air">Training to level ${j.lvl}</span> <span class="note">done in ${hm(j.end - g.t)} · overtime +10% on these wages</span></p>` : `<button class="pri sm" data-act="train" data-k="${k}" ${l >= 5 ? 'disabled' : ''}>${l >= 5 ? 'Fully trained' : `Train to level ${l + 1} · ${fm(E.trainPrice(l))} · ${3 + l} days`}</button>`}</div>`; };
  // crew per aircraft type in your fleet
  const types = new Map(); for (const p of g.planes) { const c = E.planeCrew(p), ac = AC.get(p.ac), o = types.get(ac.id) || { ac, n: 0, c, cabin: 0 }; o.n++; o.cabin += c.cabin; types.set(ac.id, o); }
  const typeRows = [...types.values()].map(o => `<tr><td>${pic(o.ac.id, 'thumb')}<b>${esc(o.ac.name)}</b><div class="note">${o.ac.maker} · ${E.isWide(o.ac) ? 'wide-body, 4 crews' : 'narrow-body, 3 crews'}</div></td><td class="n">${o.n}</td><td class="n">${o.c.pilots}</td><td class="n">${o.ac.kind === 'cargo' ? '—' : `${o.c.min} / ${o.c.rec} / ${o.c.extra}`}</td><td class="n">${o.ac.kind === 'cargo' ? '—' : Math.round(o.cabin / o.n)}</td></tr>`).join('');
  // type ratings
  const makers = ['Airbus', 'Boeing'].map(m => { const rated = g.ratings.includes(m), pend = E.ratingPending(m); return `<div class="sheet" style="margin:0"><h3>${m} pilots</h3>${pend ? `<span class="chip c-air">In type-rating training</span> <span class="note">ready in ${hm(g.ratingJob[m] - g.t)}</span>` : rated ? '<span class="chip c-ok">Type-rated</span>' : `<span class="chip c-mute">Not rated</span><p class="note">Buying your first ${m} aircraft starts a programme automatically: ${fm(E.ratingPrice())}, ${E.RATING_DAYS} days, and those planes wait until it's done.</p>`}<p class="note" style="margin:6px 0 0">${have.byMaker[m] || 0} pilots${G().realism ? ' hired' : ''} · ${need.byMaker[m] || 0} needed</p></div>`; }).join('');
  // realism hiring
  const hireRow = (label, kind, maker, cur, nd) => `<tr><td><b>${label}</b><div class="note">Hiring fee ${fm(E.HIRE_FEE[kind])} each</div></td><td class="n" style="color:${cur < nd ? 'var(--bad)' : ''}">${num(cur)}</td><td class="n">${num(nd)}</td><td><div class="row" style="margin:0;gap:4px"><button class="sm" data-act="hire" data-k="${kind}" data-m="${maker || ''}" data-n="-10">−10</button><button class="sm" data-act="hire" data-k="${kind}" data-m="${maker || ''}" data-n="10">+10</button><button class="sm" data-act="hire" data-k="${kind}" data-m="${maker || ''}" data-n="50">+50</button>${cur < nd ? `<button class="sm pri" data-act="hire" data-k="${kind}" data-m="${maker || ''}" data-n="${nd - cur}">Hire ${nd - cur} missing</button>` : ''}</div></td></tr>`;
  const short = g.realism ? g.planes.length - E.staffedIds().size : 0;
  const svc = Object.entries(E.SERVICE).map(([k, s]) => `<label style="display:flex;gap:10px;align-items:flex-start;color:var(--ink);font-size:16px;margin:8px 0"><input type="radio" name="svc" data-ch="service" value="${k}" ${g.service === k ? 'checked' : ''} style="width:22px;height:22px;min-height:0;margin-top:2px;accent-color:var(--mag)"><span><b>${s.name}</b><br><span class="note">About $${s.cost} per passenger per flight hour · demand ${s.demand === 1 ? 'normal' : (s.demand > 1 ? '+' : '') + Math.round((s.demand - 1) * 100) + '%'}${s.fare > 1 ? ' · fares +' + Math.round((s.fare - 1) * 100) + '%' : ''}</span></span></label>`).join('');
  const lounges = g.hubs.map(hb => { const l = E.loungeAt(hb), nx = E.LOUNGE[l + 1]; return `<tr><td><b>${code(hb)}</b> ${esc(AP.get(hb).city)}</td><td>${l ? `${E.LOUNGE[l].name} <span class="note">· Business & First +${Math.round(E.LOUNGE[l].boost * 100)}% · ${fm(E.LOUNGE[l].upkeep)}/day</span>` : '<span class="note">No lounge</span>'}</td><td>${nx ? `<button class="sm ${l ? '' : 'pri'}" data-act="lounge" data-ap="${hb}" ${g.level < nx.lvl ? 'disabled' : ''}>${g.level < nx.lvl ? `${nx.name} at level ${nx.lvl}` : `${l ? 'Upgrade to' : 'Build'} ${nx.name} · ${fm(nx.build)}`}</button>` : '<span class="chip c-ok">Best level</span>'}</td></tr>`; }).join('');
  return `<div style="margin-top:18px">${satCard()}</div><div class="sheet"><label style="display:flex;gap:10px;align-items:center;color:var(--ink);font-size:17px;min-height:44px"><input type="checkbox" data-ch="realism" ${g.realism ? 'checked' : ''}><b>Realism mode: hire crew yourself</b></label>
   <p class="note" style="margin:0">${g.realism ? `You hire and let go pilots, cabin crew and engineers yourself. Planes without a full crew can't depart.${short ? ` <b style="color:var(--bad)">${short} aircraft are missing crew right now.</b>` : ' Every aircraft has its crew.'}` : 'Off: the airline hires exactly the crew your fleet needs, automatically. Turn on to manage hiring yourself: you can keep spare crew, but planes stop if you run short.'}</p></div>
  <h2>Crew</h2><p class="note">Each aircraft has several crews (shifts) so it can keep flying while others rest: 3 for narrow-bodies, 4 for wide-bodies, 2 pilots each. Cabin crew follow the safety minimum of 1 per 50 installed seats, and Business and First seats need more for good service. Wages are paid every game day at midnight.</p>
  <div class="grid"><div class="sheet" style="margin:0"><div class="note">Pilots</div><div class="big">${num(have.pilots)}</div><div class="note">${fm(E.WAGE.pilot)} a day each</div></div><div class="sheet" style="margin:0"><div class="note">Cabin crew</div><div class="big">${num(have.cabin)}</div><div class="note">${fm(E.WAGE.cabin)} a day each</div></div><div class="sheet" style="margin:0"><div class="note">Engineers</div><div class="big">${num(have.eng)}</div><div class="note">${fm(E.WAGE.eng)} a day each</div></div><div class="sheet" style="margin:0"><div class="note">Total wages</div><div class="big">${fm(wages)}</div><div class="note">a day, including training and type-rating extras</div></div></div>
  ${g.realism ? `<h2>Recruitment agency</h2><div class="scroll"><table class="stack"><thead><tr><th>Group</th><th class="n">Hired</th><th class="n">Needed</th><th>Change</th></tr></thead><tbody>${g.ratings.map(m => hireRow(m + ' pilots', 'pilot', m, have.byMaker[m] || 0, need.byMaker[m] || 0)).join('')}${hireRow('Cabin crew', 'cabin', '', have.cabin, need.cabin)}${hireRow('Engineers', 'eng', '', have.eng, need.eng)}</tbody></table></div><p class="note">The recruitment agency hires people straight away for a fee. Applications in the Applications tab are much cheaper but take time. “−10” lets go your newest hires in that group without severance.</p>` : ''}
  <h2>Crew per aircraft type</h2>${typeRows ? `<div class="scroll"><table class="stack"><thead><tr><th>Aircraft</th><th class="n">In fleet</th><th class="n">Pilots each</th><th class="n">Cabin crew min / recommended / extra</th><th class="n">Your cabin crew each</th></tr></thead><tbody>${typeRows}</tbody></table></div><p class="note">Choose Minimum, Recommended or Extra cabin crew for each plane in the Fleet tab. Minimum is cheapest but fares drop 3% and onboard sales 5%. Extra costs more wages but lifts fares 3% and sales 15%.</p>` : '<p class="note">Buy aircraft first.</p>'}
  <h2>Pilot type ratings</h2><p class="note">Pilots are qualified for one maker's aircraft. Flying both Airbus and Boeing means two pilot groups to train and keep current: each extra maker adds 4% to pilot wages.</p><div class="grid">${makers}</div>
  <h2>Crew training</h2><p class="note">The airline pays for training as a one-time investment per level. It takes a few game days; while one group trains, the others cover with overtime. Trained crew earn a little more.</p>
  <div class="grid">${tr('skill', l => `Planes wear ${l * 6}% slower and burn ${l}% less fuel.`)}${tr('service', l => `${Math.round(l * 15) / 10}% more passengers choose you, and onboard sales +${l * 8}%.`)}${tr('mgmt', l => `Repairs and A-checks cost ${l * 4}% less.`)}</div>
  <h2>Cabin crew uniform</h2><p class="note">Choose the uniform your cabin crew wear. It shows on every portrait in applications, letters and the roster. Colours follow your airline livery.</p>
  <div class="unis">${Object.entries(Staff.UNIFORMS).map(([k, l]) => `<label class="uni ${(g.uniform || 'saree') === k ? 'on' : ''}"><input type="radio" name="uni" data-ch="uniform" value="${k}" ${(g.uniform || 'saree') === k ? 'checked' : ''}><div class="face md">${Staff.portrait(Object.assign({}, UNI_SAMPLE, { id: 'uni' + k }), g.livery, k)}</div><b>${l}</b></label>`).join('')}</div>
  <h2>Your own crew photos</h2><p class="note">Add real photos for each group and they replace the drawn portraits everywhere: applications, letters and the roster. Each person is matched to one photo from their group, so add several photos per group for more variety. Photos stay in this browser only and are never part of the published page.</p>
  <div id="crewdrop" class="drop"><b>Drop photos or a whole folder here</b><p class="note" style="margin:4px 0 10px">Files or folders with <i>pilot</i>, <i>engineer</i>, <i>male</i> or <i>female</i> in the name are sorted automatically. The rest go to:</p>
   <div class="row" style="justify-content:center;gap:8px;margin:0"><select id="dropcat" aria-label="Group for unsorted photos">${Object.entries(CREWCAT).map(([c, l]) => `<option value="${c}" ${(UI.dropCat || 'fcab') === c ? 'selected' : ''}>${l}</option>`).join('')}</select><label class="sm photobtn">Choose a folder<input type="file" id="crewfolder" webkitdirectory multiple hidden></label></div>
   ${UI.crewMsg ? `<p class="note" style="margin:10px 0 0">${esc(UI.crewMsg)}</p>` : ''}</div>
  ${UI.crewEdit && PHOTOS[UI.crewEdit] ? (() => { const k = UI.crewEdit, c = Object.assign({ z: 1, x: 50, y: 15 }, PHOTOS[k].crop), cat = k.split(':')[1]; return `<div class="sheet cropbox"><div class="row" style="justify-content:space-between;margin:0"><h3 style="margin:0">Frame the face</h3><button class="sm" data-act="cropedit" data-k="" aria-label="Close">✕</button></div>
   <div class="appgrid" style="margin-top:10px"><div class="row" style="gap:10px;margin:0;align-items:flex-end"><div class="face lg photo"><img data-cropprev src="${PHOTOS[k].url}" style="${cropCss(c)}" alt="Preview"></div><div class="face sm photo"><img data-cropprev src="${PHOTOS[k].url}" style="${cropCss(c)}" alt="Small preview"></div></div>
   <div><label>Zoom<input type="range" data-crop="z" min="1" max="3" step="0.05" value="${c.z}"></label><label>Left – right<input type="range" data-crop="x" min="0" max="100" step="1" value="${c.x}"></label><label>Up – down<input type="range" data-crop="y" min="0" max="100" step="1" value="${c.y}"></label>
   <label>Group<select id="movecat">${Object.entries(CREWCAT).map(([g2, l]) => `<option value="${g2}" ${g2 === cat ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
   <div class="row" style="margin-top:8px"><button class="sm" data-act="cropreset">Reset</button><button class="sm pri" data-act="cropedit" data-k="">Done</button></div></div></div></div>`; })() : ''}
  <div class="grid">${Object.entries(CREWCAT).map(([cat, l]) => { const pool = crewPool(cat); return `<div class="sheet" style="margin:0"><h3>${l} <span class="note">${pool.length} photo${pool.length === 1 ? '' : 's'}</span></h3>
   <div class="crewph">${pool.map(k => `<div class="cph ${UI.crewEdit === k ? 'on' : ''}"><button class="cphimg" data-act="cropedit" data-k="${k}" aria-label="Frame this photo"><img src="${PHOTOS[k].url}" style="${cropCss(PHOTOS[k].crop)}" alt=""></button><button class="sm x" data-act="rmphoto" data-ac="${k}" aria-label="Remove this photo">✕</button></div>`).join('') || '<span class="note">Using drawn portraits.</span>'}</div>
   <label class="sm photobtn" style="margin-top:8px">Add photos<input type="file" accept="image/*" multiple data-crewcat="${cat}" hidden></label></div>`; }).join('')}</div>
  <label style="display:flex;gap:10px;align-items:center;color:var(--ink);font-size:16px;min-height:44px;margin-top:8px"><input type="checkbox" data-ch="localonly" ${g.localOnly ? 'checked' : ''}>Local hiring only: new applicants and agency hires are Sri Lankan</label>
  <h2>Onboard service</h2><div class="grid"><div class="sheet" style="margin:0"><h3>Meals</h3>${svc}</div>
   <div class="sheet" style="margin:0"><h3>Onboard sales</h3><label style="display:flex;gap:10px;align-items:center;color:var(--ink);font-size:16px;min-height:44px"><input type="checkbox" data-ch="sales" ${g.sales ? 'checked' : ''}>Sell food, drinks, duty-free and Wi-Fi on board</label><p class="note">Passengers spend more on longer flights (about $20 + $12 per flight hour each). Cabin service training raises sales.</p></div></div>
  <h2>Airport lounges</h2><p class="note">Lounges at your hubs attract Business and First class passengers on every route from that hub. They cost money every day, so build them where you have many premium seats.</p>
  <div class="scroll"><table class="stack"><thead><tr><th>Hub</th><th>Lounge</th><th></th></tr></thead><tbody>${lounges}</tbody></table></div>`;
}

// ---------- Ops Center (autopilot) ----------
function opsView() {
  const g = G(), L = g.level;
  if (!E.opsUnlocked()) { const need = E.xpNeed(E.OPS_LEVEL); return `<div class="sheet locked"><div class="note">Ops Center unlocks at</div><div class="big">Level ${E.OPS_LEVEL}</div><p>You have ${num(g.xp)} of ${num(need)} XP. Every flight earns XP.</p><div class="xp" style="max-width:360px;margin:0 auto;height:10px"><i style="width:${Math.min(100, g.xp / need * 100)}%"></i></div>
   <p style="max-width:560px;margin:18px auto 0">The Ops Center is your autopilot program. It runs a limited number of planes for you: departs them whenever they're ready, repairs them before they break, does A-checks on time, keeps seats tuned to demand, and buys fuel and CO₂ when prices are low. It charges a ${E.OPS_FEE * 100}% fee on the revenue of planes it flies, and you get more slots as you level up.</p></div>`; }
  const o = g.ops, slots = E.opsSlots(L), used = E.autoCount();
  const chk = (k, label) => `<label style="display:flex;gap:10px;align-items:center;color:var(--ink);font-size:16px;min-height:44px"><input type="checkbox" data-ch="ops" data-k="${k}" ${o[k] ? 'checked' : ''}>${label}</label>`;
  const nm = (k, label, step) => `<label>${label}<input type="number" data-ch="opsn" data-k="${k}" value="${o[k]}" step="${step}" min="0"></label>`;
  return `<div class="grid" style="margin-top:18px"><div class="sheet" style="margin:0"><h3>Autopilot program</h3>${chk('on', '<b>Ops Center on</b>')}${chk('depart', 'Depart planes when ready')}${chk('repair', 'Repair planes automatically')}${chk('check', 'Do A-checks automatically')}${chk('seats', 'Keep seats tuned to demand')}${chk('fuel', 'Buy fuel when cheap')}${chk('co2', 'Buy CO₂ when cheap')}</div>
  <div class="sheet" style="margin:0"><h3>Limits</h3><div class="grid" style="grid-template-columns:repeat(auto-fit,minmax(140px,1fr));gap:10px">${nm('repairAt', 'Repair at wear %', 1)}${nm('fuelAt', 'Buy fuel at or under $', 10)}${nm('co2At', 'Buy CO₂ at or under $', 1)}</div>
  <p style="margin:12px 0 4px"><b>${used} of ${slots >= 9999 ? 'unlimited' : slots}</b> autopilot slots used</p><p class="note" style="margin:0">Slots: 5 at level 10, 10 at 12, 20 at 15, 50 at 20, unlimited at 25. Fee: ${E.OPS_FEE * 100}% of the revenue of planes it flies (${fm(g.stats.autoFees)} so far). It keeps 60% of your cash when buying fuel and 80% when buying CO₂.</p></div></div>
  <h2>Planes on autopilot</h2>${g.planes.length ? `<div class="scroll"><table class="stack"><thead><tr><th>Autopilot</th><th>Aircraft</th><th>Route</th><th>Status</th><th class="n">Wear</th></tr></thead><tbody>${g.planes.map(p => `<tr><td><input type="checkbox" data-ch="auto" data-id="${p.id}" ${p.auto ? 'checked' : ''} aria-label="Autopilot for ${esc(p.reg)}"></td><td><b>${esc(p.reg)}</b> ${esc(AC.get(p.ac).name)}</td><td>${p.route ? rname(E.rt(p.route)) : '<span class="note">No route</span>'}</td><td>${statusCell(p)}</td><td class="n">${p.wear.toFixed(1)}%</td></tr>`).join('')}</tbody></table></div>` : '<p class="note">Buy planes first.</p>'}
  <h2>Ops Center log</h2><ul class="log">${g.log.filter(l => l.kind === 'auto' || /Ops/.test(l.msg)).slice(0, 15).map(logItem).join('') || '<li class="note">Nothing yet.</li>'}</ul>`;
}

// ---------- Airline ----------
function leaderboard(g) {
  const all = [{ name: g.name, hub: g.hubs[0], routes: g.routes.length, value: E.playerValue(), me: true }, ...g.rivals.map(r => ({ name: r.name, hub: r.hub, routes: r.routes.length, value: r.value, color: r.color, tier: r.tier, planes: r.planes }))].sort((a, b) => b.value - a.value).map((r, i) => ({ ...r, rank: i + 1 }));
  const me = all.find(r => r.me), mode = UI.lbMode || 'top', q = (UI.lbQ || '').trim().toLowerCase(), PER = 20;
  let rows;
  if (q) rows = all.filter(r => r.me || r.name.toLowerCase().includes(q) || (AP.get(r.hub) && (AP.get(r.hub).iata.toLowerCase() === q || AP.get(r.hub).city.toLowerCase().includes(q))));
  else if (mode === 'near') rows = all.filter(r => Math.abs(r.rank - me.rank) <= 7);
  else if (mode === 'all') { const pages = Math.ceil(all.length / PER); UI.lbPage = Math.min(UI.lbPage || 0, pages - 1); rows = all.slice(UI.lbPage * PER, (UI.lbPage + 1) * PER); }
  else rows = all.filter((r, i) => i < 15 || r.me);
  const tr = r => `<tr style="${r.me ? 'font-weight:800;background:color-mix(in srgb,var(--mag) 12%,transparent)' : ''}"><td>${r.rank}</td><td>${r.me ? '' : `<span style="display:inline-block;width:10px;height:10px;border-radius:50%;background:${r.color};margin-right:6px"></span>`}${esc(r.name)}${r.me ? ' (you)' : ''}</td><td>${code(r.hub)}</td><td class="n">${r.routes}</td><td class="n">${fm(r.value)}</td></tr>`;
  const pages = Math.ceil(all.length / PER), ahead = all[me.rank - 2];
  return `<div class="row" style="justify-content:space-between;margin:0"><h3 style="margin:0">Leaderboard</h3><span class="note">You are #${me.rank} of ${all.length}</span></div>
   <div class="row" style="gap:6px;margin:10px 0">${[['top', 'Top 15'], ['near', 'Around me'], ['all', `All ${all.length}`]].map(([k, l]) => `<button class="sm ${mode === k && !q ? 'pri' : ''}" data-act="lbmode" data-k="${k}">${l}</button>`).join('')}<input id="lbq" value="${esc(UI.lbQ || '')}" placeholder="Search airline or hub" style="max-width:200px" aria-label="Search airlines"></div>
   <table><thead><tr><th>#</th><th>Airline</th><th>Hub</th><th class="n">Routes</th><th class="n">Value</th></tr></thead><tbody>${rows.map(tr).join('') || '<tr><td colspan="5" class="note">No airline matches.</td></tr>'}</tbody></table>
   ${mode === 'all' && !q ? `<div class="row" style="justify-content:center;gap:6px"><button class="sm" data-act="lbpage" data-n="${UI.lbPage - 1}" ${UI.lbPage ? '' : 'disabled'}>‹</button><span class="note">Page ${UI.lbPage + 1} of ${pages}</span><button class="sm" data-act="lbpage" data-n="${UI.lbPage + 1}" ${UI.lbPage < pages - 1 ? '' : 'disabled'}>›</button></div>` : ''}
   ${ahead ? `<p class="note" style="margin:6px 0 0">Next to pass: <b>${esc(ahead.name)}</b>, ${fm(ahead.value - me.value)} ahead.</p>` : '<p class="note">You are the biggest airline in the world!</p>'}`;
}
function airlineView() {
  const g = G(), L = g.level, canHub = g.hubs.length < E.maxHubs(L), hb = resolveAirport(UI.newHub);
  const a0 = E.xpNeed(L), b0 = E.xpNeed(L + 1), pct = Math.min(100, (g.xp - a0) / (b0 - a0) * 100);
  const nextAc = [...AC.values()].filter(x => x.lvl > L).sort((x, y) => x.lvl - y.lvl), unlock = [];
  for (let l = L + 1; l <= L + 6; l++) { const it = nextAc.filter(x => x.lvl === l).map(x => esc(x.name)); if (l % 5 === 0) it.push('another hub'); if (E.LOUNGE.some(x => x && x.lvl === l)) it.push(E.LOUNGE.find(x => x && x.lvl === l).name); if (l === E.OPS_LEVEL) it.push('<b>Ops Center autopilot</b>'); if ([12, 15, 20, 25].includes(l)) it.push('more autopilot slots'); if (it.length) unlock.push(`<li><b>Level ${l}</b> <span class="note">(${num(E.xpNeed(l))} XP)</span>: ${it.join(', ')}</li>`); }
  const lastFl = g.log.filter(x => /pax|cargo/.test(x.msg)).length;
  return `<div class="sheet" style="margin-top:18px"><div class="row" style="justify-content:space-between;margin:0"><h3 style="margin:0">Level ${L} progress</h3><span class="note">${num(g.xp)} XP in total</span></div>
   <div class="xp" style="height:14px;margin:10px 0 6px"><i style="width:${pct}%"></i></div>
   <div class="row" style="justify-content:space-between;margin:0"><span><b>${num(g.xp - a0)}</b> of ${num(b0 - a0)} XP this level</span><span><b>${num(b0 - g.xp)} XP</b> to level ${L + 1} · bonus ${fm((L + 1) * 250000)}</span></div>
   <p class="note" style="margin:10px 0 6px">Every departure earns XP: about 1 XP per 15 seats sold (Business counts 2, First 3) plus 1 XP per 800 km. Full, long flights with premium seats level you up fastest. Each new level pays a cash bonus.</p>
   ${unlock.length ? `<h3 style="margin:10px 0 4px">Coming up</h3><ul style="margin:0;padding-left:20px;line-height:1.7">${unlock.join('')}</ul>` : ''}</div>
  ${xpWaysBox()}
  <div class="grid" style="margin-top:16px"><div class="sheet" style="margin:0"><h3>Your airline</h3><label>Name<input data-ch="name" value="${esc(g.name)}" maxlength="40"></label>
   <div class="kv"><div>Level<b>${L}</b></div><div>XP<b>${num(g.xp)}</b></div><div>Next level<b>${num(E.xpNeed(L + 1))}</b></div><div>Flights<b>${num(g.stats.flights)}</b></div><div>Passengers<b>${num(g.stats.pax)}</b></div><div>Revenue<b>${fm(g.stats.revenue)}</b></div></div></div>
  <div class="sheet" style="margin:0"><h3>Hubs</h3><p>${g.hubs.map(h => `<span class="chip c-air">${code(h)} · ${esc(AP.get(h).city)}</span>`).join(' ')}</p>
   ${canHub ? `<label>New hub airport<input id="newhub" list="aplist" value="${esc(UI.newHub)}" placeholder="e.g. DXB" autocomplete="off"></label>${datalist()}<div class="row"><button class="pri" data-act="buyhub" data-ap="${hb || ''}" ${hb ? '' : 'disabled'}>Open hub${hb ? ' at ' + code(hb) : ''} · ${fm(3000000 * g.hubs.length)}</button></div>` : `<p class="note">Next hub at level ${g.hubs.length * 5}. Then one more every 5 levels.</p>`}</div>
  <div class="sheet" style="margin:0"><h3>How you play</h3><label>How many times a day you depart planes yourself<input type="number" data-ch="checkins" min="1" max="24" value="${g.checkins}"></label><p class="note">Used for seat tuning and advice when the autopilot isn't flying a plane.</p></div></div>
  <h2>Livery</h2><div class="grid"><div class="sheet" style="margin:0">${pic('a350-900', 'card')}<div class="row"><label style="width:140px">Tail colour<input type="color" data-ch="livery" data-k="tail" value="${esc(g.livery.tail)}" style="padding:2px;height:44px"></label><label style="width:140px">Stripe and engines<input type="color" data-ch="livery" data-k="accent" value="${esc(g.livery.accent)}" style="padding:2px;height:44px"></label></div>
   <div class="row">${[['#0b3a75', '#c8102e', 'SriLankan blue'], ['#d6127e', '#13242e', 'Ceylon magenta'], ['#0b5cd6', '#0b2545', 'Ocean blue'], ['#e8a317', '#5a1e0f', 'Lion gold'], ['#0f7a4b', '#13242e', 'Tea green'], ['#c2271b', '#1f2937', 'Spice red']].map(([t, a, n]) => `<button class="sm" data-act="livery" data-t="${t}" data-a="${a}"><span style="display:inline-block;width:12px;height:12px;border-radius:3px;background:${t};vertical-align:-1px"></span> ${n}</button>`).join('')}</div></div>
  <div class="sheet" style="margin:0">${leaderboard(g)}<p class="note">${g.rivals.length + 1} airlines. Your value is cash plus what your planes would sell for. Rivals grow every day and open routes, sometimes into your hubs.</p><p class="note">Ceylon Skies is a fan game. Real airline names are used for fun only; the game isn't connected to SriLankan Airlines or any other airline, and their numbers here are made up.</p></div></div>
  ${allianceCard()}${notifyCard()}
  <h2>Aircraft photos</h2><p class="note">Add photos for many models at once. Name each file after the model, for example <b>a320.jpg</b>, <b>a340-500.jpg</b> or <b>777-300ER.png</b>. Photos stay in this browser only and replace the drawings. ${Object.keys(PHOTOS).length} of ${AC.size} models have a photo.</p>
  <div class="row"><input type="file" id="bulkphotos" accept="image/*" multiple style="max-width:340px" aria-label="Choose aircraft photos"><span id="bulkmsg" class="note">${esc(UI.bulkMsg || '')}</span></div>
  <h2>All international airports</h2><p class="note">The game has ${num(AP.size)} airports. To add every airport with scheduled flights, download <b>airports.csv</b> from ourairports.com/data (free) and choose it here. It adds about 3,000 airports.</p>
  <div class="row"><input type="file" id="csv" accept=".csv,text/csv" style="max-width:340px"><span id="csvmsg" class="note"></span></div>
  <h2>Save and backups</h2><p class="note">The game saves in this browser every few seconds and makes an automatic backup every 15 minutes. Saves belong to this browser and this link: opening the game in another browser, device or private window starts a separate airline. Download a save file now and then to keep your airline safe.</p>
  ${E.saveErr() ? `<p class="chip c-bad">The last save failed: ${esc(E.saveErr())}. Download a save file now.</p>` : ''}
  <div class="row"><button class="pri" data-act="savefile">Download save file</button><label class="photobtn">Open a save file<input type="file" id="openfile" accept=".json,application/json" hidden></label><button data-act="backupnow">Back up now</button></div>
  ${(() => { const bk = E.backups(); return bk.length ? `<table style="margin:8px 0 14px"><thead><tr><th>Automatic backup</th><th></th></tr></thead><tbody>${bk.map((b, i) => `<tr><td><b>${esc(b.name)}</b>${b.gid === g.gid ? ' <span class="chip c-air">this airline</span>' : ''}<div class="note">${new Date(b.at).toLocaleString()} · level ${b.level} · ${b.planes} aircraft · ${b.routes} routes · ${fm(b.cash)}</div></td><td><button class="sm" data-act="restorebak" data-i="${i}">Restore</button></td></tr>`).join('')}</tbody></table>` : '<p class="note">No automatic backup yet: the first one is made once you own an aircraft.</p>'; })()}
  ${fsBox()}
  <h3>Save code</h3><p class="note">Copy the save code to move your game to another device.</p>
  <textarea id="savecode" aria-label="Save code"></textarea><div class="row"><button data-act="exportsave">Show save code</button><button data-act="copysave">Copy</button><button data-act="importsave">Load pasted code</button><button class="warn" data-act="reset">Start a new game</button></div>`;
}

// ---------- Render & events ----------
const VIEWS = { agent: agentView, reports: reportsView, goals: goalsView, finance: financeView, staff: staffView, fleet: fleetView, routes: routesView, shop: shopView, advisor: advisorView, market: marketView, ops: opsView, airline: airlineView };
function render() {
  renderTop(); renderNav();
  if (UI.tab === 'map') { if (!$('map')) { $('view').innerHTML = mapMarkup(); bindMap(); } drawMap(); legend(); markRisk(); return; }
  const y = scrollY; $('view').innerHTML = VIEWS[UI.tab](); markRisk(); scrollTo(0, y);
}
// Put a Safe / Tight / Risky chip next to every plane purchase button
function markRisk() {
  if (UI.riskSure && Date.now() < UI.riskSure.until) document.querySelectorAll('button[data-act]').forEach(x => { if (riskKey(x) === UI.riskSure.k) { x.classList.add('risky'); x.textContent = UI.riskSure.text; } });
  document.querySelectorAll('button[data-act=buy],button[data-act=openbuy]').forEach(b => { if (b.disabled || b.nextElementSibling && b.nextElementSibling.classList.contains('riskc')) return; const ac = b.dataset.ac; if (!ac || !AC.get(ac)) return;
    const cost = planeCost(ac) + (b.dataset.act === 'openbuy' ? E.routeFee(E.chainDist([b.dataset.a, ...(b.dataset.via || '').split(',').filter(Boolean), b.dataset.b])) : 0); const s = document.createElement('span'); s.className = 'riskc'; const rc = E.extraCost(AC.get(ac)); s.innerHTML = riskChip(cost, E.planeWages(ac), rc ? `incl. ${fm(rc)} ${AC.get(ac).maker} rating` : ''); b.after(s); });
}
function busy() { const a = document.activeElement; return (a && $('view').contains(a) && /INPUT|SELECT|TEXTAREA/.test(a.tagName)) || UI.seats; }
function live() {
  renderTop(); const g = G();
  document.querySelectorAll('[data-eta]').forEach(el => el.textContent = hm(+el.dataset.eta - g.t));
  if (UI.tab === 'map') { drawPlanes(); if (!UI.sel) legend(); }
}
let lastFull = 0;
function onTick() { const now = Date.now(); if (now - lastFull > 2000 && UI.tab !== 'map' && !busy()) { lastFull = now; render(); } else live(); }

function route() { const t = location.hash.slice(1); UI.tab = TABS.some(x => x[0] === t) ? t : 'map'; if (UI.tab !== 'map') UI.sel = UI.sel; $('view').innerHTML = ''; render(); }
addEventListener('hashchange', route);

document.addEventListener('click', e => {
  const sp = e.target.closest('[data-speed]'); if (sp) { G().speed = +sp.dataset.speed; E.save(); renderTop(); return; }
  const b = e.target.closest('[data-act]'); if (!b) return; const a = b.dataset.act, g = G(), P = () => g.planes.find(p => p.id === b.dataset.id);
  if (a === 'zoom') { const z = +b.dataset.z; if (!z) { resetView(); drawMap(); } else zoomAt(z); return; }
  if (a === 'unsel') { UI.sel = null; drawMap(); legend(); return; }
  if (a === 'depart') return act(() => E.depart(P()));
  if (a === 'misdepart') return act(() => { const n = E.departReady(); toast(n ? `${n} plane${n > 1 ? 's' : ''} departed` : 'No planes are ready'); });
  if (a === 'departall') return act(() => { let n = 0; g.planes.forEach(p => { if (!E.whyNot(p)) { E.depart(p); n++; } }); toast(`${n} planes departed`); });
  if (a === 'repair') return act(() => E.repair(P()));
  if (a === 'check') return act(() => E.aCheck(P()));
  if (a === 'leaseopen') { UI.lease = b.dataset.id || null; render(); return; }
  if (a === 'leasego') return act(() => { E.leaseOut(P(), +b.dataset.i); UI.lease = null; toast('Lease signed'); });
  if (a === 'leaseend') { if (b.dataset.sure !== '1') { b.dataset.sure = '1'; b.textContent = `Tap again to end (${fm(E.leasePenalty(P()))})`; return; } return act(() => E.endLease(P())); }
  if (a === 'checkall') { if (!riskGate(b, E.checkAllCost())) return; return act(() => { const r = E.checkAll(); toast(`${r.n} A-check${r.n > 1 ? 's' : ''} done for ${fm(r.c)}${r.skip ? `. ${r.skip} skipped: not enough cash` : ''}`); }); }
  if (a === 'smartdepart') return act(() => { const r = E.departSmart(); toast(`${r.n} departed${r.held ? `, ${r.held} held by weather` : ''}${r.skip.length ? `. Skipped ${r.skip.length}: ${r.skip.slice(0, 3).map(x => x.p.reg + ' (' + x.why + ')').join(', ')}${r.skip.length > 3 ? '…' : ''}` : ''}`); });
  if (a === 'planeopen') { UI.plane = b.dataset.id || null; render(); return; }
  if (a === 'paint') return act(() => { E.paintLivery(P(), b.dataset.l); toast('Painted!'); });
  if (a === 'campaign') { if (!riskGate(b, E.campaignCost(b.dataset.type, b.dataset.target))) return; return act(() => E.startCampaign(b.dataset.type, b.dataset.target)); }
  if (a === 'agentfix') return act(() => { SCAN.t = 0; toast(E.agentFix(b.dataset.code)); });
  if (a === 'repairall') { if (!riskGate(b, E.repairAllCost())) return; return act(() => { const r = E.repairAll(); toast(`Repaired ${r.n} plane${r.n > 1 ? 's' : ''} for ${fm(r.c)}${r.skip ? `. ${r.skip} skipped: not enough cash` : ''}`); }); }
  if (a === 'charter') { const pid = (UI.chPick || {})[b.dataset.id] || (b.closest('.sheet').querySelector('select[data-ch=chpick]') || {}).value; return act(() => { E.flyCharter(b.dataset.id, pid); toast('Charter flight on its way'); }); }
  if (a === 'hedge') return act(() => E.buyHedge(UI.hedgeAmt || 3e6, UI.hedgeTerm ?? 1));
  if (a === 'loan') { const opts = [...b.closest('.sheet').querySelectorAll('select[data-ch=loanamt] option')].map(o => +o.value), sel = b.closest('.sheet').querySelector('select[data-ch=loanamt]'); return act(() => E.takeLoan(+sel.value, UI.loanTerm ?? 1)); }
  if (a === 'repay') { if (b.dataset.sure !== '1') { b.dataset.sure = '1'; b.textContent = 'Tap again to repay'; return; } return act(() => E.repayLoan(b.dataset.id)); }
  if (a === 'joinally') { if (b.dataset.sure !== '1') { b.dataset.sure = '1'; b.textContent = 'Tap again to confirm'; return; } return act(() => E.joinAlliance(b.dataset.id)); }
  if (a === 'leaveally') { if (b.dataset.sure !== '1') { b.dataset.sure = '1'; b.textContent = 'Tap again to leave'; return; } return act(() => E.leaveAlliance()); }
  if (a === 'rhist') { UI.rhist = b.dataset.id || null; render(); return; }
  if (a === 'testsound') { try { if (!AUD) AUD = new (window.AudioContext || window.webkitAudioContext)(); } catch (x) {} tone('reward', true); return; }
  if (a === 'lbmode') { UI.lbMode = b.dataset.k; UI.lbQ = ''; UI.lbPage = 0; render(); return; }
  if (a === 'lbpage') { UI.lbPage = +b.dataset.n; render(); return; }
  if (a === 'sell') { if (b.dataset.sure !== '1') { b.dataset.sure = '1'; b.textContent = 'Tap again to sell'; return; } return act(() => E.sellPlane(P())); }
  if (a === 'seats') { UI.seats = UI.seats === b.dataset.id ? null : b.dataset.id; render(); return; }
  if (a === 'seatopt') { const p = P(); return act(() => { E.optimiseSeats(p); if (!p.route) toast('Assign a route first', 'bad'); }); }
  if (a === 'seatsave') { const p = P(); return act(() => { E.setSeats(p, $('se-y').value, $('se-j').value, $('se-f').value); UI.seats = null; }); }
  if (a === 'buy') { if (!riskGate(b, planeCost(b.dataset.ac), E.planeWages(b.dataset.ac))) return; }
  if (a === 'buy') return act(() => { const p = E.buyPlane(b.dataset.ac, b.dataset.route || UI.shopRoute || null); toast(`Bought ${AC.get(p.ac).name} ${p.reg}${p.route ? ' for ' + rname(E.rt(p.route)) : ''}`); });
  if (a === 'stops') { UI.stops = +b.dataset.n; render(); return; }
  if (a === 'openroute') return act(() => { const r = E.createRoute(b.dataset.a, b.dataset.b, (b.dataset.via || '').split(',').filter(Boolean)); UI.dest = ''; UI.via1 = UI.via2 = ''; toast(`Route ${rname(r)} opened`); });
  const viaOf = b => (b.dataset.via || '').split(',').filter(Boolean), feeOf = b => E.routeFee(E.chainDist([b.dataset.a, ...viaOf(b), b.dataset.b]));
  if (a === 'openbuy') { if (!riskGate(b, planeCost(b.dataset.ac) + feeOf(b), E.planeWages(b.dataset.ac))) return; }
  if (a === 'openbuy') return act(() => { const ac = AC.get(b.dataset.ac), fee = feeOf(b); const rc = g.ratings.length && !g.ratings.includes(ac.maker) ? E.ratingPrice() : 0; if (g.cash < ac.price + fee + rc) throw Object.assign(new Error(`You need ${fm(ac.price + fee + rc - g.cash)} more${rc ? ` (includes ${fm(rc)} to type-rate ${ac.maker} pilots)` : ''}`), { game: true }); const r = E.createRoute(b.dataset.a, b.dataset.b, viaOf(b)); const p = E.buyPlane(ac.id, r.id); UI.dest = ''; UI.via1 = UI.via2 = ''; toast(`${rname(r)} opened with ${ac.name} ${p.reg}. Depart it from the Fleet tab.`); });
  if (a === 'delroute') return act(() => E.deleteRoute(E.rt(b.dataset.id)));
  if (a === 'tank') return act(() => E.buyTank(b.dataset.k));
  if (a === 'lounge') { const nx = E.LOUNGE[E.loungeAt(b.dataset.ap) + 1]; if (nx && !riskGate(b, nx.build, nx.upkeep)) return; }
  if (a === 'lounge') return act(() => E.buildLounge(b.dataset.ap));
  if (a === 'train') { if (!riskGate(b, E.trainPrice(g.train[b.dataset.k] || 0))) return; }
  if (a === 'train') return act(() => E.train(b.dataset.k));
  if (a === 'ssub') { UI.staffSub = b.dataset.k; render(); return; }
  if (a === 'realismon') return act(() => E.setRealism(true));
  if (a === 'pf') { UI[b.dataset.key] = b.dataset.k; UI.appIdx = 0; UI.appId = null; UI.rosPage = 0; render(); return; }
  if (a === 'appgo') { UI.appIdx = +b.dataset.i; UI.appId = null; render(); return; }
  if (a === 'appok') return act(() => { E.acceptApp(b.dataset.id); UI.appId = null; toast('Accepted. Welcome aboard!'); });
  if (a === 'apprej') return act(() => { E.rejectApp(b.dataset.id); UI.appId = null; });
  if (a === 'resign') return act(() => E.resign(b.dataset.id));
  if (a === 'raise') return act(() => { const ok = E.counterOffer(b.dataset.id, +b.dataset.n); toast(ok ? 'Offer accepted. They are staying.' : 'They declined your offer.', ok ? '' : 'bad'); });
  if (a === 'person') { UI.person = b.dataset.id || null; render(); if (UI.person) window.scrollTo({ top: 0, behavior: 'smooth' }); return; }
  if (a === 'rsort') { UI.rosSort = b.dataset.k; UI.rosPage = 0; render(); return; }
  if (a === 'rpage') { UI.rosPage = +b.dataset.n; render(); return; }
  if (a === 'letgo') { if (b.dataset.sure !== '1') { b.dataset.sure = '1'; b.textContent = 'Tap again to let go'; return; } return act(() => { E.letGo(b.dataset.id); UI.person = null; }); }
  if (a === 'hire') return act(() => E.hire(b.dataset.k, +b.dataset.n, b.dataset.m || undefined));
  if (a === 'cropedit') { UI.crewEdit = b.dataset.k || null; render(); return; }
  if (a === 'cropreset') { const ph = PHOTOS[UI.crewEdit]; if (ph) { ph.crop = { z: 1, x: 50, y: 15 }; saveCrop(UI.crewEdit); render(); } return; }
  if (a === 'rmphoto') { if (UI.crewEdit === b.dataset.ac) UI.crewEdit = null; removePhoto(b.dataset.ac); return; }
  if (a === 'livery') return act(() => { g.livery = { tail: b.dataset.t, accent: b.dataset.a }; });
  if (a === 'buyhub') { if (!riskGate(b, 3000000 * g.hubs.length)) return; }
  if (a === 'buyhub') return act(() => { E.buyHub(b.dataset.ap); UI.newHub = ''; });
  if (a === 'buyfuel' || a === 'fillfuel') return act(() => { const amt = a === 'fillfuel' ? E.fuelCap() - g.fuel : +$('amt-fuel').value; const r = E.buyFuel(amt); toast(`Bought ${num(r.lbs)} lbs fuel for ${fm(r.c)}`); });
  if (a === 'buyco2' || a === 'fillco2') return act(() => { const amt = a === 'fillco2' ? E.co2Cap() - g.co2 : +$('amt-co2').value; const r = E.buyCo2(amt); toast(`Bought ${num(r.q)} CO₂ quotas for ${fm(r.c)}`); });
  if (a === 'fspick') { fsPick(); return; }
  if (a === 'fsopen') { fsOpen(); return; }
  if (a === 'fsstop') { fsStop(); return; }
  if (a === 'fsnow' || a === 'fsallow') { fsWrite(true).then(ok => { toast(ok ? `Saved to ${FS.name}` : 'Could not save to the file', ok ? '' : 'bad'); render(); }); return; }
  if (a === 'savefile') { E.save(); download(`ceylon-skies-${g.name.replace(/\W+/g, '-')}-${fileStamp()}.json`, JSON.stringify(g)); toast('Save file downloaded'); return; }
  if (a === 'backupnow') { const ok = E.backupNow(); toast(ok ? 'Backup made' : 'Not enough browser storage for a backup. Download a save file instead.', ok ? '' : 'bad'); render(); return; }
  if (a === 'restorebak') { if (b.dataset.sure !== '1') { b.dataset.sure = '1'; b.textContent = 'Tap again: replaces your current game'; return; } try { E.backupNow(); E.restoreBackup(+b.dataset.i); toast('Backup restored'); render(); } catch (x) { toast('That backup could not be opened', 'bad'); } return; }
  if (a === 'exportsave') { E.save(); $('savecode').value = btoa(unescape(encodeURIComponent(JSON.stringify(g)))); return; }
  if (a === 'copysave') { E.save(); const v = $('savecode').value || btoa(unescape(encodeURIComponent(JSON.stringify(g)))); $('savecode').value = v; navigator.clipboard?.writeText(v).then(() => toast('Save code copied'), () => toast('Select the code and copy it yourself', 'bad')); return; }
  if (a === 'importsave') { try { const s = JSON.parse(decodeURIComponent(escape(atob($('savecode').value.trim())))); if (s.v !== 1 || !Array.isArray(s.planes)) throw 0; E.backupNow(); E.loadFrom(s); toast('Game loaded'); render(); } catch (x) { toast('That is not a valid save code', 'bad'); } return; }
  if (a === 'reset') { if (b.dataset.sure !== '1') { b.dataset.sure = '1'; b.textContent = 'Tap again: this deletes your airline'; return; } if (g.planes.length) E.backupNow(); localStorage.removeItem('skyhub-save-v1'); location.hash = '#map'; onboard(); return; }
});
document.addEventListener('change', e => {
  const el = e.target, c = el.dataset.ch, g = G(); if (el.dataset.photo && el.files && el.files[0]) { addPhoto(el.dataset.photo, el.files[0]); return; } if (el.dataset.crewcat && el.files && el.files.length) { addCrewPhotos(el.dataset.crewcat, [...el.files]); return; } if (el.id === 'pname') { const p = G().planes.find(x => x.id === el.dataset.id); if (p) { E.renamePlane(p, el.value); E.save(); toast(p.name ? `Named “${p.name}”` : 'Name removed'); render(); } return; } if (el.id === 'openfile' && el.files && el.files[0]) { el.files[0].text().then(t => { try { E.backupNow(); E.loadFrom(t); toast('Save file opened'); render(); } catch (x) { toast('That file is not a Ceylon Skies save', 'bad'); } }); el.value = ''; return; } if (el.id === 'crewfolder' && el.files && el.files.length) { dropCrew([...el.files], UI.dropCat || 'fcab'); el.value = ''; return; } if (el.dataset.crop) { saveCrop(UI.crewEdit); return; } if (el.id === 'dropcat') { UI.dropCat = el.value; return; } if (el.id === 'movecat') { moveCrew(UI.crewEdit, el.value); return; } if (!c) { if (el.id === 'csv' && el.files[0]) importCsv(el.files[0]); if (el.id === 'bulkphotos' && el.files.length) addPhotos([...el.files]); return; }
  const p = g.planes.find(x => x.id === el.dataset.id);
  if (c === 'assign') return act(() => E.assign(p, el.value));
  if (c === 'price') return act(() => { const r = E.rt(el.dataset.id), m = +el.value; r.pm = { y: m, j: m, f: m }; });
  if (c === 'hub') { UI.hub = el.value; return render(); }
  if (c === 'makerpref') { G().makerPref = el.value; UI.maker = el.value === 'fleet' || el.value === 'all' ? 'all' : el.value; E.save(); return render(); }
  if (c === 'sort') { UI.sort = el.value; return render(); }
  if (c === 'camptype') { UI.campType = el.value; UI.campTarget = ''; return render(); }
  if (c === 'camptarget') { UI.campTarget = el.value; return render(); }
  if (c === 'agenton') { E.agentState().on = el.checked; E.save(); return render(); }
  if (c === 'agentauto') { E.agentState().auto[el.dataset.k] = el.checked; E.save(); return render(); }
  if (c === 'agentbudget') { E.agentState().budget = +el.value; E.save(); return render(); }
  if (c === 'chpick') { UI.chPick = UI.chPick || {}; UI.chPick[el.dataset.id] = el.value; return; }
  if (c === 'hedgeamt') { UI.hedgeAmt = +el.value; return render(); }
  if (c === 'hedgeterm') { UI.hedgeTerm = +el.value; return render(); }
  if (c === 'loanamt') { UI.loanAmt = +el.value; return render(); }
  if (c === 'loanterm') { UI.loanTerm = +el.value; return render(); }
  if (c === 'notify') { const g = G(); g.notify = Object.assign({}, nset(), { [el.dataset.k]: el.checked }); E.save();
    if (el.dataset.k === 'desktop' && el.checked && 'Notification' in window && Notification.permission !== 'granted') Notification.requestPermission().then(p => { if (p !== 'granted') { g.notify.desktop = false; toast('Desktop alerts were not allowed by the browser', 'bad'); render(); } });
    return render(); }
  if (c === 'riskf') { UI.riskF = el.value; return render(); }
  if (c === 'maker') { UI.maker = el.value; return render(); }
  if (c === 'shoproute') { UI.shopRoute = el.value; return render(); }
  if (c === 'ops') return act(() => { g.ops[el.dataset.k] = el.checked; });
  if (c === 'opsn') return act(() => { g.ops[el.dataset.k] = Math.max(0, +el.value || 0); });
  if (c === 'auto') return act(() => { try { E.setAuto(p, el.checked); } catch (x) { el.checked = !el.checked; throw x; } });
  if (c === 'crew') return act(() => E.setCrew(p, el.value));
  if (c === 'localonly') return act(() => { G().localOnly = el.checked; });
  if (c === 'uniform') return act(() => { G().uniform = el.value; });
  if (c === 'realism') return act(() => E.setRealism(el.checked));
  if (c === 'service') return act(() => E.setService(el.value));
  if (c === 'sales') return act(() => { g.sales = el.checked; });
  if (c === 'livery') return act(() => { g.livery = { ...g.livery, [el.dataset.k]: el.value }; });
  if (c === 'rivalview') { UI.rivalView = el.value; drawMap(); return; }
  if (c === 'kind') { UI.kind = el.value; return render(); }
  if (c === 'credit') { setCredit(el.dataset.id, el.value); return; }
  if (c === 'checkins') return act(() => { g.checkins = Math.min(24, Math.max(1, Math.round(+el.value) || 4)); });
  if (c === 'name') return act(() => { g.name = el.value.trim().slice(0, 40) || g.name; });
});
document.addEventListener('input', e => {
  if (e.target.dataset.crop && UI.crewEdit && PHOTOS[UI.crewEdit]) { const ph = PHOTOS[UI.crewEdit]; ph.crop = Object.assign({ z: 1, x: 50, y: 15 }, ph.crop, { [e.target.dataset.crop]: +e.target.value }); document.querySelectorAll('[data-cropprev]').forEach(i => i.setAttribute('style', cropCss(ph.crop))); return; }
  if (e.target.id === 'lbq') { UI.lbQ = e.target.value; clearTimeout(UI.lbT); UI.lbT = setTimeout(() => { const pos = e.target.selectionStart; render(); const el2 = $('lbq'); if (el2) { el2.focus(); try { el2.setSelectionRange(pos, pos); } catch (x) {} } }, 250); return; }
  if (e.target.id === 'via1' || e.target.id === 'via2') { UI[e.target.id] = e.target.value; const v = resolveAirport(e.target.value); if (v || !e.target.value) { const box = $('destprev'), keep = e.target.id; if (box) { const tmp = document.createElement('div'); tmp.innerHTML = routesView(); const np = tmp.querySelector('#destprev'); if (np) { const pos = e.target.selectionStart; box.innerHTML = np.innerHTML; const inp = $(keep); if (inp) { inp.focus(); try { inp.setSelectionRange(pos, pos); } catch (x) {} } } } } return; }
  if (e.target.id === 'dest') { UI.dest = e.target.value; const box = $('destprev'); if (box) { const tmp = document.createElement('div'); tmp.innerHTML = routesView(); const np = tmp.querySelector('#destprev'); if (np) box.innerHTML = np.innerHTML; } }
  if (e.target.id === 'newhub') { UI.newHub = e.target.value; const hb = resolveAirport(UI.newHub), btn = document.querySelector('[data-act=buyhub]'); if (btn) { btn.dataset.ap = hb || ''; btn.disabled = !hb; btn.textContent = `Open hub${hb ? ' at ' + code(hb) : ''} · ${fm(3000000 * G().hubs.length)}`; } }
});
function importCsv(file) {
  const msg = $('csvmsg'); msg.textContent = 'Reading…';
  file.text().then(t => { try { const n = E.importAirports(t); msg.textContent = `Added ${num(n)} airports. The game now has ${num(AP.size)}.`; toast(`Added ${num(n)} airports`); } catch (x) { msg.textContent = x.message; } });
}
E.on((type, v) => { if (type === 'level') toast(`Level ${v}!${v === E.OPS_LEVEL ? ' Ops Center unlocked.' : ''}`, 'level'); notify(type, v); });

// ---------- Start ----------
function onboard() {
  $('modal').innerHTML = `<div class="modal"><div class="sheet">${pic('a321neo', 'card')}<h2 style="margin-top:0">Welcome to Ceylon Skies</h2><p>Your home hub is <b>Colombo (CMB)</b>. You begin with <b>$20M</b>, fuel, CO₂ quotas and every Airbus and Boeing model up to your level.</p>
  <label>Airline name<input id="ob-name" value="SriLankan Airlines" maxlength="40"></label>
  <ul class="note"><li>Open routes from your hubs to any international airport.</li><li>Fit seats, set prices, depart planes, keep them repaired and checked.</li><li>Reach level ${E.OPS_LEVEL} to unlock the Ops Center autopilot.</li><li>Over 100 real airlines compete with you from their real hubs, and events bring extra demand for a few days.</li><li>Fly passengers or, from level 4, cargo.</li></ul>
  <div class="row"><button class="pri" id="ob-go">Start</button></div></div></div>`;
  const go = () => { E.newGame($('ob-name').value.trim().slice(0, 40)); E.save(); $('modal').innerHTML = ''; UI.sel = null; route(); };
  $('ob-go').onclick = go; $('ob-name').onkeydown = e => { if (e.key === 'Enter') go(); }; $('ob-name').focus();
}
document.addEventListener('dragover', e => { const z = e.target.closest && e.target.closest('#crewdrop'); if (z) { e.preventDefault(); z.classList.add('over'); } });
document.addEventListener('dragleave', e => { const z = e.target.closest && e.target.closest('#crewdrop'); if (z) z.classList.remove('over'); });
document.addEventListener('drop', async e => {
  const z = e.target.closest && e.target.closest('#crewdrop'); if (!z) return; e.preventDefault(); z.classList.remove('over');
  const files = [], walk = ent => new Promise(res => { if (!ent) return res(); if (ent.isFile) ent.file(f => { try { Object.defineProperty(f, 'webkitRelativePath', { value: ent.fullPath }); } catch (x) {} files.push(f); res(); }, () => res()); else if (ent.isDirectory) { const r = ent.createReader(), all = []; const more = () => r.readEntries(async es => { if (!es.length) { for (const x of all) await walk(x); res(); } else { all.push(...es); more(); } }, () => res()); more(); } else res(); });
  const items = [...(e.dataTransfer.items || [])].map(i => i.webkitGetAsEntry && i.webkitGetAsEntry()).filter(Boolean);
  if (items.length) { for (const it of items) await walk(it); } else files.push(...e.dataTransfer.files);
  dropCrew(files, UI.dropCat || 'fcab');
});
E.loadExtraAirports(); loadWorld(); loadPhotos(); fsInit();
// ---------- Autosave to a file on this computer (Chrome and Edge) ----------
async function fsInit() { if (!FS.ok) return; try { const v = (await photoDb.all())['sys:savefile']; if (v && v.h) { FS.h = v.h; FS.name = v.h.name; FS.err = (await fsPerm(false)) ? '' : 'permission'; } } catch (e) {} }
async function fsPerm(ask) { if (!FS.h) return false; const o = { mode: 'readwrite' }; try { if (await FS.h.queryPermission(o) === 'granted') return true; if (ask && await FS.h.requestPermission(o) === 'granted') return true; } catch (e) {} return false; }
async function fsWrite(ask) {
  const g = G(); if (!FS.h || !g) return false;
  try { if (!await fsPerm(ask)) { FS.err = 'permission'; return false; } E.save(); const w = await FS.h.createWritable(); await w.write(JSON.stringify(g)); await w.close(); FS.last = Date.now(); FS.err = ''; return true; }
  catch (e) { FS.err = String(e && e.message || e); return false; }
}
async function fsPick() {
  try { const h = await showSaveFilePicker({ suggestedName: `ceylon-skies-${G().name.replace(/\W+/g, '-')}.json`, types: FS_TYPES }); FS.h = h; FS.name = h.name; await photoDb.put('sys:savefile', { h }); if (await fsWrite(true)) toast(`Saving to ${h.name} on your PC`); render(); }
  catch (e) { if (e && e.name !== 'AbortError') toast('This page is not allowed to save files here. Use the PC version of the game.', 'bad'); }
}
async function fsOpen() {
  try { const [h] = await showOpenFilePicker({ types: FS_TYPES }); const t = await (await h.getFile()).text(); E.backupNow(); E.loadFrom(t); FS.h = h; FS.name = h.name; await photoDb.put('sys:savefile', { h }); await fsWrite(true); toast(`Opened ${h.name}. It keeps saving to this file.`); render(); }
  catch (e) { if (e && e.name !== 'AbortError') toast(e && e.message && /save/i.test(e.message) ? e.message : 'Could not open that file here. Use the PC version of the game.', 'bad'); }
}
async function fsStop() { FS.h = null; FS.name = ''; FS.err = ''; try { await photoDb.del('sys:savefile'); } catch (e) {} render(); }
setInterval(() => { if (FS.h && !FS.err) fsWrite(false); }, 60000);
function fsBox() {
  if (!FS.ok) return `<p class="note">Saving straight into a file on your PC needs Chrome or Edge. You can still use <b>Download save file</b>.</p>`;
  if (!FS.h) return `<div class="sheet" style="margin:8px 0 14px"><b>Save automatically to a file on this PC</b><p class="note" style="margin:4px 0 10px">Choose a file once, for example in Documents. The game then writes your airline into it every minute, so your data lives on your computer.</p><div class="row" style="margin:0"><button class="pri" data-act="fspick">Choose save file…</button><button data-act="fsopen">Open a save file from PC…</button></div></div>`;
  return `<div class="sheet" style="margin:8px 0 14px;border-color:${FS.err ? 'var(--warn)' : 'var(--ok)'}"><b>Saving to <span style="font-family:monospace">${esc(FS.name)}</span> on your PC</b>
   <p class="note" style="margin:4px 0 10px">${FS.err === 'permission' ? 'The browser needs your permission again after a restart.' : FS.err ? 'Last save to the file failed: ' + esc(FS.err) : FS.last ? 'Last saved ' + new Date(FS.last).toLocaleTimeString() + '. Saves every minute.' : 'Saves every minute.'}</p>
   <div class="row" style="margin:0">${FS.err === 'permission' ? '<button class="pri" data-act="fsallow">Allow saving to the file</button>' : '<button data-act="fsnow">Save now</button>'}<button data-act="fspick">Change file…</button><button data-act="fsopen">Open a save file…</button><button data-act="fsstop">Stop</button></div></div>`;
}
function download(name, text) { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type: 'application/json' })); a.download = name; document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000); }
const fileStamp = () => new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-');
// Shown instead of starting over when the saved airline can't be opened, so nothing gets overwritten
function recovery() {
  const bk = E.backups(), err = E.loadErr() || '';
  $('view').innerHTML = `<div class="sheet" style="margin-top:20px;max-width:760px;border-color:var(--warn)"><h2 style="margin-top:0">Your saved airline couldn't be opened</h2>
   <p>Nothing has been deleted. The game has stopped here so your save is not overwritten. A copy is kept safely in this browser.</p>
   ${bk.length ? `<h3>Restore a backup</h3><table><tbody>${bk.map((b, i) => `<tr><td><b>${esc(b.name)}</b><div class="note">${new Date(b.at).toLocaleString()} · level ${b.level} · ${b.planes} aircraft · ${b.routes} routes · ${fm(b.cash)}</div></td><td><button class="pri" data-rec="restore" data-i="${i}">Restore</button></td></tr>`).join('')}</tbody></table>` : '<p class="note">There is no automatic backup yet.</p>'}
   <div class="row" style="margin-top:14px"><button data-rec="retry">Try again</button><button data-rec="download">Download the saved data</button><button class="warn" data-rec="fresh">Start a new airline (keeps a copy)</button></div>
   <details style="margin-top:12px"><summary>Technical details</summary><pre style="white-space:pre-wrap;font-size:12px">${esc(err.slice(0, 1200))}</pre></details>
   <p class="note">If you send the downloaded file in the chat, it can be repaired.</p></div>`;
  $('view').onclick = ev => { const b = ev.target.closest('[data-rec]'); if (!b) return; const k = b.dataset.rec;
    if (k === 'retry') location.reload();
    if (k === 'download') download(`ceylon-skies-save-${fileStamp()}.json`, E.brokenSave() || '');
    if (k === 'restore') { try { E.loadFrom(E.backups()[+b.dataset.i].s); $('view').onclick = null; route(); toast('Backup restored'); } catch (x) { toast('That backup could not be opened either', 'bad'); } }
    if (k === 'fresh') { if (b.dataset.sure !== '1') { b.dataset.sure = '1'; b.textContent = 'Tap again to start a new airline'; return; } $('view').onclick = null; E.newGame('Kalpitha Air'); route(); onboard(); } };
}
let LOADED = E.load(), away = null;
if (LOADED === true) { try { away = E.catchUp(); route(); } catch (x) { E.markBroken(x); LOADED = 'broken'; } }
if (LOADED === 'broken') recovery();
else if (LOADED) { if (away && (away.flights || away.cash)) setTimeout(() => toast(`While you were away (${hm(away.away)}): ${away.flights} flights, ${away.cash >= 0 ? '+' : ''}${fm(away.cash)}${away.levels ? `, +${away.levels} level` : ''}`), 400); }
else { E.newGame('Kalpitha Air'); route(); onboard(); }
let last = performance.now();
setInterval(() => { const now = performance.now(), dt = Math.min(5000, now - last); last = now; const g = G(); if (!g) return; E.advance(g.t + dt * g.speed); onTick(); }, 500);
setInterval(() => E.save(), 5000);
addEventListener('visibilitychange', () => { if (document.hidden) E.save(); else { const away = E.catchUp(); last = performance.now(); if (away && away.flights) toast(`While you were away: ${away.flights} flights, ${fm(away.cash)}`); } });
addEventListener('pagehide', () => { E.save(); if (FS.h && !FS.err) fsWrite(false); });
})();
