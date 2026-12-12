import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseDepthFt, windShore, pickSpots, windVector } from '../js/spots.js';

// Test lake: an ellipse centred at (44.4, -79.42); deeper contours crowd toward the east shore.
const C = [-79.42, 44.4], kx = 1 / (Math.cos(44.4 * Math.PI / 180) * 111320), ky = 1 / 110540;
const ellipse = (rx, ry, ox = 0, n = 72) => Array.from({ length: n + 1 }, (_, i) => {
  const a = (i % n) / n * 2 * Math.PI;
  return [C[0] + (ox + rx * Math.cos(a)) * kx, C[1] + ry * Math.sin(a) * ky];
});
export const lake = { type: 'Polygon', coordinates: [ellipse(4000, 2500)] };
export const contours = [1.5, 3, 4.5, 6, 9, 12, 15].map(d => {
  const k = 1 - d / 16;
  return { depth: d, coords: ellipse(4000 * k, 2500 * k, 4000 * (1 - k) * 0.85) };
});

test('parses depth text', () => {
  assert.deepEqual(parseDepthFt('Weed edges, 8–20 ft; shallower when windy'), [8, 20]);
  assert.deepEqual(parseDepthFt('Just above 10 ft'), [7, 13]);
  assert.equal(parseDepthFt('Surface'), null);
});

test('wind vector points where the wind blows to', () => {
  const [e, n] = windVector(270); // from the west → blows east
  assert.ok(e > 0.99 && Math.abs(n) < 1e-9);
});

test('a west wind lights up the east shore only', () => {
  const lines = windShore(lake, 270, 20);
  assert.ok(lines.length >= 1);
  for (const l of lines) for (const [lon] of l) assert.ok(lon > C[0], 'every wind-shore point is east of centre');
  assert.deepEqual(windShore(lake, 270, 3), [], 'no wind-blown shore in light wind');
});

test('spots sit on the target depth, favour the steep, windy east side, and are spread out', () => {
  const shore = windShore(lake, 270, 20);
  const spots = pickSpots({ contours, band: [2.5, 5], shore, windKmh: 20 });
  assert.equal(spots.length, 3);
  assert.ok(spots[0].lon > C[0], 'best spot is on the east side');
  assert.ok(spots[0].reasons.some(r => /drop-off/.test(r)));
  const d = (a, b) => Math.hypot((a.lon - b.lon) / kx, (a.lat - b.lat) / ky);
  assert.ok(d(spots[0], spots[1]) >= 400 && d(spots[1], spots[2]) >= 400);
});

test('no contours and no wind gives no spots', () => {
  assert.deepEqual(pickSpots({ contours: [], band: [2, 5], shore: [] }), []);
});

test('a coarse chart with no line in the band still gives spots on the closest line, flagged', () => {
  const coarse = contours.filter(c => c.depth >= 8);
  assert.ok(coarse.length, 'fixture has deep lines');
  const spots = pickSpots({ contours: coarse, band: [2, 5], shore: [] });
  assert.ok(spots.length >= 1);
  assert.ok(spots[0].reasons[0].includes('closest the chart has') && spots[0].reasons[0].includes('shallower'));
});
