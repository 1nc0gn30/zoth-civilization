'use strict';
/**
 * timeline_engine.js — pure Pantheon agent-timeline builder.
 * Read-only: consumes the /api/status snapshot shape and produces a
 * per-agent chronological event timeline + type mix + activity summary.
 * No DOM, no fetch — unit-testable in Node.
 *
 * Snapshot shape consumed (subset):
 *   { agents: [{id, name, cadre, color, state, consciousTask}],
 *     recentMessages: [{id, sender, text, type, timestamp}] }
 */
function toMs(ts) {
  if (ts == null) return 0;
  const n = Number(ts);
  if (Number.isFinite(n) && n > 1e11) return n; // epoch ms
  const d = Date.parse(ts);
  return Number.isFinite(d) ? d : 0;
}

/**
 * buildTimeline(snapshot, opts) -> {
 *   agents: [{key, name, cadre, color, state, eventCount, lastSeenMs,
 *             ageSec, events: [{text, type, tsMs, ageSec}], typeMix: {type:n}}],
 *   summary: {totalEvents, activeAgents, velocityPerMin, spanMin, topTypes, topAgents}
 * }
 * opts: { now = Date.now(), maxEventsPerAgent = 4, windowMs = 15*60*1000 }
 */
function buildTimeline(snapshot, opts) {
  const o = opts || {};
  const now = Number(o.now) || Date.now();
  const maxEvents = Math.max(1, Number(o.maxEventsPerAgent) || 4);
  const windowMs = Math.max(1000, Number(o.windowMs) || 15 * 60 * 1000);

  const agents = Array.isArray(snapshot && snapshot.agents) ? snapshot.agents : [];
  const msgs = Array.isArray(snapshot && snapshot.recentMessages) ? snapshot.recentMessages : [];

  const nameKeys = new Map(); // lowercase name -> agent
  for (const a of agents) {
    const k = String(a.name || a.id || '').toLowerCase();
    if (k) nameKeys.set(k, a);
  }

  const byAgent = new Map(); // key -> {agent, senderName (original case), events: []}
  const typeTotals = {};
  let inWindow = 0;
  const tss = [];

  for (const m of msgs) {
    if (!m || typeof m !== 'object') continue;
    const sender = String(m.sender || 'sys');
    const tsMs = toMs(m.timestamp);
    const type = String(m.type || 'chat').slice(0, 24);
    typeTotals[type] = (typeTotals[type] || 0) + 1;
    const inW = now - tsMs <= windowMs && tsMs > 0;
    if (inW) inWindow++;
    if (tsMs > 0) tss.push(tsMs);

    const key = sender.toLowerCase();
    if (!byAgent.has(key)) {
      byAgent.set(key, { agent: nameKeys.get(key) || null, senderName: sender, events: [] });
    }
    byAgent.get(key).events.push({
      text: String(m.text || '').slice(0, 240),
      type,
      tsMs
    });
  }

  const agentsOut = [];
  for (const [key, rec] of byAgent) {
    rec.events.sort((a, b) => a.tsMs - b.tsMs);
    const recent = rec.events.slice(-maxEvents);
    const lastSeenMs = rec.events.length ? rec.events[rec.events.length - 1].tsMs : 0;
    const typeMix = {};
    for (const e of rec.events) typeMix[e.type] = (typeMix[e.type] || 0) + 1;
    agentsOut.push({
      key,
      name: rec.agent && (rec.agent.name || rec.agent.id) ? String(rec.agent.name || rec.agent.id) : rec.senderName,
      cadre: rec.agent ? String(rec.agent.cadre || 'Pantheon') : 'Pantheon',
      color: rec.agent ? String(rec.agent.color || '') : '',
      state: rec.agent ? String(rec.agent.state || '') : '',
      eventCount: rec.events.length,
      lastSeenMs,
      ageSec: lastSeenMs ? Math.max(0, Math.round((now - lastSeenMs) / 1000)) : null,
      events: recent.map((e) => ({
        text: e.text,
        type: e.type,
        tsMs: e.tsMs,
        ageSec: e.tsMs ? Math.max(0, Math.round((now - e.tsMs) / 1000)) : null
      })),
      typeMix
    });
  }
  agentsOut.sort((a, b) => b.lastSeenMs - a.lastSeenMs);

  const spanMin = tss.length >= 2 ? Math.max((Math.max.apply(null, tss) - Math.min.apply(null, tss)) / 60000, 1 / 60) : 0;
  const topTypes = Object.entries(typeTotals).sort((a, b) => b[1] - a[1]).slice(0, 6);
  const topAgents = agentsOut.slice().sort((a, b) => b.eventCount - a.eventCount).slice(0, 6)
    .map((a) => ({ name: a.name, count: a.eventCount }));

  return {
    agents: agentsOut,
    summary: {
      totalEvents: msgs.length,
      inWindow,
      activeAgents: agentsOut.length,
      velocityPerMin: spanMin > 0 ? Number((inWindow / spanMin).toFixed(2)) : 0,
      spanMin: Number(spanMin.toFixed(2)),
      topTypes,
      topAgents
    }
  };
}

function senderFromKey(key) {
  return key === 'sys' ? 'SYSTEM' : key;
}

/**
 * buildRhythmMatrix(msgs, opts) -> per-agent × time-bucket banded activity matrix.
 * Read-only: buckets an array of {sender, timestamp} into `cols` equal bands over
 * the observed span (clamped to [10s, 60min]) so the matrix renders real data even
 * on a short rolling window. No DOM, no fetch — Node-testable.
 *
 * msgs: [{sender, timestamp (ISO or epoch ms)}]
 * opts: { now = Date.now(), cols = 12, minSpanMs = 10000, maxSpanMs = 3600000 }
 * returns { cols, spanMs, bucketMs, nowMs, minTsMs, maxTsMs,
 *           rows: [{key, name, total, cells:[n...]}],  // sorted by total desc
 *           summary: {events, agents, spanMin, bucketSec, peakPerCell} }
 */
function buildRhythmMatrix(msgs, opts) {
  const o = opts || {};
  const now = Number(o.now) || Date.now();
  const cols = Math.max(2, Math.min(24, Math.floor(Number(o.cols) || 12)));
  const minSpan = Math.max(1000, Number(o.minSpanMs) || 10000);
  const maxSpan = Math.max(minSpan, Number(o.maxSpanMs) || 3600000);

  const list = Array.isArray(msgs) ? msgs : [];
  const timed = list
    .filter((m) => m && typeof m === 'object')
    .map((m) => {
      const ts = toMs(m.timestamp);
      return { key: String(m.sender || 'sys').toLowerCase(), name: String(m.sender || 'sys'), ts };
    })
    .filter((m) => m.ts > 0);

  if (timed.length === 0) {
    return { cols, spanMs: 0, bucketMs: 0, nowMs: now, minTsMs: 0, maxTsMs: 0, rows: [], summary: { events: 0, agents: 0, spanMin: 0, bucketSec: 0, peakPerCell: 0 } };
  }

  const tsVals = timed.map((m) => m.ts);
  let minTs = Math.min.apply(null, tsVals);
  let maxTs = Math.max.apply(null, tsVals);
  let span = maxTs - minTs;
  if (span < minSpan) { // too few events: center the fine window on the newest signal
    const back = maxTs - minSpan;
    minTs = back < 0 ? 0 : back;
    maxTs = maxTs;
    span = maxTs - minTs;
  }
  if (span > maxSpan) { // cap historic depth; drop nothing, oldest band absorbs overflow
    minTs = maxTs - maxSpan;
    span = maxSpan;
  }
  span = Math.max(span, minSpan);
  const bucketMs = span / cols;

  const byAgent = new Map();
  for (const m of timed) {
    const relBand = Math.max(0, Math.min(cols - 1, Math.floor((m.ts - minTs) / bucketMs)));
    if (!byAgent.has(m.key)) {
      const cells = new Array(cols).fill(0);
      byAgent.set(m.key, { key: m.key, name: m.name, total: 0, cells });
    }
    const rec = byAgent.get(m.key);
    rec.cells[relBand]++;
    rec.total++;
  }

  const rows = Array.from(byAgent.values()).sort((a, b) => b.total - a.total);
  const peak = rows.length ? Math.max.apply(null, rows.map((r) => Math.max.apply(null, r.cells))) : 0;

  return {
    cols,
    spanMs: span,
    bucketMs,
    nowMs: now,
    minTsMs: minTs,
    maxTsMs: maxTs,
    rows,
    summary: {
      events: timed.length,
      agents: rows.length,
      spanMin: Number((span / 60000).toFixed(2)),
      bucketSec: Math.round(bucketMs / 1000),
      peakPerCell: peak
    }
  };
}

if (typeof module !== 'undefined' && module.exports) module.exports = { buildTimeline, toMs, buildRhythmMatrix };
