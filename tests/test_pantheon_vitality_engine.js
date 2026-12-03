'use strict';
const test = require('node:test');
const assert = require('node:assert');
const V = require('../public/pantheon_vitality_engine.js');

function row(over) {
  return Object.assign({
    id: 'X', name: 'X', cadre: 'Code', color: '#fff',
    stateClass: 'working', state: 'CRAFTING', action: 'forge',
    tool: 'agy:executing', initiative: 80, prana: 90,
    seniority: 5, lastAdytum: 0, lastActiveMs: 0, lastActiveLabel: 'now'
  }, over || {});
}

test('vitalityScore: high init+prana+fresh => THRIVING range', () => {
  const now = 2_000_000_000_000;
  const r = row({ initiative: 100, prana: 100, seniority: 5, lastActiveMs: now - 1000, lastAdytum: now - 30_000 });
  const s = V.vitalityScore(r, now);
  assert.ok(s >= 75, 'expected high score, got ' + s);
  assert.ok(s <= 100);
});

test('vitalityScore: low prana/exhausted => low score', () => {
  const now = 2_000_000_000_000;
  const r = row({ initiative: 20, prana: 10, seniority: 1, lastActiveMs: now - 5 * 60 * 60 * 1000 });
  const s = V.vitalityScore(r, now);
  assert.ok(s < 40, 'expected low score, got ' + s);
});

test('needsRest: prana below threshold => true', () => {
  const now = 2_000_000_000_000;
  assert.equal(V.needsRest(row({ prana: 30, lastAdytum: now - 60_000 }), now), true);
  assert.equal(V.needsRest(row({ prana: 90, lastAdytum: now - 60_000 }), now), false);
});

test('needsRest: stale meditation (2h+) while working => true; idle forgiven', () => {
  const now = 2_000_000_000_000;
  const stale = now - (V.MEDITATION_STALE_MS + 60_000);
  assert.equal(V.needsRest(row({ lastAdytum: stale, stateClass: 'working' }), now), true);
  assert.equal(V.needsRest(row({ lastAdytum: stale, stateClass: 'idle' }), now), false);
});

test('needsRest: never meditated (lastAdytum 0) => true', () => {
  assert.equal(V.needsRest(row({ lastAdytum: 0 }), 1e12), true);
});

test('buildPantheonVitality: pure totals + per-agent band + ordering', () => {
  const now = 2_000_000_000_000;
  const snap = { agents: [
    { id: 'A', name: 'Alive', cadre: 'Code', color: '#123', state: 'CRAFTING',
      seniorityLevel: 5, initiativeScore: 100, prana: 100,
      lastAdytumMeditation: now - 60_000, toolActive: 't1' },
    { id: 'B', name: 'Burned', cadre: 'Code', color: '#321', state: 'CRAFTING',
      seniorityLevel: 2, initiativeScore: 15, prana: 5,
      lastAdytumMeditation: now - 6 * 60 * 60 * 1000, toolActive: 't2' },
    { id: 'C', name: 'Calm', cadre: 'Arch', color: '#abc', state: 'RESTING',
      seniorityLevel: 7, initiativeScore: 60, prana: 80,
      lastAdytumMeditation: now - 30_000, toolActive: '' }
  ] };
  const v = V.buildPantheonVitality(snap, now);
  assert.equal(v.totals.count, 3);
  assert.equal(v.agents.length, 3);
  // least vital first
  assert.equal(v.agents[0].name, 'Burned');
  assert.equal(v.agents[0].needsRest, true);
  assert.equal(v.agents[0].band, 'EXHAUSTED');
  assert.ok(v.agents[0].restReason.length > 0);
  assert.equal(v.agents[2].needsRest, false);
  // avg is bounded
  assert.ok(v.totals.avgVitality >= 0 && v.totals.avgVitality <= 100);
});

test('buildPantheonVitality: null/empty snapshot is safe', () => {
  const v = V.buildPantheonVitality(null, 1e12);
  assert.equal(v.totals.count, 0);
  assert.deepEqual(v.agents, []);
  assert.equal(v.totals.avgVitality, 0);
});
