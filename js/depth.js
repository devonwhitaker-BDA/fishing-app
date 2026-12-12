// Bundled lake depth charts (built by scripts/build_depth.py into data/depth/).
// index.json rows: [id, name, prov, west, south, east, north, year]

let indexP = null, indexRows = null;
export function depthIndex() {
  if (!indexP) indexP = fetch('data/depth/index.json').then(r => (r.ok ? r.json() : null)).then(j => (indexRows = j)).catch(() => null);
  return indexP;
}

// Quebec lakes whose government chart is only a scanned PDF (data/depth/pdfs.json):
// rows [id, name, west, south, east, north, pdf_url, year]
let pdfP = null, pdfRows = null;
export function pdfIndex() {
  if (!pdfP) pdfP = fetch('data/depth/pdfs.json').then(r => (r.ok ? r.json() : [])).then(j => (pdfRows = j)).catch(() => (pdfRows = []));
  return pdfP;
}
// The PDF chart for the lake at a point (smallest lake box that holds it), once pdfIndex() has loaded.
export function pdfNear(lat, lon, padM = 300) {
  if (!pdfRows) return null;
  const padLat = padM / 110540, padLon = padM / (111320 * Math.cos(lat * Math.PI / 180));
  const hits = pdfRows.filter(r => lon >= r[2] - padLon && lon <= r[4] + padLon && lat >= r[3] - padLat && lat <= r[5] + padLat);
  hits.sort((a, b) => (a[4] - a[2]) * (a[5] - a[3]) - (b[4] - b[2]) * (b[5] - b[3]));
  const r = hits[0];
  return r ? { id: r[0], name: r[1], url: r[6], year: r[7] } : null;
}

const norm = t => String(t || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
// Saved charts of other lakes with exactly this name (index must already be loaded). For "wrong Lac Grand" hints.
export function chartsNamed(name) {
  const n = norm(name);
  return n && indexRows ? indexRows.filter(r => norm(r[1]) === n) : [];
}

// Quick check for the search list: is there a saved chart whose box holds this point (padded by padM)?
export async function chartNear(lat, lon, padM = 600) {
  const idx = await depthIndex();
  if (!idx) return null;
  const padLat = padM / 110540, padLon = padM / (111320 * Math.cos(lat * Math.PI / 180));
  const hits = idx.filter(r => lon >= r[3] - padLon && lon <= r[5] + padLon && lat >= r[4] - padLat && lat <= r[6] + padLat);
  return hits.find(r => r[8] !== 'img') || hits[0] || null;
}

// Mark each search result with chart (true/false/null when unknown) and put charted lakes first among water results.
export async function markCharts(rows) {
  await pdfIndex();
  const kind = async r => {
    if (!r.water) return false;
    const row = await chartNear(r.lat, r.lon);
    if (row) return row[8] === 'img' ? 'pdf' : true;
    return pdfNear(r.lat, r.lon) ? 'pdf' : false;
  };
  const out = await Promise.all(rows.map(async r => ({ ...r, chart: await kind(r) })));
  const idx = await depthIndex();
  if (!idx) return rows.map(r => ({ ...r, chart: null }));
  const rank = c => (c === true ? 2 : c === 'pdf' ? 1 : 0);
  return out.map((r, i) => [r, i]).sort((a, b) => (b[0].water - a[0].water) || (rank(b[0].chart) - rank(a[0].chart)) || a[1] - b[1]).map(x => x[0]);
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
    deepest: (f.f || []).map(([lon, lat, depth]) => ({ lon, lat, depth })),
    computed: f.k === 'pts',
    pdf: f.pdf || null,
    img: f.img || null,
  };
}
