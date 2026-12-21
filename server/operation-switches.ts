import {randomUUID} from 'node:crypto';
import type {RequestHandler} from 'express';
import type {Pool} from 'pg';

export type Operation = 'registration' | 'purchase';
export type SwitchEntry = {paused: boolean; revision: string | null};
export type OperationSwitches = Record<Operation, SwitchEntry>;

const storageKey = (kind: Operation) => kind === 'registration' ? 'globalRegistrationGate' : 'globalPurchaseGate';
const fresh = (): OperationSwitches => ({registration:{paused:false,revision:null},purchase:{paused:false,revision:null}});
export const isOperation = (value: unknown): value is Operation => value === 'registration' || value === 'purchase';
const registrationPaths = new Set([
  '/auth/register', '/auth/craftsman/register', '/auth/craftsman/guided/prepare', '/craftsmen/register',
  '/auth/registration-sms/send', '/auth/registration-sms/verify',
  '/auth/restaurant/register', '/auth/event-owner/register', '/events/me/listings',
  '/admin/admins', '/admin/advertisements',
]);
const purchasePaths = new Set([
  '/top15/reserve', '/top15/pay', '/top15/purchase',
  '/craftsmen/me/professions/pay', '/craftsmen/me/listing/pay', '/craftsmen/me/listing/renew',
  '/restaurants/me/top15', '/partner/pay',
]);

// Express routes are case-insensitive with optional trailing slash by default.
// Only operations that initiate new activity belong here; callbacks, returns,
// receipt lookups, refunds, profile edits, and password recovery are excluded.
export function classifyNewOperation(method: string, path: string, body?: {product?: unknown;expectedAmountMinor?: unknown;id?: unknown}): Operation[] {
  if (method !== 'POST') return [];
  const key = path.toLowerCase().replace(/\/$/, '');
  if (registrationPaths.has(key) || key === '/events/admin/listings' && !body?.id) return ['registration'];
  if (purchasePaths.has(key) || /^\/card-colors\/[^/]+\/[^/]+\/purchase$/.test(key)) return ['purchase'];
  if (/^\/events\/owner\/commerce\/[^/]+\/orders$/.test(key)) {
    if (body?.product !== 'registration') return ['purchase'];
    // Commerce verifies expectedAmountMinor against the authoritative amount before making an order.
    return body.expectedAmountMinor === 0 ? ['registration'] : ['registration','purchase'];
  }
  return [];
}

const publicEntry = (value: unknown): SwitchEntry => {
  if (value === null || value === undefined) return {paused:false,revision:null};
  if (typeof value === 'object' && 'paused' in value && 'revision' in value &&
      typeof value.paused === 'boolean' && typeof value.revision === 'string' && value.revision.length > 0) {
    return {paused:value.paused,revision:value.revision};
  }
  throw Error('Invalid stored operation switch.');
};

export function createOperationSwitchStore(getPool: () => Pick<Pool,'query'> | null) {
  const memory=fresh();
  return {
    async read(): Promise<OperationSwitches> {
      const pool=getPool();
      if (!pool) return {registration:{...memory.registration},purchase:{...memory.purchase}};
      const {rows:[row]}=await pool.query(`SELECT secret_value->'globalRegistrationGate' AS registration,
        secret_value->'globalPurchaseGate' AS purchase FROM public.server_secrets WHERE secret_name='provider_config'`);
      return {registration:publicEntry(row?.registration),purchase:publicEntry(row?.purchase)};
    },
    async write(kind: Operation, paused: boolean, expected: string | null, actor: string): Promise<SwitchEntry | null> {
      const pool=getPool();
      const revision=randomUUID();
      if (!pool) {
        if (memory[kind].revision !== expected) return null;
        memory[kind]={paused,revision};
        return {...memory[kind]};
      }
      const key=storageKey(kind);
      const value=JSON.stringify({paused,revision,changedAt:new Date().toISOString(),changedBy:actor});
      const {rows:[row]}=await pool.query(`INSERT INTO public.server_secrets AS current_config(secret_name,secret_value,updated_at)
        SELECT 'provider_config',jsonb_build_object($1::text,$2::jsonb),NOW()
        WHERE $3::text IS NULL OR EXISTS(SELECT 1 FROM public.server_secrets WHERE secret_name='provider_config')
        ON CONFLICT(secret_name) DO UPDATE SET secret_value=jsonb_set(COALESCE(current_config.secret_value,'{}'::jsonb),
          ARRAY[$1::text],$2::jsonb,true),updated_at=NOW()
        WHERE current_config.secret_value->($1::text)->>'revision' IS NOT DISTINCT FROM $3::text
        RETURNING secret_value->($1::text) AS value`,[key,value,expected]);
      return row ? publicEntry(row.value) : null;
    },
  };
}

export function operationGate(read: () => Promise<OperationSwitches>): RequestHandler {
  return async (req,res,next) => {
    const operations=classifyNewOperation(req.method,req.path,req.body);
    if (!operations.length) return next();
    let value:OperationSwitches;
    try { value=await read(); } catch {
      res.set('Cache-Control','no-store').status(503).json({code:'OPERATION_STATUS_UNAVAILABLE'});return;
    }
    const paused=operations.find(kind=>value[kind].paused);
    if (paused) {
      res.set('Cache-Control','no-store').status(503).json({code:operationPausedCode(paused)});return;
    }
    // Share the admitted snapshot; paid registration uses the verified price to decide whether to check this flag.
    res.locals.operationSwitches=value;
    next();
  };
}
export const operationPausedCode = (operation:Operation) => operation==='registration' ? 'GLOBAL_REGISTRATION_PAUSED' : 'GLOBAL_PURCHASE_PAUSED';
