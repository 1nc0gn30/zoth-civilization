'use strict';
const { test } = require('node:test');
const assert = require('node:assert');
const path = require('node:path');
const { copySnapshotText } = require('../public/civics_clipboard.js');

const TEXT = '{"cadre":"Architects","n":7}';

function makeDoc() {
  const taHolder = [];
  return {
    body: { appendChild: function (el) { taHolder.push(el); }, removeChild: function (el) { const i = taHolder.indexOf(el); if (i >= 0) taHolder.splice(i, 1); } },
    createElement: function () { return { setAttribute: function () {}, focus: function () {}, select: function () {}, setSelectionRange: function () {}, value: '' }; },
    execCommand: function () { return true; },
    taHolder
  };
}

test('async Clipboard API success path', async () => {
  const nav = { clipboard: { writeText: function (t) { return Promise.resolve(); } } };
  const r = await copySnapshotText(TEXT, { navigator: nav, document: makeDoc() });
  assert.strictEqual(r.ok, true);
  assert.match(r.status, /snapshot copied/);
});

test('Clipboard API rejection falls through to legacy copy (no dead-end)', async () => {
  const nav = { clipboard: { writeText: function () { return Promise.reject(new Error('permission denied')); } } };
  const doc = makeDoc();
  const r = await copySnapshotText(TEXT, { navigator: nav, document: doc });
  assert.strictEqual(r.ok, true);
  assert.match(r.status, /snapshot copied/);
  assert.strictEqual(doc.taHolder.length, 0); // textarea cleaned up
});

test('no Clipboard API -> legacy copy still works', async () => {
  const doc = makeDoc();
  const r = await copySnapshotText(TEXT, { navigator: {}, document: doc });
  assert.strictEqual(r.ok, true);
  assert.match(r.status, /snapshot copied/);
});

test('no document/execCommand -> honest failure, never throws', async () => {
  const r = await copySnapshotText(TEXT, { navigator: {}, document: { createElement: function () { throw new Error('x'); } } });
  assert.strictEqual(r.ok, false);
  assert.match(r.status, /clipboard unavailable/);
});

test('legacy copy failure (execCommand false) reported honestly', async () => {
  const nav = { clipboard: { writeText: function () { return Promise.reject(new Error('denied')); } } };
  const doc = makeDoc();
  doc.execCommand = function () { return false; };
  const r = await copySnapshotText(TEXT, { navigator: nav, document: doc });
  assert.strictEqual(r.ok, false);
  assert.match(r.status, /clipboard unavailable/);
});