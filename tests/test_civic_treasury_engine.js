'use strict';
const { test } = require('node:test');
const assert = require('node:assert');
const {
  buildCivicTreasury, treasuryRail, monetizationRail, vaelorRail,
  governanceRail, treasuryIndex, bandOf, stateOf
} = require('../public/civic_treasury_engine.js');

function snap(state) {
  return { state: Object.assign({}, state) };
}

test('treasuryRail computes goal progress, holdings and sync health', () => {
  const t = treasuryRail(snap({
    treasuryGoalUSD: 100000,
    currentRevenueUSD: 5000,
    treasuryMRR: '$120.00',
    treasurySOL: '0.0064 SOL',
    treasuryBTC: '0.00000000 BTC',
    treasuryStripe: '$0.17',
    solSpotUSD: 57.65,
    btcSpotUSD: 44854,
    lastOnChainSync: '2026-12-05T07:43:10.285Z',
    onChainSyncStatus: 'Verified Ledger (SOL: $58 | BTC: $44,854 | Stripe: Live)',
    realOnChainTxs: [{ id: 'a' }, { id: 'b' }],
    stripeStatus: 'Live Connected ($0.17 Settled)',
    phantomWalletStatus: 'Operational Public Receiver Active'
  }));
  assert.equal(t.goalUSD, 100000);
  assert.equal(t.currentUSD, 5000);
  assert.equal(t.progressPct, 5); // 5000/100000 = 5%
  assert.equal(t.remainingUSD, 95000);
  assert.equal(t.mrr, '$120.00');
  assert.equal(t.sol, '0.0064 SOL');
  assert.equal(t.solSpotUSD, 57.65);
  assert.equal(t.realOnChainTxs, 2);
  assert.equal(t.syncHealthy, true); // Verified + Live + Operational
});

test('treasuryRail zero goal is safe (no NaN, progress 0)', () => {
  const t = treasuryRail(snap({ treasuryGoalUSD: 0, currentRevenueUSD: 0 }));
  assert.equal(t.progressPct, 0);
  assert.equal(t.remainingUSD, 0);
  assert.ok(Number.isFinite(t.progressPct));
  assert.equal(t.syncHealthy, false); // no verified/live/operational text
});

test('treasuryRail detects degraded sync (no verified/live/operational tokens)', () => {
  const t = treasuryRail(snap({
    treasuryGoalUSD: 1000,
    currentRevenueUSD: 10,
    onChainSyncStatus: 'Sync Failed — retrying',
    stripeStatus: 'Disconnected',
    phantomWalletStatus: 'Unavailable'
  }));
  assert.equal(t.syncHealthy, false);
  assert.equal(t.progressPct, 1);
});

test('monetizationRail counts apps, live, price points, revenue and sales', () => {
  const m = monetizationRail(snap({
    activeMonetizedApps: [
      { id: 'a', priceUSD: 19, status: 'Deployed Live on Netlify', revenueGeneratedUSD: 0, verifiedSalesCount: 0 },
      { id: 'b', priceUSD: 19, status: 'Deployed Live on Netlify', revenueGeneratedUSD: 38, verifiedSalesCount: 2 },
      { id: 'c', priceUSD: 15, status: 'Deployed Live on Netlify', revenueGeneratedUSD: 0, verifiedSalesCount: 0 },
      { id: 'd', priceUSD: 149, status: 'Draft', revenueGeneratedUSD: 0, verifiedSalesCount: 0 }
    ]
  }));
  assert.equal(m.appCount, 4);
  assert.equal(m.liveCount, 3); // draft excluded
  assert.deepEqual(m.pricePoints, [15, 19, 149]);
  assert.equal(m.avgPriceUSD, 61); // (15+19+149)/3 = 61
  assert.equal(m.revenueGeneratedUSD, 38);
  assert.equal(m.verifiedSalesCount, 2);
});

test('monetizationRail tolerates sparse/malformed apps', () => {
  const m = monetizationRail(snap({ activeMonetizedApps: [null, {}, { priceUSD: 'nope' }, { priceUSD: 5, status: 'Live' }] }));
  assert.equal(m.appCount, 3); // null skipped
  assert.equal(m.liveCount, 1);
  assert.deepEqual(m.pricePoints, [5]);
  assert.equal(m.avgPriceUSD, 5);
  assert.doesNotThrow(() => monetizationRail(null));
  assert.equal(monetizationRail(null).appCount, 0);
});

test('vaelorRail computes block height, supply, minted and PoUW ratio', () => {
  const v = vaelorRail(snap({ vaelorBlockHeight: 74396, vaelorSupplyVlr: 1400872.7018, vaelorPouwMintedVlr: 1206253.0618 }));
  assert.equal(v.blockHeight, 74396);
  assert.equal(v.supplyVlr, 1400872.7018);
  assert.equal(v.pouwMintedVlr, 1206253.0618);
  assert.equal(v.pouwRatio, 86.1); // 1206253.0618/1400872.7018 = 86.1%
});

test('vaelorRail zero supply is safe', () => {
  const v = vaelorRail(snap({ vaelorSupplyVlr: 0, vaelorPouwMintedVlr: 0 }));
  assert.equal(v.pouwRatio, 0);
  assert.ok(Number.isFinite(v.pouwRatio));
});

test('governanceRail computes term progress, conclave, decree and directives', () => {
  const g = governanceRail(snap({
    currentLeader: 'VIGIL',
    leaderTitle: 'Sovereign Imperator',
    leaderTermMode: '1_day',
    leaderTermTotalSec: 86400,
    leaderTermRemainingSec: 43200,
    conclaveCount: 68,
    metaEvolutionCycle: 24,
    activeDirectives: ['A', 'B'],
    currentDecree: { leaderName: 'Vigil', title: 'Imperial Decree of Vigil', mandate: 'Lead the treasury to $100K.', timestamp: '2026-12-05T06:01:25.767Z' }
  }));
  assert.equal(g.leader, 'VIGIL');
  assert.equal(g.termProgressPct, 50); // half the term elapsed
  assert.equal(g.conclaveCount, 68);
  assert.equal(g.metaEvolutionCycle, 24);
  assert.equal(g.directives, 2);
  assert.equal(g.decree.leaderName, 'Vigil');
  assert.equal(g.decree.mandate, 'Lead the treasury to $100K.');
});

test('governanceRail missing decree and zero term are safe', () => {
  const g = governanceRail(snap({ leaderTermTotalSec: 0, leaderTermRemainingSec: 0 }));
  assert.equal(g.termProgressPct, 0);
  assert.equal(g.decree, null);
  assert.equal(g.leader, '');
  assert.doesNotThrow(() => governanceRail(null));
});

test('treasuryIndex fuses all five rails within 0-100 and respects bands', () => {
  const tr = { progressPct: 100, syncHealthy: true };
  const mo = { liveCount: 7 };
  const va = { pouwRatio: 100 };
  const go = { termProgressPct: 100 };
  const idx = treasuryIndex(tr, mo, va, go);
  assert.equal(idx, 100); // 30+20+20+15+15
  assert.equal(bandOf(idx), 'SOVEREIGN');
  assert.equal(bandOf(50), 'ACCUMULATING');
  assert.equal(bandOf(30), 'SEEDING');
  assert.equal(bandOf(10), 'DORMANT');
  // all-zero rails -> 0
  assert.equal(treasuryIndex({ progressPct: 0, syncHealthy: false }, { liveCount: 0 }, { pouwRatio: 0 }, { termProgressPct: 0 }), 0);
});

test('treasuryIndex clamps over- and under-range inputs', () => {
  const idx = treasuryIndex({ progressPct: 500, syncHealthy: true }, { liveCount: 99 }, { pouwRatio: 300 }, { termProgressPct: 400 });
  assert.equal(idx, 100);
  assert.ok(Number.isFinite(idx));
});

test('buildCivicTreasury returns the full widget payload and is deterministic', () => {
  const s = snap({
    treasuryGoalUSD: 100000, currentRevenueUSD: 0.54, treasuryMRR: '$0.00',
    treasurySOL: '0.0064 SOL', treasuryBTC: '0.00000000 BTC', treasuryStripe: '$0.17',
    solSpotUSD: 57.65, btcSpotUSD: 44854,
    onChainSyncStatus: 'Verified Ledger (SOL: $58 | BTC: $44,854 | Stripe: Live)',
    stripeStatus: 'Live Connected ($0.17 Settled)',
    phantomWalletStatus: 'Operational Public Receiver Active',
    activeMonetizedApps: [{ id: 'a', priceUSD: 19, status: 'Deployed Live on Netlify', revenueGeneratedUSD: 0, verifiedSalesCount: 0 }],
    vaelorBlockHeight: 74396, vaelorSupplyVlr: 1400872.7018, vaelorPouwMintedVlr: 1206253.0618,
    currentLeader: 'VIGIL', leaderTitle: 'Sovereign Imperator', leaderTermMode: '1_day',
    leaderTermTotalSec: 86400, leaderTermRemainingSec: 56010, conclaveCount: 68,
    metaEvolutionCycle: 24, activeDirectives: ['A', 'B'],
    currentDecree: { leaderName: 'Vigil', title: 'Imperial Decree of Vigil', mandate: 'M', timestamp: 'T' }
  });
  const a = buildCivicTreasury(s);
  const b = buildCivicTreasury(s);
  assert.deepEqual(a, b); // deterministic
  assert.ok(a.treasury && a.monetization && a.vaelor && a.governance);
  assert.equal(typeof a.index, 'number');
  assert.ok(a.index >= 0 && a.index <= 100);
  assert.equal(typeof a.band, 'string');
  assert.equal(a.treasury.progressPct, 0); // 0.54/100000 rounds to 0
  assert.equal(a.treasury.syncHealthy, true);
  assert.equal(a.monetization.liveCount, 1);
  assert.equal(a.vaelor.pouwRatio, 86.1);
  assert.equal(a.governance.leader, 'VIGIL');
});

test('buildCivicTreasury tolerates null/empty snapshots', () => {
  assert.doesNotThrow(() => buildCivicTreasury(null));
  const t = buildCivicTreasury(null);
  assert.equal(t.treasury.progressPct, 0);
  assert.equal(t.monetization.appCount, 0);
  assert.equal(t.vaelor.pouwRatio, 0);
  assert.equal(t.governance.decree, null);
  assert.equal(t.index, 0);
  assert.equal(t.band, 'DORMANT');
});

test('stateOf accepts a bare state object or a wrapped snapshot', () => {
  assert.deepEqual(stateOf({ state: { a: 1 } }), { a: 1 });
  assert.deepEqual(stateOf({ a: 1 }), { a: 1 });
  assert.deepEqual(stateOf(null), {});
});
