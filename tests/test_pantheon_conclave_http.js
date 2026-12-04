'use strict';
// HTTP integration test for the read-only GET /api/pantheon-conclave route.
// Starts the real server module on an ephemeral port (0) so it never collides
// with the live :9393 instance. Asserts the route is reachable, returns a
// well-formed Dynasty & Conclave civic-analytics envelope, is served no-store,
// and performs NO writes to the engine snapshot (read-only contract).
const { test, before, after } = require('node:test');
const assert = require('node:assert');
const http = require('node:http');
const { server: civServer, engine, startServer } = require('../server.js');

const DYN_KEYS = ['total', 'generationMix', 'cadreMix', 'stateMix', 'optimizing',
  'topInitiative', 'avgInitiative', 'senioritySum', 'siblingMax', 'siblingCount'];
const CON_KEYS = ['total', 'pendingCount', 'statusMix', 'urgencyMix', 'categoryMix',
  'avgConsensus', 'topConsensus', 'unanimous', 'highUrgencyCount', 'approvedRatio',
  'resolvedCount', 'resolvedRatio'];

function getJson(path) {
  return new Promise((resolve, reject) => {
    const req = http.get({ hostname: '127.0.0.1', port: civServer.address().port, path, timeout: 8000 }, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => {
        try {
          resolve({ status: res.statusCode, headers: res.headers, body: JSON.parse(Buffer.concat(chunks).toString('utf8')) });
        } catch (e) {
          reject(new Error(`bad json: ${e.message}`));
        }
      });
    });
    req.on('error', reject);
  });
}

before(async () => {
  await startServer(0);
  await new Promise((r) => setTimeout(r, 100));
});

after(() => {
  civServer.close();
});

test('GET /api/pantheon-conclave returns 200, no-store, well-formed envelope', async () => {
  const res = await getJson('/api/pantheon-conclave');
  assert.equal(res.status, 200, `expected 200, got ${res.status}`);
  assert.match(res.headers['content-type'], /application\/json/);
  assert.equal(res.headers['cache-control'], 'no-store');
  const b = res.body;
  assert.equal(typeof b, 'object');
  for (const k of ['dynasty', 'conclave', 'totalPopulation', 'generationsCount']) {
    assert.ok(k in b, `missing envelope field: ${k}`);
  }
  assert.equal(typeof b.dynasty, 'object');
  assert.equal(typeof b.conclave, 'object');
});

test('dynasty block carries the full lineage schema', async () => {
  const { body } = await getJson('/api/pantheon-conclave');
  const d = body.dynasty;
  for (const k of DYN_KEYS) assert.ok(k in d, `dynasty missing key: ${k}`);
  assert.equal(typeof d.total, 'number');
  assert.ok(Array.isArray(d.generationMix));
  assert.ok(Array.isArray(d.cadreMix));
  assert.ok(Array.isArray(d.topInitiative));
  assert.equal(typeof d.avgInitiative, 'number');
  assert.ok(Number.isFinite(d.avgInitiative), 'avgInitiative must be finite');
});

test('conclave block carries the full requisition schema', async () => {
  const { body } = await getJson('/api/pantheon-conclave');
  const c = body.conclave;
  for (const k of CON_KEYS) assert.ok(k in c, `conclave missing key: ${k}`);
  assert.equal(typeof c.total, 'number');
  assert.ok(Array.isArray(c.statusMix));
  assert.ok(Array.isArray(c.urgencyMix));
  assert.ok(Array.isArray(c.topConsensus));
  assert.ok(Number.isFinite(c.resolvedCount) && Number.isFinite(c.resolvedRatio),
    'resolvedCount/resolvedRatio must stay finite (NaN-resolved regression)');
  assert.ok(Number.isFinite(c.avgConsensus), 'avgConsensus must be finite');
});

test('GET /api/pantheon-conclave is read-only: engine snapshot unchanged', async () => {
  // Freeze the simulation tick so the assertion proves the ROUTE performs no
  // writes (the 1s engine tick mutates the live snapshot independently).
  const realTick = engine.tick;
  engine.tick = () => {};
  try {
    const beforeSnap = engine.getSnapshot();
    await getJson('/api/pantheon-conclave');
    await getJson('/api/pantheon-conclave');
    const afterSnap = engine.getSnapshot();
    assert.deepStrictEqual(JSON.parse(JSON.stringify(afterSnap)), JSON.parse(JSON.stringify(beforeSnap)),
      'snapshot mutated — the route must be read-only');
  } finally {
    engine.tick = realTick;
  }
});

test('POST to /api/pantheon-conclave is rejected, never 200-by-write', async () => {
  const res = await new Promise((resolve, reject) => {
    const req = http.request({ hostname: '127.0.0.1', port: civServer.address().port, path: '/api/pantheon-conclave', method: 'POST', timeout: 8000 }, (r) => {
      r.resume();
      r.on('end', () => resolve({ status: r.statusCode }));
    });
    req.on('error', reject);
    req.end();
  });
  assert.notEqual(res.status, 200, 'POST to a read-only conclave route must not return 200');
});
