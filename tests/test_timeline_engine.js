'use strict';
const { test } = require('node:test');
const assert = require('node:assert');
const { buildTimeline, toMs, buildRhythmMatrix } = require('../public/timeline_engine.js');

const NOW = Date.parse('2026-12-02T14:00:00Z');

function snap(agents, msgs) {
  return { agents, recentMessages: msgs };
}

test('toMs parses ISO and epoch-millis', () => {
  assert.equal(toMs('2026-12-02T14:00:00Z'), NOW);
  assert.equal(toMs(NOW), NOW);
  assert.equal(toMs(null), 0);
  assert.equal(toMs('garbage'), 0);
});

test('buildTimeline groups events per agent, chronological, capped', () => {
  const agents = [{ id: 'a1', name: 'Korrin', cadre: 'Builders', color: '#abc', state: 'active' }];
  const msgs = [
    { id: 'm1', sender: 'Korrin', text: 'first', type: 'chat', timestamp: '2026-12-02T13:59:00Z' },
    { id: 'm2', sender: 'Korrin', text: 'second', type: 'build', timestamp: '2026-12-02T13:59:30Z' },
    { id: 'm3', sender: 'Korrin', text: 'third', type: 'chat', timestamp: '2026-12-02T13:59:45Z' },
    { id: 'm4', sender: 'Korrin', text: 'fourth', type: 'chat', timestamp: '2026-12-02T13:59:59Z' }
  ];
  const t = buildTimeline(snap(agents, msgs), { now: NOW, maxEventsPerAgent: 3 });
  assert.equal(t.agents.length, 1);
  const k = t.agents[0];
  assert.equal(k.name, 'Korrin');
  assert.equal(k.cadre, 'Builders');
  assert.equal(k.color, '#abc');
  assert.equal(k.eventCount, 4);
  assert.equal(k.events.length, 3); // capped
  assert.deepEqual(k.events.map((e) => e.text), ['second', 'third', 'fourth']); // chronological ascending
  assert.equal(k.lastSeenMs, Date.parse('2026-12-02T13:59:59Z'));
  assert.equal(k.ageSec, 1);
  assert.deepEqual(k.typeMix, { chat: 3, build: 1 });
});

test('unknown senders get Pantheon cadre + derived name', () => {
  const t = buildTimeline(snap([], [
    { id: 'm1', sender: 'LIBRARY', text: 'shelved', type: 'announcement', timestamp: '2026-12-02T13:59:00Z' }
  ]), { now: NOW });
  assert.equal(t.agents.length, 1);
  assert.equal(t.agents[0].name, 'LIBRARY');
  assert.equal(t.agents[0].cadre, 'Pantheon');
  assert.equal(t.agents[0].state, '');
});

test('empty snapshot yields empty timeline, zero summary', () => {
  const t = buildTimeline(snap([], []), { now: NOW });
  assert.equal(t.agents.length, 0);
  assert.equal(t.summary.totalEvents, 0);
  assert.equal(t.summary.velocityPerMin, 0);
  assert.equal(t.summary.inWindow, 0);
});

test('null/malformed snapshot does not throw', () => {
  const t = buildTimeline(null, { now: NOW });
  assert.equal(t.agents.length, 0);
  const t2 = buildTimeline({ agents: 'nope', recentMessages: [null, 42, { text: 'x' }] }, { now: NOW });
  // null/42 skipped; {text:'x'} gets default sender 'sys'
  assert.equal(t2.agents.length, 1);
  assert.equal(t2.agents[0].name, 'sys');
  assert.equal(t2.summary.totalEvents, 3);
});

test('summary: type mix, top agents, velocity, window filter', () => {
  const agents = [
    { id: 'a1', name: 'Korrin', cadre: 'Builders' },
    { id: 'a2', name: 'Veyra', cadre: 'Scholars' }
  ];
  const msgs = [
    { id: 'm1', sender: 'Korrin', text: 'a', type: 'chat', timestamp: '2026-12-02T13:00:00Z' },      // old, out of window
    { id: 'm2', sender: 'Korrin', text: 'b', type: 'build', timestamp: '2026-12-02T13:55:00Z' },    // in window
    { id: 'm3', sender: 'Veyra', text: 'c', type: 'adytum', timestamp: '2026-12-02T13:56:00Z' },    // in window
    { id: 'm4', sender: 'Veyra', text: 'd', type: 'chat', timestamp: '2026-12-02T13:57:00Z' },      // in window
    { id: 'm5', sender: 'Veyra', text: 'e', type: 'chat', timestamp: '2026-12-02T13:58:00Z' }       // in window
  ];
  const t = buildTimeline(snap(agents, msgs), { now: NOW, windowMs: 15 * 60 * 1000 });
  assert.equal(t.summary.totalEvents, 5);
  assert.equal(t.summary.inWindow, 4);
  assert.equal(t.summary.activeAgents, 2);
  assert.ok(t.summary.velocityPerMin > 0);
  assert.deepEqual(t.summary.topTypes, [['chat', 3], ['build', 1], ['adytum', 1]]);
  assert.deepEqual(t.summary.topAgents[0], { name: 'Veyra', count: 3 });
  // agents sorted by lastSeen desc -> Veyra first
  assert.equal(t.agents[0].name, 'Veyra');
  assert.equal(t.agents[1].name, 'Korrin');
});

test('event ageSec computed per event', () => {
  const t = buildTimeline(snap([], [
    { id: 'm1', sender: 'sys', text: 'hi', type: 'system', timestamp: '2026-12-02T13:59:50Z' }
  ]), { now: NOW });
  assert.equal(t.agents[0].events[0].ageSec, 10);
});

test('buildRhythmMatrix buckets events into per-agent × time bands', () => {
  const base = Date.parse('2026-12-02T14:00:00Z');
  // 6 agents, each with one message spread across ~12s, cols=6
  const msgs = ['Korrin', 'Veyra', 'Libra', 'Rook', 'Mira', 'Jax'].map((s, i) => ({
    sender: s, timestamp: new Date(base + i * 2500).toISOString()
  }));
  const m = buildRhythmMatrix(msgs, { now: NOW, cols: 6 });
  assert.equal(m.cols, 6);
  assert.equal(m.rows.length, 6);
  assert.equal(m.summary.events, 6);
  assert.equal(m.summary.agents, 6);
  // each agent lands in its own band (2.5s apart over a 12.5s span, 6 cols)
  assert.equal(m.rows[0].cells.length, 6);
  assert.equal(m.rows.reduce((a, r) => a + r.total, 0), 6);
  assert.equal(m.summary.peakPerCell >= 1, true);
});

test('buildRhythmMatrix sanitizes malformed inputs', () => {
  const m = buildRhythmMatrix(null, { now: NOW });
  assert.equal(m.rows.length, 0);
  assert.equal(m.summary.events, 0);
  const m2 = buildRhythmMatrix([null, 42, { text: 'x' }, { sender: 'Korrin', timestamp: 'boom' }], { now: NOW });
  assert.equal(m2.rows.length, 0); // only the parseable {sender,ts} row would count; boom is unparseable
});

test('buildRhythmMatrix sorts rows by total desc', () => {
  const a = Date.parse('2026-12-02T13:59:40Z');
  const msgs = [
    { sender: 'Chatty', timestamp: new Date(a).toISOString() },
    { sender: 'Chatty', timestamp: new Date(a + 1000).toISOString() },
    { sender: 'Chatty', timestamp: new Date(a + 2000).toISOString() },
    { sender: 'Quiet', timestamp: new Date(a + 3000).toISOString() }
  ];
  const m = buildRhythmMatrix(msgs, { now: NOW, cols: 4 });
  assert.equal(m.rows[0].name, 'Chatty');
  assert.equal(m.rows[0].total, 3);
  assert.equal(m.rows[1].name, 'Quiet');
  assert.equal(m.rows[1].total, 1);
});
