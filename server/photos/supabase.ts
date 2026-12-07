import { MAX_PHOTO_BYTES, PhotoError } from './webp.js';

export const PHOTO_BUCKET = 'masterboy-managed-photos';
export const PHOTO_READ_TTL_SECONDS = 60;

export interface PhotoStorage {
  signUpload(key: string): Promise<string>;
  read(key: string): Promise<Buffer>;
  signRead(key: string): Promise<string>;
  remove(key: string): Promise<void>;
}

const unavailable = () => new PhotoError(503, 'PHOTO_STORAGE_UNAVAILABLE');

export function createSupabasePhotoStorage(origin: string, serviceKey: string, request = fetch): PhotoStorage {
  const base = new URL(origin);
  if (base.protocol !== 'https:' || base.pathname !== '/' || base.username || base.password ||
      base.search || base.hash || !serviceKey || /[\r\n]/.test(serviceKey)) throw unavailable();
  const api = base.origin + '/storage/v1';
  function path(key: string) {
    if (!/^managed\/[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}\.webp$/.test(key)) throw unavailable();
    return PHOTO_BUCKET + '/' + key;
  }
  async function call(url: string, init?: RequestInit) {
    try {
      return await request(api + url, {
        ...init, redirect: 'error', signal: AbortSignal.timeout(7000),
        headers: { apikey: serviceKey,
          ...(serviceKey.startsWith('sb_secret_') ? {} : { Authorization: 'Bearer ' + serviceKey }),
          ...(init?.headers || {}) },
      });
    } catch { throw unavailable(); }
  }
  async function signed(response: Response, expected: string, field: 'url' | 'signedURL') {
    if (!response.ok) throw unavailable();
    try {
      const value = (await response.json())[field];
      if (typeof value !== 'string') throw unavailable();
      const parsed = new URL(value, api + '/');
      // Storage JS receives paths relative to /storage/v1 (starting /object).
      if (parsed.origin !== base.origin || parsed.username || parsed.password || parsed.hash ||
          ![expected, '/storage/v1' + expected].includes(parsed.pathname)) throw unavailable();
      const token = parsed.searchParams.get('token');
      if (!token || !/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(token) ||
          [...parsed.searchParams].length !== 1) throw unavailable();
      return api + expected + '?token=' + encodeURIComponent(token);
    } catch { throw unavailable(); }
  }
  let bucketCheckedUntil = 0;
  async function checkBucket() {
    if (Date.now() < bucketCheckedUntil) return;
    const response = await call('/bucket/' + PHOTO_BUCKET);
    if (!response.ok) throw unavailable();
    const value = await response.json().catch(() => null);
    if (value?.id !== PHOTO_BUCKET || value?.public !== false || Number(value?.file_size_limit) !== MAX_PHOTO_BYTES ||
        !Array.isArray(value?.allowed_mime_types) || value.allowed_mime_types.length !== 1 ||
        value.allowed_mime_types[0] !== 'image/webp' ||
        // Older Storage versions omit this optional field. On newer ones,
        // versioned deletes can leave billed bytes or create delete markers.
        (value.versioning_status !== undefined && value.versioning_status !== 'DISABLED')) throw unavailable();
    bucketCheckedUntil = Date.now() + 60_000;
  }
  return {
    async signUpload(key) {
      await checkBucket();
      const expected = '/object/upload/sign/' + path(key);
      return signed(await call(expected, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' }), expected, 'url');
    },
    async signRead(key) {
      const expected = '/object/sign/' + path(key);
      return signed(await call(expected, { method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ expiresIn: PHOTO_READ_TTL_SECONDS }) }), expected, 'signedURL');
    },
    async read(key) {
      const response = await call('/object/authenticated/' + path(key));
      if (response.status === 404) throw new PhotoError(409, 'PHOTO_NOT_UPLOADED');
      if (!response.ok || !response.body) throw unavailable();
      if (response.headers.get('content-type')?.split(';')[0].trim().toLowerCase() !== 'image/webp') {
        await response.body.cancel().catch(() => {});
        throw new PhotoError(422, 'PHOTO_INVALID_WEBP');
      }
      const reader = response.body.getReader();
      const chunks: Uint8Array[] = [];
      let length = 0;
      try {
        if (Number(response.headers.get('content-length')) > MAX_PHOTO_BYTES) throw new PhotoError(413, 'PHOTO_TOO_LARGE');
        for (;;) {
          const { done, value } = await reader.read();
          if (done) break;
          length += value.byteLength;
          if (length > MAX_PHOTO_BYTES) throw new PhotoError(413, 'PHOTO_TOO_LARGE');
          chunks.push(value);
        }
        return Buffer.concat(chunks, length);
      } catch (error) { throw error instanceof PhotoError ? error : unavailable(); }
      finally { await reader.cancel().catch(() => {}); }
    },
    async remove(key) {
      path(key);
      const response = await call('/object/' + PHOTO_BUCKET, { method: 'DELETE', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ prefixes: [key] }) });
      if (!response.ok && response.status !== 404) throw unavailable();
    },
  };
}

export function photoStorageFromEnv(env = process.env, requireWriteFlag = true) {
  // Dedicated server-only configuration; no PUBLIC_ or VITE_ credentials.
  if ((requireWriteFlag && env.MANAGED_PHOTOS_ENABLED !== 'true') || !env.PHOTO_STORAGE_SUPABASE_URL || !env.PHOTO_STORAGE_SERVICE_KEY) return null;
  return createSupabasePhotoStorage(env.PHOTO_STORAGE_SUPABASE_URL, env.PHOTO_STORAGE_SERVICE_KEY);
}
