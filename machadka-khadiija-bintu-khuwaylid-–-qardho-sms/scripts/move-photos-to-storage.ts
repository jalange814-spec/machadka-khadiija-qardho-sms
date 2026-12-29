/**
 * Moves images stored inline in the database (base64 data:image strings) into
 * Neon Object Storage and replaces them with /api/files/... URLs.
 *
 *   node scripts/move-photos-to-storage.ts          # report only (dry run)
 *   node scripts/move-photos-to-storage.ts --apply  # upload + update rows
 *
 * Covers students.photoUrl, user_accounts.photoUrl and every JSON collection in
 * kv_store (teachers, staff, settings, ...). Safe to run more than once: keys are
 * content hashes, and rows already holding /api/files URLs are left alone.
 */

import { db, pool, useDefaultSchoolForScript } from '../server/pg.ts';
import { externalizeImages, isDataImage, storageEnabled } from '../server/storage.ts';

useDefaultSchoolForScript();

const apply = process.argv.includes('--apply');

function countImages(value: unknown): number {
  if (isDataImage(value)) return 1;
  if (Array.isArray(value)) return value.reduce((n: number, v) => n + countImages(v), 0);
  if (value && typeof value === 'object') return Object.values(value).reduce((n: number, v) => n + countImages(v), 0);
  return 0;
}

async function main() {
  if (!storageEnabled) throw new Error('AWS_* storage variables missing (run neon env pull).');
  let total = 0;
  let bytes = 0;

  for (const table of ['students', 'user_accounts'] as const) {
    const rows = await db
      .prepare(`SELECT id, photoUrl FROM ${table} WHERE photoUrl LIKE 'data:image/%'`)
      .all<{ id: string; photoUrl: string }>();
    total += rows.length;
    bytes += rows.reduce((n, r) => n + r.photoUrl.length, 0);
    console.log(`${table}: ${rows.length} inline photos`);
    if (apply) {
      for (const r of rows) {
        const url = await externalizeImages(r.photoUrl);
        await db.prepare(`UPDATE ${table} SET photoUrl = ? WHERE id = ?`).run(url, r.id);
      }
    }
  }

  const kv = await db.prepare(`SELECT key, value FROM kv_store WHERE value LIKE '%data:image/%'`).all<{
    key: string;
    value: string;
  }>();
  for (const row of kv) {
    const parsed = JSON.parse(row.value);
    const n = countImages(parsed);
    total += n;
    bytes += row.value.length;
    console.log(`kv_store.${row.key}: ${n} inline images`);
    if (apply && n) {
      await db
        .prepare('UPDATE kv_store SET value = ? WHERE key = ?')
        .run(JSON.stringify(await externalizeImages(parsed)), row.key);
    }
  }

  console.log(
    `\n${total} inline images (~${(bytes / 1024 / 1024).toFixed(2)} MB of rows). ` +
      (apply ? 'Moved to Object Storage.' : 'Dry run: re-run with --apply to move them.')
  );
}

main()
  .catch((err) => {
    console.error('Failed:', err);
    process.exitCode = 1;
  })
  .finally(() => pool.end());
