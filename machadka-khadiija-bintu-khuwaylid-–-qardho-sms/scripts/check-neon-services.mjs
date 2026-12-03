// Run from the project folder: node scripts/check-neon-services.mjs [appUrl]
// End-to-end checks of Neon Object Storage and Neon Realtime as wired into the app.
// Uses the app's own modules; touches no app data:
//  - storage: uploads a generated 1x1 PNG, fetches it through the running app's
//    /api/files route, then deletes the object.
//  - realtime: subscribes (exactly as the browser does) to the app's tickets
//    fingerprint query, then to a probe kv row it creates, changes and deletes.
import { pathToFileURL } from 'node:url';
import path from 'node:path';

const APP = process.argv[2] || 'http://127.0.0.1:3101';
const root = process.cwd();
const imp = (p) => import(pathToFileURL(path.join(root, p)).href);

const { db, pool } = await imp('server/pg.ts');
const storage = await imp('server/storage.ts');
const rt = await imp('server/realtime.ts');
const { createRealtime, rawSql } = await import('@neon/realtime/server');
const { createRealtimeClient } = await import('@neon/realtime/client');

let failed = 0;
const check = (name, ok, info = '') => { if (!ok) failed++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${info ? '  â€” ' + info : ''}`); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function waitFor(fn, ms = 20000) { const end = Date.now() + ms; while (Date.now() < end) { const v = fn(); if (v) return v; await sleep(100); } return null; }

// ---------------- Object Storage ----------------
check('storage configured (AWS_* from neon deploy)', storage.storageEnabled);
const png = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
const url = await storage.storeDataImage(png);
check('upload data:image to bucket "uploads"', /^\/api\/files\/photos\/[a-f0-9]{64}\.png$/.test(url), url);
const url2 = await storage.storeDataImage(png);
check('same image -> same key (no duplicate upload)', url2 === url);
const res = await fetch(APP + url);
const body = Buffer.from(await res.arrayBuffer());
const expected = Buffer.from(png.split(',')[1], 'base64');
check('GET via app /api/files route returns identical bytes', res.status === 200 && body.equals(expected), `status ${res.status}, ${res.headers.get('content-type')}, ${body.length} bytes`);
const probes = ['/api/files/photos/not-a-hash.png', '/api/files/..%2F..%2Fserver.ts', '/api/files/photos/' + 'a'.repeat(64) + '.svg'];
const probeStatuses = await Promise.all(probes.map(async (p) => (await fetch(APP + p)).status));
check('file route refuses keys it did not create', probeStatuses.every((s) => s === 404), probeStatuses.join(','));
const { Files } = await import('files-sdk');
const { neon } = await import('files-sdk/neon');
const files = new Files({ adapter: neon({ bucket: storage.UPLOADS_BUCKET }) });
await files.delete(url.replace('/api/files/', ''));
check('test object deleted', !(await files.exists(url.replace('/api/files/', ''))));

// ---------------- Realtime ----------------
check('realtime configured (NEON_REALTIME_* from neon deploy)', rt.realtimeEnabled);
const client = createRealtimeClient({ url: rt.realtimeUrl });

// 1) The app's own tickets query, sealed by the app's code
const sealedTickets = await rt.sealTicketsVersion();
const subT = client.subscribe(sealedTickets);
const snapT = await waitFor(() => { const s = subT.getSnapshot(); return s.status === 'live' || s.status === 'error' ? s : null; });
check('tickets fingerprint query goes live', snapT?.status === 'live', snapT?.status === 'error' ? snapT.error?.message : `rows=${snapT?.data?.length} version=${String(snapT?.data?.[0]?.version).slice(0, 8)}â€¦`);
subT.unsubscribe();

// 2) A probe row: prove changes are pushed (same query shape, separate key)
const KEY = 'zz_realtime_probe';
const realtime = createRealtime({ secret: process.env.NEON_REALTIME_SECRET, db: new URL(process.env.DATABASE_URL).pathname.slice(1) });
const sealedProbe = await realtime.seal({ query: rawSql(`SELECT key, md5(value) AS version FROM kv_store WHERE key = '${KEY}'`) });
const subP = client.subscribe(sealedProbe);
const versions = [];
subP.onChange((s) => { if (s.status === 'live') versions.push(s.data?.[0]?.version ?? null); });
await waitFor(() => subP.getSnapshot().status === 'live');
const t0 = Date.now();
await db.prepare('INSERT INTO kv_store (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value').run(KEY, '"one"');
const gotInsert = await waitFor(() => versions.some((v) => v), 15000);
const insertMs = Date.now() - t0;
const before = versions.at(-1);
await db.prepare('UPDATE kv_store SET value = ? WHERE key = ?').run('"two"', KEY);
const gotUpdate = await waitFor(() => versions.at(-1) && versions.at(-1) !== before, 15000);
await db.prepare('DELETE FROM kv_store WHERE key = ?').run(KEY);
const gotDelete = await waitFor(() => versions.at(-1) === null, 15000);
check('insert pushed to subscriber', !!gotInsert, `${insertMs} ms`);
check('update pushed (fingerprint changed)', !!gotUpdate);
check('delete pushed (row gone), probe row cleaned up', !!gotDelete);
subP.unsubscribe();
client.close();

// 3) The app's seal endpoint rejects anonymous callers
const anon = await fetch(APP + '/api/realtime/tickets', { method: 'POST' });
check('POST /api/realtime/tickets requires login', anon.status === 401, `status ${anon.status}`);

await pool.end();
console.log(failed ? `\n${failed} check(s) failed` : '\nAll storage and realtime checks passed');
process.exit(failed ? 1 : 0);
