import { test } from 'node:test';
import assert from 'node:assert/strict';
import { recommend, estimateWaterC, pressureTrend, biteAt, tempBase, bestWindows } from '../js/engine.js';
import { SPECIES } from '../js/lures.js';

const ctx = (o = {}) => ({ waterF: 70, light: 'bright', wind: 6, clar: 'stained', trend: 'steady', front: false, season: 'sum', ice: false, unit: 'C', ...o });

test('every species gives at least one pick across the open-water range', () => {
  for (const k of Object.keys(SPECIES)) for (const t of [40, 55, 68, 78]) {
    assert.ok(recommend(k, ctx({ waterF: t })).length > 0, `${k} at ${t}°F`);
  }
});

test('cold water favours slow baits, warm low light favours topwater for bass', () => {
  assert.equal(recommend('lmb', ctx({ waterF: 44, front: true })).at(0).lure.speed, 's');
  assert.match(recommend('lmb', ctx({ waterF: 74, light: 'low', wind: 3 }))[0].lure.kind, /top|frog/);
});

test('ice mode returns ice patterns', () => {
  assert.match(recommend('wal', ctx({ waterF: 34, ice: true }))[0].why[0], /Ice/);
});

test('water estimate lags air temps and pressure trend reads direction', () => {
  assert.ok(Math.abs(estimateWaterC([10, 10, 10]) - 10) < 1e-9);
  assert.ok(estimateWaterC([5, 10, 20]) > 10);
  assert.equal(pressureTrend([1020, 1019, 1018, 1017, 1016, 1015, 1014, 1013, 1012, 1011, 1010, 1009, 1008]).trend, 'falling');
});

test('bite scores stay in range and windows are 3 h apart', () => {
  const sun = { rise: 6, set: 20, rise2: 6, set2: 20 };
  const s = Array.from({ length: 18 }, (_, i) => biteAt('wal', tempBase('wal', 60, false), { h: 14 + i, sun, cloud: 50, wind: 8, trend: 'steady', front: false, moon: 10 }));
  for (const p of s) assert.ok(p.score >= 5 && p.score <= 98);
  const w = bestWindows(s);
  assert.ok(w.length === 2 && Math.abs(w[0].h - w[1].h) >= 3);
});
