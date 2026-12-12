// "Where to fish" logic — pure geometry, no DOM. Tested in test/spots.test.js.
// Coordinates in GeoJSON order: [lon, lat].

const FT = 0.3048;

// "10–25 ft" → [10, 25]; "8 ft" → [5, 11]; null if no depth in the text.
export function parseDepthFt(text) {
  if (!text) return null;
  let m = text.match(/(\d+(?:\.\d+)?)\s*[–-]\s*(\d+(?:\.\d+)?)\s*ft/);
  if (m) return [+m[1], +m[2]];
  m = text.match(/(\d+(?:\.\d+)?)\s*ft/);
  if (m) return [Math.max(0, +m[1] - 3), +m[1] + 3];
  return null;
}
export const ftToM = ft => ft * FT;

// Local flat projection around a reference point, in metres.
export function projector(lat0, lon0) {
  const kx = Math.cos(lat0 * Math.PI / 180) * 111320, ky = 110540;
  return {
    to: ([lon, lat]) => [(lon - lon0) * kx, (lat - lat0) * ky],
    from: ([x, y]) => [lon0 + x / kx, lat0 + y / ky],
  };
}

const rings = geom => !geom ? [] : geom.type === 'Polygon' ? geom.coordinates.map((r, i) => ({ r, hole: i > 0 }))
  : geom.type === 'MultiPolygon' ? geom.coordinates.flatMap(p => p.map((r, i) => ({ r, hole: i > 0 }))) : [];

const signedArea = pts => pts.reduce((s, p, i) => { const q = pts[(i + 1) % pts.length]; return s + p[0] * q[1] - q[0] * p[1]; }, 0) / 2;

// Direction the wind blows TOWARD, as a unit vector [east, north]. windFromDeg is meteorological (0 = from north).
export function windVector(windFromDeg) {
  const t = (windFromDeg + 180) * Math.PI / 180;
  return [Math.sin(t), Math.cos(t)];
}

// Shoreline stretches the wind is blowing into. Returns arrays of [lon, lat] polylines.
export function windShore(outline, windFromDeg, windKmh, minKmh = 8) {
  if (!outline || windFromDeg == null || !(windKmh >= minKmh)) return [];
  const all = rings(outline);
  if (!all.length) return [];
  const outer = all.filter(r => !r.hole).flatMap(r => r.r);
  const c = outer.reduce((a, p) => [a[0] + p[0] / outer.length, a[1] + p[1] / outer.length], [0, 0]);
  const P = projector(c[1], c[0]);
  const w = windVector(windFromDeg);
  const pts = outer.map(P.to);
  const radius = Math.max(1, ...pts.map(p => Math.hypot(p[0], p[1])));
  const lines = [];
  for (const { r, hole } of all) {
    const q = r.map(P.to);
    const ccw = signedArea(q) > 0;
    let cur = [];
    for (let i = 0; i < q.length - 1; i++) {
      const [x1, y1] = q[i], [x2, y2] = q[i + 1];
      const dx = x2 - x1, dy = y2 - y1, len = Math.hypot(dx, dy);
      if (len < 1) continue;
      // Right-hand normal points out of a CCW ring. Out of the water = out of the outer ring, into a hole (island).
      let n = [dy / len, -dx / len];
      if (ccw === hole) n = [-n[0], -n[1]];
      const facing = n[0] * w[0] + n[1] * w[1];
      const mx = (x1 + x2) / 2, my = (y1 + y2) / 2;
      const downwind = hole ? 1 : (mx * w[0] + my * w[1]) / radius;
      if (facing > 0.45 && downwind > 0.15) {
        if (!cur.length) cur.push(r[i]);
        cur.push(r[i + 1]);
      } else if (cur.length) { if (cur.length > 2) lines.push(cur); cur = []; }
    }
    if (cur.length > 2) lines.push(cur);
  }
  return lines;
}

// Evenly thin a list of points to at most n.
const thin = (a, n) => a.length <= n ? a : a.filter((_, i) => i % Math.ceil(a.length / n) === 0);

// Pick up to `count` likely spots. contours: [{depth: metres (positive), coords: [[lon,lat],...]}]
// band: [minM, maxM]. Returns [{lon, lat, score, reasons[]}]
export function pickSpots({ contours = [], band, shore = [], windKmh = 0, count = 3 }) {
  const [lo, hi] = band;
  let inBand = contours.filter(c => c.depth >= lo - 0.5 && c.depth <= hi + 0.5);
  let edge = null; // coarse charts (e.g. lines every 12 m): use the closest line and say which way the fish are
  if (!inBand.length && contours.length) {
    const gapTo = d => (d < lo ? lo - d : d - hi);
    const best = contours.reduce((m, c) => (gapTo(c.depth) < gapTo(m.depth) ? c : m)).depth;
    inBand = contours.filter(c => c.depth === best);
    edge = best > hi ? 'shallower' : 'deeper';
  }
  const top = edge ? Math.max(hi, inBand[0].depth) : hi;
  const deeper = contours.filter(c => c.depth >= top + 1);
  const all = contours.flatMap(c => c.coords);
  const ref = all[0] || shore[0]?.[0];
  if (!ref) return [];
  const P = projector(ref[1], ref[0]);
  const cand = thin(inBand.flatMap(c => c.coords.map(p => ({ p, xy: P.to(p), depth: c.depth }))), 700);
  const deep = thin(deeper.flatMap(c => c.coords.map(P.to)), 3000);
  const sh = thin(shore.flat().map(P.to), 2000);
  const near = (xy, set) => set.reduce((m, q) => Math.min(m, Math.hypot(xy[0] - q[0], xy[1] - q[1])), Infinity);

  let scored;
  if (cand.length) {
    scored = cand.map(c => {
      const reasons = [edge
        ? `${c.depth.toFixed(1)} m (${Math.round(c.depth / FT)} ft) line — the closest the chart has; fish should be a bit ${edge}${edge === 'shallower' ? ', between this line and shore' : ''}`
        : `${c.depth.toFixed(1)} m (${Math.round(c.depth / FT)} ft) — the depth fish should be at`];
      let s = 0.2;
      if (deep.length) {
        const d = near(c.xy, deep);
        const steep = Math.max(0, 1 - d / 400);
        if (steep > 0.4) reasons.push('Next to a steep drop-off into deeper water');
        s += steep;
      }
      if (sh.length) {
        const d = near(c.xy, sh);
        const wind = Math.max(0, 1 - d / 1500) * (windKmh >= 12 ? 1.2 : 0.8);
        if (wind > 0.3) reasons.push('Near the shore the wind is blowing into, where baitfish get pushed');
        s += wind;
      }
      return { p: c.p, xy: c.xy, score: s, reasons };
    });
  } else if (sh.length) {
    scored = thin(shore.flat(), 400).map(p => ({ p, xy: P.to(p), score: 1, reasons: ['On the shore the wind is blowing into, where baitfish get pushed'] }));
  } else return [];

  const span = Math.max(...scored.map(s => Math.hypot(s.xy[0], s.xy[1])), 1);
  const gap = Math.max(400, span * 0.12);
  const out = [];
  for (const s of scored.sort((a, b) => b.score - a.score)) {
    if (out.length === count) break;
    if (out.every(o => Math.hypot(o.xy[0] - s.xy[0], o.xy[1] - s.xy[1]) >= gap)) out.push(s);
  }
  return out.map(s => ({ lon: s.p[0], lat: s.p[1], score: s.score, reasons: s.reasons }));
}
