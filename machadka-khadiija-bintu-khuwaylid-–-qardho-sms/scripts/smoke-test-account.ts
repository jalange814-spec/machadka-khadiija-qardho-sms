// Creates (or removes with --remove) a temporary Super Admin for smoke tests in the Neon DB.
// Credentials are written to .env.local (git-ignored) as SMOKE_TEST_USER / SMOKE_TEST_PASS.
import fs from 'node:fs';
import crypto from 'node:crypto';
import { db, pool, useDefaultSchoolForScript } from '../server/pg.ts';
import { hashPassword } from '../server/auth.ts';

useDefaultSchoolForScript();

const USER = 'zz-neon-smoke';
const ID = 'USR-ZZ-NEON-SMOKE';
if (process.argv.includes('--remove')) {
  const r = await db.prepare('DELETE FROM user_accounts WHERE id = ?').run(ID);
  const row = await db.prepare("SELECT value FROM kv_store WHERE key = 'tickets'").get();
  if (row) {
    const list = JSON.parse(row.value);
    const kept = list.filter((t: { subject?: string }) =>!String(t.subject || '').startsWith('ZZ smoke'));
    await db.prepare("UPDATE kv_store SET value = ? WHERE key = 'tickets'").run(JSON.stringify(kept));
    console.log(`removed ${list.length - kept.length} test tickets`);
  }
  const env = fs.readFileSync('.env.local', 'utf8').replace(/^SMOKE_TEST_(USER|PASS)=.*\r?\n?/gm, '');
  fs.writeFileSync('.env.local', env);
  console.log(`removed test account (${r.changes} row) and its .env.local entries`);
} else {
  const pass = 'Zt' + crypto.randomBytes(9).toString('base64url') + '7q';
  await db.prepare(`
    INSERT INTO user_accounts (id, username, email, passwordHash, fullName, role, mustChangePassword, tokenVersion, status)
    VALUES (?, ?, 'zz-neon-smoke@example.invalid', ?, 'ZZ Neon Smoke Test', 'Super Admin', 0, 1, 'Active')
    ON CONFLICT (id) DO UPDATE SET passwordHash = excluded.passwordHash, status = 'Active'
  `).run(ID, USER, hashPassword(pass));
  let env = fs.readFileSync('.env.local', 'utf8').replace(/^SMOKE_TEST_(USER|PASS)=.*\r?\n?/gm, '');
  if (!env.endsWith('\n')) env += '\n';
  fs.writeFileSync('.env.local', env + `SMOKE_TEST_USER=${USER}\nSMOKE_TEST_PASS=${pass}\n`);
  console.log('test account ready; credentials saved to .env.local');
}
await pool.end();
