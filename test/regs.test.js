import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { resolveDate, parseSeason, seasonStatus, parseLimits, speciesRules, findExceptions, coreName } from '../js/regs.js';

const ymd = d => [d.getFullYear(), d.getMonth() + 1, d.getDate()];

test('resolves nth-weekday and special dates', () => {
  assert.deepEqual(ymd(resolveDate('third Saturday in May', 2026)), [2026, 5, 16]);
  assert.deepEqual(ymd(resolveDate('fourth Saturday in June', 2026)), [2026, 6, 27]);
  assert.deepEqual(ymd(resolveDate('1st Saturday in June', 2026)), [2026, 6, 6]);
  assert.deepEqual(ymd(resolveDate('Friday before fourth Saturday in April', 2026)), [2026, 4, 24]);
  assert.deepEqual(ymd(resolveDate('Labour Day', 2026)), [2026, 9, 7]);
  assert.deepEqual(ymd(resolveDate('third Sunday in March', 2026)), [2026, 3, 15]);
  assert.deepEqual(ymd(resolveDate('last day in February', 2028)), [2028, 2, 29]);
});

test('season status: open, closed and next opening', () => {
  const walleye = 'January 1 to March 15 and second Saturday in May to December 31';
  assert.equal(seasonStatus(walleye, new Date(2026, 1, 1)).state, 'open');
  const mid = seasonStatus(walleye, new Date(2026, 3, 1));
  assert.equal(mid.state, 'closed');
  assert.deepEqual(ymd(mid.opens), [2026, 5, 9]);
  const bass = seasonStatus('fourth Saturday in June to November 30', new Date(2026, 11, 12));
  assert.equal(bass.state, 'closed');
  assert.deepEqual(ymd(bass.opens), [2027, 6, 26]);
  assert.equal(seasonStatus('open all year').state, 'open');
  assert.equal(seasonStatus('closed all year').state, 'closed');
  assert.equal(seasonStatus('open from fourth Saturday in April to August 31 and from October 15 to December 31 (extended fall season)', new Date(2026, 9, 20)).state, 'open');
});

test('parses sport and conservation limits', () => {
  const l = parseLimits('S-4 and C-2; not more than 1 greater than 46 centimetres');
  assert.equal(l.sport, 4); assert.equal(l.cons, 2);
});

test('every season string in the bundled data parses', () => {
  const dir = new URL('../data/ontario/', import.meta.url);
  const bad = [];
  for (const f of fs.readdirSync(dir).filter(f => /^fmz-\d+\.json$/.test(f))) {
    const z = JSON.parse(fs.readFileSync(new URL(f, dir)));
    const seasons = [
      ...z.species.flatMap(s => s.periods.map(p => p.season)),
      ...z.speciesExceptions.map(e => e.season),
      ...z.waterbodyExceptions.flatMap(w => w.rules.map(r => r.season)),
    ].filter(Boolean);
    for (const s of seasons) if (parseSeason(s, 2026).kind === 'unknown') bad.push(`${f}: ${s}`);
  }
  assert.deepEqual(bad, []);
});

test('zone data has the expected shape', () => {
  const dir = new URL('../data/ontario/', import.meta.url);
  for (const f of fs.readdirSync(dir).filter(f => /^fmz-\d+\.json$/.test(f))) {
    const z = JSON.parse(fs.readFileSync(new URL(f, dir)));
    assert.equal(`fmz-${z.zone}.json`, f);
    for (const k of ['species', 'speciesExceptions', 'waterbodyExceptions', 'sanctuaries', 'aggregate']) assert.ok(Array.isArray(z[k]), `${f} ${k}`);
    assert.ok(z.species.length > 0, `${f} has species`);
  }
});

test('finds species rules and lake exceptions', () => {
  const z = JSON.parse(fs.readFileSync(new URL('../data/ontario/fmz-16.json', import.meta.url)));
  assert.ok(speciesRules(z, 'wal').length >= 1);
  assert.equal(coreName('Lake Simcoe'), 'simcoe');
  const e = findExceptions(z, { name: 'Lake Simcoe', lat: 44.40, lon: -79.42 }, 'lkt');
  assert.ok(e.some(x => /Simcoe/.test(x.name) && x.rules.length), 'Lake Simcoe lake trout exception found');
});
