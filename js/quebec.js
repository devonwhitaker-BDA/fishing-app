// Quebec sport-fishing rules. Each zone file (data/quebec/zone-<slug>.json) lists rules verbatim from the
// official "Periods, limits and exceptions" page, with every period also given as ISO dates.
import { coreName } from './regs.js';

// slug, label, and the id the official site uses for the zone (not always the zone number).
export const QC_ZONES = [
  ['1', 'Zone 1', 1], ['2', 'Zone 2', 2], ['3', 'Zone 3', 3], ['4', 'Zone 4', 4], ['5', 'Zone 5', 5],
  ['6', 'Zone 6', 6], ['7', 'Zone 7', 7], ['8', 'Zone 8', 8], ['9', 'Zone 9', 9], ['10', 'Zone 10', 10],
  ['11', 'Zone 11', 11], ['12', 'Zone 12', 12], ['13e', 'Zone 13 east', 13], ['13w', 'Zone 13 west', 14],
  ['14', 'Zone 14', 15], ['15', 'Zone 15', 16], ['16', 'Zone 16', 17], ['17', 'Zone 17', 18], ['18', 'Zone 18', 19],
  ['19n', 'Zone 19 north', 3063], ['19sa', 'Zone 19 south, part A', 2652], ['19sb', 'Zone 19 south, part B', 2653],
  ['20', 'Zone 20', 22], ['21', 'Zone 21', 23], ['22n', 'Zone 22 north', 24], ['22s', 'Zone 22 south', 25],
  ['23n', 'Zone 23 north', 26], ['23s', 'Zone 23 south', 27], ['24', 'Zone 24', 28], ['25', 'Zone 25', 29],
  ['26', 'Zone 26', 30], ['27', 'Zone 27', 31], ['28', 'Zone 28', 32], ['29', 'Zone 29', 33],
].map(([slug, name, id]) => ({ slug, name, id }));

export const qcZone = slug => QC_ZONES.find(z => z.slug === String(slug)) || null;
export const qcZoneNumber = slug => String(slug).match(/^\d+/)?.[0] ?? '';

// Which species labels on the Quebec pages cover each species in the app.
const MATCH = {
  lmb: s => /\bbass\b/i.test(s) && !/striped/i.test(s),
  smb: s => /\bbass\b/i.test(s) && !/striped/i.test(s),
  wal: s => /walleye/i.test(s),
  pik: s => /\bpike\b/i.test(s),
  mus: s => /muskellunge/i.test(s),
  cra: s => /crappie/i.test(s),
  blu: s => /sunfish|bluegill/i.test(s),
  per: s => /\bperch\b/i.test(s),
  cat: s => /catfish|bullhead/i.test(s),
  lkt: s => /lake trout/i.test(s),
  brk: s => /brook trout/i.test(s),
  tro: s => /rainbow trout|brown trout/i.test(s),
};

const iso = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
export const parseISO = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
const nextDay = s => { const d = parseISO(s); d.setDate(d.getDate() + 1); return iso(d); };
const prohibited = r => /prohibited|interdite/i.test(r.limit);

// Rules for a species in a zone. Falls back to the "Other species" rows when the species isn't named.
// Returns { rules, viaOther }.
export function qcRulesFor(zone, spKey) {
  const all = zone?.rules || [];
  const m = MATCH[spKey] || (() => false);
  const allSp = all.filter(r => /^all species$/i.test(r.species));
  const named = all.filter(r => m(r.species));
  if (named.length) return { rules: [...allSp, ...named], viaOther: false };
  return { rules: [...allSp, ...all.filter(r => /^other species$/i.test(r.species))], viaOther: true };
}

// Is fishing for this species open on `today`? Quebec periods are explicit dates, so no guessing.
// Returns { state: 'open'|'closed'|'unknown', until, opens, active } (dates as Date).
export function qcStatus(rules, today, seasonEnd = '2027-03-31') {
  const t = iso(today);
  if (!rules.length) return { state: 'unknown' };
  if (t > seasonEnd || t < '2026-04-01') return { state: 'unknown', outside: true };
  const active = rules.filter(r => r.from <= t && t <= r.to);
  if (active.some(prohibited)) return { state: 'closed', active, allYear: active.some(r => prohibited(r) && r.from <= '2026-04-01' && r.to >= seasonEnd) };
  const open = rules.filter(r => !prohibited(r));
  const now = open.filter(r => r.from <= t && t <= r.to);
  if (now.length) {
    // extend through back-to-back periods (e.g. May 10–31 then June 1 onward)
    let end = now.reduce((a, r) => (r.to > a ? r.to : a), t);
    for (let grew = true; grew;) {
      grew = false;
      for (const r of open) if (r.from <= nextDay(end) && r.to > end) { end = r.to; grew = true; }
    }
    return { state: 'open', active: now, until: parseISO(end), allYear: end >= seasonEnd && now.some(r => r.from <= '2026-04-01') };
  }
  const later = open.filter(r => r.from > t).sort((a, b) => a.from.localeCompare(b.from))[0];
  return { state: 'closed', active: [], opens: later ? parseISO(later.from) : null };
}

// Water-body exceptions whose name matches the place. They override the zone rules there.
export function qcExceptions(zone, place) {
  if (!zone?.exceptions?.length || !place?.name) return [];
  const core = coreName(place.name);
  if (core.length < 3) return [];
  const re = new RegExp(`(^|[^a-z])${core.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}([^a-z]|$)`);
  return zone.exceptions.filter(x => re.test(coreName(x.name.split(/[,(]/)[0])) || re.test(coreName(x.name)));
}

export const qcExceptionUrl = (zone, x) => x.idEndro
  ? `https://peche.faune.gouv.qc.ca/regpec/en/Info/Reglements?Id_Endro=${x.idEndro}&Id_Zone=${zone.idZone}`
  : zone.source;
export const qcZoneInfoUrl = slug => `https://www.quebec.ca/en/tourism-recreation-sport/sporting-and-outdoor-activities/sport-fishing/zones-periods/particular-rules/zone-${qcZoneNumber(slug)}`;
export const QC_MAP_URL = 'https://peche.faune.gouv.qc.ca/regpec/carteinteractive/en';
