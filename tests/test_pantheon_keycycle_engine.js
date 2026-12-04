'use strict';
const test = require('node:test');
const assert = require('node:assert');
const {
  buildKeycycle, memberRow, cadreRollup, stewardshipMap, keyCoverage,
  stewardAggregate, cyclePoint, TOTAL_KEYS, FRONTIER_AT, GENESIS_AT
} = require('../public/pantheon_keycycle_engine.js');

// Minimal canon-matching agent; only the fields this engine reads are set.
function agent(over = {}) {
  return {
    id: over.id || 'A1', name: over.name || 'Agent1', cadre: over.cadre || 'Architects',
    color: over.color || '#A855F7', role: over.role || 'role', state: over.state || 'BUILDING',
    adytumKey: over.key ?? 10,
    buildingAffinity: over.building ?? 'great_library',
    primarySkill: over.craft ?? 'design-director',
    ...over.extra
  };
}

test('buildKeycycle: totals and occupancy reflect the 22-key cycle', () => {
  const s = { state: { day: 56 }, agents: [
    agent({ id: 'A', key: 21, building: 'forge_workshop', craft: 'netlify-ax' }),
    agent({ id: 'B', key: 6, building: 'great_library', craft: 'design-director' }),
    agent({ id: 'C', key: 0, building: 'great_library', craft: 'design-director' })
  ]};
  const k = buildKeycycle(s);
  assert.equal(k.epochDay, 56);
  assert.equal(k.totals.agents, 3);
  assert.equal(k.totals.distinctKeys, 3);
  assert.equal(k.totals.spread, 21);            // floorKey 0 .. peakKey 21
  assert.equal(k.totals.stewardedBuildings, 2);
  assert.equal(k.totals.avgKey, 9);             // (21+6+0)/3
  assert.equal(k.totals.peakKey, 21);
  assert.equal(k.totals.floorKey, 0);
  // Key coverage has all 22 slots; 3 occupied.
  assert.equal(k.keyCoverage.length, 22);
  assert.equal(k.keyCoverage.filter(c => c.holderCount > 0).length, 3);
  assert.equal(k.totals.occupiedKeys && k.totals.occupiedKeys.length, 3);
});

test('memberRow: zones split at frontier/genesis thresholds with correct cyclePoint', () => {
  assert.equal(memberRow(agent({ id: 'F', key: FRONTIER_AT })).zone, 'frontier');
  assert.equal(memberRow(agent({ id: 'G', key: FRONTIER_AT - 1 })).zone, 'mid');
  assert.equal(memberRow(agent({ id: 'H', key: GENESIS_AT })).zone, 'genesis');
  assert.equal(memberRow(agent({ id: 'I', key: GENESIS_AT + 1 })).zone, 'mid');
  assert.equal(memberRow(agent({ id: 'J', key: 21 })).cyclePoint, 100);
  assert.equal(memberRow(agent({ id: 'K', key: 0 })).cyclePoint, 0);
  assert.equal(memberRow(agent({ id: 'L', key: 21 })).keyLabel, 'Key 21');
  assert.equal(memberRow(agent({ id: 'M', key: 10 })).cyclePoint, 48); // round(10/21*100)
});

test('cadreRollup: aggregates avgKey, buildings and crafts per cadre, sorted desc', () => {
  const rows = [
    agent({ id: 'A', cadre: 'Architects', key: 20, building: 'forge_workshop', craft: 'design-director' }),
    agent({ id: 'B', cadre: 'Architects', key: 10, building: 'great_library', craft: 'design-director' }),
    agent({ id: 'C', cadre: 'Security', key: 2, building: 'argon_vault', craft: 'netlify-ax' })
  ];
  const c = cadreRollup(rows.map(r => memberRow(r)));
  assert.equal(c.length, 2);
  assert.equal(c[0].cadre, 'Architects');        // higher avgKey (15 > 2)
  assert.equal(c[0].count, 2);
  assert.equal(c[0].avgKey, 15);                 // (20+10)/2
  assert.equal(c[0].stewardCount, 2);
  assert.deepEqual(c[0].buildings.sort(), ['forge_workshop', 'great_library']);
  assert.deepEqual(c[0].crafts, ['design-director']);
  assert.equal(c[0].frontier, 1);
  assert.equal(c[1].genesis, 1);                 // Security member at key 2
  assert.equal(c[1].peakKey, 2);
  assert.equal(c[1].floorKey, 2);
});

test('stewardshipMap: groups holders by building and counts cadres', () => {
  const rows = [
    memberRow(agent({ id: 'A', building: 'great_library', cadre: 'Architects' })),
    memberRow(agent({ id: 'B', building: 'great_library', cadre: 'Keepers' })),
    memberRow(agent({ id: 'C', building: 'argon_vault', cadre: 'Security' }))
  ];
  const sm = stewardshipMap(rows);
  assert.equal(sm.length, 2);
  const lib = sm.find(x => x.building === 'great_library');
  assert.equal(lib.memberCount, 2);
  assert.equal(lib.cadresN, 2);
  assert.deepEqual(lib.cadres.sort(), ['Architects', 'Keepers']);
  assert.equal(sm[0].building, 'great_library'); // more holders sorts first
});

test('keyCoverage: 22 slots, each armed with holders and counts', () => {
  const rows = [
    memberRow(agent({ id: 'A', key: 5 })),
    memberRow(agent({ id: 'B', key: 5 })),
    memberRow(agent({ id: 'C', key: 9 }))
  ];
  const cov = keyCoverage(rows);
  assert.equal(cov.length, 22);
  const k5 = cov[5];
  assert.equal(k5.key, 5);
  assert.equal(k5.keyLabel, 'Key 5');
  assert.equal(k5.holderCount, 2);
  assert.deepEqual(k5.holders.map(h => h.id), ['A', 'B']);
  assert.equal(cov[9].holderCount, 1);
  assert.equal(cov[10].holderCount, 0);          // unoccupied slot
});

test('buildKeycycle: mostAdvanced highest key first, anchored lowest key; frontierShare correct', () => {
  const s = { agents: [
    agent({ id: 'A', key: 18 }),
    agent({ id: 'B', key: 2 }),
    agent({ id: 'C', key: 16 }),
    agent({ id: 'D', key: 2 })
  ]};
  const k = buildKeycycle(s);
  assert.equal(k.mostAdvanced.id, 'A');          // key 18
  assert.equal(k.anchored.id, 'D');              // first lowest-key (id-sorted among key-2)
  assert.equal(k.frontier.length, 2);            // A(18)+C(16)
  assert.equal(k.genesis.length, 2);             // B+D at key 2
  assert.equal(k.totals.frontierShare, 50);      // 2/4
  assert.equal(k.totals.genesisCount, 2);
});

test('empty snapshot is safe and returns full shape', () => {
  const k = buildKeycycle({ agents: [], state: {} });
  assert.equal(k.totals.agents, 0);
  assert.deepEqual(k.members, []);
  assert.deepEqual(k.cadres, []);
  assert.equal(k.keyCoverage.length, 22);
  assert.equal(k.keyCoverage.every(c => c.holderCount === 0), true);
  assert.deepEqual(k.stewardship, []);
  assert.equal(k.mostAdvanced, null);
  assert.equal(k.anchored, null);
});

test('malformed snapshot does not throw; bad fields clamp', () => {
  assert.doesNotThrow(() => buildKeycycle(null));
  assert.doesNotThrow(() => buildKeycycle({}));
  const k = buildKeycycle(undefined);
  assert.equal(k.totals.agents, 0);
  // negative / huge keys are clamped into the cycle
  const row = memberRow(agent({ id: 'X', key: 99 }));
  assert.ok(row.cyclePoint <= 100);
  assert.equal(cyclePoint(99), 100);
});
