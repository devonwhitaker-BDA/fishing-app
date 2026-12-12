// Pure recommendation logic — no DOM, no network. Tested in test/engine.test.js.
import { SPECIES } from './lures.js';

export const cToF = c => c * 9 / 5 + 32;
export const fToC = f => (f - 32) * 5 / 9;

// Typical surface-water °C by month for a mid-latitude lake (used when there is no weather data).
const MONTH_WATER_C = [1, 1.5, 3, 8, 14, 20, 24, 23, 19, 13, 7, 3];
export function monthWaterC(month, lat = 45) {
  const m = lat < 0 ? (month + 6) % 12 : month;
  return MONTH_WATER_C[m];
}

// Water lags air: weighted mean of recent daily mean AIR temps (°C), recent days weigh more.
export function estimateWaterC(dailyMeansC) {
  const v = dailyMeansC.filter(x => Number.isFinite(x));
  if (!v.length) return null;
  let s = 0, w = 0;
  v.forEach((t, i) => { const k = i + 1; s += t * k; w += k; });
  return Math.max(0.5, s / w);
}

// Pressure trend from a series of hourly pressures (hPa), oldest → newest.
export function pressureTrend(p, cloud = 50) {
  const v = p.filter(Number.isFinite);
  if (v.length < 4) return { trend: 'steady', delta: 0, front: false };
  const now = v[v.length - 1], then = v[Math.max(0, v.length - 13)];
  const delta = now - then;
  const trend = delta > 2 ? 'rising' : delta < -2 ? 'falling' : 'steady';
  return { trend, delta, front: delta > 4 && cloud < 40 };
}

export function skyFromCloud(c) { return c < 30 ? 'sun' : c < 70 ? 'part' : 'over'; }

// Season flag by month, hemisphere-aware.
export function seasonOf(month, lat = 45) {
  const m = lat < 0 ? (month + 6) % 12 : month;
  if (m >= 2 && m <= 5) return 'spr';
  if (m >= 8 && m <= 10) return 'fall';
  if (m === 11 || m <= 1) return 'win';
  return 'sum';
}

export function moonAge(date) {
  const ref = Date.UTC(2000, 0, 6, 18, 14);
  const d = (date.getTime() - ref) / 86400000;
  return ((d % 29.530588) + 29.530588) % 29.530588;
}
export function moonName(age) {
  const n = ['New moon', 'Waxing crescent', 'First quarter', 'Waxing gibbous', 'Full moon', 'Waning gibbous', 'Last quarter', 'Waning crescent'];
  return n[Math.round(age / 29.530588 * 8) % 8];
}

// Light level at a given hour (hours since local midnight; may exceed 24 for tomorrow).
export function lightAt(h, sun, cloud = 0, rain = 0) {
  const ev = [sun.rise, sun.set, sun.rise2 + 24, sun.set2 + 24];
  const night = h < sun.rise - 0.5 || (h > sun.set + 0.5 && h < sun.rise2 + 24 - 0.5) || h > sun.set2 + 24 + 0.5;
  if (night) return 'night';
  const near = Math.min(...ev.map(e => Math.abs(h - e)));
  if (near <= 1.5 || cloud >= 70 || rain > 0.2) return 'low';
  return 'bright';
}

// Score one lure for the current conditions. Returns { score, why[] }.
export function scoreLure(l, ctx) {
  const T = ctx.waterF;
  const [t0, t1] = l.t;
  if (T < t0 - 3 || T > t1 + 3) return { score: -99, why: [] };
  const why = [];
  let s = 3;
  if (T < t0 || T > t1) s -= 2.5;
  else why.push(`Water around ${fmtT(T, ctx.unit)} is in its range (${fmtT(t0, ctx.unit)}–${fmtT(t1, ctx.unit)})`);
  const mid = (t0 + t1) / 2;
  s += 1 - Math.abs(T - mid) / ((t1 - t0) / 2 + 1);

  if (ctx.light === 'night') {
    if (l.n) { s += 2; why.push('Works after dark'); } else s -= 1;
  } else if (l.light === 'L') {
    if (ctx.light === 'low') { s += 2; why.push('Low light suits it'); } else s -= 1;
  } else if (l.light === 'B' && ctx.light === 'bright') { s += 1; why.push('Holds up in bright light'); }

  if (l.wind === 'W') {
    if (ctx.wind >= 10) { s += 1.5; why.push('Wind chop helps it'); } else if (ctx.wind < 5) s -= 0.5;
  } else if (l.wind === 'C') {
    if (ctx.wind < 8) { s += 1; why.push('Calm water suits it'); } else if (ctx.wind > 15) s -= 1;
  }

  if (l.clar.includes(ctx.clar[0])) s += 1; else s -= 0.5;

  if (ctx.front) {
    if (l.speed === 's') { s += 1.5; why.push('After a cold front fish want it slow'); } else if (l.speed === 'f') s -= 1;
  } else if (ctx.trend === 'falling') {
    if (l.speed === 'f') { s += 1.5; why.push('Falling pressure — fish chase'); } else if (l.speed === 'm') s += 0.75;
  } else if (ctx.trend === 'rising' && l.speed === 's') s += 0.75;

  if (l.se) {
    if (l.se === ctx.season) { s += 1.5; why.push(ctx.season === 'spr' ? 'A spring pattern' : 'A fall pattern'); } else s -= 1.5;
  }
  return { score: s, why };
}

export function recommend(spKey, ctx) {
  const sp = SPECIES[spKey];
  const pool = ctx.ice && sp.ice.length ? sp.ice : sp.lures;
  return pool
    .map(l => ({ lure: l, ...scoreLure(l, ctx) }))
    .filter(r => r.score > -50)
    .sort((a, b) => b.score - a.score)
    .map(r => ({ ...r, color: colorFor(r.lure, ctx), why: ctx.ice && pool === sp.ice ? ['Ice-fishing pattern', ...r.why] : r.why }));
}

const PAL = {
  gp: ['Green pumpkin', '#5d6b34', '#3a4421'], bb: ['Black and blue', '#1f2128', '#2f5fd0'],
  shad: ['Natural shad', '#cfd8dc', '#5f7380'], ch: ['Chartreuse and white', '#d7e63a', '#f5f7ef'],
  ft: ['Firetiger', '#e2d628', '#ff5b1f'], rc: ['Red craw', '#b3362b', '#e3893a'],
  bl: ['Black', '#1d1e22', '#8a8fa0'], wh: ['White', '#f1f3f0', '#b8c3c8'],
  perch: ['Perch', '#c8b73a', '#3f5d2a'], gold: ['Gold', '#d9a93a', '#8a5a1a'],
  silver: ['Silver', '#d4dade', '#7b8994'], wm: ['Watermelon', '#6d8f4e', '#c0d48a'],
};
const NOTE = {
  c: 'natural colours look real in clear water', s: 'bright colours and contrast show up in stained water',
  m: 'dark or loud colours give a strong silhouette in muddy water', n: 'a dark silhouette shows best at night',
};

export function colorFor(l, ctx) {
  if (l.col === 'live') return { name: 'Live or natural bait', a: '#c96d5a', b: '#8a4a3a', note: 'match what the fish eat locally' };
  const c = ctx.clar[0], night = ctx.light === 'night', low = ctx.light !== 'bright';
  const soft = ['worm', 'jig', 'tube'].includes(l.kind);
  let k;
  if (l.name.startsWith('White')) k = 'wh';
  else if (night) k = soft ? 'bb' : 'bl';
  else if (soft) k = c === 'c' ? (low ? 'bb' : 'gp') : c === 's' ? (low ? 'bb' : 'gp') : 'bb';
  else if (l.kind === 'spoon' || l.kind === 'inline') k = c === 'c' ? 'silver' : c === 's' ? 'gold' : 'ft';
  else if (l.kind === 'frog') k = c === 'c' ? 'wm' : 'bl';
  else if (c === 'c') k = low ? 'wh' : 'shad';
  else if (l.kind === 'crank' && ctx.season === 'spr' && ctx.waterF < 58) k = 'rc';
  else if (c === 's') k = low ? 'ft' : 'ch';
  else k = 'ft';
  const [name, a, b] = PAL[k];
  return { name, a, b, note: NOTE[night ? 'n' : c] };
}

export function depthFor(spKey, ctx) {
  const sp = SPECIES[spKey];
  if (ctx.ice) return 'Under the ice — see the depth on each pick';
  if (ctx.season === 'fall' && sp.fall && ctx.waterF < 68 && ctx.waterF > 45) return sp.fall;
  return (sp.depth.find(([max]) => ctx.waterF <= max) || sp.depth[sp.depth.length - 1])[1];
}

// Bite score (5–98) for one hour.
export function biteAt(spKey, base, hour) {
  const sp = SPECIES[spKey];
  const { h, sun, cloud, wind, trend, front, moon } = hour;
  const tags = [];
  let s = base;
  const ev = [sun.rise, sun.set, sun.rise2 + 24, sun.set2 + 24];
  const near = Math.min(...ev.map(e => Math.abs(h - e)));
  if (near <= 1) { s += 22; tags.push(h % 24 < 12 ? 'sunrise' : 'sunset'); } else if (near <= 2) s += 12;
  const light = lightAt(h, sun, cloud);
  if (light === 'night') { if (sp.night) { s += 10; tags.push('night bite'); } else s -= 15; }
  if (light === 'bright' && sp.shy) s -= 12 * (1 - cloud / 100);
  const transit = (12.5 + moon * 0.8412) % 24;
  const hh = h % 24;
  const cd = (a, b) => { const d = Math.abs(a - b) % 24; return Math.min(d, 24 - d); };
  if (cd(hh, transit) <= 1) { s += 12; tags.push('moon overhead'); } else if (cd(hh, transit + 12.42) <= 1) { s += 12; tags.push('moon underfoot'); }
  if (moon < 2 || moon > 27.5 || Math.abs(moon - 14.77) < 2) s += 5;
  if (front) s -= 10; else if (trend === 'falling') { s += 8; }
  if (wind >= 4 && wind <= 15) s += 4;
  if (sp.chop && wind >= 8 && wind <= 20) { s += 6; if (light !== 'night') tags.push('walleye chop'); }
  if (wind > 25) s -= 10;
  return { h, score: Math.round(Math.max(5, Math.min(98, s))), tags };
}

export function tempBase(spKey, waterF, ice) {
  const [lo, hi] = SPECIES[spKey].opt;
  if (ice) return 42;
  if (waterF >= lo && waterF <= hi) return 55;
  const d = waterF < lo ? lo - waterF : waterF - hi;
  return Math.max(12, 55 - d * 2.2);
}

export function biteLabel(s) { return s >= 75 ? 'Hot' : s >= 60 ? 'Good' : s >= 45 ? 'Fair' : 'Slow'; }

// Pick up to two best windows at least 3 h apart.
export function bestWindows(series) {
  const sorted = [...series].sort((a, b) => b.score - a.score);
  const out = [];
  for (const p of sorted) {
    if (out.length === 2) break;
    if (out.every(o => Math.abs(o.h - p.h) >= 3)) out.push(p);
  }
  return out.sort((a, b) => a.h - b.h);
}

export function fmtT(f, unit = 'C') {
  return unit === 'F' ? `${Math.round(f)}°F` : `${Math.round(fToC(f))}°C`;
}
export function fmtHour(h) {
  const x = ((Math.round(h) % 24) + 24) % 24;
  return x === 0 ? '12 am' : x === 12 ? '12 pm' : x < 12 ? `${x} am` : `${x - 12} pm`;
}
