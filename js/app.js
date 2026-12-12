import { SPECIES } from './lures.js';
import {
  cToF, fToC, monthWaterC, estimateWaterC, pressureTrend, skyFromCloud, seasonOf, moonAge, moonName,
  lightAt, recommend, depthFor, biteAt, tempBase, biteLabel, bestWindows, fmtT, fmtHour,
} from './engine.js';
import { seasonStatus, parseLimits, speciesRules, aggregateFor, findExceptions, fmtDate } from './regs.js';
import { markCharts, chartsNamed, pdfIndex, pdfNear } from './depth.js';
import { getWeather, searchPlaces, reversePlace, lookupZone, gpsPosition, loadZone, parseCoords } from './services.js';
import { lureSVG } from './draw.js';
import { QC_ZONES, qcZone, qcRulesFor, qcStatus, qcExceptions, qcExceptionUrl, qcZoneInfoUrl, QC_MAP_URL } from './quebec.js';
import { createMap, loadLake, drawMap, compass } from './map.js';
import { parseDepthFt, ftToM } from './spots.js';

{
  const $ = id => document.getElementById(id);
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const store = {
    get(k, d) { try { const v = localStorage.getItem('fh:' + k); return v == null ? d : JSON.parse(v); } catch { return d; } },
    set(k, v) { try { localStorage.setItem('fh:' + k, JSON.stringify(v)); } catch { /* private mode */ } },
  };

  const st = {
    place: store.get('place', null), prov: null, zone: null, zoneData: null, zoneErr: null,
    wx: null, sp: store.get('sp', 'wal'), clar: store.get('clar', 'stained'), unit: store.get('unit', 'C'),
    over: {}, gps: null,
  };
  let mapObj = null;

  // ---------- species picker ----------
  $('sp').innerHTML = Object.entries(SPECIES).map(([k, s]) => `<option value="${k}">${esc(s.name)}</option>`).join('');
  $('sp').value = st.sp;
  document.querySelector(`#clar input[value="${st.clar}"]`).checked = true;
  $('fahr').checked = st.unit === 'F';

  // ---------- time helpers (weather times are local to the lake, without offset) ----------
  const parts = s => s.split(/[-T:]/).map(Number);
  const dayNum = s => { const [y, m, d] = parts(s); return Date.UTC(y, m - 1, d) / 86400000; };
  const hourOf = (s, base) => { const p = parts(s); return (dayNum(s) - base) * 24 + p[3] + (p[4] || 0) / 60; };

  function derive() {
    const wx = st.wx;
    let today, h0, month, sun;
    if (wx) {
      const cur = wx.current.time;
      today = new Date(...(([y, m, d]) => [y, m - 1, d])(parts(cur)));
      const base = dayNum(cur);
      h0 = hourOf(cur, base);
      const di = wx.daily.time.indexOf(cur.slice(0, 10));
      sun = {
        rise: hourOf(wx.daily.sunrise[di], base), set: hourOf(wx.daily.sunset[di], base),
        rise2: hourOf(wx.daily.sunrise[di + 1] || wx.daily.sunrise[di], base + 1), set2: hourOf(wx.daily.sunset[di + 1] || wx.daily.sunset[di], base + 1),
      };
    } else {
      const n = new Date();
      today = new Date(n.getFullYear(), n.getMonth(), n.getDate());
      h0 = n.getHours() + n.getMinutes() / 60;
      const R = [7.8, 7.2, 7.3, 6.6, 5.9, 5.5, 5.6, 6.2, 6.9, 7.5, 7.2, 7.7], S = [16.9, 17.6, 19.3, 20.0, 20.6, 21.0, 20.9, 20.3, 19.4, 18.4, 16.8, 16.5];
      const m = n.getMonth();
      sun = { rise: R[m], set: S[m], rise2: R[m], set2: S[m] };
    }
    month = today.getMonth();
    const lat = st.place?.lat ?? 45;

    const live = {};
    if (wx) {
      const di = wx.daily.time.indexOf(wx.current.time.slice(0, 10));
      live.water = estimateWaterC(wx.daily.temperature_2m_mean.slice(Math.max(0, di - 9), di + 1));
      live.cloud = wx.current.cloud_cover;
      live.wind = wx.current.wind_speed_10m;
      const hi = wx.hourly.time.findIndex(t => t >= wx.current.time.slice(0, 13));
      const pr = pressureTrend(wx.hourly.surface_pressure.slice(Math.max(0, hi - 12), hi + 1), live.cloud);
      live.trend = pr.front ? 'front' : pr.trend;
      live.pDelta = pr.delta;
      live.rain = wx.current.precipitation;
      live.air = wx.current.temperature_2m;
      const week = wx.daily.temperature_2m_mean.slice(Math.max(0, di - 6), di + 1);
      live.ice = live.water <= 2 && week.reduce((a, b) => a + b, 0) / week.length < -4;
      live.hi = hi;
    }
    const waterC = st.over.water ?? live.water ?? monthWaterC(month, lat);
    const skyKey = st.over.sky ?? (live.cloud != null ? skyFromCloud(live.cloud) : 'part');
    const cloud = st.over.sky ? { sun: 15, part: 50, over: 85 }[st.over.sky] : (live.cloud ?? 50);
    const windK = st.over.wind ?? live.wind ?? 10;
    const trendKey = st.over.trend ?? live.trend ?? 'steady';
    const ice = st.over.ice ?? live.ice ?? (waterC <= 1.5 && (month <= 2 || month === 11));
    const ctx = {
      waterF: cToF(waterC), light: lightAt(h0, sun, cloud, live.rain || 0), wind: windK / 1.609,
      clar: st.clar, trend: trendKey === 'front' ? 'rising' : trendKey, front: trendKey === 'front',
      season: seasonOf(month, lat), ice, unit: st.unit,
    };
    return { today, h0, sun, month, waterC, skyKey, cloud, windK, trendKey, ice, ctx, live };
  }

  function series(d) {
    const wx = st.wx, out = [];
    const base = tempBase(st.sp, d.ctx.waterF, d.ice);
    const age0 = moonAge(new Date());
    const start = Math.floor(d.h0);
    for (let i = 0; i < 18; i++) {
      const h = start + i;
      let cloud = d.cloud, wind = d.ctx.wind, trend = d.ctx.trend, front = d.ctx.front;
      if (wx && d.live.hi >= 0 && !st.over.sky && !st.over.wind && !st.over.trend) {
        const j = d.live.hi + i;
        if (j < wx.hourly.time.length) {
          cloud = wx.hourly.cloud_cover[j]; wind = wx.hourly.wind_speed_10m[j] / 1.609;
          const p = pressureTrend(wx.hourly.surface_pressure.slice(Math.max(0, j - 12), j + 1), cloud);
          trend = p.trend; front = p.front;
        }
      }
      out.push(biteAt(st.sp, base, { h, sun: d.sun, cloud, wind, trend, front, moon: age0 + i / 24 }));
    }
    return out;
  }

  // ---------- render ----------
  function render() {
    const d = derive();
    const sp = SPECIES[st.sp];
    const recs = recommend(st.sp, d.ctx);
    const top = recs[0];
    const placeTxt = st.place ? `${st.place.name}${st.zone ? ` · ${zoneLabel()}` : ''}` : 'Example conditions for this time of year — find your lake above';
    $('where').textContent = placeTxt;

    if (top) {
      const l = top.lure, c = top.color;
      $('art').innerHTML = lureSVG(l.kind, c.a, c.b, esc(`${l.name}, ${c.name}`));
      $('lure').textContent = l.name;
      $('chips').innerHTML = [
        `<span class="chip"><i class="dot" style="background:${c.a}"></i>${esc(c.name)}</span>`,
        `<span class="chip">Depth: ${esc(l.depth)}</span>`,
        `<span class="chip">${{ f: 'Fast, reaction', m: 'Medium speed', s: 'Slow, finesse' }[l.speed]}</span>`,
      ].join('');
      $('how').textContent = l.how;
      $('why').innerHTML = [...top.why.slice(0, 3), `Colour: ${c.note}`, `Fish location: ${depthFor(st.sp, d.ctx)}`].map(w => `<li>${esc(w)}</li>`).join('');
    } else {
      $('art').innerHTML = ''; $('lure').textContent = 'No good match for these conditions';
      $('chips').innerHTML = ''; $('how').textContent = 'Try a different species or check the water temperature.'; $('why').innerHTML = '';
    }

    $('also').innerHTML = recs.slice(1, 3).map(r => `
      <article class="card">
        <div class="mini">${lureSVG(r.lure.kind, r.color.a, r.color.b, esc(r.lure.name))}</div>
        <div><h4>${esc(r.lure.name)}</h4><p>${esc(r.color.name)} · ${esc(r.lure.depth)}</p><p>${esc(r.lure.how)}</p></div>
      </article>`).join('') || '<p class="sub">No other strong picks for these conditions.</p>';

    const ser = series(d);
    const now = ser[0];
    $('bite').innerHTML = `<div class="num">${now.score}</div><div><div class="lbl">${biteLabel(now.score)}</div><div class="cap">bite right now</div></div>`;
    const max = Math.max(...ser.map(s => s.score));
    const wins = bestWindows(ser);
    $('bars').innerHTML = ser.map((s, i) => `
      <div class="bar${wins.some(w => w.h === s.h) ? ' hot' : ''}" title="${fmtHour(s.h)}: ${s.score} ${s.tags.join(', ')}">
        <i style="height:${Math.round(s.score / Math.max(max, 1) * 100)}%"></i><span>${i % 3 === 0 ? fmtHour(s.h) : ''}</span>
      </div>`).join('');
    $('windows').textContent = wins.length ? 'Best windows: ' + wins.map(w => `${fmtHour(w.h - 1)}–${fmtHour(w.h + 1)}${w.tags.length ? ` (${w.tags.join(', ')})` : ''}`).join(' and ') : '';

    // conditions panel
    const u = st.unit;
    $('wUnit').textContent = u === 'F' ? '°F' : '°C';
    if (document.activeElement !== $('water')) $('water').value = (u === 'F' ? cToF(d.waterC) : d.waterC).toFixed(1);
    $('sky').value = d.skyKey;
    if (document.activeElement !== $('wind')) $('wind').value = Math.round(d.windK);
    $('trend').value = d.trendKey;
    $('ice').checked = !!d.ice;
    const src = (k, liveTxt) => st.over[k] != null ? 'yours' : st.wx ? liveTxt : 'typical for the month';
    $('srcWater').textContent = `(${src('water', 'estimated from 10 days of air temps')})`;
    $('srcSky').textContent = `(${src('sky', 'live')})`;
    $('srcWind').textContent = `(${src('wind', 'live')})`;
    $('srcTrend').textContent = `(${src('trend', st.wx ? `${d.live.pDelta >= 0 ? '+' : ''}${d.live.pDelta.toFixed(1)} hPa in 12 h` : 'live')})`;
    const moon = moonAge(new Date());
    const facts = [
      ['Air', d.live.air != null ? `${u === 'F' ? Math.round(cToF(d.live.air)) + '°F' : Math.round(d.live.air) + '°C'}` : '—'],
      ['Sunrise', fmtClock(d.sun.rise)], ['Sunset', fmtClock(d.sun.set)],
      ['Moon', moonName(moon)], ['Light now', { night: 'Dark', low: 'Low light', bright: 'Bright' }[d.ctx.light]],
      ['Season', { spr: 'Spring', sum: 'Summer', fall: 'Fall', win: 'Winter' }[d.ctx.season]],
    ];
    $('facts').innerHTML = facts.map(([k, v]) => `<div><dt>${k}</dt><dd>${esc(v)}</dd></div>`).join('');

    renderRegs(d);
    renderMap(d, top);
  }

  function renderMap(d, top) {
    const sec = $('whereSec');
    sec.hidden = false;
    $('map').hidden = !st.place; $('mapKey').hidden = !st.place;
    if (!st.place) { $('mapSum').textContent = 'Search for your lake or tap GPS above to see a depth map with the best spots for today.'; $('mapNote').textContent = ''; showPdf(null); return; }
    if (!mapObj) {
      mapObj = createMap($('map'));
      if (!mapObj) { $('map').hidden = true; $('mapKey').hidden = true; $('mapSum').textContent = 'The map could not be loaded. Check your connection and reload.'; return; }
    }
    mapObj.map.invalidateSize();
    const lake = mapObj.lake && mapObj.key === `${st.place.lat.toFixed(4)},${st.place.lon.toFixed(4)}` ? mapObj.lake : null;
    if (!lake) { $('mapSum').textContent = 'Loading the lake map…'; $('mapNote').textContent = ''; showPdf(null); return; }

    const sp = SPECIES[st.sp];
    const ft = top ? (parseDepthFt(depthFor(st.sp, d.ctx)) || parseDepthFt(top.lure.depth)) : null;
    const bandM = ft ? [ftToM(ft[0]), ftToM(ft[1])] : null;
    const windFrom = st.wx?.current?.wind_direction_10m ?? null;
    const sanct = (st.zoneData?.sanctuaries || []).filter(s => Number.isFinite(s.lat) && s.lon >= lake.bounds[0] - 0.02 && s.lon <= lake.bounds[2] + 0.02 && s.lat >= lake.bounds[1] - 0.02 && s.lat <= lake.bounds[3] + 0.02)
      .map(s => ({ name: s.name, lat: s.lat, lon: s.lon, text: [s.dates, s.text].filter(Boolean).join(' — ') }));
    const { spots, shore } = drawMap(mapObj, { bandM, windFrom, windKmh: d.windK, sanctuaries: sanct, gps: st.gps });

    const bits = [];
    const hasBand = bandM && lake.contours.some(c => c.depth >= bandM[0] - 0.5 && c.depth <= bandM[1] + 0.5);
    if (bandM && lake.contours.length && !hasBand) {
      const ds = [...new Set(lake.contours.map(c => c.depth))].sort((a, b) => a - b);
      bits.push(`Fish should be around ${ft[0]}–${ft[1]} ft right now, but this chart only has lines at ${ds.slice(0, 5).map(x => Math.round(x / 0.3048)).join(', ')}${ds.length > 5 ? '…' : ''} ft — so the pins sit on the closest line; work ${bandM[1] < ds[0] ? 'shallower, between it and shore' : 'a bit deeper'}.`);
    } else if (bandM && lake.contours.length) bits.push(`Orange lines show ${ft[0]}–${ft[1]} ft (${bandM[0].toFixed(1)}–${bandM[1].toFixed(1)} m), where ${sp.name.toLowerCase()} should be right now.`);
    else if (bandM) bits.push(`Fish should be around ${ft[0]}–${ft[1]} ft right now.`);
    if (shore.length) bits.push(`The dashed yellow line is the shore the ${Math.round(d.windK)} km/h ${compass(windFrom)} wind is blowing into — baitfish get pushed there.`);
    else if (windFrom != null && d.windK < 8) bits.push('The wind is light, so there is no strong wind-blown shore today.');
    if (spots.length) bits.push(`Numbered pins are the best-looking starting points: tap one to see why.`);
    $('mapSum').textContent = bits.join(' ');

    const notes = [];
    const who = (lake.chartProv || st.prov) === 'QC' ? 'Quebec' : 'Ontario';
    const yr = lake.surveyYear || lake.outline?.surveyYear;
    if (lake.contourErr || (lake.outlineErr && !lake.contours.length)) notes.push(lake.bundled ? 'The lake depth charts couldn’t be loaded just now. Reload the page to try again.' : 'Couldn’t reach Ontario’s lake depth service just now, so depth lines and spots are missing. Try again in a minute.');
    else if (!lake.contours.length && (lake.pdf || lake.img || pdfNear(st.place.lat, st.place.lon))) notes.push(`This lake’s chart is a scanned map (below), so its depth lines can’t be drawn on the map${spots.length ? ' and the pins are based on the wind only — use the chart to find the right depth near them' : ''}${lake.deepest?.length ? '. The dark dot marks the deepest spot that was measured' : ''}.`);
    else if (!lake.contours.length) notes.push('There’s no government depth chart for the water at this spot (Ontario and Quebec charts are built in). If you’re on a lake, search it by name (like “Lake Simcoe”) or try GPS from closer to the water. Until then only the wind is shown — use your sonar for depth.');
    else if (lake.computed) notes.push(`Depth lines worked out from the ${who} government’s survey soundings${lake.chartName ? ` of ${lake.chartName}` : ''}${yr ? ` (${yr})` : ''}. They are approximate — between soundings the depth is estimated — and not for navigation.`);
    else notes.push(`Depth lines from ${lake.chartName ? `the ${who} government chart of ${lake.chartName}` : `an ${who} government survey`}${yr ? ` (${yr})` : ''}. They are approximate and not for navigation.`);
    if (!lake.contours.length && !lake.contourErr && !pdfNear(st.place.lat, st.place.lon)) {
      const others = chartsNamed(st.place.name);
      if (others.length) notes.push(`Note: ${others.length === 1 ? 'another lake' : `${others.length} other lakes`} called ${st.place.name} ${others.length === 1 ? 'does' : 'do'} have a chart (${others.slice(0, 3).map(r => `near ${((r[4] + r[6]) / 2).toFixed(2)}, ${((r[3] + r[5]) / 2).toFixed(2)}`).join('; ')}). Search the name again and pick the result marked “Depth chart”.`);
    }
    if (lake.deepest?.length && lake.contours.length) notes.push('The dark dot marks the deepest spot measured.');
    if (!lake.outline && lake.contours.length) notes.push('No lake outline was found, so the wind-blown shore can’t be drawn.');
    // Short status so problems can be reported from a screenshot.
    const errs = [lake.outlineErr && `outline: ${lake.outlineErr}`, lake.osmErr && `osm: ${lake.osmErr}`, lake.contourErr && `depth: ${lake.contourErr}`].filter(Boolean);
    notes.push(`[Map check: ${st.place.lat.toFixed(4)}, ${st.place.lon.toFixed(4)} · ${st.prov || '?'} · ${lake.bundled ? 'saved charts' : 'live'} · chart ${lake.chartName ? `“${lake.chartName}”` : 'none'} · outline ${lake.outline ? 'yes' : 'none'} · ${lake.contours.length} depth lines · ${spots.length} spots${errs.length ? ' · errors: ' + errs.join('; ') : ''}]`);
    $('mapNote').textContent = notes.join(' ');
    showPdf(lake.contours.length ? null : lake.pdf || lake.img ? { name: lake.chartName, url: lake.pdf, img: lake.img, year: lake.surveyYear } : pdfNear(st.place.lat, st.place.lon));
  }

  function showPdf(pdf) {
    const el = $('mapPdf');
    if (!pdf) { el.hidden = true; el.innerHTML = ''; return; }
    el.hidden = false;
    const links = [pdf.img && `<a href="${esc(pdf.img)}" target="_blank" rel="noopener">Open full size</a>`, pdf.url && `<a href="${esc(pdf.url)}" target="_blank" rel="noopener">Original PDF</a>`].filter(Boolean).join(' · ');
    el.innerHTML = `<strong>Depth chart of ${esc(pdf.name || 'this lake')}</strong> — a scanned Quebec government map${pdf.year ? ` (${pdf.year})` : ''}. Its depth lines can't be placed on the map above, so look at it here. ${links}`
      + (pdf.img ? `<a class="chartimg" href="${esc(pdf.img)}" target="_blank" rel="noopener"><img src="${esc(pdf.img)}" alt="Depth chart of ${esc(pdf.name || 'the lake')}" loading="lazy"></a>` : '');
  }

  const fmtClock = h => { const x = ((h % 24) + 24) % 24; const hh = Math.floor(x), mm = Math.round((x - hh) * 60); return `${hh % 12 || 12}:${String(mm).padStart(2, '0')} ${hh < 12 ? 'am' : 'pm'}`; };

  function renderRegs(d) {
    const sp = SPECIES[st.sp];
    const body = $('regsBody');
    const zoneLink = n => `https://www.ontario.ca/document/ontario-fishing-regulations-summary/fisheries-management-zone-${n}`;
    const fishOnline = `https://gisapplication.lrc.gov.on.ca/FishONLine/Index.html?site=FishONLine&viewer=FishONLine&locale=en-US${st.zone ? `&FMZ=${st.zone}` : ''}`;
    const cur = st.zone != null ? `${st.prov}:${st.zone}` : '';
    const opt = (v, t) => `<option value="${v}"${cur === v ? ' selected' : ''}>${esc(t)}</option>`;
    const qcFirst = st.prov === 'QC';
    const onGroup = `<optgroup label="Ontario">${Array.from({ length: 20 }, (_, i) => opt(`ON:${i + 1}`, `Ontario FMZ ${i + 1}`)).join('')}</optgroup>`;
    const qcGroup = `<optgroup label="Quebec">${QC_ZONES.map(z => opt(`QC:${z.slug}`, `Quebec ${z.name.toLowerCase()}`)).join('')}</optgroup>`;
    const zoneSel = `<div class="zonepick"><label class="field">Zone
      <select id="zoneSel"><option value="">Choose…</option>${qcFirst ? qcGroup + onGroup : onGroup + qcGroup}</select></label>
      ${qcFirst ? `<a href="${QC_MAP_URL}">Quebec zone map</a>` : '<a href="https://www.ontario.ca/document/ontario-fishing-regulations-summary/fisheries-management-zones-map">Ontario zone map</a>'}</div>`;
    $('closed').hidden = true;

    if (!st.place && !st.zone) {
      body.innerHTML = `<div class="rhead"><h3>Seasons and limits</h3></div>
        <p class="sub">Find your lake or use GPS to see whether ${esc(sp.name.toLowerCase())} season is open, plus catch and size limits for your Ontario or Quebec fishing zone. Or choose a zone:</p>${zoneSel}`;
      return;
    }
    if (!st.zone) {
      body.innerHTML = `<div class="rhead"><h3>Seasons and limits</h3></div>
        <p class="sub">${st.zoneErr ? esc(st.zoneErr) + ' Choose your zone:'
          : st.prov === 'QC' ? `This spot is in Quebec. Quebec doesn’t offer an automatic zone lookup, so choose your fishing zone below — find it on the <a href="${QC_MAP_URL}">official zone map</a>. It’s remembered for this spot.`
          : 'This spot doesn’t look like it’s in Ontario or Quebec, the provinces built in so far. If it is, choose your zone:'}</p>${zoneSel}`;
      return;
    }
    if (!st.zoneData) { body.innerHTML = `<div class="rhead"><h3>${esc(zoneLabel())} rules</h3><p>Loading…</p></div>`; return; }
    if (st.prov === 'QC') return renderQC(d, sp, body, zoneSel);

    const z = st.zoneData;
    const rules = speciesRules(z, st.sp);
    const agg = aggregateFor(z, st.sp);
    const exc = findExceptions(z, st.place, st.sp);
    let anyClosed = false, anyOpen = false;

    const ruleCards = rules.map(r => r.periods.map(p => {
      const s = seasonStatus(p.season, d.today);
      if (s.state === 'open') anyOpen = true; else if (s.state === 'closed') anyClosed = true;
      const lim = parseLimits(p.limits);
      const sizeTxt = lim ? lim.text.replace(/^S-\d+\s*(and\s*C-\d+)?;?\s*/i, '').trim() : '';
      const when = s.state === 'open' ? (s.allYear ? 'All year' : `Until ${fmtDate(s.until)}`) : s.state === 'closed' ? (s.allYear ? 'Closed all year' : `Opens ${fmtDate(s.opens)}`) : 'Check the official page';
      const catchRelease = lim && lim.sport === 0 && lim.cons === 0;
      return `<div class="rule">
        <h4>${esc(r.name)}${p.label ? ` — ${esc(p.label)}` : ''}</h4>
        <span class="state ${s.state === 'zonewide' ? 'unknown' : s.state}">${s.state === 'open' ? 'Open' : s.state === 'closed' ? 'Closed' : 'Check'}</span><b>${esc(when)}</b>
        <p class="season">Season: ${esc(p.season)}</p>
        ${lim ? (catchRelease ? '<p class="size"><b>Catch and release only.</b> No fish may be kept.</p>' : `
          <div class="lims"><div class="lim"><b>${lim.sport ?? '—'}</b><span>Sport licence</span></div><div class="lim"><b>${lim.cons ?? '—'}</b><span>Conservation licence</span></div></div>
          ${sizeTxt ? `<p class="size">${esc(sizeTxt.replace(/^and\s+/i, ''))}</p>` : '<p class="size">No size limit listed.</p>'}`) : ''}
      </div>`;
    }).join('')).join('');

    const aggTxt = agg.map(a => `<p class="size"><b>${esc(a.name)}:</b> ${esc(a.limits)}</p>`).join('');
    const excTxt = exc.length ? `<div class="exc"><h4>${exc.some(e => e.rules.length) ? 'Special rules may apply here' : 'Special rules here for other species'}</h4>
      <p>These exceptions in Zone ${st.zone} match ${esc(st.place?.name || 'this spot')} by name or are within a few kilometres. They override the zone-wide rules where they apply — check the exact boundaries.</p>
      <ul>${exc.slice(0, 8).map(e => `<li><b>${esc(e.name)}</b>${e.type === 'sanctuary' ? ' (fish sanctuary)' : ''}: ${e.rules.length
        ? e.rules.map(r => esc([r.species, r.season && `season ${r.season}`, r.limits, r.text].filter(Boolean).join(' · '))).join('; ')
        : esc(`no special rule for ${sp.name.toLowerCase()} (special rules here cover ${[...new Set(e.other)].join(', ').toLowerCase() || 'other species'})`)}</li>`).join('')}</ul></div>` : '';

    body.innerHTML = `<div class="rhead"><h3>${esc(sp.name)} in Zone ${st.zone}</h3><p>Zone-wide rules · today, ${esc(fmtDate(d.today))}</p></div>
      ${rules.length ? `<div class="rules">${ruleCards}</div>` : `<p class="sub">No zone-wide rule for ${esc(sp.name.toLowerCase())} is listed in Zone ${st.zone}. It may not be present here${z.notes?.length ? ' — see the zone notes on the official page' : ''}.</p>`}
      ${aggTxt}${excTxt}
      <div class="links"><a href="${zoneLink(st.zone)}">Official Zone ${st.zone} regulations</a><a href="${fishOnline}">Lake-by-lake map (Fish ON-Line)</a>${z.pageUpdated ? `<span class="sub">Transcribed from the page updated ${esc(z.pageUpdated)}</span>` : ''}</div>
      ${zoneSel.replace('Zone\n', 'Wrong zone? Pick it\n')}`;

    if (anyClosed && !anyOpen) {
      $('closed').hidden = false;
      $('closed').textContent = `${sp.name} season is closed in Zone ${st.zone} today. In Ontario you may not target a species out of season, even for catch and release. Pick a species that's open.`;
    }
  }

  function renderQC(d, sp, body, zoneSel) {
    const z = st.zoneData;
    const { rules, viaOther } = qcRulesFor(z, st.sp);
    const s = qcStatus(rules, d.today);
    const t = d.today;
    const inP = r => { const x = `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}`; return r.from <= x && x <= r.to; };
    const when = s.state === 'open' ? (s.allYear ? 'Open all season' : `Open until ${fmtDate(s.until)}`)
      : s.state === 'closed' ? (s.allYear ? 'Closed all season' : s.opens ? `Opens ${fmtDate(s.opens)}` : 'Closed for the rest of this season')
      : s.outside ? 'Outside the 2026–27 rules — check the new regulations' : 'Check the official page';
    const cards = rules.map(r => {
      const no = /prohibited|interdite/i.test(r.limit);
      const now = inP(r);
      return `<div class="rule${now ? ' now' : ' later'}">
        <h4>${esc(r.species)}</h4>
        <span class="state ${no ? 'closed' : now ? 'open' : 'unknown'}">${no ? 'No fishing' : now ? 'In effect' : 'Other dates'}</span><b>${esc(r.period)}</b>
        <div class="lims"><div class="lim wide"><b>${esc(r.limit)}</b><span>Daily catch limit</span></div></div>
        ${r.length ? `<p class="size">Length: ${esc(r.length).replace(/\n/g, '<br>')}</p>` : ''}
        ${r.gear ? `<p class="size">${esc(r.gear)}</p>` : ''}
        ${r.note ? `<p class="season">${esc(r.note)}</p>` : ''}
      </div>`;
    }).join('');
    const exc = qcExceptions(z, st.place);
    const excTxt = exc.length ? `<div class="exc"><h4>Special rules may apply here</h4>
      <p>${esc(st.place?.name || 'This spot')} matches ${exc.length === 1 ? 'a water body' : 'water bodies'} with their own periods and limits in ${esc(z.name)}. Those override the zone rules — open to check:</p>
      <ul>${exc.slice(0, 8).map(x => `<li><a href="${qcExceptionUrl(z, x)}" title="${esc(x.name)}">${esc(x.name.length > 120 ? x.name.slice(0, 117).replace(/\s+\S*$/, '') + '…' : x.name)}</a></li>`).join('')}</ul>${exc.length > 8 ? `<p>…and ${exc.length - 8} more on the official page.</p>` : ''}</div>`
      : z.exceptions?.length ? `<p class="sub">${z.exceptions.length} water bodies in ${esc(z.name)} have their own rules. If yours is one of them, <a href="${esc(z.source)}">its rules</a> replace the ones above.</p>` : '';
    body.innerHTML = `<div class="rhead"><h3>${esc(sp.name)} in Quebec ${esc(z.name.toLowerCase())}</h3><p>${esc(when)} · today, ${esc(fmtDate(t))}</p></div>
      ${viaOther && rules.length ? `<p class="sub">${esc(sp.name)} isn’t named in this zone’s rules, so the “other species” rules apply.</p>` : ''}
      ${rules.length ? `<div class="rules">${cards}</div>` : `<p class="sub">No rule for ${esc(sp.name.toLowerCase())} is listed in ${esc(z.name)}.</p>`}
      ${excTxt}
      <p class="sub">Outfitters, ZECs, wildlife reserves and parks can set different limits and dates — you’ll be told on site.</p>
      <div class="links"><a href="${esc(z.source)}">Official ${esc(z.name)} periods and limits</a><a href="${qcZoneInfoUrl(st.zone)}">Length limits, bait and lines</a><a href="${QC_MAP_URL}">Interactive zone map</a><span class="sub">Rules for ${esc(z.season.replace(/^From /, ''))}</span></div>
      ${zoneSel.replace('Zone\n', 'Wrong zone? Pick it\n')}`;
    if (s.state === 'closed') {
      $('closed').hidden = false;
      $('closed').textContent = `${sp.name} fishing is closed in Quebec ${z.name.toLowerCase()} today${s.opens ? ` (opens ${fmtDate(s.opens)})` : ''}. In Quebec you may not fish for a species outside its fishing period. Pick a species that's open.`;
    }
  }

  // ---------- data loading ----------
  let ctl;
  function setStatus(msg, err) { $('status').textContent = msg; $('status').className = err ? 'err' : ''; }

  async function choosePlace(p, fromGps = false) {
    if (!fromGps) st.gps = null;
    st.place = p; st.over = {}; st.wx = null; st.prov = null; st.zone = null; st.zoneData = null; st.zoneErr = null;
    store.set('place', p);
    $('results').innerHTML = '';
    if (ctl) ctl.abort();
    ctl = new AbortController();
    const sig = ctl.signal;
    setStatus(`Getting weather and rules for ${p.name}…`);
    render();
    let saved = store.get('zone:' + p.lat.toFixed(3) + ',' + p.lon.toFixed(3), null);
    if (typeof saved === 'number') saved = { prov: 'ON', zone: saved }; // saved before Quebec was added
    const [wx, zone] = await Promise.allSettled([getWeather(p.lat, p.lon, sig), findZone(p, saved, sig)]);
    if (sig.aborted) return;
    const msgs = [];
    if (wx.status === 'fulfilled') st.wx = wx.value; else msgs.push('Live weather is unavailable right now, so typical conditions are shown.');
    if (zone.status === 'fulfilled') { st.prov = zone.value.prov; st.zone = zone.value.zone; }
    else { st.zoneErr = 'Couldn’t look up the zone automatically.'; msgs.push('Zone lookup failed — choose your zone in the rules section.'); }
    if (st.zone != null) await setZone(st.zone, st.prov, false);
    if (mapObj || window.L) {
      if (!mapObj) { $('whereSec').hidden = false; mapObj = createMap($('map')); }
      if (mapObj) loadLake(mapObj, p, sig, fromGps).then(() => { if (!sig.aborted) render(); }).catch(() => {});
    }
    setStatus(msgs.join(' ') || `Updated ${new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}`, msgs.length > 0);
    render();
  }

  // { prov, zone } for a place: saved choice, else Ontario's zone service, else the province from the address.
  async function findZone(p, saved, sig) {
    if (saved) return saved;
    if (p.prov === 'QC') return { prov: 'QC', zone: null };
    const on = await lookupZone(p.lat, p.lon, sig).catch(e => { if (p.prov === 'ON') throw e; return null; });
    if (on) return { prov: 'ON', zone: on };
    const prov = p.prov || (await reversePlace(p.lat, p.lon, sig).catch(() => null))?.prov || null;
    return { prov, zone: null };
  }

  function zoneLabel() {
    if (st.zone == null) return '';
    return st.prov === 'QC' ? (qcZone(st.zone)?.name || `Zone ${st.zone}`) : `Zone ${st.zone}`;
  }

  async function setZone(n, prov = 'ON', remember = true) {
    st.prov = prov; st.zone = n; st.zoneData = null; st.zoneErr = null;
    if (remember && st.place) store.set('zone:' + st.place.lat.toFixed(3) + ',' + st.place.lon.toFixed(3), { prov, zone: n });
    render();
    try { st.zoneData = await loadZone(n, prov); } catch (e) { st.zone = null; st.zoneErr = `${prov === 'QC' ? 'Quebec' : 'Ontario'} zone ${n} rules couldn't be loaded.`; }
    render();
  }

  // ---------- events ----------
  $('find').addEventListener('submit', async e => {
    e.preventDefault();
    const q = $('q').value.trim();
    if (!q) return;
    const c = parseCoords(q);
    if (c) {
      setStatus('Looking up that spot…');
      const r = await reversePlace(c.lat, c.lon).catch(() => null);
      return choosePlace({ name: r?.name || `${c.lat.toFixed(3)}, ${c.lon.toFixed(3)}`, detail: r?.detail || '', prov: r?.prov || null, ...c });
    }
    setStatus('Searching…');
    try {
      const rows = await markCharts(await searchPlaces(q));
      if (!rows.length) return setStatus('No places found. Try adding the town or province, e.g. "Rice Lake, Ontario".', true);
      if (rows.length === 1) return choosePlace(rows[0]);
      setStatus('Which one?');
      $('results').innerHTML = rows.map((r, i) => `<li><button type="button" data-i="${i}">${esc(r.name)}${r.chart === true ? ' <span class="tag">Depth chart</span>' : r.chart === 'pdf' ? ' <span class="tag pdf">PDF depth chart</span>' : r.chart === false && r.water ? ' <span class="tag no">No depth chart</span>' : ''}<small>${esc(r.detail)}</small></button></li>`).join('');
      $('results').onclick = ev => { const b = ev.target.closest('button'); if (b) choosePlace(rows[+b.dataset.i]); };
    } catch {
      setStatus('Place search is unavailable right now. You can type coordinates instead, like 44.40, -79.42.', true);
    }
  });

  $('gps').addEventListener('click', async () => {
    setStatus('Finding you…');
    try {
      const p = await gpsPosition();
      const r = await reversePlace(p.lat, p.lon).catch(() => null);
      st.gps = { lat: p.lat, lon: p.lon };
      choosePlace({ name: r?.name || 'Your location', detail: r?.detail || '', prov: r?.prov || null, lat: p.lat, lon: p.lon }, true);
    } catch (e) { setStatus(e.message, true); }
  });

  $('sp').addEventListener('change', e => { st.sp = e.target.value; store.set('sp', st.sp); render(); });
  $('clar').addEventListener('change', e => { st.clar = e.target.value; store.set('clar', st.clar); render(); });
  $('fahr').addEventListener('change', e => { st.unit = e.target.checked ? 'F' : 'C'; store.set('unit', st.unit); render(); });
  $('water').addEventListener('change', e => {
    const v = parseFloat(e.target.value);
    if (Number.isFinite(v)) { st.over.water = st.unit === 'F' ? fToC(v) : v; render(); }
  });
  $('wind').addEventListener('change', e => { const v = parseFloat(e.target.value); if (Number.isFinite(v)) { st.over.wind = v; render(); } });
  $('sky').addEventListener('change', e => { st.over.sky = e.target.value; render(); });
  $('trend').addEventListener('change', e => { st.over.trend = e.target.value; render(); });
  $('ice').addEventListener('change', e => { st.over.ice = e.target.checked; render(); });
  $('reset').addEventListener('click', () => { st.over = {}; render(); });
  $('regsBody').addEventListener('change', e => { if (e.target.id === 'zoneSel' && e.target.value) {
    const [prov, z] = e.target.value.split(':');
    setZone(prov === 'ON' ? +z : z, prov);
  } });

  render();
  // Links can open a lake directly: ?q=Lake%20Simcoe or ?at=44.40,-79.42
  const qs = new URLSearchParams(location.search);
  const linkQ = qs.get('q'), linkAt = qs.get('at') && parseCoords(qs.get('at'));
  if (linkAt) {
    reversePlace(linkAt.lat, linkAt.lon).catch(() => null)
      .then(r => choosePlace({ name: r?.name || `${linkAt.lat.toFixed(3)}, ${linkAt.lon.toFixed(3)}`, detail: r?.detail || '', prov: r?.prov || null, ...linkAt }));
  } else if (linkQ) {
    $('q').value = linkQ;
    setStatus('Searching…');
    searchPlaces(linkQ).then(markCharts).then(rows => rows.length ? choosePlace(rows[0]) : setStatus(`No places found for “${linkQ}”.`, true))
      .catch(() => setStatus('Place search is unavailable right now.', true));
  } else if (st.place) choosePlace(st.place);
}
