// Network calls. All are free, keyless public APIs that allow browser requests.
//  - Weather:  Open-Meteo            https://open-meteo.com
//  - Places:   OpenStreetMap Nominatim https://nominatim.org (max 1 request/second; we only call on user action)
//  - FMZ:      Land Information Ontario ArcGIS service (Fisheries Management Zone layer)

const json = async (url, signal) => {
  const r = await fetch(url, { signal, headers: { Accept: 'application/json' } });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return r.json();
};

export async function getWeather(lat, lon, signal) {
  const q = new URLSearchParams({
    latitude: lat.toFixed(4), longitude: lon.toFixed(4),
    current: 'temperature_2m,cloud_cover,wind_speed_10m,surface_pressure,precipitation,weather_code',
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
    water: r.category === 'natural' || r.category === 'water' || r.category === 'waterway' || /lake|water|river|reservoir|bay/.test(r.type),
  })).sort((a, b) => b.water - a.water);
}

export async function reversePlace(lat, lon, signal) {
  const q = new URLSearchParams({ lat, lon, format: 'jsonv2', zoom: '12' });
  const r = await json(`https://nominatim.openstreetmap.org/reverse?${q}`, signal);
  return r && r.display_name ? { name: r.name || r.display_name.split(',')[0], detail: r.display_name } : null;
}

// Which Ontario Fisheries Management Zone contains this point? null if none (outside Ontario).
export async function lookupZone(lat, lon, signal) {
  const q = new URLSearchParams({
    geometry: `${lon},${lat}`, geometryType: 'esriGeometryPoint', inSR: '4326',
    spatialRel: 'esriSpatialRelIntersects', outFields: 'FISHERIES_MANAGEMENT_ZONE_ID',
    returnGeometry: 'false', f: 'json',
  });
  const r = await json(`https://ws.lioservices.lrc.gov.on.ca/arcgis2/rest/services/LIO_OPEN_DATA/LIO_Open07/MapServer/14/query?${q}`, signal);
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
export async function loadZone(n) {
  if (!zoneCache.has(n)) {
    zoneCache.set(n, fetch(`data/ontario/fmz-${n}.json`).then(r => {
      if (!r.ok) throw new Error(`Zone ${n} data missing`);
      return r.json();
    }).catch(e => { zoneCache.delete(n); throw e; }));
  }
  return zoneCache.get(n);
}

// "44.93, -79.4" or "44.93 -79.4" → {lat, lon}
export function parseCoords(s) {
  const m = s.trim().match(/^(-?\d{1,2}(?:\.\d+)?)\s*[, ]\s*(-?\d{1,3}(?:\.\d+)?)$/);
  if (!m) return null;
  const lat = +m[1], lon = +m[2];
  return Math.abs(lat) <= 90 && Math.abs(lon) <= 180 ? { lat, lon } : null;
}
