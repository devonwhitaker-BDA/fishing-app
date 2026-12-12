// Network calls. All are free, keyless public APIs that allow browser requests.
//  - Weather:  Open-Meteo            https://open-meteo.com
//  - Places:   OpenStreetMap Nominatim https://nominatim.org (max 1 request/second; we only call on user action)
//  - FMZ:      Land Information Ontario ArcGIS service (Fisheries Management Zone layer)
//  - Quebec has no public zone-lookup service, so Quebec anglers pick their zone (remembered per spot).

const json = async (url, signal) => {
  const r = await fetch(url, { signal, headers: { Accept: 'application/json' } });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return r.json();
};

export async function getWeather(lat, lon, signal) {
  const q = new URLSearchParams({
    latitude: lat.toFixed(4), longitude: lon.toFixed(4),
    current: 'temperature_2m,cloud_cover,wind_speed_10m,wind_direction_10m,surface_pressure,precipitation,weather_code',
    hourly: 'temperature_2m,cloud_cover,wind_speed_10m,surface_pressure,precipitation',
    daily: 'temperature_2m_mean,sunrise,sunset',
    past_days: '10', forecast_days: '2', timezone: 'auto', wind_speed_unit: 'kmh',
  });
  return json(`https://api.open-meteo.com/v1/forecast?${q}`, signal);
}

export async function searchPlaces(text, signal) {
  const q = new URLSearchParams({ q: text, format: 'jsonv2', limit: '6', addressdetails: '1' });
  const rows = await json(`https://nominatim.openstreetmap.org/search?${q}`, signal);
  return rows.map(r => ({
    name: r.name || r.display_name.split(',')[0],
    detail: r.display_name,
    lat: +r.lat, lon: +r.lon,
    prov: provOf(r.address),
    osm: r.osm_type && r.osm_id ? r.osm_type[0].toUpperCase() + r.osm_id : null,
    water: r.category === 'natural' || r.category === 'water' || r.category === 'waterway' || /lake|water|river|reservoir|bay/.test(r.type),
  })).sort((a, b) => b.water - a.water);
}

export async function reversePlace(lat, lon, signal) {
  const q = new URLSearchParams({ lat, lon, format: 'jsonv2', zoom: '12', addressdetails: '1' });
  const r = await json(`https://nominatim.openstreetmap.org/reverse?${q}`, signal);
  return r && r.display_name ? { name: r.name || r.display_name.split(',')[0], detail: r.display_name, prov: provOf(r.address) } : null;
}

// "CA-QC" → "QC". Null when unknown.
function provOf(a) {
  const c = a && (a['ISO3166-2-lvl4'] || a['ISO3166-2-lvl3']);
  if (c && /^CA-/.test(c)) return c.slice(3);
  if (a && /qu[eé]bec/i.test(a.state || '')) return 'QC';
  if (a && /ontario/i.test(a.state || '')) return 'ON';
  return c ? c : null;
}

const LIO = 'https://ws.lioservices.lrc.gov.on.ca/arcgis2/rest/services/LIO_OPEN_DATA';

// Outline of the surveyed lake at (or within 400 m of) a point, from Ontario's Bathymetry Index.
// Returns { name, surveyYear, geometry } or null.
export async function lakeOutline(lat, lon, signal, distanceM = 400) {
  const q = new URLSearchParams({
    geometry: `${lon},${lat}`, geometryType: 'esriGeometryPoint', inSR: '4326',
    spatialRel: 'esriSpatialRelIntersects', distance: String(distanceM), units: 'esriSRUnit_Meter',
    outFields: 'PROJECT_NAME,SURVEY_YEAR', returnGeometry: 'true', outSR: '4326',
    maxAllowableOffset: '0.0003', geometryPrecision: '5', f: 'geojson',
  });
  const r = await json(`${LIO}/LIO_Open01/MapServer/31/query?${q}`, signal);
  const f = r.features && r.features.sort((a, b) => area(b.geometry) - area(a.geometry))[0];
  return f ? { name: f.properties.PROJECT_NAME, surveyYear: f.properties.SURVEY_YEAR, geometry: f.geometry } : null;
}
const area = g => { if (!g) return 0; const b = bbox(g); return (b[2] - b[0]) * (b[3] - b[1]); };

export function bbox(g) {
  const pts = g.type === 'Polygon' ? g.coordinates.flat() : g.type === 'MultiPolygon' ? g.coordinates.flat(2) : g.type === 'LineString' ? g.coordinates : g.coordinates.flat();
  return pts.reduce((b, [x, y]) => [Math.min(b[0], x), Math.min(b[1], y), Math.max(b[2], x), Math.max(b[3], y)], [Infinity, Infinity, -Infinity, -Infinity]);
}

// Lake outline from OpenStreetMap for a searched place (fallback outside the bathymetry index).
export async function osmOutline(osm, signal) {
  const q = new URLSearchParams({ osm_ids: osm, format: 'geojson', polygon_geojson: '1', polygon_threshold: '0.0003' });
  const r = await json(`https://nominatim.openstreetmap.org/lookup?${q}`, signal);
  const f = r.features && r.features[0];
  return f && /Polygon/.test(f.geometry.type) ? { name: f.properties.name, geometry: f.geometry } : null;
}

// Depth contours inside a bounding box [w, s, e, n]. Returns [{depth (m, positive), coords}].
export async function depthContours(b, signal) {
  const span = Math.max(b[2] - b[0], b[3] - b[1]);
  const q = new URLSearchParams({
    geometry: b.join(','), geometryType: 'esriGeometryEnvelope', inSR: '4326',
    spatialRel: 'esriSpatialRelIntersects', where: 'DEPTH < 0', outFields: 'DEPTH',
    returnGeometry: 'true', outSR: '4326', geometryPrecision: '5',
    maxAllowableOffset: String(Math.min(0.001, Math.max(0.00005, span / 2500))),
    resultRecordCount: '2000', f: 'geojson',
  });
  const r = await json(`${LIO}/LIO_Open01/MapServer/30/query?${q}`, signal);
  return (r.features || []).flatMap(f => {
    const d = -f.properties.DEPTH;
    const g = f.geometry;
    if (!g || !Number.isFinite(d)) return [];
    const lines = g.type === 'LineString' ? [g.coordinates] : g.type === 'MultiLineString' ? g.coordinates : [];
    return lines.map(coords => ({ depth: d, coords }));
  });
}

// Which Ontario Fisheries Management Zone contains this point? null if none (outside Ontario).
// Uses the zone boundaries saved with the app (data/ontario/fmz-zones.json); falls back to the live service.
let zonesP = null;
export async function lookupZone(lat, lon, signal) {
  if (!zonesP) zonesP = fetch('data/ontario/fmz-zones.json').then(r => (r.ok ? r.json() : null)).catch(() => null);
  const fc = await zonesP;
  if (fc && fc.features?.length) {
    const f = fc.features.find(f => insidePoly([lon, lat], f.geometry));
    return f ? f.properties.zone : null;
  }
  return lookupZoneLive(lat, lon, signal);
}
function insidePoly(pt, g) {
  const rings = g.type === 'Polygon' ? g.coordinates : g.type === 'MultiPolygon' ? g.coordinates.flat() : [];
  let c = false;
  for (const ring of rings) {
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const [xi, yi] = ring[i], [xj, yj] = ring[j];
      if ((yi > pt[1]) !== (yj > pt[1]) && pt[0] < (xj - xi) * (pt[1] - yi) / (yj - yi) + xi) c = !c;
    }
  }
  return c;
}
async function lookupZoneLive(lat, lon, signal) {
  const q = new URLSearchParams({
    geometry: `${lon},${lat}`, geometryType: 'esriGeometryPoint', inSR: '4326',
    spatialRel: 'esriSpatialRelIntersects', outFields: 'FISHERIES_MANAGEMENT_ZONE_ID',
    returnGeometry: 'false', f: 'json',
  });
  const r = await json(`${LIO}/LIO_Open07/MapServer/14/query?${q}`, signal);
  const f = r.features && r.features[0];
  return f ? f.attributes.FISHERIES_MANAGEMENT_ZONE_ID : null;
}

export function gpsPosition() {
  return new Promise((res, rej) => {
    if (!navigator.geolocation) return rej(new Error('This browser has no location support.'));
    navigator.geolocation.getCurrentPosition(
      p => res({ lat: p.coords.latitude, lon: p.coords.longitude, acc: p.coords.accuracy }),
      e => rej(new Error(e.code === 1 ? 'Location permission was denied. Allow it in your browser settings, or search for your lake.' : 'Could not get your location. Try again outdoors, or search for your lake.')),
      { enableHighAccuracy: true, timeout: 12000, maximumAge: 60000 },
    );
  });
}

const zoneCache = new Map();
// prov 'ON' → data/ontario/fmz-N.json, 'QC' → data/quebec/zone-<slug>.json
export async function loadZone(n, prov = 'ON') {
  const url = prov === 'QC' ? `data/quebec/zone-${n}.json` : `data/ontario/fmz-${n}.json`;
  if (!zoneCache.has(url)) {
    zoneCache.set(url, fetch(url).then(r => {
      if (!r.ok) throw new Error(`Zone ${n} data missing`);
      return r.json();
    }).catch(e => { zoneCache.delete(url); throw e; }));
  }
  return zoneCache.get(url);
}

// "44.93, -79.4" or "44.93 -79.4" → {lat, lon}
export function parseCoords(s) {
  const m = s.trim().match(/^(-?\d{1,2}(?:\.\d+)?)\s*[, ]\s*(-?\d{1,3}(?:\.\d+)?)$/);
  if (!m) return null;
  const lat = +m[1], lon = +m[2];
  return Math.abs(lat) <= 90 && Math.abs(lon) <= 180 ? { lat, lon } : null;
}
