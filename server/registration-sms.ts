import { createHmac, randomBytes } from 'node:crypto';
import type { Request, RequestHandler } from 'express';
import { Router } from 'express';
import { decryptPaymentCredentials, encryptPaymentCredentials } from './payment-credentials.js';

export type SmsSettings = { enabled: boolean; ciphertext?: string; revision?: string };
type Purpose = 'craftsman' | 'restaurant';
type Challenge = { phone: string; purpose: Purpose; hash: string; revision?: string; expires: number; attempts: number; busy: boolean; verified: boolean };
const ttl = 5 * 60_000;
const idPattern = /^[a-z0-9_-]{43}$/i;
const freshId = () => randomBytes(32).toString('base64url');
export class RegistrationSmsError extends Error {
  constructor(readonly status: number, readonly code: string) { super(code); }
}
const fail = (status: number, code: string): never => { throw new RegistrationSmsError(status, code); };
const unavailable = () => fail(503, 'REGISTRATION_SMS_UNAVAILABLE');

function encryptionKey() {
  const configured = process.env.REGISTRATION_SMS_ENCRYPTION_KEY || process.env.PAYMENT_CREDENTIAL_ENCRYPTION_KEY;
  if (!configured || !/^[A-Za-z0-9+/]{43}=$/.test(configured)) return unavailable();
  return createHmac('sha256', Buffer.from(configured, 'base64')).update('master-boy/registration-sms/v1').digest('base64');
}
export function georgianSmsPhone(input: unknown) {
  if (typeof input !== 'string' || input.length > 32 || !/^\+?[0-9 ()-]+$/.test(input.trim())) return '';
  const digits = input.replace(/\D/g, '');
  if (/^5\d{8}$/.test(digits)) return '995' + digits;
  return /^9955\d{8}$/.test(digits) ? digits : '';
}
export function createRegistrationSms(deps: {
  load: () => Promise<SmsSettings>;
  save: (settings: SmsSettings, expectedRevision?: string) => Promise<SmsSettings | null>;
  limit: (key: string, limit: number, ms: number) => boolean;
  maySend: (phone: string, purpose: Purpose) => boolean;
  request?: typeof fetch;
  clock?: () => number;
}) {
  const pending = new Map<string, Challenge>();
  const now = deps.clock ?? Date.now;
  const fetcher: typeof fetch = (input, init) => (deps.request ?? globalThis.fetch)(input, init);
  const status = (s: SmsSettings) => ({ enabled: s.enabled, keyConfigured: Boolean(s.ciphertext) });
  async function load() { try { return await deps.load(); } catch { return unavailable(); } }
  function key(s: SmsSettings) {
    try {
      const value = s.ciphertext && decryptPaymentCredentials(s.ciphertext, encryptionKey()).gosms?.apiKey;
      if (value) return value;
    } catch { /* Never include secrets or provider bodies in errors. */ }
    return unavailable();
  }
  async function post(path: 'otp/send' | 'otp/verify' | 'sms-balance', apiKey: string, data: Record<string, string>) {
    try {
      const res = await fetcher('https://api.gosms.ge/api/' + path, {
        method: 'POST', redirect: 'error', signal: AbortSignal.timeout(8_000),
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ api_key: apiKey, ...data }),
      });
      if (res.status === 429) return fail(429, 'REGISTRATION_SMS_RATE_LIMIT');
      if (res.status >= 500) return unavailable();
      const body = await res.json();
      return { ok: res.ok, body };
    } catch (error) {
      if (error instanceof RegistrationSmsError) throw error;
      return unavailable();
    }
  }
  async function update(input: unknown) {
    if (!input || typeof input !== 'object' || Array.isArray(input)) return fail(400, 'REGISTRATION_SMS_INVALID_SETTINGS');
    const { enabled, apiKey } = input as Record<string, unknown>;
    if (typeof enabled !== 'boolean' || (apiKey !== undefined && (typeof apiKey !== 'string' || !/^[A-Za-z0-9_-]{20,256}$/.test(apiKey)))) {
      return fail(400, 'REGISTRATION_SMS_INVALID_SETTINGS');
    }
    const old = await load();
    let ciphertext = old.ciphertext;
    if (typeof apiKey === 'string') {
      const enc = encryptionKey();
      const checked = await post('sms-balance', apiKey, {});
      if (!checked.ok || checked.body?.success !== true) return fail(422, 'REGISTRATION_SMS_INVALID_KEY');
      ciphertext = encryptPaymentCredentials({ gosms: { apiKey } }, enc);
    }
    if (enabled && !ciphertext) return fail(422, 'REGISTRATION_SMS_KEY_REQUIRED');
    const next = { enabled, ciphertext, revision: freshId() };
    if (enabled) key(next);
    let saved: SmsSettings | null;
    try { saved = await deps.save(next, old.revision); } catch { return unavailable(); }
    if (!saved) return fail(409, 'REGISTRATION_SMS_SETTINGS_CHANGED');
    return status(saved);
  }
  async function send(input: any, ip: string) {
    const phone = georgianSmsPhone(input?.phone);
    const purpose = input?.purpose;
    if (!phone || (purpose !== 'craftsman' && purpose !== 'restaurant')) return fail(400, 'REGISTRATION_SMS_INVALID_PHONE');
    if (!deps.limit('reg-sms-ip:' + ip, 8, 15 * 60_000) ||
        !deps.limit('reg-sms-resend:' + phone, 1, 45_000) ||
        !deps.limit('reg-sms-phone:' + phone, 3, 30 * 60_000)) return fail(429, 'REGISTRATION_SMS_RATE_LIMIT');
    const settings = await load();
    if (!settings.enabled) return fail(409, 'REGISTRATION_SMS_DISABLED');
    if (!deps.maySend('+' + phone, purpose)) return fail(422, 'REGISTRATION_SMS_CANNOT_SEND');
    if (!deps.limit('reg-sms-total-hour', 40, 60 * 60_000) ||
        !deps.limit('reg-sms-total-day', 120, 24 * 60 * 60_000)) return fail(429, 'REGISTRATION_SMS_RATE_LIMIT');
    for (const [id, entry] of pending) if (entry.expires <= now()) pending.delete(id);
    const result = await post('otp/send', key(settings), { phone });
    if (!result.ok || result.body?.success !== true || typeof result.body.hash !== 'string' ||
        !result.body.hash || result.body.hash.length > 512 || georgianSmsPhone(result.body.to) !== phone) return unavailable();
    const challengeId = freshId();
    pending.set(challengeId, { phone, purpose, hash: result.body.hash, revision: settings.revision,
      expires: now() + ttl, attempts: 0, busy: false, verified: false });
    return { challengeId };
  }
  async function verify(input: any, ip: string) {
    if (!deps.limit('reg-sms-verify:' + ip, 35, 15 * 60_000)) return fail(429, 'REGISTRATION_SMS_RATE_LIMIT');
    const rawId = input?.challengeId, code = input?.code;
    const entry = typeof rawId === 'string' && idPattern.test(rawId) ? pending.get(rawId) : undefined;
    if (!entry || entry.expires <= now() || entry.verified) return fail(422, 'REGISTRATION_SMS_EXPIRED');
    if (typeof code !== 'string' || !/^\d{6}$/.test(code)) return fail(422, 'REGISTRATION_SMS_INVALID_CODE');
    if (entry.busy) return fail(429, 'REGISTRATION_SMS_RATE_LIMIT');
    entry.busy = true;
    try {
      const settings = await load();
      if (!settings.enabled || settings.revision !== entry.revision) return fail(422, 'REGISTRATION_SMS_EXPIRED');
      entry.attempts++;
      const result = await post('otp/verify', key(settings), { phone: entry.phone, hash: entry.hash, code });
      if (!result.ok || result.body?.success !== true || result.body?.verify !== true) {
        if (entry.attempts >= 5) { pending.delete(rawId); return fail(422, 'REGISTRATION_SMS_EXPIRED'); }
        return fail(422, 'REGISTRATION_SMS_INVALID_CODE');
      }
      if (entry.expires <= now() || pending.get(rawId) !== entry) return fail(422, 'REGISTRATION_SMS_EXPIRED');
      const proof = freshId();
      pending.delete(rawId);
      pending.set(proof, { ...entry, hash: '', verified: true, expires: now() + ttl });
      return { proof };
    } finally {
      entry.busy = false;
      if (!entry.verified && entry.attempts >= 5) pending.delete(rawId);
    }
  }
  async function requireProof(phone: string, purpose: Purpose, proof: unknown) {
    const settings = await load();
    if (!settings.enabled) return;
    const entry = typeof proof === 'string' && idPattern.test(proof) ? pending.get(proof) : undefined;
    if (!entry || !entry.verified || entry.phone !== georgianSmsPhone(phone) || entry.purpose !== purpose ||
        entry.revision !== settings.revision || entry.expires <= now()) return fail(428, 'REGISTRATION_SMS_REQUIRED');
    // Check and remove without awaiting so a second registration cannot replay a proof.
    pending.delete(proof as string);
  }
  return { getStatus: async () => status(await load()), send, verify, requireProof, update };
}

export function registrationSmsRouter(service: ReturnType<typeof createRegistrationSms>, admin: RequestHandler,
  clientIp: (req: Request) => string, canEdit: RequestHandler, limit: (key:string,n:number,ms:number)=>boolean) {
  const router = Router();
  const wrap = (action: (req: Request) => Promise<unknown>): RequestHandler => async (req, res) => {
    res.locals.runtimeSnapshotHandled = true;
    res.set('Cache-Control', 'no-store');
    try { res.json(await action(req)); }
    catch (error) {
      if (error instanceof RegistrationSmsError) { res.status(error.status).json({ code: error.code }); return; }
      res.status(503).json({ code: 'REGISTRATION_SMS_UNAVAILABLE' });
    }
  };
  router.get('/auth/registration-sms', wrap(async () => ({ enabled: (await service.getStatus()).enabled })));
  router.post('/auth/registration-sms/send', wrap(req => service.send(req.body, clientIp(req))));
  router.post('/auth/registration-sms/verify', wrap(req => service.verify(req.body, clientIp(req))));
  router.get('/admin/registration-sms', admin, wrap(() => service.getStatus()));
  router.put('/admin/registration-sms', admin, canEdit, wrap(req => {
    if (!limit('reg-sms-settings:' + clientIp(req), 10, 15 * 60_000)) return fail(429, 'REGISTRATION_SMS_RATE_LIMIT');
    return service.update(req.body);
  }));
  return router;
}
