// Bundled lake depth charts (built by scripts/build_depth.py into data/depth/).
// index.json rows: [id, name, prov, west, south, east, north, year]

let indexP = null;
export function depthIndex() {
  if (!indexP) indexP = fetch('data/depth/index.json').then(r => (r.ok ? r.json() : null)).catch(() => null);
  return indexP;
}

const lakeCache = new Map();
function loadLakeFile(id) {
  if (!lakeCache.has(id)) lakeCache.set(id, fetch(`data/depth/lakes/${id}.json`).then(r => { if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.json(); }).catch(e => { lakeCache.delete(id); throw e; }));
  return lakeCache.get(id);
}

const rad = Math.PI / 180;
function distM(a, b) { // [lon, lat]
  const dx = (b[0] - a[0]) * Math.cos(a[1] * rad) * 111320, dy = (b[1] - a[1]) * 110540;
  return Math.hypot(dx, dy);
}
function ringsOf(g) {
  if (!g) return [];
  return g.type === 'Polygon' ? g.coordinates : g.type === 'MultiPolygon' ? g.coordinates.flat() : [];
}
export function insideOutline(pt, g) {
  let c = false;
  for (const ring of ringsOf(g)) {
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const [xi, yi] = ring[i], [xj, yj] = ring[j];
      if ((yi > pt[1]) !== (yj > pt[1]) && pt[0] < (xj - xi) * (pt[1] - yi) / (yj - yi) + xi) c = !c;
    }
  }
  return c;
}
function nearestContourM(pt, contours) {
  let best = Infinity;
  for (const [, line] of contours) for (const p of line) { const d = distM(pt, p); if (d < best) best = d; }
  return best;
}

// Pick the bundled lake at a point. reachM: how far from the water the point may be (GPS on shore).
// Returns null when no bundled index exists (so callers can fall back), or { found: false } / a lake.
export async function bundledLake(lat, lon, reachM = 600) {
  const idx = await depthIndex();
  if (!idx) return null;
  const pt = [lon, lat];
  const padLat = reachM / 110540, padLon = reachM / (111320 * Math.cos(lat * rad));
  const cands = idx.filter(r => lon >= r[3] - padLon && lon <= r[5] + padLon && lat >= r[4] - padLat && lat <= r[6] + padLat)
    .sort((a, b) => (a[5] - a[3]) * (a[6] - a[4]) - (b[5] - b[3]) * (b[6] - b[4]))
    .slice(0, 6);
  let fallback = null;
  for (const r of cands) {
    const f = await loadLakeFile(r[0]);
    if (f.o && insideOutline(pt, f.o)) return toLake(r, f);
    const d = nearestContourM(pt, f.c);
    if (!fallback || d < fallback.d) fallback = { d, r, f };
  }
  if (fallback && fallback.d <= Math.max(reachM, 1500)) return toLake(fallback.r, fallback.f);
  return { found: false };
}

function toLake(r, f) {
  return {
    found: true, id: r[0], name: f.n, prov: f.p, surveyYear: f.y,
    outline: f.o ? { name: f.n, surveyYear: f.y, geometry: f.o } : null,
    contours: f.c.map(([depth, coords]) => ({ depth, coords })),
  };
}
