'use strict';
const { test } = require('node:test');
const assert = require('node:assert');
const {
  buildCivicAnalytics, buildingEconomy, distributionRail, colonyCensus,
  accountSprawl, civicIndex, bandOf, buildingsOf, distributionOf, coloniesOf, accountsOf, ranked
} = require('../public/civic_analytics_engine.js');

function snap(buildings, distribution, lineage, accounts) {
  return { buildings, distribution, lineage, accounts };
}

test('buildingEconomy aggregates levels, categories, types and build stats', () => {
  const e = buildingEconomy([
    { name: 'Temple A', category: 'Hermetic Initiation', type: 'temple', level: 5, stats: { adytumCycles: 4, initiationsLogged: 84, dailyOutput: 16 } },
    { name: 'Villa B', category: 'Core Operating System', type: 'villa', level: 5, stats: { adytumCycles: 2, initiationsLogged: 10 } },
    { name: 'Vault C', category: 'Secrets & Crypto', type: 'vault', level: 3 }
  ]);
  assert.equal(e.total, 3);
  assert.equal(e.levelsSum, 13);
  assert.equal(e.maxLevel, 5);
  assert.equal(e.legendaryCount, 2); // two buildings at max level 5
  assert.equal(e.avgLevel, 4.3); // 13/3 = 4.33 -> 4.3
  assert.deepEqual(e.levelHist[0], [5, 2]);
  assert.equal(e.categoryMix[0][0], 'Hermetic Initiation');
  assert.equal(e.stats.adytumCycles, 6);
  assert.equal(e.stats.initiationsLogged, 94);
  assert.equal(e.stats.dailyOutput, 16); // missing stays 0
});

test('buildingEconomy tolerates sparse/blank records', () => {
  const e = buildingEconomy([null, {}, { level: 'nope' }, { level: 5 }]);
  assert.equal(e.total, 3); // null skipped
  assert.equal(e.levelsSum, 5);
  assert.equal(e.maxLevel, 5);
  assert.equal(e.avgLevel, 1.7); // 5/3
  assert.ok(Number.isFinite(e.avgLevel));
  assert.doesNotThrow(() => buildingEconomy(null));
  assert.equal(buildingEconomy(null).total, 0);
});

test('distributionRail counts team, posts, places, owners and pull signals', () => {
  const r = distributionRail({
    team: [{ id: 'A' }, { id: 'B' }, {}],
    posts: [
      { place: 'Hacker News', ownerId: 'A', title: 'Show HN: PromptMaster' },
      { place: 'Dev.to', ownerId: 'B', title: 'Launch: Ajna' },
      { place: 'Hacker News', ownerId: 'A', title: 'intro post' }
    ]
  });
  assert.equal(r.teamCount, 3);
  assert.equal(r.postCount, 3);
  assert.equal(r.activeOwners, 2);
  assert.equal(r.pullCount, 3); // all match SHOW/LAUNCH/INTRO
  assert.deepEqual(r.placeMix[0], ['Hacker News', 2]);
});

test('distributionRail empty and malformed are safe', () => {
  const r = distributionRail(null);
  assert.equal(r.postCount, 0);
  assert.equal(r.teamCount, 0);
  assert.doesNotThrow(() => distributionRail({ posts: 'nope', team: 'nope' }));
  assert.equal(distributionRail({ posts: 'nope' }).postCount, 0);
});

test('colonyCensus sums population, level and focus', () => {
  const c = colonyCensus([
    { name: 'Capital Citadel', focus: 'Governance, Adytum', population: 12, level: 4 },
    { name: 'Frontier', focus: 'Foundry', population: 5, level: 2 }
  ]);
  assert.equal(c.total, 2);
  assert.equal(c.totalPopulation, 17);
  assert.equal(c.avgPop, 8.5);
  assert.equal(c.maxLevel, 4);
  assert.deepEqual(c.namedCols[0], ['Capital Citadel', 12]);
  assert.equal(c.focusMix[0][0], 'Governance'); // split on comma
});

test('colonyCensus falls back gracefully to empty', () => {
  const c = colonyCensus(null);
  assert.equal(c.total, 0);
  assert.equal(c.totalPopulation, 0);
  assert.ok(Number.isFinite(c.avgPop));
  assert.deepEqual(colonyCensus([{}]).levelHist, [['0', 1]]); // level-0 record still buckets
});

test('accountSprawl counts secured ratio and service mix', () => {
  const a = accountSprawl([
    { service: 'ProductHunt Ship', hasPassword: true },
    { service: 'Dev.to Directory', hasPassword: true },
    { service: 'OpenRouter FreeTier', hasPassword: false },
    { service: 'OpenRouter FreeTier', hasPassword: 'yes' }
  ]);
  assert.equal(a.total, 4);
  assert.equal(a.securedCount, 3);
  assert.equal(a.securedRatio, 75);
  assert.equal(a.topService, 'OpenRouter FreeTier');
  assert.deepEqual(a.serviceMix[0], ['OpenRouter FreeTier', 2]);
});

test('accountSprawl empty is safe', () => {
  const a = accountSprawl(null);
  assert.equal(a.total, 0);
  assert.equal(a.securedRatio, 0);
  assert.equal(a.topService, '—');
  assert.doesNotThrow(() => accountSprawl('nope'));
});

test('civicIndex, bandOf, rankings', () => {
  const e = buildingEconomy([{ category: 'x', type: 't', level: 5, stats: {} }]);
  const r = distributionRail({ team: [{ id: 'A' }], posts: [{ place: 'web', ownerId: 'A', title: 'Show X' }] });
  const c = colonyCensus([{ name: 'C', focus: 'F', population: 10, level: 3 }]);
  const s = accountSprawl([{ service: 'S', hasPassword: true }]);
  const idx = civicIndex(e, r, c, s);
  assert.ok(idx >= 0 && idx <= 100);
  assert.equal(bandOf(90), 'EXPANDING');
  assert.equal(bandOf(10), 'INHIBITED');
  assert.deepEqual(ranked({ b: 2, a: 5, c: 1 }), [['a', 5], ['b', 2], ['c', 1]]);
  assert.deepEqual(ranked({ b: 2, a: 5 }, 1), [['a', 5]]);
});

test('buildCivicAnalytics fuses all four rails from one snapshot', () => {
  const out = buildCivicAnalytics(snap(
    [{ category: 'Hermetic Initiation', type: 'temple', level: 5, stats: { adytumCycles: 4 } }],
    { team: [{ id: 'A' }], posts: [{ place: 'HN', ownerId: 'A', title: 'Show Up' }] },
    { colonies: [{ name: 'Cap', focus: 'Gov', population: 12, level: 4 }] },
    [{ service: 'PH', hasPassword: true }]
  ));
  assert.equal(out.economy.total, 1);
  assert.equal(out.rail.postCount, 1);
  assert.equal(out.census.totalPopulation, 12);
  assert.equal(out.sprawl.total, 1);
  assert.ok(out.index >= 0 && out.index <= 100);
  assert.equal(typeof out.band, 'string');
});

test('accessors protect against malformed snapshots', () => {
  assert.deepEqual(buildingsOf(null), []);
  assert.deepEqual(distributionOf(null).posts, []);
  assert.deepEqual(coloniesOf(null), []);
  assert.deepEqual(accountsOf('nope'), []);
  const out = buildCivicAnalytics(null);
  assert.equal(out.economy.total, 0);
  assert.equal(out.rail.postCount, 0);
  assert.equal(out.census.total, 0);
  assert.equal(out.sprawl.total, 0);
  assert.ok(Number.isFinite(out.index));
});
