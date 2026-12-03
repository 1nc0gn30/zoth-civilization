'use strict';
const test = require('node:test');
const assert = require('node:assert');
const {
  buildPantheonCohesion, buildCohesion, cadreRollup, balanceScore
} = require('../public/pantheon_cohesion_engine.js');

const NOW = 1796300000000; // fixed deterministic epoch

// A snapshot shaped exactly like the live /api/status (agents + recentMessages), so
// the cohesion engine runs through the SAME path as pantheon_activity_engine.
function snap(builds) {
  return {
    agents: builds.map(b => ({
      id: b.id, name: b.name, cadre: b.cadre, state: b.state,
      initiativeScore: b.init, prana: b.prana, seniorityLevel: b.sen,
      toolActive: b.tool
    })),
    recentMessages: []
  };
}

test('buildPantheonCohesion: aggregates cadres and fuses an index in-range', () => {
  const s = snap([
    { id: 'A1', name: 'Arch1', cadre: 'Architects', state: 'BUILDING', init: 95, prana: 90, sen: 5 },
    { id: 'A2', name: 'Arch2', cadre: 'Architects', state: 'BUILDING', init: 85, prana: 80, sen: 4 },
    { id: 'M1', name: 'Muse1', cadre: 'Muses', state: 'CONTEMPLATING_ADYTUM', init: 50, prana: 40, sen: 3 },
    { id: 'M2', name: 'Muse2', cadre: 'Muses', state: 'WANDERING', init: 30, prana: 30, sen: 2 },
    { id: 'K1', name: 'Keep1', cadre: 'Keepers', state: 'WANDERING', init: 20, prana: 20, sen: 1 }
  ]);
  const c = buildPantheonCohesion(s, NOW);
  assert.equal(c.totals.agents, 5);
  assert.equal(c.totals.engaged, 2);
  assert.equal(c.totals.cadres, 3);
  assert.equal(c.cadres.length, 3);
  // per-cadre counts + rollup
  const arch = c.cadres.find(x => x.cadre === 'Architects');
  assert.equal(arch.count, 2);
  assert.equal(arch.engaged, 2);
  assert.equal(arch.workRatio, 100);
  assert.equal(arch.avgInitiative, Math.round((95 + 85) / 2));
  assert.equal(arch.avgPrana, Math.round((90 + 80) / 2));
  assert.equal(arch.avgSeniority, (5 + 4) / 2);
  assert.equal(arch.topContributor, 'Arch1');
  const muse = c.cadres.find(x => x.cadre === 'Muses');
  assert.equal(muse.engaged, 0); // med + idle are not engaged
  assert.equal(muse.workRatio, 0);
  // index is a bounded 0-100 number
  assert.ok(Number.isFinite(c.cohesion));
  assert.ok(c.cohesion >= 0 && c.cohesion <= 100);
  assert.equal(typeof c.band, 'string');
});

test('balanceScore: perfectly even distribution = 100, single cadre = 0', () => {
  // even raw rows: 3 cadres, 1 member each
  const even = [
    { cadre: 'A', state: 'working', initiativeScore: 90, prana: 80, seniorityLevel: 3, name: 'a' },
    { cadre: 'B', state: 'working', initiativeScore: 90, prana: 80, seniorityLevel: 3, name: 'b' },
    { cadre: 'C', state: 'idle', initiativeScore: 90, prana: 80, seniorityLevel: 3, name: 'c' }
  ];
  assert.equal(balanceScore(even), 100);
  // concentrated raw rows: 3 members all in one cadre
  const conc = [
    { cadre: 'X', state: 'working', initiativeScore: 90, prana: 80, seniorityLevel: 3, name: 'x' },
    { cadre: 'X', state: 'working', initiativeScore: 90, prana: 80, seniorityLevel: 3, name: 'x2' },
    { cadre: 'X', state: 'idle', initiativeScore: 90, prana: 80, seniorityLevel: 3, name: 'x3' }
  ];
  assert.equal(balanceScore(conc), 0);
});

test('balanceScore: empty / single cadre is safe', () => {
  assert.equal(balanceScore([]), 0);
  assert.equal(balanceScore([{ cadre: 'Z', state: 'idle', initiativeScore: 90, prana: 80, seniorityLevel: 3, name: 'z' }]), 0);
});

test('cadreRollup: topContributor is highest initiative; sorted count desc then engaged desc', () => {
  const rows = [
    { cadre: 'B', stateClass: 'working', initiative: 40, prana: 40, seniority: 1, name: 'b-low' },
    { cadre: 'B', stateClass: 'working', initiative: 90, prana: 90, seniority: 3, name: 'b-high' },
    { cadre: 'A', stateClass: 'idle', initiative: 60, prana: 60, seniority: 2, name: 'a1' }
  ];
  const r = cadreRollup(rows);
  assert.equal(r[0].cadre, 'B'); // count 2
  assert.equal(r[1].cadre, 'A'); // count 1
  const b = r.find(x => x.cadre === 'B');
  assert.equal(b.topContributor, 'b-high');
});

test('buildCohesion: empty board is safe and scores 0', () => {
  const c = buildCohesion([]);
  assert.equal(c.cohesion, 0);
  assert.equal(c.band, 'DISPERSED');
  assert.deepEqual(c.cadres, []);
});

test('banding: COHESIVE >=70, STABLE >=45, FRACTURED >=25, else DISPERSED', () => {
  // a single fully-engaged cadre is concentrated but engaged: 0.4*0 + 0.25*100 + 0.25*100 + 0.1*100 = 60 => STABLE
  const lone = buildCohesion([{ cadre: 'A', stateClass: 'working', initiative: 100, prana: 100, seniority: 5, name: 'a' }]);
  assert.equal(lone.cohesion, 60);
  assert.equal(lone.band, 'STABLE');
  // all idle, single cadre: everything floors => DISPERSED
  const shattered = buildCohesion([{ cadre: 'A', stateClass: 'idle', initiative: 5, prana: 5, seniority: 1, name: 'a' }]);
  assert.equal(shattered.cohesion, 0);
  assert.equal(shattered.band, 'DISPERSED');
  // all engaged, even, maxed morale => COHESIVE (board-shaped rows carry stateClass)
  const strong = [
    { cadre: 'A', stateClass: 'working', initiative: 100, prana: 100, seniority: 5, name: 'a' },
    { cadre: 'B', stateClass: 'focused', initiative: 100, prana: 100, seniority: 5, name: 'b' },
    { cadre: 'C', stateClass: 'working', initiative: 100, prana: 100, seniority: 5, name: 'c' }
  ];
  const c = buildCohesion(strong);
  assert.ok(c.cohesion >= 70, `expected COHESIVE, got cohesion=${c.cohesion}`);
  assert.equal(c.cohesion, 100);
  assert.equal(c.band, 'COHESIVE');
});
