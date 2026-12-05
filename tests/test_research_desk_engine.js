'use strict';
const test = require('node:test');
const assert = require('node:assert');
const {
  buildResearchDesk, factsOf, sourceMix, tagHistogram, readerMix,
  velocity, truncate, knowledgeIndex, dayNum
} = require('../public/research_desk_engine.js');

// Helpers: realistic facts matching the live /api/research payload shape.
function fact(over = {}) {
  return {
    id: over.id || 'gh:owner/repo',
    at: over.at || '2026-12-02',
    source: over.source || 'GitHub',
    url: over.url || 'https://github.com/owner/repo',
    from: over.from || 'Seshat',
    tags: over.tags || ['model', 'algorithm'],
    fact: over.fact || 'Public repository owner/repo describes itself as "A tool" and showed 100 stars.'
  };
}
function payload(facts, over = {}) {
  return {
    count: facts.length,
    reader: 'Thoth and Seshat',
    latest: facts.slice(-3).reverse().map(f => f.fact),
    facts,
    ...over
  };
}

test('buildResearchDesk: empty payload degrades to zeroed analytics', () => {
  const r = buildResearchDesk({ count: 0, reader: 'Thoth and Seshat', latest: [], facts: [] });
  assert.equal(r.meta.count, 0);
  assert.equal(r.meta.windowFacts, 0);
  assert.equal(r.meta.distinctSources, 0);
  assert.equal(r.meta.distinctTags, 0);
  assert.equal(r.meta.factsPerDay, 0);
  assert.deepEqual(r.sources, []);
  assert.deepEqual(r.tags, []);
  assert.deepEqual(r.velocity, []);
  assert.equal(r.knowledgeIndex, 0);
  assert.equal(r.reader, undefined); // reader lives under meta
  assert.equal(r.meta.reader, 'Thoth and Seshat');
});

test('buildResearchDesk: null/undefined payload does not throw', () => {
  assert.doesNotThrow(() => buildResearchDesk(null));
  assert.doesNotThrow(() => buildResearchDesk(undefined));
  const r = buildResearchDesk(null);
  assert.equal(r.meta.windowFacts, 0);
  assert.equal(r.knowledgeIndex, 0);
});

test('sourceMix: ranks sources desc with correct pct share', () => {
  const facts = [
    fact({ source: 'GitHub' }),
    fact({ source: 'GitHub' }),
    fact({ source: 'arXiv' }),
    fact({ source: 'GitHub' })
  ];
  const s = sourceMix(facts);
  assert.equal(s.length, 2);
  assert.equal(s[0].label, 'GitHub');
  assert.equal(s[0].count, 3);
  assert.equal(s[0].pct, 75);
  assert.equal(s[1].label, 'arXiv');
  assert.equal(s[1].pct, 25);
});

test('tagHistogram: aggregates across facts and ranks desc', () => {
  const facts = [
    fact({ tags: ['model', 'algorithm'] }),
    fact({ tags: ['model', 'web'] }),
    fact({ tags: ['web'] })
  ];
  const t = tagHistogram(facts);
  assert.equal(t.length, 3);
  assert.equal(t[0].label, 'model');
  assert.equal(t[0].count, 2);
  assert.equal(t[1].label, 'web');
  assert.equal(t[1].count, 2);
  assert.equal(t[2].label, 'algorithm');
  assert.equal(t[2].count, 1);
});

test('readerMix: attributes facts to Thoth vs Seshat', () => {
  const facts = [
    fact({ from: 'Thoth' }),
    fact({ from: 'Seshat' }),
    fact({ from: 'Thoth' })
  ];
  const r = readerMix(facts);
  assert.equal(r.length, 2);
  assert.equal(r[0].reader, 'Thoth');
  assert.equal(r[0].count, 2);
  assert.equal(r[1].reader, 'Seshat');
  assert.equal(r[1].count, 1);
});

test('velocity: zero-fills the trailing window ending at newest fact day', () => {
  const facts = [
    fact({ at: '2026-12-01' }),
    fact({ at: '2026-12-03' }),
    fact({ at: '2026-12-03' })
  ];
  const v = velocity(facts, { windowDays: 5 });
  assert.equal(v.days.length, 5);
  assert.equal(v.days[4].day, '2026-12-03'); // newest day is the window end
  assert.equal(v.days[4].count, 2);
  assert.equal(v.days[3].day, '2026-12-02');
  assert.equal(v.days[3].count, 0); // zero-filled gap
  assert.equal(v.days[2].day, '2026-12-01');
  assert.equal(v.days[2].count, 1);
  assert.equal(v.spanDays, 3); // 12-01..12-03 inclusive
  assert.equal(v.factsPerDay, 1); // 3 facts / 3 days
});

test('velocity: no dated facts yields empty days and zero rate', () => {
  const v = velocity([
    { id: 'x', at: '', source: 'GitHub', from: 'Thoth', tags: [], fact: 'no date' },
    { id: 'y', at: null, source: 'arXiv', from: 'Seshat', tags: [], fact: 'no date either' }
  ], { windowDays: 7 });
  assert.deepEqual(v.days, []);
  assert.equal(v.factsPerDay, 0);
  assert.equal(v.spanDays, 0);
});

test('truncate: hard-cuts long text with ellipsis, keeps short text', () => {
  assert.equal(truncate('short', 10), 'short');
  assert.equal(truncate('x'.repeat(200), 10), 'xxxxxxxxx…');
  assert.equal(truncate('', 10), '');
  assert.equal(truncate(null, 10), '');
});

test('dayNum: parses YYYY-MM-DD and ISO prefixes to UTC day numbers', () => {
  assert.equal(dayNum('2026-12-02'), Date.UTC(2026, 11, 2));
  assert.equal(dayNum('2026-12-02T10:00:00Z'), Date.UTC(2026, 11, 2));
  assert.ok(Number.isNaN(dayNum('nope')));
  assert.ok(Number.isNaN(dayNum(null)));
});

test('knowledgeIndex: fuses breadth, sources and velocity within 0-100', () => {
  assert.equal(knowledgeIndex({ distinctTags: 0, distinctSources: 0, factsPerDay: 0 }), 0);
  // 7 tags -> 35, 2 sources -> 16, 1 fact/day -> 8  => 59
  assert.equal(knowledgeIndex({ distinctTags: 7, distinctSources: 2, factsPerDay: 1 }), 59);
  // caps: 10 tags -> 40, 4 sources -> 20, 6/day -> 40 => 100
  assert.equal(knowledgeIndex({ distinctTags: 10, distinctSources: 4, factsPerDay: 6 }), 100);
  // never negative, never above 100
  assert.equal(knowledgeIndex({ distinctTags: -3, distinctSources: -1, factsPerDay: -2 }), 0);
  assert.equal(knowledgeIndex({ distinctTags: 99, distinctSources: 99, factsPerDay: 99 }), 100);
});

test('buildResearchDesk: full payload produces coherent widget analytics', () => {
  const facts = [
    fact({ id: 'a', at: '2026-12-01', source: 'GitHub', from: 'Thoth', tags: ['model'], fact: 'A'.repeat(300) }),
    fact({ id: 'b', at: '2026-12-02', source: 'arXiv', from: 'Seshat', tags: ['algorithm', 'web'], fact: 'B'.repeat(50) }),
    fact({ id: 'c', at: '2026-12-02', source: 'GitHub', from: 'Thoth', tags: ['model'], fact: 'C'.repeat(20) })
  ];
  const r = buildResearchDesk(payload(facts), { windowDays: 3 });
  assert.equal(r.meta.count, 3);
  assert.equal(r.meta.windowFacts, 3);
  assert.equal(r.meta.distinctSources, 2);
  assert.equal(r.meta.distinctTags, 3);
  assert.equal(r.meta.factsPerDay, 1.5); // 3 facts / 2 days
  assert.equal(r.sources[0].label, 'GitHub');
  assert.equal(r.sources[0].count, 2);
  assert.equal(r.tags[0].label, 'model');
  assert.equal(r.tags[0].count, 2);
  assert.equal(r.readers[0].reader, 'Thoth');
  assert.equal(r.readers[0].count, 2);
  assert.equal(r.velocity.length, 3);
  assert.equal(r.velocity[2].day, '2026-12-02');
  assert.equal(r.velocity[2].count, 2);
  // latest feed: newest first (reversed), long fact truncated to 180 chars
    assert.equal(r.latest.length, 3);
    assert.equal(r.latest[0].fact, 'C'.repeat(20)); // newest, short — untouched
    assert.equal(r.latest[2].fact.length, 180);     // oldest, 300 chars — truncated
    assert.ok(r.latest[2].fact.endsWith('…'));
  // index: 3 tags -> 15, 2 sources -> 16, 1.5/day -> 12 => 43
  assert.equal(r.knowledgeIndex, 43);
  assert.ok(r.generatedAt && r.generatedMs > 0);
});

test('factsOf: tolerates missing/malformed facts arrays', () => {
  assert.deepEqual(factsOf({}), []);
  assert.deepEqual(factsOf({ facts: 'nope' }), []);
  assert.deepEqual(factsOf({ facts: [null, 42, { fact: 'ok' }] }).map(f => f.fact), ['ok']);
  assert.deepEqual(factsOf(null), []);
});
