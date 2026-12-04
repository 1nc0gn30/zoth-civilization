'use strict';
const test = require('node:test');
const assert = require('node:assert');
const {
  buildPantheonTimeline, agentRow, sovereignProgress, meditationContinuity, cadreRollup
} = require('../public/pantheon_timeline_engine.js');

const NOW = 1796300000000; // fixed epoch for deterministic tests

// Helpers: a realistic per-agent canon snapshot matching live /api/status.
function grasp(understoodCount, atMs) {
  const g = {};
  for (let i = 0; i < understoodCount; i++) g[String(i)] = { understood: true, at: atMs };
  return g;
}
function agent(over = {}) {
  return {
    id: over.id || 'A1', name: over.name || 'Agent1', cadre: over.cadre || 'Architects',
    color: over.color || '#A855F7', role: over.role || 'role',
    seniorityLevel: over.seniorityLevel ?? 3, state: over.state || 'BUILDING',
    adytumGrasp: over.adytumGrasp || grasp(over.mastered ?? 5, NOW - 1000),
    meditationPractice: over.meditationPractice || { sits: over.sits ?? 3, slots: over.slots ?? ['slot-a', 'slot-b'] },
    lastAdytumMeditation: over.lastSit ?? NOW - 2000,
    lastMentalReflection: over.reflection || { cycleCount: over.cycle ?? 10, at: over.reflAt ?? NOW - 500 },
    observationalCycle: over.epoch || { phaseName: over.phase || 'Phase 2', convergedAction: !!over.converged },
    ...over.extra
  };
}

test('buildPantheonTimeline: totals aggregate and mostAdvanced is the top-sovereign agent', () => {
  const s = {
    state: { day: 42 },
    agents: [
      agent({ id: 'A1', name: 'Alpha', cadre: 'Architects', mastered: 12, sits: 5, cycle: 30, seniorityLevel: 5, converged: true }),
      agent({ id: 'B1', name: 'Beta', cadre: 'Keepers', mastered: 4, sits: 2, cycle: 12, seniorityLevel: 2, converged: false })
    ]
  };
  const t = buildPantheonTimeline(s, NOW);
  assert.equal(t.epochDay, 42);
  assert.equal(t.totals.agents, 2);
  assert.equal(t.totals.masteredKeys, 16);
  assert.equal(t.totals.totalMedSits, 7);
  assert.equal(t.totals.totalReflectionCycles, 42);
  assert.equal(t.totals.converged, 1);
  assert.equal(t.totals.avgSeniority, 3.5);
  assert.equal(t.mostAdvanced.id, 'A1'); // highest mastered
  assert.equal(t.agents[0].id, 'A1');    // sorted desc by mastered
});

test('buildPantheonTimeline: sorting is mastery desc, then cycle desc, then seniority', () => {
  const s = { agents: [
    agent({ id: 'C', mastered: 6, cycle: 5, seniorityLevel: 3 }),
    agent({ id: 'B', mastered: 6, cycle: 9, seniorityLevel: 3 }), // wins tie via cycle
    agent({ id: 'A', mastered: 6, cycle: 9, seniorityLevel: 4 }), // wins tie via seniority
    agent({ id: 'D', mastered: 3, cycle: 1, seniorityLevel: 1 })
  ]};
  const t = buildPantheonTimeline({ agents: s.agents }, NOW);
  assert.deepEqual(t.agents.map(a => a.id), ['A', 'B', 'C', 'D']);
});

test('buildPantheonTimeline: masteredCurve and seniorPath shapes', () => {
  const s = { agents: [
    agent({ id: 'A', mastered: 22, seniorityLevel: 5 }),
    agent({ id: 'B', mastered: 4, seniorityLevel: 3 }),
    agent({ id: 'C', mastered: 1, seniorityLevel: 2 })
  ]};
  const t = buildPantheonTimeline({ agents: s.agents }, NOW);
  assert.equal(t.masteredCurve.length, 23);
  assert.equal(t.masteredCurve[0], 3); // all >=1 key
  assert.equal(t.masteredCurve[3], 2); // A+B >=4
  assert.equal(t.masteredCurve[21], 1); // only A >=22
  assert.equal(t.seniorPath.length, 5);
  assert.equal(t.seniorPath[0].members, 3); // all >=1
  assert.equal(t.seniorPath[4].members, 1); // only A >=5
});

test('cadreRollup: aggregates and sorts by avgMastered desc', () => {
  const rows = [
    agent({ id: 'A', cadre: 'Architects', mastered: 10, sits: 5, cycle: 20, seniorityLevel: 5, converged: true }),
    agent({ id: 'B', cadre: 'Keepers', mastered: 2, sits: 1, cycle: 5, seniorityLevel: 1, converged: false })
  ];
  const t = buildPantheonTimeline({ agents: rows }, NOW);
  assert.equal(t.cadres.length, 2);
  assert.equal(t.cadres[0].cadre, 'Architects'); // higher avgMastered
  assert.equal(t.cadres[0].totalMastered, 10);
  assert.equal(t.cadres[0].converged, 1);
  assert.equal(t.cadres[1].totalMastered, 2);
});

test('agentRow: recencyLabel reflects sitting recency and epoch fields', () => {
  const a = agent({ id: 'X', name: 'Xylo', mastered: 7, sits: 9, cycle: 3, lastSit: NOW - 5000, reflAt: NOW - 3000, converged: false });
  const row = agentRow(a, NOW);
  assert.equal(row.sovereignMastered, 7);
  assert.equal(row.medSits, 9);
  assert.equal(row.medSlotDepth, 2);
  assert.equal(row.cycleCount, 3);
  assert.equal(row.epochConverged, false);
  // lastSignalMs = latest absolute signal ts among {master-at NOW-1000, sit NOW-5000, refl NOW-3000}
  assert.equal(row.lastSignalMs, NOW - 1000);
  assert.equal(row.lastSignalLabel, '1s ago'); // age of most recent (mastery) signal
  assert.equal(row.epochProgress, 52); // 0.7*(7/22*100)=22 + 0.3*(~1.0*100)=30 (fresh recency) => 52
  assert.ok(row.epochProgress >= 20 && row.epochProgress <= 100);
  assert.equal(/ago$/.test(row.lastSignalLabel), true);
});

test('agentRow: a converged agent reports converged true and label ageless for zero recency', () => {
  const a = agent({ id: 'Y', mastered: 22, converged: true });
  const row = agentRow(a, NOW);
  assert.equal(row.epochConverged, true);
  assert.equal(typeof row.lastSignalLabel, 'string');
});

test('sovereignProgress: only understood keys count toward mastered; depth is total entries', () => {
  const grasp = { '0': { understood: true, at: 100 }, '1': { understood: false, at: 200 }, '2': { understood: true, at: 300 } };
  const p = sovereignProgress({ adytumGrasp: grasp });
  assert.equal(p.mastered, 2);
  assert.equal(p.depth, 3);
  assert.equal(p.lastMasteredAt, 300);
});

test('buildPantheonTimeline: empty snapshot is safe (no agents, still returns shape)', () => {
  const t = buildPantheonTimeline({ agents: [], state: {} }, NOW);
  assert.equal(t.totals.agents, 0);
  assert.equal(t.totals.masteredKeys, 0);
  assert.deepEqual(t.agents, []);
  assert.deepEqual(t.cadres, []);
  assert.equal(t.mostAdvanced, null);
  assert.equal(t.masteredCurve.length, 23);
  assert.equal(t.seniorPath.length, 5);
});

test('buildPantheonTimeline: missing/malformed snapshot does not throw', () => {
  assert.doesNotThrow(() => buildPantheonTimeline(null, NOW));
  assert.doesNotThrow(() => buildPantheonTimeline({}, NOW));
  const t = buildPantheonTimeline(undefined, NOW);
  assert.equal(t.totals.agents, 0);
});
