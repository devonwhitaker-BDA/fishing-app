import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { qcRulesFor, qcStatus, qcExceptions, QC_ZONES } from '../js/quebec.js';

// Rows from the official zone 8 page (2026-27), trimmed.
const zone8 = {
  province: 'QC', zone: '8', name: 'Zone 8', idZone: 8, season: 'From April 1st, 2026 to March 31st, 2027',
  source: 'https://peche.faune.gouv.qc.ca/regpec/en/Info/Reglements?id_zone=8',
  rules: [
    { period: 'From April 1st, 2026 to March 31st, 2027', from: '2026-04-01', to: '2027-03-31', species: 'Striped bass', limit: 'Fishing prohibited' },
    { period: 'From May 1st, 2026 to March 31st, 2027', from: '2026-05-01', to: '2027-03-31', species: 'Pike', limit: '6 in all' },
    { period: 'From May 10th, 2026 to May 31st, 2026', from: '2026-05-10', to: '2026-05-31', species: 'Walleye', limit: '6', length: '37 cm to 53 cm inclusively' },
    { period: 'From June 1st, 2026 to March 31st, 2027', from: '2026-06-01', to: '2027-03-31', species: 'Walleye and sauger', limit: '6 in all' },
    { period: 'From June 15th, 2026 to December 19th, 2026', from: '2026-06-15', to: '2026-12-19', species: 'Muskellunge and tiger muskellunge', limit: '1 in all', length: '137 cm or more' },
    { period: 'From June 15th, 2026 to March 31st, 2027', from: '2026-06-15', to: '2027-03-31', species: 'Bass', limit: '6 in all' },
    { period: 'From April 1st, 2026 to March 31st, 2027', from: '2026-04-01', to: '2027-03-31', species: 'Other species', limit: 'no limit' },
  ],
  exceptions: [
    { name: 'Lac des Deux Montagnes', idEndro: 1 },
    { name: 'Rivière des Prairies b) That part between the Pie-IX bridge and the dam', idEndro: 12946 },
  ],
};
const day = (y, m, d) => new Date(y, m - 1, d);

test('bass rules skip striped bass; walleye spans both walleye periods', () => {
  assert.deepEqual(qcRulesFor(zone8, 'smb').rules.map(r => r.species), ['Bass']);
  assert.equal(qcRulesFor(zone8, 'wal').rules.length, 2);
  const cat = qcRulesFor(zone8, 'cat');
  assert.equal(cat.viaOther, true);
  assert.equal(cat.rules[0].species, 'Other species');
});

test('walleye open May 20, runs through back-to-back periods to March 31', () => {
  const s = qcStatus(qcRulesFor(zone8, 'wal').rules, day(2026, 5, 20));
  assert.equal(s.state, 'open');
  assert.equal(s.until.getMonth(), 2); // March
  assert.equal(s.until.getFullYear(), 2027);
});

test('bass closed in early June and opens June 15', () => {
  const s = qcStatus(qcRulesFor(zone8, 'lmb').rules, day(2026, 6, 3));
  assert.equal(s.state, 'closed');
  assert.equal(s.opens.getMonth(), 5);
  assert.equal(s.opens.getDate(), 15);
});

test('muskie closes after December 19 with no reopening this season', () => {
  const s = qcStatus(qcRulesFor(zone8, 'mus').rules, day(2026, 12, 25));
  assert.equal(s.state, 'closed');
  assert.equal(s.opens, null);
});

test('"All species: Fishing prohibited" closes everything', () => {
  const z = { rules: [{ period: 'x', from: '2026-04-01', to: '2027-03-31', species: 'All species', limit: 'Fishing prohibited' }] };
  const s = qcStatus(qcRulesFor(z, 'brk').rules, day(2026, 7, 1));
  assert.equal(s.state, 'closed');
  assert.equal(s.allYear, true);
});

test('dates outside the 2026-27 rules are reported as unknown', () => {
  assert.equal(qcStatus(qcRulesFor(zone8, 'pik').rules, day(2027, 5, 1)).state, 'unknown');
});

test('exceptions match by name, ignoring lac/rivière/des', () => {
  assert.equal(qcExceptions(zone8, { name: 'Lake of Two Mountains' }).length, 0);
  assert.equal(qcExceptions(zone8, { name: 'Lac des Deux-Montagnes' }).length, 1);
  assert.equal(qcExceptions(zone8, { name: 'Rivière des Prairies' }).length, 1);
  assert.equal(qcExceptions(zone8, { name: 'Lac Memphrémagog' }).length, 0);
});

test('every bundled Quebec zone file is well formed and listed', () => {
  const dir = new URL('../data/quebec/', import.meta.url);
  let files = [];
  try { files = readdirSync(dir).filter(f => /^zone-.+\.json$/.test(f)); } catch { /* none yet */ }
  const slugs = new Set(QC_ZONES.map(z => z.slug));
  for (const f of files) {
    const z = JSON.parse(readFileSync(new URL(f, dir), 'utf8'));
    assert.ok(slugs.has(z.zone), `${f}: unknown zone ${z.zone}`);
    assert.equal(f, `zone-${z.zone}.json`);
    assert.equal(z.idZone, QC_ZONES.find(q => q.slug === z.zone).id, `${f}: idZone`);
    for (const r of z.rules) {
      assert.match(r.from, /^2026-\d\d-\d\d$|^2027-0[1-3]-\d\d$/, `${f}: ${r.species} from`);
      assert.match(r.to, /^2026-\d\d-\d\d$|^2027-0[1-3]-\d\d$/, `${f}: ${r.species} to`);
      assert.ok(r.from <= r.to, `${f}: ${r.species} period order`);
    }
  }
});
