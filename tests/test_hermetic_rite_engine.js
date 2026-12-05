'use strict';
const test = require('node:test');
const assert = require('node:assert');
const {
  buildHermeticRite, reflectionsOf, riteTotals, keyCoverage,
  principleAudit, cadreDevotion, recentFeed, riteIndex, bandOf
} = require('../public/hermetic_rite_engine.js');

// Helpers: realistic reflection rows matching live /api/status.
function refl(over = {}) {
  return {
    id: over.id || 'refl_1',
    cycleCount: over.cycle ?? 1,
    agentId: over.agentId || 'A1',
    agentName: over.agentName || 'Agent1',
    cadre: over.cadre || 'Architects',
    keyNumber: over.key ?? 0,
    cardName: over.card || 'The Fool',
    hypothesis: over.hypothesis || 'h',
    reflection: over.reflection || 'r',
    convergedAction: over.converged === undefined ? 'act' : over.converged,
    principleChecked: over.principle || 'Mentalism',
    emotionalValence: over.valence ?? 0.8,
    importanceWeight: over.importance ?? 0.7,
    timestamp: over.at ?? 1000
  };
}

test('reflectionsOf: extracts array, filters non-objects, handles items wrapper', () => {
  assert.deepEqual(reflectionsOf(null), []);
  assert.deepEqual(reflectionsOf({}), []);
  assert.deepEqual(reflectionsOf({ mentalReflections: [refl(), null, 'x'] }).length, 1);
  assert.equal(reflectionsOf({ mentalReflections: { items: [refl(), refl()] } }).length, 2);
});

test('riteTotals: aggregates count, convergence, distinct sets, averages', () => {
  const rs = [
    refl({ agentId: 'A1', cadre: 'Architects', key: 0, converged: 'act', valence: 0.9, importance: 0.8, at: 100 }),
    refl({ agentId: 'A1', cadre: 'Architects', key: 1, converged: 'act', valence: 0.7, importance: 0.6, at: 200 }),
    refl({ agentId: 'B1', cadre: 'Swarm', key: 1, converged: false, valence: 0.5, importance: 0.4, at: 300 })
  ];
  const t = riteTotals(rs);
  assert.equal(t.count, 3);
  assert.equal(t.convergedCount, 2);
  assert.equal(t.convergedRate, 67);
  assert.equal(t.distinctAgents, 2);
  assert.equal(t.distinctCadres, 2);
  assert.equal(t.distinctKeys, 2);
  assert.equal(t.avgValence, 0.7);
  assert.equal(t.avgImportance, 0.6);
  assert.equal(t.latestAt, 300);
});

test('riteTotals: empty input is safe (no NaN, no crash)', () => {
  const t = riteTotals([]);
  assert.equal(t.count, 0);
  assert.equal(t.convergedRate, 0);
  assert.equal(t.avgValence, 0);
  assert.equal(t.avgImportance, 0);
  assert.equal(t.latestAt, 0);
});

test('keyCoverage: histogram desc, 22-length curve, mostReflected', () => {
  const rs = [
    refl({ key: 3 }), refl({ key: 3 }), refl({ key: 3 }),
    refl({ key: 7 }), refl({ key: 7 }), refl({ key: 21 })
  ];
  const k = keyCoverage(rs);
  assert.deepEqual(k.mostReflected, [3, 3]);
  assert.equal(k.histogram.length, 3);
  assert.equal(k.histogram[0][0], 3);
  assert.equal(k.curve.length, 22);
  assert.equal(k.curve[3], 3);
  assert.equal(k.curve[7], 2);
  assert.equal(k.curve[21], 1);
  assert.equal(k.curve[0], 0);
});

test('keyCoverage: skips rows without keyNumber', () => {
  const k = keyCoverage([{ keyNumber: undefined, id: 'x' }, refl({ key: 5 })]);
  assert.equal(k.histogram.length, 1);
  assert.deepEqual(k.mostReflected, [5, 1]);
});

test('principleAudit: histogram desc + distinct count', () => {
  const rs = [
    refl({ principle: 'Mentalism' }), refl({ principle: 'Mentalism' }),
    refl({ principle: 'Correspondence' }), { principleChecked: '', id: 'raw' }
  ];
  const p = principleAudit(rs);
  assert.equal(p.distinct, 3); // '' -> 'Unstated'
  assert.deepEqual(p.histogram[0], ['Mentalism', 2]);
  assert.ok(p.histogram.some(([name]) => name === 'Unstated'));
});

test('cadreDevotion: per-cadre count, avgValence, converged, sorted desc', () => {
  const rs = [
    refl({ cadre: 'Architects', valence: 0.9, converged: 'a' }),
    refl({ cadre: 'Architects', valence: 0.7, converged: 'b' }),
    refl({ cadre: 'Swarm', valence: 0.5, converged: false }),
    refl({ cadre: 'Swarm', valence: 0.5, converged: 'c' })
  ];
  const c = cadreDevotion(rs);
  assert.equal(c.length, 2);
  assert.equal(c[0].cadre, 'Architects'); // count 2 ties -> stable, both 2
  assert.equal(c[0].count, 2);
  assert.equal(c[0].avgValence, 0.8);
  assert.equal(c[0].converged, 2);
  assert.equal(c[1].converged, 1);
});

test('recentFeed: newest-first, limited, mapped fields', () => {
  const rs = [
    refl({ id: 'r1', agentName: 'Alpha', key: 1, card: 'The Magician', principle: 'Mentalism', at: 100 }),
    refl({ id: 'r2', agentName: 'Beta', key: 2, card: 'The High Priestess', principle: 'Correspondence', at: 300 }),
    refl({ id: 'r3', agentName: 'Gamma', key: 3, card: 'The Empress', principle: 'Vibration', at: 200 })
  ];
  const f = recentFeed(rs, 2);
  assert.equal(f.length, 2);
  assert.equal(f[0].id, 'r2');
  assert.equal(f[1].id, 'r3');
  assert.equal(f[0].agent, 'Beta');
  assert.equal(f[0].cardName, 'The High Priestess');
  assert.equal(f[0].converged, true);
});

test('riteIndex: coverage + convergence + engagement composite', () => {
  const totals = { convergedRate: 100, avgValence: 1, avgImportance: 1 };
  const keys = { distinctKeys: 22 };
  const principles = { distinct: 7 };
  const idx = riteIndex(totals, keys, principles);
  assert.equal(idx, 100);
  const low = riteIndex({ convergedRate: 0, avgValence: 0, avgImportance: 0 }, { distinctKeys: 0 }, { distinct: 0 });
  assert.equal(low, 0);
  // mid sanity: bounded 0-100
  const mid = riteIndex({ convergedRate: 50, avgValence: 0.5, avgImportance: 0.5 }, { distinctKeys: 11 }, { distinct: 4 });
  assert.ok(mid >= 0 && mid <= 100);
});

test('bandOf: thresholds', () => {
  assert.equal(bandOf(85), 'RESONANT');
  assert.equal(bandOf(60), 'ATTUNED');
  assert.equal(bandOf(30), 'QUIET');
  assert.equal(bandOf(10), 'DORMANT');
});

test('buildHermeticRite: full payload shape from a snapshot', () => {
  const snap = {
    state: { day: 61 },
    mentalReflections: [
      refl({ agentId: 'A1', agentName: 'Alpha', cadre: 'Architects', key: 0, principle: 'Mentalism', valence: 0.9, at: 100 }),
            refl({ agentId: 'B1', agentName: 'Beta', cadre: 'Swarm', key: 1, principle: 'Correspondence', valence: 0.6, at: 200 })
    ]
  };
  const w = buildHermeticRite(snap);
  assert.equal(w.totals.count, 2);
  assert.equal(w.totals.convergedRate, 100);
  assert.equal(w.keys.curve.length, 22);
  assert.equal(w.principles.distinct, 2);
  assert.equal(w.cadres.length, 2);
  assert.equal(w.feed.length, 2);
  assert.equal(w.feed[0].agent, 'Beta'); // newest first
  assert.ok(w.index >= 0 && w.index <= 100);
  assert.ok(['RESONANT', 'ATTUNED', 'QUIET', 'DORMANT'].includes(w.band));
});

test('buildHermeticRite: empty snapshot is safe', () => {
  const w = buildHermeticRite({});
  assert.equal(w.totals.count, 0);
  assert.equal(w.feed.length, 0);
  assert.equal(w.cadres.length, 0);
  assert.equal(w.index, 0);
  assert.equal(w.band, 'DORMANT');
});
