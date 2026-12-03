// Logged-in API test. Needs SMOKE_TEST_USER/PASS in .env.local (scripts/smoke-test-account.ts).
import '../server/env.ts';
import { createRealtimeClient } from '@neon/realtime/client';
// End-to-end smoke test of the API against the Neon-backed server.
// Credentials: the project's seed defaults (server/db.ts STANDARD_ACCOUNTS, SCHOOL_CODE default).
const BASE = process.argv[2] || 'http://localhost:3101';
const results = [];
const check = (name, ok, info = '') => { results.push({ name, ok }); console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${info ? '  â€” ' + info : ''}`); };

async function call(method, path, body, token) {
  const res = await fetch(BASE + path, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  let json; try { json = await res.json(); } catch { json = null; }
  return { status: res.status, json };
}

for (let i = 0; i < 60; i++) { try { if ((await fetch(BASE + '/api/health')).ok) break; } catch {} await new Promise((r) => setTimeout(r, 1000)); }

const health = await call('GET', '/api/health');
check('health', health.status === 200);

const bad = await call('POST', '/api/auth/login', { identifier: 'admin', password: 'wrong-pass-1', schoolCode: process.env.SCHOOL_CODE || '8144' });
check('login rejects wrong password', bad.status === 401, `status ${bad.status}`);

const login = await call('POST', '/api/auth/login', { identifier: process.env.SMOKE_TEST_USER, password: process.env.SMOKE_TEST_PASS, schoolCode: process.env.SCHOOL_CODE || '8144' });
check('login (reads user_accounts, writes lastLoginAt + audit log)', login.status === 200 && !!login.json?.token, `status ${login.status} ${login.json?.message || ''}`);
const token = login.json?.token;
if (!token) { console.log('Cannot continue without a token.'); process.exit(1); }

const me = await call('GET', '/api/auth/me', null, token);
check('auth/me (camelCase columns mapped back)', me.status === 200 && typeof me.json?.user?.fullName === 'string', me.json?.user?.role);

const boot = await call('GET', '/api/bootstrap', null, token);
const b = boot.json || {};
check('bootstrap', boot.status === 200, `students=${b.students?.length} classes=${b.classes?.length} users=${b.userAccounts?.length} audit=${b.auditLogs?.length} teachers=${b.teachers?.length}`);
check('student rows have camelCase fields', !!b.students?.[0] && 'portalUsername' in b.students[0] && 'guardianPhone' in b.students[0]);
check('audit log rows include "user" column', !b.auditLogs?.length || 'user' in b.auditLogs[0]);

const list = await call('GET', '/api/students?search=a', null, token);
check('students search', list.status === 200 && Array.isArray(list.json), `${list.json?.length} hits`);

// Create -> update -> drop -> restore -> delete a throwaway student (cleans up after itself)
const cls = b.classes?.[0];
const created = await call('POST', '/api/students', { fullName: 'ZZ Tijaabo Neon', guardianPhone: '000000001', classId: cls?.id, gender: 'Male' }, token);
check('create student (insert + account + parent account)', created.status === 201 && created.json?.id, created.json?.id || JSON.stringify(created.json));
const sid = created.json?.id;
if (sid) {
  const upd = await call('PATCH', `/api/students/${sid}`, { notes: 'neon smoke test' }, token);
  check('update student (datetime(now) translation)', upd.status === 200 && upd.json?.notes === 'neon smoke test');
  const drop = await call('POST', `/api/students/${sid}/drop`, { reason: 'test' }, token);
  check('drop student', drop.status === 200 && drop.json?.status === 'Withdrawn');
  const restore = await call('POST', `/api/students/${sid}/restore`, {}, token);
  check('restore student', restore.status === 200 && restore.json?.status === 'Active');
  const del = await call('DELETE', `/api/students/${sid}?permanent=true`, null, token);
  check('permanent delete (cleanup)', del.status === 200, `status ${del.status}`);
}

// Photo upload -> Object Storage -> served by /api/files
const png = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
const photo = await call('PUT', '/api/me/photo', { photoUrl: png }, token);
check('profile photo stored in bucket (DB keeps short URL)', photo.status === 200 && /^\/api\/files\/photos\//.test(photo.json?.photoUrl || ''), photo.json?.photoUrl);
if (photo.json?.photoUrl) {
  const img = await fetch(BASE + photo.json.photoUrl);
  check('photo served back', img.status === 200 && img.headers.get('content-type') === 'image/png');
}
const me2 = await call('GET', '/api/auth/me', null, token);
check('account row now holds the URL, not base64', me2.json?.user?.photoUrl === photo.json?.photoUrl);

// Live tickets: seal via the app, subscribe like the browser, create a ticket, expect a push
const sealRes = await call('POST', '/api/realtime/tickets', null, token);
check('seal endpoint returns url + sealed query', sealRes.status === 200 && !!sealRes.json?.sealed?.capability);
let pushed = false; let liveSeen = false; let lastVersion;
const rtClient = createRealtimeClient({ url: sealRes.json.url });
const sub = rtClient.subscribe(sealRes.json.sealed);
sub.onChange((snap) => {
  if (snap.status !== 'live') return;
  const v = snap.data?.[0]?.version;
  if (liveSeen && v !== lastVersion) pushed = true;
  liveSeen = true; lastVersion = v;
});
for (let i = 0; i < 100 && !liveSeen; i++) await new Promise((r) => setTimeout(r, 100));
check('live subscription is live', liveSeen);

// Concurrent writes: two ticket submissions at once must both survive (write queue)
const [t1, t2] = await Promise.all([
  call('POST', '/api/tickets', { subject: 'ZZ smoke 1', message: 'x', category: 'Technical', priority: 'Low' }, token),
  call('POST', '/api/tickets', { subject: 'ZZ smoke 2', message: 'x', category: 'Technical', priority: 'Low' }, token),
]);
const tickets = await call('GET', '/api/tickets', null, token);
const mine = (tickets.json || []).filter((t) => String(t.subject || '').startsWith('ZZ smoke'));
check('concurrent ticket writes both kept', [t1.status, t2.status].every((s) => s < 300) && mine.length >= 2, `statuses ${t1.status},${t2.status}; found ${mine.length}`);

for (let i = 0; i < 100 && !pushed; i++) await new Promise((r) => setTimeout(r, 100));
check('new ticket pushed to live subscriber', pushed);
sub.unsubscribe(); rtClient.close();

const logout = await call('POST', '/api/auth/logout', null, token);
check('logout', logout.status === 200);

const failed = results.filter((r) => !r.ok).length;
console.log(`\n${results.length - failed}/${results.length} passed`);
process.exit(failed ? 1 : 0);
