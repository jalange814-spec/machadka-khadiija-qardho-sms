/**
 * Neon Object Storage for uploaded images (profile photos, logos).
 *
 * Before: photos were stored inside the database as base64 `data:image/...`
 * strings (up to 1.5 MB each), copied into every bootstrap response.
 * Now: the bytes go to the private `uploads` bucket (declared in neon.ts) and the
 * database keeps a short URL: `/api/files/photos/<sha256>.<ext>`.
 *
 * Keys are the SHA-256 of the image bytes, so saving the same picture twice
 * stores it once, and a key never changes content (safe to cache forever).
 * Credentials come from the AWS_* variables `neon deploy` / `neon env pull`
 * write (AWS_ACCESS_KEY_ID, AWS_SECRET_ACCESS_KEY, AWS_ENDPOINT_URL_S3, AWS_REGION).
 */

import './env.ts';
import crypto from 'node:crypto';
import { Files } from 'files-sdk';
import { neon } from 'files-sdk/neon';

export const UPLOADS_BUCKET = 'uploads';
export const FILES_ROUTE_PREFIX = '/api/files/';

const MIME_EXT: Record<string, string> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/jpg': 'jpg',
  'image/webp': 'webp',
  'image/gif': 'gif',
};
const EXT_MIME: Record<string, string> = { png: 'image/png', jpg: 'image/jpeg', webp: 'image/webp', gif: 'image/gif' };

const DATA_IMAGE_RE = /^data:(image\/(?:png|jpe?g|webp|gif));base64,([a-z0-9+/=\s]+)$/i;
/** Keys this module creates; anything else is refused by the file route. */
export const STORED_KEY_RE = /^photos\/[a-f0-9]{64}\.(png|jpg|webp|gif)$/;

export const storageEnabled = Boolean(process.env.AWS_ENDPOINT_URL_S3 && process.env.AWS_ACCESS_KEY_ID);

let files: Files | null = null;
function bucket(): Files {
  if (!storageEnabled) throw new Error('Neon Object Storage is not configured (AWS_* variables missing).');
  files ??= new Files({ adapter: neon({ bucket: UPLOADS_BUCKET }) });
  return files;
}

export function isDataImage(value: unknown): value is string {
  return typeof value === 'string' && DATA_IMAGE_RE.test(value);
}

/** Uploads a data:image URL (if not already stored) and returns its app URL. */
export async function storeDataImage(dataUrl: string): Promise<string> {
  const m = DATA_IMAGE_RE.exec(dataUrl);
  if (!m) throw new Error('Not a supported data:image URL');
  const mime = m[1].toLowerCase() === 'image/jpg' ? 'image/jpeg' : m[1].toLowerCase();
  const bytes = Buffer.from(m[2].replace(/\s+/g, ''), 'base64');
  const key = `photos/${crypto.createHash('sha256').update(bytes).digest('hex')}.${MIME_EXT[mime]}`;
  const store = bucket();
  if (!(await store.exists(key))) {
    await store.upload(key, bytes, {
      contentType: mime,
      cacheControl: 'public, max-age=31536000, immutable',
    });
  }
  return FILES_ROUTE_PREFIX + key;
}

/**
 * Returns `value` with every data:image string replaced by a stored-file URL.
 * Walks arrays and objects (for JSON collections such as teachers or settings).
 * Without storage configured, the value is returned unchanged (old behaviour).
 */
export async function externalizeImages<T>(value: T): Promise<T> {
  if (!storageEnabled) return value;
  if (isDataImage(value)) return (await storeDataImage(value)) as T;
  if (Array.isArray(value)) {
    const out = [];
    for (const item of value) out.push(await externalizeImages(item));
    return out as T;
  }
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value)) out[k] = await externalizeImages(v);
    return out as T;
  }
  return value;
}

/** Reads a stored image for the /api/files route. */
export async function readStoredImage(key: string): Promise<{ body: Buffer; contentType: string } | null> {
  if (!STORED_KEY_RE.test(key)) return null;
  const store = bucket();
  if (!(await store.exists(key))) return null;
  const file = await store.download(key);
  const ext = key.split('.').pop()!;
  return { body: Buffer.from(await file.arrayBuffer()), contentType: EXT_MIME[ext] };
}
