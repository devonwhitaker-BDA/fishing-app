// "Where to fish" map. Uses Leaflet (loaded as a global from index.html).
import { windShore, pickSpots } from './spots.js';
import { lakeOutline, osmOutline, depthContours, bbox } from './services.js';
import { bundledLake } from './depth.js';

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const COMPASS = ['north', 'northeast', 'east', 'southeast', 'south', 'southwest', 'west', 'northwest'];
export const compass = deg => COMPASS[Math.round(((deg % 360) + 360) % 360 / 45) % 8];

export function createMap(el) {
  const L = window.L;
  if (!L) return null;
  const map = L.map(el, { zoomControl: true, scrollWheelZoom: false, tap: true }).setView([45, -79], 6);
  const sat = L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', {
    maxZoom: 18, attribution: 'Imagery © Esri, Maxar, Earthstar Geographics',
  });
  const road = L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
    maxZoom: 18, attribution: '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
  });
  sat.addTo(map);
  L.control.layers({ Satellite: sat, Map: road }, null, { position: 'topright' }).addTo(map);
  L.control.scale({ metric: true, imperial: true }).addTo(map);
  const layers = { base: L.layerGroup().addTo(map), band: L.layerGroup().addTo(map), marks: L.layerGroup().addTo(map) };
  const windCtl = L.control({ position: 'bottomleft' });
  windCtl.onAdd = () => { const d = L.DomUtil.create('div', 'windbox'); d.hidden = true; return d; };
  windCtl.addTo(map);
  return { L, map, layers, windEl: windCtl.getContainer(), lake: null, key: null };
}

// Load outline and contours for a place (once per place).
// Uses the depth charts bundled with the app first; the live Ontario service is only a fallback
// for when the bundled charts haven't been built yet.
export async function loadLake(m, place, signal, fromGps = false) {
  const key = `${place.lat.toFixed(4)},${place.lon.toFixed(4)}`;
  if (m.key === key && m.lake) return m.lake;
  m.key = key; m.lake = null;
  let lake;
  const local = await bundledLake(place.lat, place.lon, fromGps ? 1500 : 600).catch(e => ({ found: false, err: String(e?.message || e) }));
  if (local) {
    let outline = local.outline, source = local.found ? 'bundled' : null, osmErr = false;
    if (!outline && place.osm) { try { outline = await osmOutline(place.osm, signal); } catch (e) { osmErr = String(e?.message || e); } }
    const contours = local.found ? local.contours : [];
    const b = outline ? bbox(outline.geometry) : contours.length ? bbox({ type: 'MultiLineString', coordinates: contours.map(c => c.coords) })
      : [place.lon - 0.03, place.lat - 0.02, place.lon + 0.03, place.lat + 0.02];
    if (outline && local.found) outline = { ...outline, surveyYear: local.surveyYear };
    lake = { place, outline, source, bounds: b, contours, contourErr: local.err || false, outlineErr: false, osmErr, bundled: true, chartName: local.name, chartProv: local.prov, surveyYear: local.surveyYear,
      deepest: local.found ? local.deepest : [], computed: !!local.computed, pdf: local.found ? local.pdf : null, img: local.found ? local.img : null };
  } else {
    lake = await liveLake(place, signal, fromGps);
  }
  if (m.key === key && !signal?.aborted) m.lake = lake;
  return lake;
}

async function liveLake(place, signal, fromGps) {
  let outline = null, source = null, outlineErr = false;
  // GPS is often taken from shore, so look a little further out for the lake.
  try {
    outline = await lakeOutline(place.lat, place.lon, signal, 400);
    if (!outline && fromGps) outline = await lakeOutline(place.lat, place.lon, signal, 1500);
    if (outline) source = 'ontario';
  } catch (e) { outlineErr = String(e?.message || e); }
  let osmErr = false;
  if (!outline && place.osm) { try { outline = await osmOutline(place.osm, signal); if (outline) source = 'osm'; } catch (e) { osmErr = String(e?.message || e); } }
  const b = outline ? bbox(outline.geometry) : [place.lon - 0.03, place.lat - 0.02, place.lon + 0.03, place.lat + 0.02];
  let contours = [], contourErr = false;
  try { contours = await depthContours(b, signal); } catch (e) { contourErr = String(e?.message || e); }
  return { place, outline, source, bounds: b, contours, contourErr, outlineErr, osmErr };
}

// Draw everything for the current recommendation.
// opts: { bandM: [lo, hi] | null, bandLabel, windFrom, windKmh, sanctuaries: [{name,lat,lon,text}], gps }
export function drawMap(m, opts) {
  const { L, map, layers } = m;
  const lake = m.lake;
  layers.base.clearLayers(); layers.band.clearLayers(); layers.marks.clearLayers();
  if (!lake) return { spots: [], shore: [] };

  const fresh = m.fitKey !== m.key;
  if (lake.outline) {
    L.geoJSON(lake.outline.geometry, { style: { color: '#ffffff', weight: 1.5, fill: false, opacity: 0.9 }, interactive: false }).addTo(layers.base);
  }
  for (const c of lake.contours) {
    const inBand = opts.bandM && c.depth >= opts.bandM[0] - 0.5 && c.depth <= opts.bandM[1] + 0.5;
    const line = L.polyline(c.coords.map(([x, y]) => [y, x]), inBand
      ? { color: '#ff6a2b', weight: 4, opacity: 0.95 }
      : { color: '#9fe3ff', weight: 1, opacity: 0.55 });
    line.bindTooltip(`${c.depth.toFixed(1)} m · ${Math.round(c.depth / 0.3048)} ft`, { sticky: true });
    line.addTo(inBand ? layers.band : layers.base);
  }

  const shore = lake.outline ? windShore(lake.outline.geometry, opts.windFrom, opts.windKmh) : [];
  for (const s of shore) {
    L.polyline(s.map(([x, y]) => [y, x]), { color: '#ffe14d', weight: 6, opacity: 0.9, dashArray: '10 8' })
      .bindTooltip('Wind-blown shore').addTo(layers.marks);
  }

  const spots = opts.bandM ? pickSpots({ contours: lake.contours, band: opts.bandM, shore, windKmh: opts.windKmh }) : [];
  spots.forEach((s, i) => {
    L.marker([s.lat, s.lon], {
      icon: L.divIcon({ className: 'spotpin', html: `<b>${i + 1}</b>`, iconSize: [34, 34], iconAnchor: [17, 17] }),
      title: `Spot ${i + 1}`,
    }).bindPopup(`<strong>Spot ${i + 1}</strong><ul>${s.reasons.map(r => `<li>${esc(r)}</li>`).join('')}</ul>`).addTo(layers.marks);
  });

  for (const f of lake.deepest || []) {
    L.circleMarker([f.lat, f.lon], { radius: 6, color: '#fff', weight: 2, fillColor: '#0b1e3f', fillOpacity: 1 })
      .bindTooltip(`Deepest spot: ${f.depth.toFixed(1)} m · ${Math.round(f.depth / 0.3048)} ft`).addTo(layers.marks);
  }
  for (const s of opts.sanctuaries || []) {
    L.circleMarker([s.lat, s.lon], { radius: 9, color: '#fff', weight: 2, fillColor: '#c2361c', fillOpacity: 1 })
      .bindPopup(`<strong>Fish sanctuary — no fishing</strong><br>${esc(s.name)}${s.text ? `<br>${esc(s.text)}` : ''}`).addTo(layers.marks);
  }
  if (opts.gps) {
    L.circleMarker([opts.gps.lat, opts.gps.lon], { radius: 7, color: '#fff', weight: 3, fillColor: '#2f7bff', fillOpacity: 1 })
      .bindTooltip('You').addTo(layers.marks);
  }

  if (opts.windFrom != null && opts.windKmh != null) {
    m.windEl.hidden = false;
    m.windEl.innerHTML = `<i style="transform:rotate(${(opts.windFrom + 180) % 360}deg)">↑</i> ${Math.round(opts.windKmh)} km/h from the ${compass(opts.windFrom)}`;
  } else m.windEl.hidden = true;

  if (fresh) {
    const [w, s, e, n] = lake.bounds;
    map.fitBounds([[s, w], [n, e]], { padding: [16, 16], maxZoom: 15 });
    m.fitKey = m.key;
  }
  return { spots, shore };
}
