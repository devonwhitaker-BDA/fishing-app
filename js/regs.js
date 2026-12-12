// Ontario fishing regulations helpers — pure functions, tested in test/regs.test.js.
// Season text is kept verbatim from ontario.ca; this file only interprets it.

const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];
const DAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
const NTH = { 1: 1, 2: 2, 3: 3, 4: 4, first: 1, '1st': 1, second: 2, '2nd': 2, third: 3, '3rd': 3, fourth: 4, '4th': 4, last: -1 };

// Local-date helpers (never toISOString: dates here are calendar days, not instants).
const day = (y, m, d) => new Date(y, m, d);
export const sameDay = (a, b) => a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();

function nthWeekday(year, month, weekday, n) {
  if (n === -1) {
    const last = day(year, month + 1, 0);
    return day(year, month, last.getDate() - ((last.getDay() - weekday + 7) % 7));
  }
  const first = day(year, month, 1);
  return day(year, month, 1 + ((weekday - first.getDay() + 7) % 7) + (n - 1) * 7);
}

// Resolve one date phrase for a given year. Returns a Date or null if not understood.
export function resolveDate(text, year) {
  let t = text.trim().toLowerCase().replace(/\s+/g, ' ').replace(/^the /, '');
  if (t === 'labour day') return nthWeekday(year, 8, 1, 1);
  let ld = t.match(/^last day (?:in|of) (\w+)$/);
  if (ld && MONTHS.includes(ld[1])) return day(year, MONTHS.indexOf(ld[1]) + 1, 0);
  let m = t.match(/^(\w+) before (.+)$/);
  if (m && DAYS.includes(m[1])) {
    const ref = resolveDate(m[2], year);
    if (!ref) return null;
    const back = (ref.getDay() - DAYS.indexOf(m[1]) + 7) % 7 || 7;
    return day(ref.getFullYear(), ref.getMonth(), ref.getDate() - back);
  }
  m = t.match(/^(first|1st|second|2nd|third|3rd|fourth|4th|last|[1-4]) (\w+) (?:in|of) (\w+)$/);
  if (m && DAYS.includes(m[2]) && MONTHS.includes(m[3])) return nthWeekday(year, MONTHS.indexOf(m[3]), DAYS.indexOf(m[2]), NTH[m[1]]);
  m = t.match(/^(\w+) (\d{1,2})$/);
  if (m && MONTHS.includes(m[1])) return day(year, MONTHS.indexOf(m[1]), +m[2]);
  return null;
}

// Parse a season string into ranges for a year.
// Returns { kind: 'open' | 'closed' | 'ranges' | 'unknown', ranges: [{start, end, text}] }
export function parseSeason(text, year) {
  if (!text) return { kind: 'unknown', ranges: [] };
  const t = text.trim().toLowerCase();
  if (/^open all year/.test(t)) return { kind: 'open', ranges: [] };
  if (/^closed all year/.test(t)) return { kind: 'closed', ranges: [] };
  if (/^zone-wide seasons apply/.test(t)) return { kind: 'zonewide', ranges: [] };
  const clean = text.replace(/\([^)]*\)/g, ' ').replace(/^\s*open\s+(from\s+)?/i, '').trim();
  const parts = clean.split(/\s+and\s+(?:from\s+)?/i);
  const ranges = [];
  for (const p of parts) {
    const m = p.replace(/^from\s+/i, '').split(/\s+to\s+/i);
    if (m.length !== 2) return { kind: 'unknown', ranges: [] };
    const start = resolveDate(m[0], year), end = resolveDate(m[1], year);
    if (!start || !end) return { kind: 'unknown', ranges: [] };
    ranges.push({ start, end, text: p.trim() });
  }
  return { kind: 'ranges', ranges };
}

const inRange = (d, r) => {
  const x = day(d.getFullYear(), d.getMonth(), d.getDate());
  return r.start <= r.end ? x >= r.start && x <= r.end : x >= r.start || x <= r.end;
};

// Is the season open on `date`? Returns { state: 'open'|'closed'|'unknown', until?, opens? }
export function seasonStatus(text, date = new Date()) {
  const y = date.getFullYear();
  const p = parseSeason(text, y);
  if (p.kind === 'open') return { state: 'open', allYear: true };
  if (p.kind === 'closed') return { state: 'closed', allYear: true };
  if (p.kind === 'unknown' || p.kind === 'zonewide') return { state: p.kind === 'zonewide' ? 'zonewide' : 'unknown' };
  const cur = p.ranges.find(r => inRange(date, r));
  if (cur) return { state: 'open', until: cur.end };
  const later = p.ranges.filter(r => r.start > date).sort((a, b) => a.start - b.start)[0];
  const opens = later ? later.start : parseSeason(text, y + 1).ranges.sort((a, b) => a.start - b.start)[0]?.start;
  return { state: 'closed', opens };
}

// "S-6 and C-2; not more than 1 greater than 46 centimetres" → { sport, cons, rest }
export function parseLimits(text) {
  if (!text) return null;
  const s = text.match(/S-(\d+)/), c = text.match(/C-(\d+)/);
  return { sport: s ? +s[1] : null, cons: c ? +c[1] : null, text };
}

// App species key → regulation species-name patterns.
export const REG_NAMES = {
  lmb: /largemouth/i, smb: /smallmouth/i, wal: /walleye/i, pik: /northern pike/i, mus: /muskellunge/i,
  cra: /crappie/i, blu: /sunfish/i, per: /yellow perch/i, cat: /channel catfish/i,
  lkt: /^lake trout/i, brk: /brook trout/i, tro: /rainbow trout|brown trout/i,
};

export function speciesRules(zone, spKey) {
  if (!zone) return [];
  const re = REG_NAMES[spKey];
  return zone.species.filter(s => re.test(s.name));
}

export function aggregateFor(zone, spKey) {
  if (!zone) return [];
  const trout = ['lkt', 'brk', 'tro'].includes(spKey);
  const bass = ['lmb', 'smb'].includes(spKey);
  return (zone.aggregate || []).filter(a => (trout && /trout|salmon/i.test(a.name)) || (bass && /bass/i.test(a.name)));
}

// Distance in km between two points.
export function km(a, b) {
  const R = 6371, rad = Math.PI / 180;
  const dLat = (b.lat - a.lat) * rad, dLon = (b.lon - a.lon) * rad;
  const x = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(x));
}

const norm = s => (s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[’']/g, '').replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim();

// The core name of a waterbody: "Lake Simcoe" / "Simcoe Lake" → "simcoe"
export function coreName(s) {
  const n = norm(s).split(' - ')[0];
  return n.replace(/\b(lake|lac|river|riviere|fleuve|creek|bay|pond|reservoir|the|of|des|du|de|la|le|aux|au)\b/g, ' ').replace(/\s+/g, ' ').trim();
}

// Find exceptions and sanctuaries in a zone that may apply to a place.
// place: { name, lat, lon }. Match on name (core name contained at the start of the entry) or within radiusKm.
export function findExceptions(zone, place, spKey, radiusKm = 4) {
  if (!zone || !place) return [];
  const core = coreName(place.name);
  const hit = (name, lat, lon) => {
    if (core.length >= 3) {
      const entry = coreName((name || '').split(' - ')[0].split(',')[0].split('(')[0]);
      if (entry && (entry === core || entry.startsWith(core + ' ') || core.startsWith(entry + ' '))) return 'name';
    }
    if (Number.isFinite(lat) && Number.isFinite(lon) && Number.isFinite(place.lat) && km(place, { lat, lon }) <= radiusKm) return 'near';
    return null;
  };
  const re = spKey ? REG_NAMES[spKey] : null;
  const out = [];
  for (const w of zone.waterbodyExceptions || []) {
    const why = hit(w.name, w.lat, w.lon);
    if (!why) continue;
    const rules = w.rules.filter(r => !r.species || !re || re.test(r.species) || /all species/i.test(r.species));
    out.push({ type: 'waterbody', name: w.name, why, rules, other: rules.length ? [] : w.rules.map(r => r.species).filter(Boolean) });
  }
  for (const e of zone.speciesExceptions || []) {
    if (re && !re.test(e.species)) continue;
    for (const w of e.waters || []) {
      const why = hit(w.name, w.lat, w.lon);
      if (why) out.push({ type: 'species', name: w.name, why, rules: [{ species: e.species, season: e.season, limits: e.limits, text: [e.title, e.text].filter(Boolean).join(' — ') }] });
    }
  }
  for (const s of zone.sanctuaries || []) {
    const why = hit(s.name, s.lat, s.lon);
    if (why) out.push({ type: 'sanctuary', name: s.name, why, rules: [{ species: null, season: null, limits: null, text: ['Fish sanctuary — no fishing', s.dates, s.text].filter(Boolean).join(': ') }] });
  }
  return out;
}

export function fmtDate(d) {
  return d ? d.toLocaleDateString(undefined, { month: 'long', day: 'numeric', year: d.getFullYear() !== new Date().getFullYear() ? 'numeric' : undefined }) : '';
}
