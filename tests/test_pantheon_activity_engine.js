'use strict';
const test = require('node:test');
const assert = require('node:assert');
const {
  buildPantheonActivity, agentRow, lastActiveMs, stateClass, recencyLabel
} = require('../public/pantheon_activity_engine.js');

const NOW = 1796300000000; // fixed epoch for deterministic tests

function msg(sender, text, ts) {
  return { sender, text, type: 'chat', timestamp: new Date(ts).toISOString() };
}

test('buildPantheonActivity: totals classify every agent', () => {
  const snap = {
    agents: [
      { id: 'B1', name: 'Builder1', cadre: 'Engineers', state: 'BUILDING', initiativeScore: 90, prana: 80, toolActive: 'eng:forge' },
      { id: 'M1', name: 'Muse1', cadre: 'Muses', state: 'CONTEMPLATING_ADYTUM', initiativeScore: 50, prana: 40 },
      { id: 'I1', name: 'Idle1', cadre: 'Keepers', state: 'WANDERING', initiativeScore: 20, prana: 10 }
    ],
    recentMessages: []
  };
  const b = buildPantheonActivity(snap, NOW);
  assert.strictEqual(b.agents.length, 3);
  assert.strictEqual(b.totals.count, 3);
  assert.strictEqual(b.totals.working, 1);
  assert.strictEqual(b.totals.med, 1);
  assert.strictEqual(b.totals.idle, 1);
  assert.strictEqual(b.totals.focused, 0);
  assert.strictEqual(b.totals.avgInitiative, Math.round((90 + 50 + 20) / 3));
  assert.strictEqual(b.totals.avgPrana, Math.round((80 + 40 + 10) / 3));
  assert.strictEqual(b.agents.find(a => a.id === 'B1').stateClass, 'working');
  assert.strictEqual(b.agents.find(a => a.id === 'M1').stateClass, 'med');
  assert.strictEqual(b.agents.find(a => a.id === 'I1').stateClass, 'idle');
  assert.ok(b.generatedMs > 0);
});

test('buildPantheonActivity: recent chat raises recency (vocal agent ranked first)', () => {
  const snap = {
    agents: [
      { id: 'QUIET', name: 'Quiet', cadre: 'X', state: 'BUILDING' },
      { id: 'TALKY', name: 'Talky', cadre: 'Y', state: 'BUILDING' }
    ],
    recentMessages: [
      msg('Talky', 'I just shipped the dashboard.', NOW - 5000)
    ]
  };
  const b = buildPantheonActivity(snap, NOW);
  const [first, second] = b.agents;
  assert.strictEqual(first.id, 'TALKY');
  assert.strictEqual(second.id, 'QUIET');
  assert.ok(first.lastActiveMs > second.lastActiveMs);
  assert.strictEqual(first.lastMsg, 'I just shipped the dashboard.');
  assert.ok(first.lastActiveLabel.indexOf('ago') >= 0);
});

test('buildPantheonActivity: lastAdytumMeditation is an activity signal', () => {
  const snap = {
    agents: [{ id: 'SEER', name: 'Seer', cadre: 'Muses', state: 'IDLE', lastAdytumMeditation: NOW - 90000 }],
    recentMessages: []
  };
  const b = buildPantheonActivity(snap, NOW);
  assert.strictEqual(b.agents[0].lastActiveMs, NOW - 90000);
  assert.strictEqual(b.agents[0].lastActiveLabel, '1m ago');
});

test('buildPantheonActivity: topTools aggregates active tools', () => {
  const snap = {
    agents: [
      { id: 'A', name: 'A', cadre: 'X', state: 'CRAFTING', toolActive: 'eng:forge' },
      { id: 'B', name: 'B', cadre: 'X', state: 'CRAFTING', toolActive: 'eng:forge' },
      { id: 'C', name: 'C', cadre: 'Y', state: 'CRAFTING', toolActive: 'agy:execute' }
    ],
    recentMessages: []
  };
  const b = buildPantheonActivity(snap, NOW);
  assert.strictEqual(b.topTools[0].tool, 'eng:forge');
  assert.strictEqual(b.topTools[0].count, 2);
});

test('agentRow: mode/appId conflate correctly; long actions truncated', () => {
  const agent = {
    id: 'GHOST1', name: 'Ghost', cadre: 'Architects', state: 'CRAFTING',
    color: '#F59E0B', seniorityLevel: 7, initiativeScore: 95, prana: 88,
    toolActive: 'eng:build',
    consciousTask: { action: 'X'.repeat(300), targetApp: 'Zoth Studio v2', appId: 'zoth-studio-v2', mode: 'OPERATOR_CONVERSATION' }
  };
  const r = agentRow(agent, {}, NOW);
  assert.strictEqual(r.id, 'GHOST1');
  assert.strictEqual(r.mode, 'OPERATOR_CONVERSATION');
  assert.strictEqual(r.appId, 'zoth-studio-v2');
  assert.strictEqual(r.targetApp, 'Zoth Studio v2');
  assert.strictEqual(r.action.length, 140);
  assert.strictEqual(r.tool, 'eng:build');
  assert.strictEqual(r.seniority, 7);
  assert.strictEqual(r.initiative, 95);
  assert.strictEqual(r.prana, 88);
  assert.strictEqual(r.lastMsg, '');
});

test('lastActiveMs: ignores ancient seeded consciousTask timestamps', () => {
  const agent = {
    id: 'SEEDY', name: 'Seedy', cadre: 'X',
    // 40 days in the past — should NOT register as activity
    consciousTask: { timestamp: NOW - 40 * 86400 * 1000, action: 'old seed' },
    speechExpires: NOW + 999999,
    lastAdytumMeditation: 0
  };
  const last = lastActiveMs(agent, {}, NOW);
  // far-future speechExpires must NOT inflate recency beyond the sane window
  assert.ok(last === 0 || last <= NOW - 20000, 'got ' + last);
});

test('recencyLabel: banding labels', () => {
  const t = (ms) => recencyLabel(ms);
  assert.strictEqual(t(0), 'no recent signal');
  assert.strictEqual(t(2000), 'now');
  assert.strictEqual(t(30000), '30s ago');
  assert.strictEqual(t(120000), '2m ago');
  assert.strictEqual(t(7200000), '2h ago');
});

test('buildPantheonActivity: empty snapshot is safe', () => {
  const b = buildPantheonActivity(null, NOW);
  assert.strictEqual(b.agents.length, 0);
  assert.strictEqual(b.totals.count, 0);
  assert.deepStrictEqual(b.topTools, []);
});
