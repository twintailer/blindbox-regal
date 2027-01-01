// node test.mjs – prüft Speicherlogik und Figurendaten
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { applyOps, dropSaved, empty, save } from './sync.js';

const url = name => new URL(name, import.meta.url);
const base = { owned: { a: '2026-01-01' }, wish: { b: '2026-01-01' } };

assert.deepEqual(applyOps(base, { b: { owned: 'x', wish: null }, a: { owned: null } }), { owned: { b: 'x' }, wish: {}, skip: {} }, 'alte Sammlung ohne skip bleibt lesbar');
assert.deepEqual(applyOps(base, { b: { skip: 'x', owned: null, wish: null } }), { owned: { a: '2026-01-01' }, wish: {}, skip: { b: 'x' } });
assert.deepEqual(base.owned, { a: '2026-01-01' }, 'Original bleibt unverändert');
assert.deepEqual(dropSaved({ a: { owned: 'x' } }, { a: { owned: 'x' } }), {});
assert.deepEqual(dropSaved({ a: { owned: null } }, { a: { owned: 'x' } }), { a: { owned: null } }, 'Klick während des Speicherns bleibt');

// Zwei Geräte gleichzeitig: 409 → neu lesen, fremde Änderung bleibt erhalten
let server = { sha: 1, data: empty() }, puts = 0;
globalThis.fetch = async (_, opt) => {
  if (opt.method !== 'PUT') return Response.json({ sha: server.sha, content: btoa(JSON.stringify(server.data)) });
  if (++puts === 1) { server = { sha: 2, data: { owned: { fremd: 'y' }, wish: {} } }; return new Response('', { status: 409 }); }
  const body = JSON.parse(opt.body);
  assert.equal(body.sha, 2);
  server = { sha: 3, data: JSON.parse(atob(body.content)) };
  return Response.json({});
};
await save('k', { meins: { owned: 'z' } });
assert.deepEqual(server.data.owned, { fremd: 'y', meins: 'z' });
globalThis.fetch = async () => new Response('', { status: 401 });
await assert.rejects(save('k', {}), err => err.badKey);

const series = JSON.parse(readFileSync(url('figures.json')));
const items = series.flatMap(s => s.items);
assert.equal(new Set(items.map(f => f.id)).size, items.length, 'IDs eindeutig');
for (const s of series) assert.ok(s.special || s.items.some(f => 'secret' in f), `${s.id} hat ein Secret`);
for (const f of items) assert.equal(existsSync(url(`img/${f.id}.webp`)), !f.noimg, f.id);
console.log(`OK: ${series.length} Serien, ${items.length} Figuren, ${items.filter(f => f.noimg).length} ohne Foto`);
