// People for Realism mode: generated applicants with portraits, cover letters and resignation letters.
(() => {
const NAT = [
  // [country, weight, male first, female first, last names, skin tone range [from,to], head covering share for women]
  ['Sri Lanka', 46, 'Kasun Nuwan Chamara Dinesh Tharindu Ruwan Sanjeewa Pradeep Lahiru Isuru Thilina Kumaran Suresh Nimal Dasun Pathum Ravindu Sahan', 'Nadeesha Dilini Sachini Ishara Tharushi Kavindi Nirosha Anjali Shalini Hiruni Malsha Sewwandi Thilini Vathsala Imesha Gayani', 'Perera Fernando Silva Jayawardena Wickramasinghe Bandara Gunawardena Dissanayake Senanayake Kumarasinghe Rathnayake Herath Abeysekara Weerasinghe Karunaratne', [3, 5], 0],
  ['Sri Lanka', 9, 'Arun Kumaran Suresh Prakash Vimal Senthil Ramesh Karthik', 'Shalini Priya Kavitha Nithya Tharani Sharmila Abirami', 'Sivakumar Rajendran Nadarajah Thevarajah Ganeshan Sritharan Balasubramaniam', [4, 6], 0],
  ['Sri Lanka', 6, 'Mohamed Rizwan Imran Fazil Ashraf Ifham', 'Fathima Ayesha Rifka Shifna Zainab', 'Hameed Rasheed Marikar Ismail Cassim Farook', [3, 5], 0.6],
  ['India', 12, 'Arjun Rahul Vikram Aditya Rohan Karthik Sanjay Varun', 'Priya Ananya Kavya Divya Meera Sneha Pooja', 'Sharma Nair Iyer Reddy Patel Gupta Menon Rao', [3, 6], 0.05],
  ['Maldives', 5, 'Ahmed Ibrahim Hassan Ali Hussain', 'Aishath Mariyam Fathimath Hawwa Aminath', 'Rasheed Waheed Shareef Naseer Saeed', [3, 5], 0.7],
  ['United Kingdom', 6, 'James Oliver Thomas Daniel Harry George', 'Emily Sophie Charlotte Hannah Olivia Grace', 'Smith Taylor Brown Wilson Clarke Hughes Evans', [0, 2], 0],
  ['Australia', 4, 'Jack Liam Noah Lachlan Cooper', 'Chloe Mia Ruby Isla Zoe', 'Walker Mitchell Campbell Kelly Murphy', [0, 3], 0],
  ['Philippines', 6, 'Mark Carlo Paolo Miguel Rafael', 'Maria Kristine Angelica Camille Bea', 'Santos Reyes Cruz Garcia Mendoza Bautista', [2, 4], 0],
  ['Kenya', 3, 'Brian Kevin Dennis Collins', 'Faith Grace Mercy Wanjiru', 'Otieno Kamau Mwangi Wanjala', [5, 7], 0],
  ['Malaysia', 3, 'Hafiz Amir Daniel Wei', 'Nurul Siti Mei Ling Aina', 'Abdullah Tan Lim Rahman', [2, 4], 0.5]
].map((n, i) => ({ lang: [['Sinhala', 'Tamil'], ['Tamil', 'Sinhala'], ['Tamil', 'Sinhala'], ['Hindi'], ['Dhivehi'], [], [], ['Filipino'], ['Swahili'], ['Malay']][i], c: n[0], w: n[1], m: n[2].split(' '), f: n[3].split(' '), l: n[4].split(' '), skin: n[5], cover: n[6] }));
const SKIN = ['#f7dcc8', '#efc6a6', '#e0ab84', '#cc9066', '#b0744c', '#8f5a36', '#6e4126', '#55311d'];
const HAIR = ['#141110', '#2a1d16', '#4a3020', '#6b4a2e', '#a07a4a', '#c9a66b'];
const pick = (a, r) => a[Math.min(a.length - 1, Math.floor(r * a.length))];

function make(H, role, maker, t, local) {
  // H(n) returns a stable random number in [0,1) for this person; local = Sri Lankan applicants only
  const pool = local ? NAT.filter(n => n.c === 'Sri Lanka') : NAT;
  let w = H(1) * pool.reduce((s, n) => s + n.w, 0), nat = pool[0];
  for (const n of pool) { if ((w -= n.w) <= 0) { nat = n; break; } }
  const female = role === 'cabin' ? H(2) < 0.7 : role === 'pilot' ? H(2) < 0.22 : H(2) < 0.18;
  const first = pick(female ? nat.f : nat.m, H(3)), last = pick(nat.l, H(4));
  const age = role === 'pilot' ? 25 + Math.floor(H(5) * 34) : role === 'cabin' ? 21 + Math.floor(H(5) * 22) : 23 + Math.floor(H(5) * 35);
  const exp = Math.max(0, Math.min(age - 21, Math.floor((age - 21) * (0.3 + H(6) * 0.7))));
  const skill = Math.round(Math.min(5, Math.max(1, 1.4 + exp / 8 + H(7) * 1.6 - 0.4)) * 10) / 10;
  const service = Math.round(Math.min(5, Math.max(1, 1.8 + H(8) * 3.2)) * 10) / 10;
  const market = { pilot: 8000, cabin: 2000, eng: 3000 }[role];
  const quality = role === 'cabin' ? (skill + 2 * service) / 3 : skill;
  const ask = Math.round(market * (0.78 + quality * 0.09 + (H(9) - 0.5) * 0.16) / 50) * 50;
  const hours = role === 'pilot' ? Math.round((exp * 650 + H(10) * 900) / 50) * 50 : 0;
  const langs = ['English'].concat(nat.lang.slice(0, 1 + (H(11) < 0.4 ? 1 : 0)));
  if (H(12) < 0.25) langs.push(pick(['Arabic', 'French', 'Japanese', 'German', 'Mandarin', 'Russian'], H(13)));
  const skinI = nat.skin[0] + Math.floor(H(14) * (nat.skin[1] - nat.skin[0] + 1));
  const look = { skin: SKIN[skinI], hair: age > 52 && H(15) < 0.6 ? '#9a9a96' : pick(HAIR.slice(0, nat.skin[1] <= 2 ? 6 : skinI >= 4 ? 3 : 4), H(16)), style: female ? pick(role === 'cabin' ? ['bun', 'bun', 'bun', 'pony', 'bob'] : ['bun', 'long', 'bob', 'pony', 'curly'], H(17)) : pick(['short', 'side', 'buzz', 'curly', 'short'], H(17)), glasses: H(18) < 0.22, beard: !female && H(19) < 0.28, cover: female && H(20) < nat.cover, cap: role === 'pilot' && H(21) < 0.35, bg: Math.floor(H(22) * 5) };
  const prev = role === 'pilot' ? pick(['a regional airline in South Asia', 'a charter airline', 'a cargo operator', 'a flying school as an instructor', 'an air force transport squadron', 'a Gulf airline'], H(23)) : role === 'cabin' ? pick(['a five-star hotel', 'a regional airline', 'a cruise line', 'a Gulf airline', 'a charter airline', 'customer service at an airport'], H(23)) : pick(['an MRO hangar in Colombo', 'an engine overhaul shop', 'the air force', 'a regional airline', 'an aircraft parts supplier'], H(23));
  const why = pick(role === 'pilot' ? ['I want to fly long-haul from my home country.', 'I am looking for a stable airline with a growing fleet.', 'I enjoy mentoring younger first officers and want to grow into a captain role.', 'Your network to the Middle East and Asia matches my experience.'] : role === 'cabin' ? ['I love caring for people and meeting travellers from every culture.', 'I want to represent my country to the world.', 'I enjoy working in a team and staying calm under pressure.', 'Hospitality is my passion and I want to grow in aviation.'] : ['I enjoy keeping aircraft safe and reliable.', 'I want hands-on work with modern Airbus and Boeing aircraft.', 'I have a careful, safety-first approach to maintenance.', 'I want to grow into a licensed B1 engineer.'], H(24));
  const id = 'h' + Math.floor(H(0) * 1e9).toString(36);
  return { id, role, maker: role === 'pilot' ? maker : undefined, name: `${first} ${last}`, female, nat: nat.c, age, exp, skill, service, ask, salary: ask, hours, langs: [...new Set(langs)], look, prev, why, applied: t, debt: 0 };
}

const REASONS = [
  ['salary', 'I have received an offer with a higher salary elsewhere.'],
  ['family', 'My family needs me closer to home for the next few years.'],
  ['abroad', 'My family and I are moving to another country.'],
  ['study', 'I have been accepted for further studies and will start soon.'],
  ['career', 'I have decided to change my career direction.'],
  ['salary', 'I feel my current pay no longer matches my experience.'],
  ['rest', 'I would like to take a long break for my health and well-being.']
];
function letter(p, airline, H) {
  const [kind, text] = REASONS[Math.floor(H(1) * REASONS.length)];
  const role = { pilot: p.maker ? `${p.maker} pilot` : 'pilot', cabin: 'cabin crew member', eng: 'aircraft engineer' }[p.role];
  return { kind, reason: text, body: `Dear ${airline} management,\n\nPlease accept this letter as notice of my resignation from my position as ${role}. ${text}\n\nThank you for the opportunities and training I have received. As agreed in my training bond, I will repay the training costs the airline has paid for me before I leave.\n\nKind regards,\n${p.name}` };
}

// ---------- Portrait (SVG, studio-photo style) ----------
const BG = [['#f4f2ee', '#d9d5cf'], ['#eef1f3', '#cfd6db'], ['#f3efe9', '#ddd3c6'], ['#f1eeee', '#d8d0d0'], ['#eef0ec', '#d3d8cf']];
const LIPS = ['#b0182b', '#a3324a', '#c0414d', '#9b2c3c', '#b8505a'];
function shade(hex, f) { const n = parseInt(hex.slice(1), 16); let r = n >> 16, g = (n >> 8) & 255, b = n & 255; r = Math.round(Math.min(255, r * f)); g = Math.round(Math.min(255, g * f)); b = Math.round(Math.min(255, b * f)); return '#' + ((1 << 24) + (r << 16) + (g << 8) + b).toString(16).slice(1); }
const mir = d => d.replace(/(-?\d+(?:\.\d+)?) (-?\d+(?:\.\d+)?)/g, (m, x, y) => `${+(120 - x).toFixed(2)} ${y}`);
const UNIFORMS = { saree: 'Peacock saree', blazer: 'Blazer & floral scarf', hat: 'Pillbox hat & veil' };
function portrait(p, liv = {}, uniform = 'saree') {
  const L = p.look, k = 'q' + String(p.id || p.name).replace(/\W/g, ''), tail = liv.tail || '#0b3a75', accent = liv.accent || '#c8102e';
  const s = L.skin, sd = shade(s, 0.84), hc = L.hair, f = p.female, cab = p.role === 'cabin', u = UNIFORMS[uniform] ? uniform : 'saree';
  const hatOn = cab && f && u === 'hat', cover = L.cover && !hatOn, seed = (p.name.length * 7 + p.age) % 97;
  const lip = f ? LIPS[seed % LIPS.length] : shade(s, 0.72), smile = seed % 3 !== 0, bg = BG[L.bg];
  const o = [`<defs><radialGradient id="${k}b" cx=".5" cy=".38" r=".75"><stop offset="0" stop-color="${bg[0]}"/><stop offset="1" stop-color="${bg[1]}"/></radialGradient>
   <linearGradient id="${k}s" x1="0" x2="1"><stop offset="0" stop-color="${shade(s, 1.04)}"/><stop offset=".55" stop-color="${s}"/><stop offset="1" stop-color="${shade(s, 0.82)}"/></linearGradient>
   <linearGradient id="${k}h" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${shade(hc, 1.5)}"/><stop offset=".35" stop-color="${hc}"/><stop offset="1" stop-color="${shade(hc, 0.7)}"/></linearGradient>
   <linearGradient id="${k}c" x1="0" x2="1"><stop offset="0" stop-color="#fff" stop-opacity=".16"/><stop offset=".5" stop-color="#fff" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".18"/></linearGradient></defs>
   <rect width="120" height="140" fill="url(#${k}b)"/>`];
  // hair behind the head
  if (!cover && !hatOn && L.style === 'long') o.push(`<path d="M37 52 C33 80 35 100 30 122 L90 122 C85 100 87 80 83 52 Z" fill="url(#${k}h)"/>`);
  if (cover) o.push(`<path d="M33 58 C31 30 47 20 60 20 C73 20 89 30 87 58 C89 84 82 100 96 124 L24 124 C38 100 31 84 33 58 Z" fill="${shade(cab ? accent : tail, 0.75)}"/>`);
  // ---- body / uniform ----
  const torso = 'M10 140 C11 117 26 106 47 102 L60 106 L73 102 C94 106 109 117 110 140 Z';
  const neck = `<path d="M50 80 L50 103 C54 108 66 108 70 103 L70 80 Z" fill="${sd}"/><path d="M50 92 C55 97 65 97 70 92 L70 86 L50 86 Z" fill="#000" opacity=".12"/>`;
  o.push(neck);
  if (p.role === 'pilot') {
    o.push(`<path d="${torso}" fill="#1b2540"/><path d="${torso}" fill="url(#${k}c)"/><path d="M47 102 L60 128 L73 102 L66 101 L60 112 L54 101 Z" fill="#f5f7f9"/><path d="M57.5 107 L62.5 107 L61.5 132 L60 136 L58.5 132 Z" fill="#0d0d10"/><path d="M47 102 L56 122 L52 140 M73 102 L64 122 L68 140" stroke="#0f1628" stroke-width="1.4" fill="none"/>
     <g fill="#d8b552"><path d="M19 112 L37 106 L38.5 109.5 L20.5 115.5 Z"/><path d="${mir('M19 112 L37 106 L38.5 109.5 L20.5 115.5 Z')}"/></g><g stroke="#1b2540" stroke-width=".8"><path d="M24 111 L25 114 M29 109.4 L30 112.6"/><path d="${mir('M24 111 L25 114 M29 109.4 L30 112.6')}"/></g><path d="M78 118 C82 116 86 116 90 118 L84 119.5 Z" fill="#d8b552"/>`);
  } else if (p.role === 'eng') {
    o.push(`<path d="${torso}" fill="#3e4a57"/><path d="${torso}" fill="url(#${k}c)"/><path d="M48 102 L60 113 L72 102" stroke="#2c3540" stroke-width="2.4" fill="none"/><path d="M20 110 L44 104 L48 140 L24 140 Z" fill="#e3ef3a"/><path d="${mir('M20 110 L44 104 L48 140 L24 140 Z')}" fill="#e3ef3a"/><path d="M21 124 L46 121 L46.6 127 L22 130 Z M74 121 L99 124 L98 130 L73.4 127 Z" fill="#c9cfd4"/>`);
  } else if (f && u === 'saree') {
    const motif = [0, 1, 2, 3].map(i => { const x = 84 - i * 10, y = 112 + i * 8.5; return `<g transform="rotate(-38 ${x} ${y})"><ellipse cx="${x}" cy="${y}" rx="4.2" ry="2.8" fill="#2c6fb6"/><ellipse cx="${x}" cy="${y}" rx="2.8" ry="1.9" fill="#ef7f2d"/><ellipse cx="${x + .4}" cy="${y}" rx="1.3" ry="1" fill="#1a2e7a"/></g>`; }).join('');
    o.push(`<path d="${torso}" fill="#5ab0b6"/><path d="${torso}" fill="url(#${k}c)"/><path d="M47 101 C51 113 69 113 73 101 L70 100 C66 107 54 107 50 100 Z" fill="${s}"/><path d="M49 101 C53 110 67 110 71 101" stroke="${shade(s, 0.8)}" stroke-width=".8" fill="none"/>
     <path d="M76 101 L97 109 L60 140 L34 140 Z" fill="#62b8bd"/><path d="M76 101 L97 109 L60 140 L34 140 Z" fill="url(#${k}c)"/>${motif}<path d="M76 101 L34 140 M97 109 L60 140" stroke="#1f6d8c" stroke-width="2.2"/><path d="M78.5 102.5 L38 140" stroke="#1f6d8c" stroke-width=".7"/>
     <path d="M52 104 C56 109 64 109 68 104" stroke="#d6b45a" stroke-width=".6" fill="none"/>`);
  } else if (f && u === 'blazer') {
    o.push(`<path d="${torso}" fill="${tail}"/><path d="${torso}" fill="url(#${k}c)"/><path d="M48 102 L60 130 L72 102 Z" fill="#f7f6f2"/><path d="M48 102 L56 124 L51 140 M72 102 L64 124 L69 140" stroke="${shade(tail, 0.6)}" stroke-width="1.5" fill="none"/>
     <defs><pattern id="${k}f" width="7" height="7" patternUnits="userSpaceOnUse"><rect width="7" height="7" fill="#fbfaf4"/><circle cx="2" cy="2" r="1.5" fill="#e8668f"/><circle cx="2" cy="2" r=".6" fill="#f6c543"/><circle cx="5.3" cy="5" r="1.2" fill="#3d9a62"/><circle cx="5.6" cy="1.2" r=".7" fill="${accent}"/></pattern></defs>
     <path d="M48.5 97.5 C53 104.5 67 104.5 71.5 97.5 L72.5 102 C66 109 54 109 47.5 102 Z" fill="url(#${k}f)" stroke="${shade(tail, 0.55)}" stroke-width=".6"/><path d="M47 101 L38.5 112 L44 114 L50 104 Z" fill="url(#${k}f)" stroke="${shade(tail, 0.55)}" stroke-width=".6"/><path d="M48 102 L45.5 116 L51 115 L51.5 104 Z" fill="url(#${k}f)" stroke="${shade(tail, 0.55)}" stroke-width=".6"/><ellipse cx="49" cy="102.6" rx="3.4" ry="2.8" fill="url(#${k}f)" stroke="${shade(tail, 0.55)}" stroke-width=".6"/>`);
  } else if (f && u === 'hat') {
    o.push(`<defs><pattern id="${k}p" width="2.6" height="10" patternUnits="userSpaceOnUse"><rect width="2.6" height="10" fill="#c7a585"/><rect width=".45" height="10" fill="#b08d6c"/></pattern></defs><path d="${torso}" fill="url(#${k}p)"/><path d="${torso}" fill="url(#${k}c)"/><path d="M48 102 L60 128 L72 102 Z" fill="#f3efe6"/><path d="M48 102 L57 123 L52 140" stroke="#a5835f" stroke-width="1.4" fill="none"/><path d="M72 102 L63 123 L68 140" stroke="${accent}" stroke-width="2" fill="none"/>`);
  } else { // male cabin crew
    const jacket = u === 'hat' ? '#7a6f66' : u === 'saree' ? '#1d2c48' : tail, tie = u === 'saree' ? '#4aa3ab' : accent;
    o.push(`<path d="${torso}" fill="${jacket}"/><path d="${torso}" fill="url(#${k}c)"/><path d="M47 102 L60 128 L73 102 L66 101 L60 112 L54 101 Z" fill="#f5f7f9"/><path d="M57.5 107 L62.5 107 L61.5 132 L60 136 L58.5 132 Z" fill="${tie}"/><path d="M47 102 L56 122 L52 140 M73 102 L64 122 L68 140" stroke="${shade(jacket, 0.6)}" stroke-width="1.4" fill="none"/>`);
  }
  // ---- head ----
  const head = f ? 'M40.5 54 C40.5 34 49 25 60 25 C71 25 79.5 34 79.5 54 C79.5 70 75 82 68 88.5 C65 91.5 62.5 92.5 60 92.5 C57.5 92.5 55 91.5 52 88.5 C45 82 40.5 70 40.5 54 Z'
    : 'M39 54 C39 33 48 25 60 25 C72 25 81 33 81 54 C81 70 77.5 82 70.5 88 C66.5 92 63 93.5 60 93.5 C57 93.5 53.5 92 49.5 88 C42.5 82 39 70 39 54 Z';
  if (!cover) o.push(`<path d="M41 58 C36 55 35 64 38 70 C39.5 73 41.5 73 42.5 71 Z" fill="${sd}"/><path d="${mir('M41 58 C36 55 35 64 38 70 C39.5 73 41.5 73 42.5 71 Z')}" fill="${shade(s, 0.78)}"/>`);
  o.push(`<path d="${head}" fill="url(#${k}s)"/><path d="M45 80 C50 88 70 88 75 80 C72 88 66 92 60 92.5 C54 92 48 88 45 80 Z" fill="#000" opacity=".06"/>`);
  if (f && !cover && !hatOn || hatOn) o.push(`<circle cx="38.8" cy="72" r="1.8" fill="#f6f3ea"/><circle cx="38.3" cy="71.4" r=".55" fill="#fff"/><circle cx="81.2" cy="72" r="1.8" fill="#e8e3d6"/>`);
  if (cover) o.push(`<path d="M37.5 60 C35 32 47 23 60 23 C73 23 85 32 82.5 60 C80 44 72 36.5 60 36.5 C48 36.5 40 44 37.5 60 Z" fill="${shade(cab ? accent : tail, 0.75)}"/><path d="M41 82 C46 94 74 94 79 82 L82 98 C70 106 50 106 38 98 Z" fill="${shade(cab ? accent : tail, 0.75)}"/>`);
  // ---- hair ----
  if (!cover) {
    const H = `url(#${k}h)`;
    if (f) {
      const sleek = 'M39.5 58 C37 33 48 23 60 23 C72 23 83 33 80.5 58 C79 46 76 39.5 68 36 C62 39 52 38.5 47 40 C43 44 40.5 50 39.5 58 Z';
      const tops = { bun: sleek, pony: sleek, bob: 'M37 74 C33 34 47 22.5 60 22.5 C73 22.5 87 34 83 74 C81 76 79.5 66 80 56 C78 45 74 38 66 35.5 C60 38.5 51 38 46 40.5 C42 45 40 52 40 58 C40.5 66 39 76 37 74 Z', long: 'M38 64 C35 33 47 22.5 60 22.5 C73 22.5 85 33 82 64 C80 47 76 39 67 35.5 C61 38.5 51 38 46 40.5 C42 45 39.5 53 38 64 Z', curly: sleek };
      if (L.style !== 'long' && L.style !== 'bob') o.push(`<path d="M40.2 58 C39.6 50 41 44 44 40 L43 58 C42.6 62 41.6 64 40.8 64 Z" fill="${H}"/><path d="${mir('M40.2 58 C39.6 50 41 44 44 40 L43 58 C42.6 62 41.6 64 40.8 64 Z')}" fill="${H}"/>`);
      o.push(`<path d="${tops[L.style] || sleek}" fill="${H}"/><path d="M48 30 C54 26 62 25.5 68 28" stroke="#fff" stroke-opacity=".22" stroke-width="2.2" fill="none" stroke-linecap="round"/>`);
      if (L.style === 'curly') o.push([[44, 33], [51, 27.5], [60, 25.5], [69, 27.5], [76, 33]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="5.5" fill="${H}"/>`).join(''));
    } else {
      const top = { short: 'M39 54 C37 31 48 23 60 23 C73 23 84 31 81 54 C79.5 43 76 38 69 36.5 C63 38.5 55 38 48 38.5 C43 41 40.5 46 39 54 Z', side: 'M39 55 C37 31 49 22 62 23 C76 24 84 33 81 55 C79.5 43 75 37 67 35 C60 38.5 50 40 39 55 Z', buzz: 'M40 50 C40 33 49 26.5 60 26.5 C71 26.5 80 33 80 50 C77 41 70 36.5 60 36.5 C50 36.5 43 41 40 50 Z', curly: 'M37 54 C31 37 40 21 54 21.5 C61 16 77 18.5 80.5 28 C90 34 88 47 83 54 C80 42 72 36 60 36 C48 36 41 42 37 54 Z' }[L.style] || '';
      o.push(`<path d="${top}" fill="${H}"/>`);
      if (L.style === 'curly') o.push([[44, 30], [52, 25], [62, 24], [72, 27], [79, 35]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="5.6" fill="${H}"/>`).join(''));
    }
  }
  if (hatOn) o.push(`<g transform="translate(0 6) rotate(-7 60 30)"><path d="M35 33 C35 25 46 20 60 20 C74 20 86 24 86 31 L86 38 C80 42 42 43 35 40 Z" fill="${accent}"/><ellipse cx="60.5" cy="24.5" rx="25.5" ry="5.4" fill="${shade(accent, 1.12)}"/><path d="M35 34 C45 37.6 76 37.6 86 33" stroke="${shade(accent, 0.72)}" stroke-width="2" fill="none"/><path d="M38 38.5 C48 41 74 41 84 37" stroke="#fff" stroke-opacity=".18" stroke-width="1" fill="none"/><rect x="32.6" y="30" width="5.2" height="7.4" rx="1.2" fill="${shade(accent, 0.85)}" stroke="#d8b552" stroke-width=".9"/></g>
   <path d="M38 37 C33 48 33 62 36 76 C38 88 34 104 40 128 L28 128 C24 106 30 88 28 74 C26 58 28 45 36 36 Z" fill="#f7f3ea"/><path d="M34 46 C31 60 32 74 33 86" stroke="#ddd5c4" stroke-width="1" fill="none"/>`);
  if (L.cap && p.role === 'pilot') o.push(`<path d="M34 42 C36 25 50 19 62 19 C76 19 87 27 86 42 Z" fill="#1b2540"/><path d="M32 42 L88 42 L86 47 L34 47 Z" fill="#0e1524"/><path d="M40 47 C48 52.5 72 52.5 80 47 Z" fill="#0b0f19"/><path d="M53 33 L60 29 L67 33 L60 37 Z" fill="#d8b552"/><rect x="34" y="40" width="52" height="2.4" fill="#d8b552"/>`);
  // ---- face ----
  const by = L.cap && p.role === 'pilot' ? 54.5 : 53, bc = shade(hc === '#9a9a96' ? '#5d5d5a' : hc, 0.9);
  const brow = f ? `M43.5 ${by + .4} C46.5 ${by - 3.2} 52 ${by - 3.6} 56 ${by - 1} C52 ${by - 2.2} 47 ${by - 1.8} 43.5 ${by + .4} Z` : `M43 ${by + 1} C46.5 ${by - 2.8} 52 ${by - 3} 56.5 ${by - .4} L56 ${by + 1.2} C52 ${by - .8} 47 ${by - .4} 43 ${by + 1} Z`;
  o.push(`<path d="${brow}" fill="${bc}"/><path d="${mir(brow)}" fill="${bc}"/>`);
  const eye = 'M44.6 60.4 C46.6 58 53 57.7 55.6 60.2 C53.2 62.1 47 62.3 44.6 60.4 Z';
  const lid = f ? 'M43.8 60.6 C46 57.6 53 57.2 56 59.9 L57.2 59' : 'M44.2 60.4 C46.4 57.8 53 57.5 55.8 60';
  const crease = 'M45 57.6 C48 55.2 53 55 55.6 57.2';
  for (const m of [d => d, mir]) {
    const cx = m === mir ? 70 : 50;
    o.push(`<path d="${m(eye)}" fill="#f7f3ef"/><circle cx="${cx + .1}" cy="60" r="2.05" fill="#4a2e19"/><circle cx="${cx + .1}" cy="60" r=".95" fill="#0d0805"/><circle cx="${cx + .8}" cy="59.3" r=".55" fill="#fff"/>
     <path d="${m(lid)}" stroke="#16100c" stroke-width="${f ? 1.5 : 1.1}" fill="none" stroke-linecap="round"/><path d="${m(crease)}" stroke="${shade(s, 0.72)}" stroke-width=".6" fill="none" opacity=".7"/>${f ? `<path d="${m(crease)}" stroke="${shade(s, 0.7)}" stroke-width="1.6" fill="none" opacity=".25"/>` : ''}`);
  }
  o.push(`<path d="M58.4 63 C58 67 57 69.4 56.6 70.6" stroke="${shade(s, 0.78)}" stroke-width=".8" fill="none" stroke-linecap="round" opacity=".7"/><path d="M56 70.8 C57 72.8 59 72.4 60 73 C61 72.4 63 72.8 64 70.8" stroke="${shade(s, 0.68)}" stroke-width=".9" fill="none" stroke-linecap="round"/><ellipse cx="58" cy="71.9" rx=".9" ry=".5" fill="${shade(s, 0.5)}"/><ellipse cx="62" cy="71.9" rx=".9" ry=".5" fill="${shade(s, 0.5)}"/><ellipse cx="60.6" cy="69.6" rx="1.3" ry="1" fill="#fff" opacity=".12"/>`);
  if (f) o.push(`<ellipse cx="46.5" cy="71" rx="5" ry="3" fill="#e0606a" opacity=".13"/><ellipse cx="73.5" cy="71" rx="5" ry="3" fill="#e0606a" opacity=".13"/>`);
  if (smile) o.push(`<path d="M53 78.2 C56 79.4 64 79.4 67 78.2 C65.4 82.6 54.6 82.6 53 78.2 Z" fill="#5a1f1f"/><path d="M54.4 78.9 C57.5 79.9 62.5 79.9 65.6 78.9 C65 80.3 55 80.3 54.4 78.9 Z" fill="#fbfaf6"/><path d="M52.4 78 C55 76.4 58 76.2 60 77.1 C62 76.2 65 76.4 67.6 78 C64 79 56 79 52.4 78 Z" fill="${lip}"/><path d="M53 78.3 C55 82.2 65 82.2 67 78.3 C66 83.8 54 83.8 53 78.3 Z" fill="${lip}"/><path d="M57.5 82.2 C59 82.7 61 82.7 62.5 82.2" stroke="#fff" stroke-opacity=".25" stroke-width=".7" fill="none"/><path d="M51.6 77.6 C52 78.4 52.4 78.8 53 78.9 M68.4 77.6 C68 78.4 67.6 78.8 67 78.9" stroke="${shade(s, 0.72)}" stroke-width=".6" fill="none"/>`);
  else o.push(`<path d="M53.5 79.6 C56 77.6 58.4 77.4 60 78.4 C61.6 77.4 64 77.6 66.5 79.6 C63 80.4 57 80.4 53.5 79.6 Z" fill="${lip}"/><path d="M53.5 79.6 C57 80.6 63 80.6 66.5 79.6 C64.5 83.6 55.5 83.6 53.5 79.6 Z" fill="${shade(lip, 1.08)}"/><path d="M57 81.8 C59 82.4 61 82.4 63 81.8" stroke="#fff" stroke-opacity=".25" stroke-width=".8" fill="none"/>`);
  if (L.beard && !f) o.push(`<path d="M40.5 66 C42 86 51 93.5 60 93.5 C69 93.5 78 86 79.5 66 C77 76 71 84.6 60 85.4 C49 84.6 43 76 40.5 66 Z" fill="url(#${k}h)" opacity=".95"/><path d="M52 77.2 C56 75.4 64 75.4 68 77.2 C64 76.6 56 76.6 52 77.2 Z" fill="${hc}"/>`);
  if (L.glasses) o.push(`<g fill="none" stroke="#1b1b1b" stroke-width="1.4"><rect x="42.5" y="55.5" width="15" height="10.5" rx="4"/><rect x="62.5" y="55.5" width="15" height="10.5" rx="4"/><path d="M57.5 59.5 C59 58.4 61 58.4 62.5 59.5 M42.5 59 L39.5 58 M77.5 59 L80.5 58"/></g><g fill="#fff" opacity=".12"><rect x="43.5" y="56.5" width="6" height="8.5" rx="3"/><rect x="63.5" y="56.5" width="6" height="8.5" rx="3"/></g>`);
  return `<svg viewBox="0 0 120 140" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Portrait of ${p.name.replace(/[<&>"]/g, '')}">${o.join('')}</svg>`;
}
window.Staff = { make, letter, portrait, REASONS, UNIFORMS };
})();
