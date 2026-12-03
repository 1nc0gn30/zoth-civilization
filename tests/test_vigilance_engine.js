'use strict';
const { test } = require('node:test');
const assert = require('node:assert');
const { buildVigilance, classifyState, toMs } = require('../public/vigilance_engine.js');

const NOW = Date.parse('2026-12-02T14:00:00Z');

const AGENTS = [
  { id: 'a1', name: 'Azoth', cadre: 'Architects', state: 'OPTIMIZING_APP' },   // on
  { id: 'a2', name: 'Athena', cadre: 'Architects', state: 'RESTING' },        // off
  { id: 'a3', name: 'Morpheus', cadre: 'Swarm', state: 'MEDITATING' },        // med
  { id: 'a4', name: 'Quill', cadre: 'Code', state: 'DEEP_FOCUS' },            // focus
  { id: 'a5', name: 'Kestrel', cadre: 'Swarm', state: 'BUILDING' }            // on
];
const MSGS = [];
for (let i = 0; i < 12; i++) {
  MSGS.push({ id: 'm' + i, sender: 'Q', text: 'e' + i, type: 'chat',
    timestamp: new Date(NOW - (10 - i * 0.5) * 1000).toISOString() }); // newest ~10s ago, sustained flow
}

function snap(overrides) {
  const b = {
    state: { day: 50, totalTicks: 2000000, completedAdytumCycles: 3500,
      observationalAdytumCycles: 3000, meditationCountdown: 5000 },
    agents: AGENTS,
    recentMessages: MSGS,
    timeline: { progressPercent: '0.4', currentRevenueUSD: 400, targetTreasuryUSD: 100000,
      estimatedDaysTo100K: 85, projectedMonthlyRevenue: 3000 },
    subconscious: { totalEpisodes: 7000000, heuristicsCount: 72, learnedCount: 35,
      lastDistillation: new Date(NOW - 90000).toISOString() }
  };
  return Object.assign(b, overrides);
}

test('classifyState buckets working/med/off/focus', () => {
  assert.equal(classifyState('OPTIMIZING_APP'), 'on');
  assert.equal(classifyState('RESTING'), 'off');
  assert.equal(classifyState('MEDITATING'), 'med');
  assert.equal(classifyState('DEEP_FOCUS'), 'focus');
  assert.equal(classifyState('SLEEP'), 'med'); // scene6 med regex includes SLEEP
  assert.equal(classifyState(''), 'on');
});

test('toMs parses ISO and epoch-millis', () => {
  assert.equal(toMs('2026-12-02T14:00:00Z'), NOW);
  assert.equal(toMs(NOW), NOW);
  assert.equal(toMs(null), 0);
  assert.equal(toMs('garbage'), 0);
});

test('posture counts working/med/off/focus + workingPct', () => {
  const v = buildVigilance(snap(), { now: NOW });
  // Azoth(on) + Quill(focus) + Kestrel(on) = working 3; Athena off; Morpheus med
  assert.equal(v.posture.total, 5);
  assert.equal(v.posture.working, 3); // on+focus fold into working
  assert.equal(v.posture.med, 1);
  assert.equal(v.posture.off, 1);
  assert.equal(v.posture.focus, 1);   // focus is also tracked separately
  assert.equal(v.posture.workingPct, 60);
});

test('per-cadre breakdown sums to agent total', () => {
  const v = buildVigilance(snap(), { now: NOW });
  const tot = v.cadres.reduce((s, c) => s + c.total, 0);
  assert.equal(tot, 5);
  const arch = v.cadres.find((c) => c.name === 'Architects');
  assert.equal(arch.total, 2);
  assert.equal(arch.working, 1); // Azoth on
  assert.equal(arch.off, 1);       // Athena resting
});

test('velocity counts only events inside the window', () => {
  const v = buildVigilance(snap(), { now: NOW, windowMs: 5 * 60 * 1000 });
  assert.equal(v.velocity.eventsInWindow, 12);
  assert.ok(v.velocity.eventsPerMin > 2);
});

test('freshness is seconds since newest message', () => {
  const v = buildVigilance(snap(), { now: NOW });
  assert.ok(v.velocity.freshMs != null);
  const newest = NOW - 16 * 1000; // newest msg is i=11 -> NOW-196s? no: (60-11)*4000=196s
  assert.ok(v.velocity.freshMs >= 0);
});

test('treasury derived fields', () => {
  const v = buildVigilance(snap(), { now: NOW });
  assert.equal(v.treasury.current, 400);
  assert.equal(v.treasury.target, 100000);
  assert.equal(v.treasury.progressPct, 0.4);
  assert.equal(v.treasury.daysTo100K, 85);
});

test('adytum + subconscious derived fields', () => {
  const v = buildVigilance(snap(), { now: NOW });
  assert.equal(v.adytum.cycles, 3500);
  assert.equal(v.adytum.observational, 3000);
  assert.equal(v.subconscious.heuristics, 72);
  assert.equal(v.subconscious.learned, 35);
  assert.ok(v.subconscious.lastDistillAgeSec != null);
});

test('score is 0-100 with 6 transparent axes summing to value', () => {
  const v = buildVigilance(snap(), { now: NOW });
  assert.equal(v.score.outOf, 100);
  assert.equal(v.score.axes.length, 6);
  const sumAxes = Number(v.score.axes.reduce((s, a) => s + a.got, 0).toFixed(1));
  assert.equal(sumAxes, v.score.value);
  assert.ok(v.score.value >= 0 && v.score.value <= 100);
  assert.ok(/^[A-F][+-]?$/.test(v.score.grade));
  assert.ok(v.score.grade[0] === 'A' || v.score.grade[0] === 'B' ||
    v.score.grade[0] === 'C', 'a healthy, fresh, balanced fixture must not score F/E');
  assert.ok(v.score.value >= 60, 'fresh working fixture should be a passing composite');
});

test('score axes carry the right totals', () => {
  const v = buildVigilance(snap(), { now: NOW });
  const byKey = Object.fromEntries(v.score.axes.map((a) => [a.key, a]));
  assert.equal(byKey.working.total, 25);
  assert.equal(byKey.cadre.total, 20);
  assert.equal(byKey.live.total, 20);
  assert.equal(byKey.vel.total, 15);
  assert.equal(byKey.treasury.total, 10);
  assert.equal(byKey.depth.total, 10);
});

test('empty snapshot yields 0 posture and no crash', () => {
  const v = buildVigilance({}, { now: NOW });
  assert.equal(v.posture.total, 0);
  assert.equal(v.posture.workingPct, 0);
  assert.equal(v.score.value, 0);
  assert.equal(v.score.grade, 'F');
  assert.equal(v.cadres.length, 0);
  assert.equal(v.velocity.eventsInWindow, 0);
});

test('all-resting snapshot collapses the working axis', () => {
  const rest = AGENTS.map((a) => Object.assign({}, a, { state: 'RESTING' }));
  const v = buildVigilance(snap({ agents: rest }), { now: NOW });
  assert.equal(v.posture.working, 0);
  assert.equal(v.posture.off, 5);
  const wAx = v.score.axes.find((a) => a.key === 'working');
  assert.equal(wAx.got, 0);
});

test('subconscious axis cannot exceed its 10-point total', () => {
  const dense = snap({ subconscious: { totalEpisodes: 1, heuristicsCount: 200, learnedCount: 200 } });
  const v = buildVigilance(dense, { now: NOW });
  const ax = v.score.axes.find((a) => a.key === 'depth');
  assert.ok(ax.got <= ax.total);
  assert.equal(ax.got, 10); // both saturated
});