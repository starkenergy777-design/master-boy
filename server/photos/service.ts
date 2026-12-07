import { createHash, randomBytes, randomUUID } from 'node:crypto';
import type { Pool, PoolClient } from 'pg';
import { inspectWebP, PhotoError } from './webp.js';
import { photoStorageFromEnv, type PhotoStorage } from './supabase.js';

export { PhotoError };
export type PhotoScope = { kind: 'craftsman' | 'restaurant-dish' | 'registration'; ownerId: string; targetId: string };
type CurrentPhotoScope = Exclude<PhotoScope['kind'], 'registration'>;
type ScopeRow = { id: string; object_key: string; state: string; kind: CurrentPhotoScope | 'registration'; owner_id: string; target_id: string; expires_at: Date | string; eligible: boolean };
type ReplacePhoto = (photoUrl: string) => Promise<void>;
const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;
const idType = /^[A-Za-z0-9_:-]{1,128}$/;
const proofPattern = /^[A-Za-z0-9_-]{43}$/;
const table = 'masterboy_photos.uploads';

export const photoUrlFor = (id: string) => '/api/v1/photos/' + id;
export function managedPhotoId(url: string | null | undefined) {
  const prefix = '/api/v1/photos/';
  if (!url?.startsWith(prefix)) return null;
  const id = url.slice(prefix.length);
  return uuid.test(id) ? id : null;
}
export function registrationPhotoScope(proof: unknown): PhotoScope {
  if (typeof proof !== 'string' || !proofPattern.test(proof)) throw new PhotoError(404, 'PHOTO_UPLOAD_NOT_FOUND');
  return { kind: 'registration', ownerId: createHash('sha256').update(proof).digest('hex'), targetId: 'draft' };
}

function assertScope(scope: PhotoScope) {
  if (!scope || !['registration','craftsman','restaurant-dish'].includes(scope.kind) ||
      typeof scope.ownerId !== 'string' || typeof scope.targetId !== 'string' ||
      !idType.test(scope.ownerId) || !idType.test(scope.targetId)) throw new PhotoError(400, 'PHOTO_INVALID_SCOPE');
}

function scopeValues(scope: PhotoScope): [string,string,string] {
  assertScope(scope);
  return [scope.kind, scope.ownerId, scope.targetId];
}

function missing(): never { throw new PhotoError(404, 'PHOTO_UPLOAD_NOT_FOUND'); }

const verifiedBrand = Symbol('verifiedPhoto');
export type VerifiedPhoto = Readonly<{
  [verifiedBrand]: true; id: string; scope: Readonly<PhotoScope>; width: number; height: number; bytes: number;
}>;

async function tx<T>(pool: Pool, run: (db: PoolClient) => Promise<T>) {
  const client = await pool.connect();
  try { await client.query('BEGIN'); const result = await run(client); await client.query('COMMIT'); return result; }
  catch (error) { await client.query('ROLLBACK').catch(() => {}); throw error; }
  finally { client.release(); }
}

function ensureId(value: string) { if (!uuid.test(value)) missing(); }
function targetTransition(scope: PhotoScope, finalScope?: PhotoScope) {
  if (finalScope && (scope.kind !== 'registration' || finalScope.kind !== 'craftsman')) {
    throw new PhotoError(400, 'PHOTO_INVALID_SCOPE');
  }
  if (!finalScope && scope.kind === 'registration') throw new PhotoError(400, 'PHOTO_INVALID_SCOPE');
  const target = finalScope || scope;
  assertScope(target);
  return target;
}

async function loadUpload(client: Pool | PoolClient, id: string, scope: PhotoScope, lock = false) {
  ensureId(id);
  const { rows } = await client.query<ScopeRow>(`SELECT *,expires_at > clock_timestamp() AS eligible FROM ${table}
       WHERE id=$1 AND kind=$2 AND owner_id=$3 AND target_id=$4${lock ? ' FOR UPDATE' : ''}`,
  [id, ...scopeValues(scope)]);
  if (!rows[0]) return missing();
  return rows[0];
}

function ensurePending(row: ScopeRow, state: 'PENDING' | 'STAGED') {
  if (!row.eligible || row.state !== state) throw new PhotoError(409, 'PHOTO_UPLOAD_EXPIRED_OR_USED');
}

async function lockSlot(client: PoolClient, scope: PhotoScope) {
  // Serialize every write/retire to the same logical slot even when the first
  // photo does not exist yet; the DB unique index provides a second guard.
  await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))',
    [JSON.stringify(['masterboy-managed-photo-slot', ...scopeValues(scope)])]);
}

async function retireSlot(client: PoolClient, scope: PhotoScope, id?: string) {
  await client.query(`UPDATE ${table} SET state='RETIRED',
    purge_after=greatest(purge_after,clock_timestamp()+interval '24 hours')
    WHERE kind=$1 AND owner_id=$2 AND target_id=$3 AND state='ACTIVE'${id ? ' AND id=$4' : ''}`,
    [...scopeValues(scope), ...(id ? [id] : [])]);
}

async function publish(client: PoolClient, id: string, scope: PhotoScope, finalScope: PhotoScope,
  state: 'PENDING' | 'STAGED', replace: ReplacePhoto, metrics?: {width: number;height: number;bytes: number}) {
  await lockSlot(client, finalScope);
  const row = await loadUpload(client, id, scope, true);
  ensurePending(row, state);
  const photoUrl = photoUrlFor(id);
  // Do not retire the old photo until the current reference is durably replaced.
  // The caller must use this exact transaction client and recheck owner/target.
  await replace(photoUrl);
  await retireSlot(client, finalScope);
  await client.query(`UPDATE ${table} SET state='ACTIVE',kind=$2,owner_id=$3,target_id=$4,
    width=coalesce($5,width),height=coalesce($6,height),bytes=coalesce($7,bytes) WHERE id=$1`,
    [id, ...scopeValues(finalScope), metrics?.width, metrics?.height, metrics?.bytes]);
  return photoUrl;
}

export function createPhotoService(pool: Pool, storage: PhotoStorage | null = photoStorageFromEnv()) {
  function adapter() {
    if (!storage) throw new PhotoError(404, 'MANAGED_PHOTOS_DISABLED');
    return storage;
  }

  async function reserve(scope: PhotoScope) {
    const api = adapter();
    const id = randomUUID();
    const objectKey = 'managed/' + id + '.webp';
    const row = await tx(pool, async client => {
      await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))',
        [JSON.stringify(['masterboy-managed-photo-owner', scope.kind, scope.ownerId])]);
      const pending = await client.query(`SELECT count(*)::int AS n FROM ${table}
        WHERE kind=$1 AND owner_id=$2 AND state IN ('PENDING','STAGED') AND expires_at>clock_timestamp()`, scopeValues(scope).slice(0,2));
      if (pending.rows[0].n >= 5) throw new PhotoError(429, 'PHOTO_UPLOAD_LIMIT');
      const added = await client.query(`INSERT INTO ${table}(id,object_key,kind,owner_id,target_id,expires_at,purge_after)
        VALUES($1,$2,$3,$4,$5,clock_timestamp()+interval '20 minutes',clock_timestamp()+interval '3 hours')
        RETURNING expires_at`, [id, objectKey, ...scopeValues(scope)]);
      return added.rows[0];
    });
    // Persist the receipt before signing so timeout/failed responses also leave
    // a recoverable cleanup record. Allow >2 hours before deleting object keys.
    const uploadUrl = await api.signUpload(objectKey);
    return { uploadId: id, uploadUrl, expiresAt: new Date(row.expires_at).toISOString() };
  }

  return {
    enabled: !!storage,
    reserve,
    async reserveRegistration() {
      const draftProof = randomBytes(32).toString('base64url');
      return { ...await reserve(registrationPhotoScope(draftProof)), draftProof };
    },
    async verify(id: string, scope: PhotoScope): Promise<VerifiedPhoto> {
      const api = adapter();
      const row = await loadUpload(pool,id,scope);
      ensurePending(row,'PENDING');
      const metrics = inspectWebP(await api.read(row.object_key));
      return Object.freeze({ [verifiedBrand]: true as const, id, scope: Object.freeze({...scope}), ...metrics });
    },
    async commit(client: PoolClient, verified: VerifiedPhoto, replace: ReplacePhoto, finalScope?: PhotoScope) {
      adapter();
      if (!verified?.[verifiedBrand]) return missing();
      return publish(client,verified.id,verified.scope,targetTransition(verified.scope, finalScope),'PENDING',replace,verified);
    },
    async stage(client: PoolClient, verified: VerifiedPhoto) {
      adapter();
      if (!verified?.[verifiedBrand] || verified.scope.kind !== 'registration') return missing();
      const row = await loadUpload(client,verified.id,verified.scope,true);
      ensurePending(row,'PENDING');
      await client.query(`UPDATE ${table} SET state='STAGED',width=$2,height=$3,bytes=$4,
        expires_at=clock_timestamp()+interval '24 hours',purge_after=clock_timestamp()+interval '25 hours'
        WHERE id=$1`, [verified.id,verified.width,verified.height,verified.bytes]);
    },
    async publishStaged(client:PoolClient, id:string, draft:PhotoScope, finalScope:PhotoScope, replace:ReplacePhoto) {
      adapter();
      return publish(client,id,draft,targetTransition(draft,finalScope),'STAGED',replace);
    },
    async retire(client:PoolClient, scope:PhotoScope, photoUrl?:string | null) {
      const id = photoUrl === undefined ? undefined : managedPhotoId(photoUrl);
      // A non-managed URL is an external/legacy asset: never delete it.
      if (id === null) return;
      await lockSlot(client,scope);
      await retireSlot(client,scope,id);
    },
    async ownerReadUrl(id: string, scope: PhotoScope) {
      const api = adapter(), row = await loadUpload(pool,id,scope);
      if (row.state !== 'ACTIVE') return missing();
      return api.signRead(row.object_key);
    },
    async publicReadUrl(id: string, allowed: (scope:PhotoScope) => Promise<boolean> = async () => true) {
      const api = adapter();
      ensureId(id);
      const { rows } = await pool.query<ScopeRow>(`SELECT * FROM ${table} WHERE id=$1 AND state='ACTIVE'`,[id]);
      const row = rows[0];
      if (!row || row.kind === 'registration') return missing();
      const photoUrl = photoUrlFor(id);
      const scope = { kind: row.kind, ownerId:row.owner_id, targetId:row.target_id };
      if (!await allowed(scope)) return missing();
      // Check the same receipt is still the current reference and is actually
      // public. Returning a receipt alone must not expose a private draft.
      const check = row.kind === 'craftsman'
        ? await pool.query(`SELECT 1 FROM public.craftsman_photos p
             JOIN public.craftsmen c ON c.id=p.craftsman_id JOIN public.users u ON u.id=c.user_id
             JOIN public.craftsman_listings l ON l.craftsman_id=c.id
            WHERE p.url=$1 AND c.id=$2 AND c.user_id=$3 AND u.status='ACTIVE'
              AND c.status='ACTIVE' AND l.status='ACTIVE' AND l.expires_at>clock_timestamp() LIMIT 1`,
            [photoUrl,row.target_id,row.owner_id])
        : await pool.query(`SELECT 1 FROM public.restaurant_dishes d JOIN public.restaurants r ON r.id=d.restaurant_id
             JOIN public.cities c ON c.id=r.city_id JOIN public.users u ON u.id=r.owner_user_id
            WHERE d.photo_object_key=$1 AND d.id=$2 AND r.owner_user_id=$3 AND u.status='ACTIVE'
              AND c.is_active AND r.status='ACTIVE' AND d.is_available LIMIT 1`,
            [photoUrl,row.target_id,row.owner_id]);
      if (!check.rows.length) return missing();
      return api.signRead(row.object_key);
    },
    async cleanup(limit = 20) {
      const api = adapter();
      const batch = Math.max(1,Math.min(50,Number.isFinite(limit) ? Math.trunc(limit) : 20));
      let removed = 0, failures = 0;
      for (let i=0;i<batch;i++) {
        const outcome = await tx(pool, async client => {
          const {rows} = await client.query<Pick<ScopeRow,'id'|'object_key'>>(`SELECT id,object_key FROM ${table}
            WHERE state IN ('PENDING','STAGED','RETIRED') AND purge_after<=clock_timestamp()
            ORDER BY purge_after,id LIMIT 1 FOR UPDATE SKIP LOCKED`);
          if (!rows[0]) return 'empty';
          const { id, object_key } = rows[0];
          try { await api.remove(object_key); }
          catch {
            await client.query(`UPDATE ${table} SET purge_after=clock_timestamp()+interval '10 minutes' WHERE id=$1`,[id]);
            return 'retry';
          }
          await client.query(`DELETE FROM ${table} WHERE id=$1`,[id]);
          return 'removed';
        });
        if (outcome === 'empty') break;
        if (outcome === 'removed') removed++; else failures++;
      }
      return { removed, failures };
    },
  };
}
