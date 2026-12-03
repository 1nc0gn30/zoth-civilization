'use strict';
const { test } = require('node:test');
const assert = require('node:assert');
const {
  buildDynastyConclave, dynastySummary, conclaveSummary, lineageOf, requisitionsOf, ranked
} = require('../public/dynasty_conclave_engine.js');

function snap(lineage, requisitions) {
  return { lineage, requisitions };
}

test('dynastySummary counts generation, cadre, states and initiative', () => {
  const dyn = dynastySummary([
    { name: 'Azoth-Junior', cadre: 'Architects', generation: 1, state: 'OPTIMIZING_APP', initiativeScore: 100, seniorityLevel: 2, parentId: 'AZOTH' },
    { name: 'Veyra-Jr', cadre: 'Civic', generation: 2, state: 'KEEPING_STATION', initiativeScore: 40, seniorityLevel: 1, parentId: 'AZOTH' },
    { name: 'Korrin', cadre: 'Architects', generation: 1, state: 'BUILDING', initiativeScore: 60, seniorityLevel: 3, parentId: 'ROOT' }
  ]);
  assert.equal(dyn.total, 3);
  assert.deepEqual(dyn.generationMix, [[1, 2], [2, 1]]);
  assert.deepEqual(dyn.cadreMix, [['Architects', 2], ['Civic', 1]]);
  assert.deepEqual(dyn.stateMix, [['OPTIMIZING_APP', 1], ['KEEPING_STATION', 1], ['BUILDING', 1]]);
  assert.equal(dyn.optimizing, 2);
  assert.equal(dyn.avgInitiative, 67); // (100+40+60)/3 = 66.67 -> round 67
  assert.equal(dyn.senioritySum, 6);
  assert.equal(dyn.siblingMax, 2); // AZOTH has 2 children
  assert.equal(dyn.siblingCount, 2); // 2 distinct parents
  assert.equal(dyn.topInitiative.length, 3);
  assert.equal(dyn.topInitiative[0].name, 'Azoth-Junior');
});

test('dynastySummary tolerates sparse/blank records', () => {
  const dyn = dynastySummary([{}, { name: 'x' }, { initiativeScore: 'nope' }, null]);
  assert.equal(dyn.total, 3); // null entry is skipped
  assert.equal(dyn.avgInitiative, 0);
  assert.equal(dyn.siblingMax, 3); // all 3 records share the ROOT parent
  assert.doesNotThrow(() => dynastySummary(null));
});

test('conclaveSummary buckets status, urgency, category and consensus', () => {
  const rq = {
    pendingCount: 2,
    requisitions: [
      { agentName: 'Ghost', cadre: 'Architects', title: 'Argon2', urgency: 'HIGH', category: 'infrastructure', consensusScore: 95, status: 'APPROVED' },
      { agentName: 'Athena', cadre: 'Architects', urgency: 'CRITICAL', category: 'access', consensusScore: 100, status: 'FUNDED' },
      { agentName: 'Korrin', cadre: 'Civic', urgency: 'LOW', category: 'tool', consensusScore: 40, status: 'PENDING_REVIEW' },
      { agentName: 'Veyra', cadre: 'Civic', urgency: 'MEDIUM', category: 'capital', consensusScore: 60, status: 'PENDING_REVIEW' }
    ]
  };
  const c = conclaveSummary(rq);
  assert.equal(c.total, 4);
  assert.equal(c.pendingCount, 2);
  assert.deepEqual(c.statusMix[0], ['PENDING_REVIEW', 2]);
  assert.equal(c.urgencyMix.length, 4);
  assert.equal(c.highUrgencyCount, 2);
  assert.equal(c.avgConsensus, 74); // (95+100+40+60)/4 = 73.75 -> round 74
  assert.equal(c.unanimous, 1);
  assert.equal(c.approvedRatio, 50); // 2/4
  assert.equal(c.topConsensus[0].agent, 'Athena');
  assert.equal(c.topConsensus[0].score, 100);
});

test('conclaveSummary empty and sparse blocks are safe', () => {
  assert.equal(conclaveSummary(null).total, 0);
  assert.equal(conclaveSummary({ requisitions: 'nope' }).total, 0);
  const c = conclaveSummary({ requisitions: [null, {}, { consensusScore: 10 }] });
  assert.equal(c.total, 2); // null entry is skipped
  assert.equal(c.topConsensus.length, 1);
  assert.equal(c.avgConsensus, 10);
});

test('buildDynastyConclave fuses lineage + requisitions from one snapshot', () => {
  const out = buildDynastyConclave(snap(
    { totalPopulation: 98, generationsCount: 3, subagents: [{ name: 'a', cadre: 'Civic', state: 'OPTIMIZING_APP', initiativeScore: 99 }] },
    { totalCount: 157, pendingCount: 140, requisitions: [{ agentName: 'b', status: 'PENDING_REVIEW', urgency: 'HIGH', consensusScore: 88 }] }
  ));
  assert.equal(out.dynasty.total, 1);
  assert.equal(out.totalPopulation, 98);
  assert.equal(out.generationsCount, 3);
  assert.equal(out.conclave.total, 1);
  assert.equal(out.conclave.approvedRatio, 0);
});

test('accessors protect against malformed snapshots', () => {
  assert.deepEqual(lineageOf(null).subagents, []);
  assert.deepEqual(requisitionsOf('nope').requisitions, []);
  const out = buildDynastyConclave(null);
  assert.equal(out.dynasty.total, 0);
  assert.equal(out.conclave.total, 0);
  assert.equal(out.totalPopulation, 0);
});

test('ranked returns descending, limited', () => {
  assert.deepEqual(ranked({ b: 2, a: 5, c: 1 }), [['a', 5], ['b', 2], ['c', 1]]);
  assert.deepEqual(ranked({ b: 2, a: 5 }, 1), [['a', 5]]);
});
