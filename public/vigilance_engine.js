'use strict';
/**
 * vigilance_engine.js — pure read-only Sovereign Health Composite (Vigilance Score).
 * Consumes the /api/status snapshot shape and produces:
 *   - per-cadre posture breakdown (working / meditating / resting / focusing)
 *   - a top-line 0-100 civic-health (vigilance) score with a per-axis ledger
 *   - event velocity, snapshot freshness, subconscious depth, treasury progress
 * No DOM, no fetch — unit-testable in Node (node:test).
 *
 * Snapshot shape consumed (subset):
 *   { state:{day,totalTicks,completedAdytumCycles,observationalAdytumCycles},
 *     agents:[{id,name,cadre,state}],
 *     recentMessages:[{sender,text,type,timestamp}],
 *     timeline:{progressPercent,currentRevenueUSD,targetTreasuryUSD,
 *               estimatedDaysTo100K,projectedMonthlyRevenue},
 *     subconscious:{totalEpisodes,heuristicsCount,learnedCount,lastDistillation} }
 */

/** Posture classifier — mirrors civ_hud.js cls(): med/off/focus/on. Pure, testable. */
function classifyState(st) {
  const t = String(st || '').toUpperCase().replace(/[^A-Z]/g, '');
  if (/MEDITAT|SITTING|PRAYER|CONTEMPLAT|RETREAT|SABBA|SLEEP/.test(t)) return 'med';
  if (/SLEEP|IDLE|REST|ASLEEP|DORMANT|STANDBY/.test(t)) return 'off';
  if (/FOCUS|IMMERSE|DEEP|SINGLE/.test(t)) return 'focus';
  return 'on';
}

function toMs(ts) {
  if (ts == null) return 0;
  const n = Number(ts);
  if (Number.isFinite(n) && n > 1e11) return n;
  const d = Date.parse(ts);
  return Number.isFinite(d) ? d : 0;
}

const WORKING = ['on', 'focus']; // on + focus count as "working"

/**
 * buildVigilance(snapshot, opts) -> {
 *   cadres: [{name, total, working, med, off, focus, workingPct}],
 *   posture: {total, working, med, off, focus, workingPct},
 *   score: {value, grade, outOf, axes:[{key,label,total,got,note}]},
 *   velocity: {eventsInWindow, eventsPerMin, windowMin, freshMs},
 *   subconscious: {episodes, heuristics, learned, lastDistillAgeSec},
 *   treasury: {current, target, progressPct, daysTo100K, projectedMonthly},
 *   adytum: {cycles, observational, meditationsRemaining}
 * }
 * opts: { now = Date.now(), windowMs = 5*60*1000 }
 */
function buildVigilance(snapshot, opts) {
  const o = opts || {};
  const now = Number(o.now) || Date.now();
  const windowMs = Math.max(1000, Number(o.windowMs) || 5 * 60 * 1000);

  const agents = Array.isArray(snapshot && snapshot.agents) ? snapshot.agents : [];
  const msgs = Array.isArray(snapshot && snapshot.recentMessages) ? snapshot.recentMessages : [];
  const st = (snapshot && snapshot.state) || {};
  const tl = (snapshot && snapshot.timeline) || {};
  const sc = (snapshot && snapshot.subconscious) || {};

  // ---- per-cadre posture ----
  const byCadre = new Map();
  for (const a of agents) {
    const key = String(a && (a.cadre || 'Pantheon'));
    if (!byCadre.has(key)) byCadre.set(key, { total: 0, working: 0, med: 0, off: 0, focus: 0 });
    const rec = byCadre.get(key);
    rec.total++;
    const c = classifyState(a && (a.state || a.consciousTask));
    rec[WORKING.includes(c) ? 'working' : c]++;
    if (c === 'focus') rec.focus++;
  }
  const cadres = Array.from(byCadre.entries()).map(([name, r]) => ({
    name,
    total: r.total,
    working: r.working,
    med: r.med,
    off: r.off,
    focus: r.focus,
    workingPct: r.total ? Number(((r.working + r.focus) / r.total * 100).toFixed(1)) : 0
  })).sort((a, b) => b.total - a.total);

  const posture = { total: agents.length, working: 0, med: 0, off: 0, focus: 0, workingPct: 0 };
  for (const a of agents) {
    const c = classifyState(a && (a.state || a.consciousTask));
    posture[WORKING.includes(c) ? 'working' : c]++;
    if (c === 'focus') posture.focus++;
  }
  posture.workingPct = posture.total ? Number((posture.working / posture.total * 100).toFixed(1)) : 0;

  // ---- event velocity (rolling window) ----
  let eventsInWindow = 0;
  for (const m of msgs) {
    const ts = toMs(m && m.timestamp);
    if (ts > 0 && now - ts <= windowMs) eventsInWindow++;
  }
  const windowMin = +(windowMs / 60000).toFixed(1);
  const eventsPerMin = windowMin > 0 && eventsInWindow ? Number((eventsInWindow / windowMin).toFixed(2)) : 0;

  // ---- freshness: age of newest message ----
  let newest = 0;
  for (const m of msgs) { const ts = toMs(m && m.timestamp); if (ts > newest) newest = ts; }
  const freshMs = newest ? Math.max(0, now - newest) : null;

  // ---- subconscious depth ----
  const lastDistillMs = toMs(sc.lastDistillation);
  const adytumCycles = Number(st.completedAdytumCycles || st.adytumCycleCount || 0);
  const observ = Number(st.observationalAdytumCycles || 0);

  // ---- treasury ----
  const current = Number(tl.currentRevenueUSD || 0);
  const target = Number(tl.targetTreasuryUSD || 1);
  const progressPct = parseFloat(tl.progressPercent || 0);
  const daysTo100K = Number(tl.estimatedDaysTo100K);
  const projectedMonthly = Number(tl.projectedMonthlyRevenue);

  // ---- composite vigilance score (0-100), fully transparent ----
  const axes = [];
  const addAxis = (key, label, total, got, note) => axes.push({ key, label, total, got, note });

  // A. working share (≤ 25) — agents actively on task
  const workingGot = Number((posture.working / (posture.total || 1) * 25).toFixed(1));
  addAxis('working', 'Working agents', 25, workingGot,
    posture.working + '/' + posture.total + ' agents on task');

  // B. cadre balance (≤ 20) — not over-concentrated; even spread across ≥3 cadres
  const cadBal = cadres.length === 0 ? 0 : cadres.length >= 5 ? 20 : cadres.length >= 3 ? 14 : cadres.length >= 2 ? 8 : 4;
  addAxis('cadre', 'Cadre breadth', 20, cadBal, cadres.length + ' active cadres');

  // C. event liveness (≤ 20) — message flow != stalled
  let live = 0;
  if (freshMs == null) live = 0;
  else if (freshMs < 15000) live = 20;
  else if (freshMs < 60000) live = 15;
  else if (freshMs < 300000) live = 9;
  else if (freshMs < 900000) live = 4;
  else live = 0;
  addAxis('live', 'Live pulse', 20, live,
    freshMs == null ? 'no message traffic' : (freshMs / 1000 < 60 ? Math.round(freshMs / 1000) + 's ago' : Math.round(freshMs / 60000) + 'm ago'));

  // D. event throughput (≤ 15) — sustained conversation velocity
  let vel = 0;
  if (eventsPerMin >= 8) vel = 15;
  else if (eventsPerMin >= 4) vel = 12;
  else if (eventsPerMin >= 2) vel = 9;
  else if (eventsPerMin >= 1) vel = 5;
  else if (eventsInWindow > 0) vel = 2;
  addAxis('vel', 'Throughput', 15, vel, eventsPerMin.toFixed(2) + ' events/min');

  // E. treasury progress (≤ 10) — normalized against target
  const tGot = Number((Math.min(1, progressPct / 100) * 10).toFixed(1));
  addAxis('treasury', 'Treasury', 10, tGot,
    progressPct.toFixed(2) + '% of ' + (target >= 1000 ? '$' + (target / 1000).toFixed(0) + 'k' : target));

  // F. subconscious depth (≤ 10) — heuristics + learned heuristics
  const sGot = Number((Math.min(5, (Number(sc.heuristicsCount || 0)) / 20 * 5) +
    Math.min(5, Number(sc.learnedCount || 0) / 10 * 5)).toFixed(1));
  addAxis('depth', 'Subconscious', 10, sGot,
    (sc.heuristicsCount || 0) + ' heuristics · ' + (sc.learnedCount || 0) + ' learned');

  const value = Number(axes.reduce((s, a) => s + a.got, 0).toFixed(1));
  const grade =
    value >= 90 ? 'A+' : value >= 80 ? 'A' : value >= 70 ? 'B' : value >= 60 ? 'C' :
    value >= 50 ? 'D' : value >= 35 ? 'E' : 'F';

  return {
    cadres,
    posture,
    score: { value, grade, outOf: 100, axes },
    velocity: { eventsInWindow, eventsPerMin, windowMin, freshMs },
    subconscious: {
      episodes: Number(sc.totalEpisodes || 0),
      heuristics: Number(sc.heuristicsCount || 0),
      learned: Number(sc.learnedCount || 0),
      lastDistillAgeSec: lastDistillMs ? Math.max(0, Math.round((now - lastDistillMs) / 1000)) : null
    },
    treasury: { current, target, progressPct, daysTo100K, projectedMonthly },
    adytum: { cycles: adytumCycles, observational: observ,
      meditationsRemaining: Number(st.meditationCountdown != null ? st.meditationCountdown : 0) }
  };
}

if (typeof module !== 'undefined' && module.exports) module.exports = { buildVigilance, classifyState, toMs };