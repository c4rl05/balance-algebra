// Checks how two copies of the progress are combined, and the /api function against an in-memory database.
// Run: node tools/test-sync.mjs   (Node 22 or later)
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const src = ['engine', 'skills', 'progress', 'sync'].map(f => fs.readFileSync(path.join(root, `js/${f}.js`), 'utf8')).join('\n');
const { SKILLS, freshProfile, perDay, recordResult, placeAt, mergeProfiles, sameData, plain } = vm.runInNewContext(
  `${src}\n({ SKILLS, freshProfile, perDay, recordResult, placeAt, mergeProfiles, sameData, plain })`,
  { window: {}, document: {}, localStorage: {}, console, setTimeout, clearTimeout });
const [A, B] = SKILLS.map(s => s.id);
const eq = (a, b, m) => assert.ok(sameData(a, b), m);

// ---------- merging ----------
const base = freshProfile();
base.onboarded = true; base.updated = 1000;
const play = (p, id, score, at) => { recordResult(p, id, score, { e: {}, f: score < 0.5 ? 1 : 0 }); p.skills[id].last = at; p.log[p.log.length - 1].at = at; p.updated = at; };

eq(mergeProfiles(base, base), base, 'merging with itself changes nothing');

const x = plain(base), y = plain(base);
play(x, A, 1, 2000); play(y, B, 1, 3000);
const xy = mergeProfiles(x, y);
eq(xy, mergeProfiles(y, x), 'order does not matter');
eq(mergeProfiles(xy, x), xy, 'an old copy changes nothing'); eq(mergeProfiles(xy, y), xy, 'nor does the other one');
assert.equal(xy.log.length, 2); assert.equal(xy.skills[A].n, 1); assert.equal(xy.skills[B].n, 1);

const placed = plain(base); placeAt(placed, 3); placed.updated = 9e12;
const real = plain(base); play(real, A, 0, 5000);
assert.equal(mergeProfiles(placed, real).skills[A].mastered, false, 'real work beats a skill only marked as known');

const reset = freshProfile(); reset.epoch = 5000; reset.updated = 5000;
assert.equal(mergeProfiles(x, reset).log.length, 0, 'a reset clears older work');
assert.equal(mergeProfiles(reset, x).log.length, 0, '... from either side');

const m1 = plain(base), m2 = plain(base); m1.missed = { d: 3 }; m2.missed = { d: 1, e: 2 };
eq(mergeProfiles(m1, m2).missed, { d: 3, e: 2 }, 'wrong pages per day are merged too');
const now = freshProfile(); for (const s of [1, 1, 0]) recordResult(now, A, s, { e: {}, f: s ? 0 : 1 });
const day = () => { const d = perDay(now, 14); assert.equal(d.length, 14); return [d[13].total, d[13].right, d[12].total]; };
eq(day(), [3, 2, 0], 'problems per day'); now.missed = {}; eq(day(), [3, 2, 0], '... also from the log of an older version');

const slow = freshProfile(); for (const t of [60000, 120000, 5 * 3600000]) recordResult(slow, A, 1, { e: {}, f: 0, t });
const spent = () => perDay(slow, 14)[13].ms / 60000;
assert.equal(spent(), 13, 'minutes per day, with a long break capped at 10'); slow.spent = {}; assert.equal(spent(), 13, '... also from the log');
m1.spent = { d: 3 }; m2.spent = { d: 5 }; eq(mergeProfiles(m1, m2).spent, { d: 5 }, 'time is merged');

const long = plain(base); for (let i = 0; i < 230; i++) play(long, A, 1, 10000 + i);
const other = plain(base); play(other, B, 1, 1);
const capped = mergeProfiles(long, other);
assert.equal(capped.log.length, 200); eq(mergeProfiles(capped, other), capped, 'the capped log settles');

// ---------- the server ----------
const db = new DatabaseSync(':memory:');
db.exec(fs.readFileSync(path.join(root, 'tools/schema.sql'), 'utf8'));
const DB = { prepare: sql => { const s = db.prepare(sql); let args = []; return {
  bind(...a) { args = a; return this; }, async first() { return s.get(...args) || null; }, async run() { return { meta: { changes: Number(s.run(...args).changes) } }; } }; } };
const { onRequest } = await import(pathToFileURL(path.join(root, 'functions/api/[[path]].js')));
const call = async (method, p, { code, body, origin } = {}) => {
  const headers = {}; if (code) headers['x-family-code'] = code; if (origin) headers.origin = origin;
  const r = await onRequest({ env: { DB }, params: { path: p.split('/') }, request: new Request('https://site.test/api/' + p, { method, headers, body: body && (typeof body === 'string' ? body : JSON.stringify(body)) }) });
  return { status: r.status, ...(await r.json()) };
};
assert.equal((await call('GET', 'status')).claimed, false);
assert.equal((await call('GET', 'progress')).status, 401);
assert.equal((await call('POST', 'claim', { origin: 'https://evil.test' })).status, 403);
const { code } = await call('POST', 'claim', { origin: 'https://site.test' });
assert.match(code, /^[A-HJKMNP-Z2-9]{12}$/);
assert.equal((await call('POST', 'claim')).status, 409, 'only one code at a time');
assert.equal((await call('GET', 'status')).claimed, true);
assert.equal((await call('GET', 'progress', { code: 'AAAAAAAAAAAA' })).status, 401);
assert.equal((await call('PUT', 'progress', { code: 'AAAAAAAAAAAA', body: { rev: 0, data: x } })).status, 401);
assert.equal((await call('GET', 'progress', { code })).data, null);
assert.equal((await call('PUT', 'progress', { code, body: { rev: 0, data: x } })).rev, 1);
assert.equal((await call('PUT', 'progress', { code, body: { rev: 0, data: y } })).status, 409, 'a stale save is refused');
eq((await call('GET', 'progress', { code })).data, x, 'comes back as it went in');
assert.equal((await call('PUT', 'progress', { code, body: 'nope' })).status, 400);
assert.equal((await call('PUT', 'progress', { code, body: { rev: 1, data: {} } })).status, 400);
assert.equal((await call('PUT', 'progress', { code, body: 'x'.repeat(500001) })).status, 413);
assert.ok(!JSON.stringify(db.prepare('SELECT * FROM progress').all()).includes(code), 'the code itself is not stored');
db.exec('UPDATE progress SET code_hash = NULL');
const again = await call('POST', 'claim');
eq((await call('GET', 'progress', { code: again.code })).data, x, 'replacing a lost code keeps the progress');
assert.equal((await call('GET', 'progress', { code })).status, 401, 'and the old code stops working');
console.log('Sync OK');
