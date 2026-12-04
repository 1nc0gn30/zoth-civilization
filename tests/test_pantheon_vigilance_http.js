'use strict';
// HTTP integration test for the read-only GET /api/pantheon-vigilance route.
// Starts the real server module on an ephemeral port (0) so it never collides
// with the live :9393 instance. Asserts the route is reachable, returns a
// well-formed Sovereign Health Composite (vigilance) envelope, is served
// no-store, and performs NO writes to the engine snapshot (read-only contract).
const { test, before, after } = require('node:test');
const assert = require('node:assert');
const http = require('node:http');
const { server: civServer, engine, startServer } = require('../server.js');

const SCORE_KEYS = ['value', 'grade', 'outOf', 'axes'];
const AXIS_KEYS = ['key', 'label', 'total', 'got', 'note'];
const TOP_KEYS = ['cadres', 'posture', 'score', 'velocity', 'subconscious', 'treasury', 'adytum'];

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

test('GET /api/pantheon-vigilance returns 200, no-store, well-formed envelope', async () => {
  const res = await getJson('/api/pantheon-vigilance');
  assert.equal(res.status, 200, `expected 200, got ${res.status}`);
  assert.match(res.headers['content-type'], /application\/json/);
  assert.equal(res.headers['cache-control'], 'no-store');
  const b = res.body;
  assert.equal(typeof b, 'object');
  for (const k of TOP_KEYS) assert.ok(k in b, `missing envelope field: ${k}`);
});

test('score block carries the full 0-100 ledger schema', async () => {
  const { body } = await getJson('/api/pantheon-vigilance');
  const sc = body.score;
  for (const k of SCORE_KEYS) assert.ok(k in sc, `score missing key: ${k}`);
  assert.equal(typeof sc.value, 'number');
  assert.ok(Number.isFinite(sc.value), 'score.value must be finite');
  assert.ok(sc.value >= 0 && sc.value <= 100, `score.value out of range: ${sc.value}`);
  assert.equal(sc.outOf, 100);
  assert.ok(Array.isArray(sc.axes) && sc.axes.length >= 5, 'expected >=5 score axes');
  for (const ax of sc.axes) {
    for (const k of AXIS_KEYS) assert.ok(k in ax, `axis missing key: ${k}`);
    assert.ok(Number.isFinite(ax.got), 'axis got must be finite');
  }
});

test('posture + cadres + treasury blocks carry the composite schema', async () => {
  const { body } = await getJson('/api/pantheon-vigilance');
  const p = body.posture;
  assert.equal(typeof p.total, 'number');
  assert.ok(Number.isFinite(p.workingPct), 'workingPct must be finite');
  assert.ok(Array.isArray(body.cadres));
  for (const c of body.cadres) {
    assert.equal(typeof c.name, 'string');
    assert.ok(Number.isFinite(c.workingPct), 'cadre workingPct must be finite');
  }
  const t = body.treasury;
  assert.ok(Number.isFinite(t.progressPct), 'treasury progressPct must be finite');
  assert.ok(Number.isFinite(t.current) && Number.isFinite(t.target));
  assert.ok(Number.isFinite(body.velocity.eventsPerMin), 'eventsPerMin must be finite');
});

test('GET /api/pantheon-vigilance is read-only: engine snapshot unchanged', async () => {
  // Freeze the simulation tick so the assertion proves the ROUTE performs no
  // writes (the 1s engine tick mutates the live snapshot independently).
  const realTick = engine.tick;
  engine.tick = () => {};
  try {
    const beforeSnap = engine.getSnapshot();
    await getJson('/api/pantheon-vigilance');
    await getJson('/api/pantheon-vigilance');
    const afterSnap = engine.getSnapshot();
    assert.deepStrictEqual(JSON.parse(JSON.stringify(afterSnap)), JSON.parse(JSON.stringify(beforeSnap)),
      'snapshot mutated — the route must be read-only');
  } finally {
    engine.tick = realTick;
  }
});

test('POST to /api/pantheon-vigilance is rejected, never 200-by-write', async () => {
  const res = await new Promise((resolve, reject) => {
    const req = http.request({ hostname: '127.0.0.1', port: civServer.address().port, path: '/api/pantheon-vigilance', method: 'POST', timeout: 8000 }, (r) => {
      r.resume();
      r.on('end', () => resolve({ status: r.statusCode }));
    });
    req.on('error', reject);
    req.end();
  });
  assert.notEqual(res.status, 200, 'POST to a read-only vigilance route must not return 200');
});
