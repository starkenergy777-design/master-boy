import { createHmac, randomBytes } from 'node:crypto';
import {smsBucket,SMS_MIN_BALANCE} from './sms-budget.js';
import type { Request, RequestHandler } from 'express';
import { Router } from 'express';
import { decryptPaymentCredentials, encryptPaymentCredentials } from './payment-credentials.js';

export type SmsSettings = { enabled: boolean; restaurantEnabled?: boolean; ciphertext?: string; revision?: string; craftsmanRevision?: string|null; restaurantRevision?: string|null; recoveryEnabled?: boolean; recoveryRevision?: string|null };
export type EventSmsPurpose = 'event-hall' | 'event-organizer' | 'event-both';
const isEventPurpose = (x:unknown):x is EventSmsPurpose => x==='event-hall'||x==='event-organizer'||x==='event-both';
export type EventSmsPolicy = {enabled:boolean; revision:string};
type Purpose = 'craftsman' | 'restaurant' | 'recovery' | EventSmsPurpose;
type Recovery = { id:string; password?:string };
type Challenge = { phone: string; purpose: Purpose; hash: string; revision?: string|null; credential?:string; expires: number; attempts: number; busy: boolean; verified: boolean; recovery?:Recovery };
const ttl = 5 * 60_000;
const idPattern = /^[a-z0-9_-]{43}$/i;
const freshId = () => randomBytes(32).toString('base64url');
export class RegistrationSmsError extends Error {
  constructor(readonly status: number, readonly code: string, readonly retryAfterSeconds?:number) { super(code); }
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
  eventPolicy?: (purpose:EventSmsPurpose)=>Promise<EventSmsPolicy>;
  reserve?: (phoneHash:string,ipHash:string)=>Promise<number>;
  recoveryAccount?: (phone:string)=>Recovery|undefined;
  recoverPassword?: (phone:string,account:Recovery,newPassword:string)=>Promise<boolean>;
  request?: typeof fetch;
  clock?: () => number;
}) {
  const pending = new Map<string, Challenge>();
  const now = deps.clock ?? Date.now;
  const fetcher: typeof fetch = (input, init) => (deps.request ?? globalThis.fetch)(input, init);
  // Legacy shared settings retain their current behavior until the first
  // scoped edit. A change to only one switch must not invalidate the other
  // category's queued dispatch, challenge, or verified proof.
  const enabledFor = (s:SmsSettings,purpose:Purpose) => purpose==='restaurant' ? (s.restaurantEnabled ?? s.enabled)
    : purpose==='recovery' ? (s.recoveryEnabled ?? s.enabled) : s.enabled;
  const revisionFor = (s:SmsSettings,purpose:Purpose) => {
    const scoped=purpose==='restaurant'?s.restaurantRevision:purpose==='recovery'?
      (s.recoveryRevision===undefined?s.craftsmanRevision:s.recoveryRevision):s.craftsmanRevision;
    return scoped===undefined?s.revision:scoped;
  };
  async function policy(s:SmsSettings,purpose:Purpose) {
    if(!isEventPurpose(purpose)) return {enabled:enabledFor(s,purpose),revision:revisionFor(s,purpose),credential:undefined};
    const event=await deps.eventPolicy?.(purpose);
    if(!event)return unavailable();
    // Ciphertext is only compared in memory; no credential is included in the public response.
    return {...event,credential:s.ciphertext};
  }
  type Policy = Awaited<ReturnType<typeof policy>>;
  const matches=(current:Policy,previous:{revision?:string|null;credential?:string})=>
    current.enabled&&current.revision===previous.revision&&current.credential===previous.credential;
  const status = (s: SmsSettings,purpose:Purpose='craftsman') => ({ enabled: enabledFor(s,purpose), keyConfigured: Boolean(s.ciphertext) });
  async function load() { try { return await deps.load(); } catch { return unavailable(); } }
  function key(s: SmsSettings) {
    try {
      const value = s.ciphertext && decryptPaymentCredentials(s.ciphertext, encryptionKey()).gosms?.apiKey;
      if (value) return value;
    } catch { /* Never include secrets or provider bodies in errors. */ }
    return unavailable();
  }
  async function assertProviderReady(settings?:SmsSettings) {
    const current=settings??await load();
    if(!current.ciphertext)return fail(422,'REGISTRATION_SMS_KEY_REQUIRED');
    key(current);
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
  async function update(input: unknown, purpose:'craftsman'|'restaurant'|'recovery'='craftsman') {
    if (!input || typeof input !== 'object' || Array.isArray(input)) return fail(400, 'REGISTRATION_SMS_INVALID_SETTINGS');
    const { enabled:requested, apiKey } = input as Record<string, unknown>;
    if ((typeof requested!=='boolean'&&!(requested===undefined&&typeof apiKey==='string')) || (purpose!=='craftsman'&&apiKey!==undefined) || (apiKey !== undefined && (typeof apiKey !== 'string' || !/^[A-Za-z0-9_-]{20,256}$/.test(apiKey)))) {
      return fail(400, 'REGISTRATION_SMS_INVALID_SETTINGS');
    }
    const old = await load();
    const enabled=typeof requested==='boolean'?requested:old.enabled;
    let ciphertext = old.ciphertext;
    if (typeof apiKey === 'string') {
      const enc = encryptionKey();
      const checked = await post('sms-balance', apiKey, {});
      if (!checked.ok || checked.body?.success !== true) return fail(422, 'REGISTRATION_SMS_INVALID_KEY');
      ciphertext = encryptPaymentCredentials({ gosms: { apiKey } }, enc);
    }
    if (enabled && !ciphertext) return fail(422, 'REGISTRATION_SMS_KEY_REQUIRED');
    const changeKey=typeof apiKey==='string';
    const next:SmsSettings = {
      enabled:purpose==='craftsman'?enabled:old.enabled,
      restaurantEnabled:purpose==='restaurant'?enabled:enabledFor(old,'restaurant'),
      recoveryEnabled:purpose==='recovery'?enabled:enabledFor(old,'recovery'),
      ciphertext,revision:freshId(),
      craftsmanRevision:changeKey||(purpose==='craftsman'&&enabled!==old.enabled)?freshId():revisionFor(old,'craftsman')??null,
      restaurantRevision:changeKey||(purpose==='restaurant'&&enabled!==enabledFor(old,'restaurant'))?freshId():revisionFor(old,'restaurant')??null,
      recoveryRevision:changeKey||(purpose==='recovery'&&enabled!==enabledFor(old,'recovery'))?freshId():revisionFor(old,'recovery')??null,
    };
    if (enabled) key(next);
    let saved: SmsSettings | null;
    try { saved = await deps.save(next, old.revision); } catch { return unavailable(); }
    if (!saved) return fail(409, 'REGISTRATION_SMS_SETTINGS_CHANGED');
    return status(saved,purpose);
  }
  let dispatchChain: Promise<unknown> = Promise.resolve();
  let queued = 0;
  async function dispatch(phone:string,ip:string,expected:Policy,purpose:Purpose, guard?:()=>boolean) {
    if (queued >= 12) return fail(429,'REGISTRATION_SMS_RATE_LIMIT');
    queued++;
    const task=dispatchChain.then(async()=>{
      const current=await load();
      if(!matches(await policy(current,purpose),expected))return fail(409,'REGISTRATION_SMS_DISABLED');
      const credential=key(current);
      if (deps.reserve) {
        const namespace=encryptionKey();
        const seconds=await deps.reserve(smsBucket(namespace,'phone',phone),smsBucket(namespace,'ip',ip));
        if (seconds>0) throw new RegistrationSmsError(429,'REGISTRATION_SMS_RATE_LIMIT',seconds);
        // Serialize the balance check and send. A failed/uncertain send still consumes its local allowance.
        const balance=await post('sms-balance',credential,{});
        if (!balance.ok||balance.body?.success!==true||!Number.isFinite(balance.body?.balance))return unavailable();
        if (balance.body.balance<=SMS_MIN_BALANCE) return fail(503,'REGISTRATION_SMS_LOW_BALANCE');
      }
      const latest=await load();
      if(!matches(await policy(latest,purpose),expected)||(guard&&!guard()))return fail(409,'REGISTRATION_SMS_DISABLED');
      const result=await post('otp/send',credential,{phone});
      if (!result.ok || result.body?.success !== true || typeof result.body.hash !== 'string' ||
          !result.body.hash || result.body.hash.length > 512 || georgianSmsPhone(result.body.to) !== phone) return unavailable();
      return result.body.hash as string;
    });
    dispatchChain=task.catch(()=>{});
    try{return await task;}finally{queued--;}
  }
  function prune() {
    for (const [id, entry] of pending) if (entry.expires <= now()) pending.delete(id);
    if (pending.size >= 1024) return fail(429,'REGISTRATION_SMS_RATE_LIMIT');
  }
  async function send(input: any, ip: string) {
    const phone = georgianSmsPhone(input?.phone);
    const purpose = input?.purpose;
    if (!phone || (purpose !== 'craftsman' && purpose !== 'restaurant' && !isEventPurpose(purpose))) return fail(400, 'REGISTRATION_SMS_INVALID_PHONE');
    if (!deps.limit('reg-sms-ip:' + ip,8,15*60_000))return fail(429,'REGISTRATION_SMS_RATE_LIMIT');
    const settings = await load();
    const expected=await policy(settings,purpose);
    if (!expected.enabled) return fail(409, 'REGISTRATION_SMS_DISABLED');
    if (!deps.maySend('+' + phone, purpose)) return fail(422, 'REGISTRATION_SMS_CANNOT_SEND');
    prune();
    const hash=await dispatch(phone,ip,expected,purpose);
    const challengeId = freshId();
    pending.set(challengeId, { phone, purpose, hash, revision:expected.revision, credential:expected.credential,
      expires: now() + ttl, attempts: 0, busy: false, verified: false });
    return { challengeId };
  }
  async function startRecovery(input:any,ip:string) {
    const phone=georgianSmsPhone(input?.phone);
    if (!phone) return fail(400,'REGISTRATION_SMS_INVALID_PHONE');
    if (!deps.limit('reg-sms-recovery-ip:'+ip,8,15*60_000)) return fail(429,'REGISTRATION_SMS_RATE_LIMIT');
    const settings=await load();
    const expected=await policy(settings,'recovery');
    if (!expected.enabled||!settings.ciphertext) return fail(409,'REGISTRATION_SMS_DISABLED');
    prune();
    const challengeId=freshId();
    const recovery=deps.recoveryAccount?.('+'+phone);
    // Every valid number receives the same response. Eligible accounts are dispatched after the response,
    // so provider timing, quota, or delivery failures don't disclose account existence or role.
    const challenge:Challenge={phone,purpose:'recovery',hash:'',revision:expected.revision,expires:now()+ttl,
      attempts:0,busy:false,verified:false,recovery};
    pending.set(challengeId,challenge);
    if(recovery)setImmediate(()=>{
      void dispatch(phone,ip,expected,'recovery',()=>{
        const account=deps.recoveryAccount?.('+'+phone);
        return pending.get(challengeId)===challenge&&challenge.expires>now()&&account?.id===recovery.id&&account.password===recovery.password;
      }).then(hash=>{
        if (pending.get(challengeId)===challenge&&!challenge.verified) {
          challenge.hash=hash;
          challenge.expires=now()+ttl;
        }
      }).catch(()=>{});
    });
    return {challengeId};
  }
  function recoveryStatus() {
    return load().then(s=>({enabled:enabledFor(s,'recovery')&&Boolean(s.ciphertext)}));
  }
  async function verify(input: any, ip: string, recovery=false) {
    if (!deps.limit('reg-sms-verify:' + ip, 35, 15 * 60_000)) return fail(429, 'REGISTRATION_SMS_RATE_LIMIT');
    const rawId = input?.challengeId, code = input?.code;
    const entry = typeof rawId === 'string' && idPattern.test(rawId) ? pending.get(rawId) : undefined;
    if (!entry || entry.expires <= now() || entry.verified || (entry.purpose==='recovery')!==recovery) return fail(422, 'REGISTRATION_SMS_EXPIRED');
    if (typeof code !== 'string' || !/^\d{6}$/.test(code)) return fail(422, 'REGISTRATION_SMS_INVALID_CODE');
    if (entry.busy) return fail(429, 'REGISTRATION_SMS_RATE_LIMIT');
    entry.busy = true;
    try {
      const settings = await load();
      if (!matches(await policy(settings,entry.purpose),entry)) return fail(422, 'REGISTRATION_SMS_EXPIRED');
      entry.attempts++;
      if (!entry.hash) {
        if (entry.attempts>=5) { pending.delete(rawId); return fail(422,'REGISTRATION_SMS_EXPIRED'); }
        return fail(422,'REGISTRATION_SMS_INVALID_CODE');
      }
      const result = await post('otp/verify', key(settings), { phone: entry.phone, hash: entry.hash, code });
      if (!result.ok || result.body?.success !== true || result.body?.verify !== true) {
        if (entry.attempts >= 5) { pending.delete(rawId); return fail(422, 'REGISTRATION_SMS_EXPIRED'); }
        return fail(422, 'REGISTRATION_SMS_INVALID_CODE');
      }
      if (!matches(await policy(await load(),entry.purpose),entry) || entry.expires <= now() || pending.get(rawId) !== entry) return fail(422, 'REGISTRATION_SMS_EXPIRED');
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
    const current=await policy(settings,purpose);
    if (!current.enabled && purpose!=='recovery') return;
    const entry = typeof proof === 'string' && idPattern.test(proof) ? pending.get(proof) : undefined;
    if (!entry || !entry.verified || entry.phone !== georgianSmsPhone(phone) || entry.purpose !== purpose ||
        !matches(current,entry) || entry.expires <= now()) return fail(428, 'REGISTRATION_SMS_REQUIRED');
    // Check and remove without awaiting so a second registration cannot replay a proof.
    pending.delete(proof as string);
    return entry;
  }
  async function finishRecovery(input:any,ip:string) {
    const phone=georgianSmsPhone(input?.phone), newPassword=input?.password;
    if (!deps.limit('reg-sms-recovery-finish:'+ip,20,15*60_000)) return fail(429,'REGISTRATION_SMS_RATE_LIMIT');
    if (!phone || typeof newPassword!=='string' || newPassword.length<12 || newPassword.length>128){
      return fail(422,'SMS_RECOVERY_INVALID_PASSWORD');
    }
    const verified=await requireProof('+'+phone,'recovery',input?.proof);
    if (!verified?.recovery || !await deps.recoverPassword?.('+'+phone,verified.recovery,newPassword)) {
      return fail(422,'REGISTRATION_SMS_EXPIRED');
    }
    return {success:true};
  }
  return { getStatus: async (purpose:Purpose='craftsman') => {const settings=await load();return {...status(settings,purpose),enabled:(await policy(settings,purpose)).enabled};}, send, verify, requireProof, update, assertProviderReady, startRecovery, finishRecovery, recoveryStatus };
}

export function registrationSmsRouter(service: ReturnType<typeof createRegistrationSms>, admin: RequestHandler,
  clientIp: (req: Request) => string, canEdit: RequestHandler, limit: (key:string,n:number,ms:number)=>boolean) {
  const router = Router();
  const wrap = (action: (req: Request) => Promise<unknown>): RequestHandler => async (req, res) => {
    res.locals.runtimeSnapshotHandled = true;
    res.set('Cache-Control', 'no-store');
    try { res.json(await action(req)); }
    catch (error) {
      if (error instanceof RegistrationSmsError) { if(error.retryAfterSeconds)res.set('Retry-After',String(error.retryAfterSeconds));
        res.status(error.status).json({ code: error.code, ...(error.retryAfterSeconds?{retryAfterSeconds:error.retryAfterSeconds}:{}) }); return; }
      res.status(503).json({ code: 'REGISTRATION_SMS_UNAVAILABLE' });
    }
  };
  router.get('/auth/registration-sms', wrap(async req => {
    const purpose=req.query.purpose;
    if(purpose!==undefined&&purpose!=='craftsman'&&purpose!=='restaurant'&&!isEventPurpose(purpose))return fail(400,'REGISTRATION_SMS_INVALID_SETTINGS');
    return {enabled:(await service.getStatus(purpose==='restaurant'||isEventPurpose(purpose)?purpose:'craftsman')).enabled};
  }));
  router.post('/auth/registration-sms/send', wrap(req => service.send(req.body, clientIp(req))));
  router.post('/auth/registration-sms/verify', wrap(req => service.verify(req.body, clientIp(req))));
  router.get('/auth/password/recovery',wrap(()=>service.recoveryStatus()));
  router.post('/auth/password/recovery/send',wrap(req=>service.startRecovery(req.body,clientIp(req))));
  router.post('/auth/password/recovery/verify',wrap(async req=>{
    // Don't let a quick local rejection stand out from an ordinary provider rejection.
    const minimum=new Promise(resolve=>setTimeout(resolve,1_500));
    try {return await service.verify(req.body,clientIp(req),true);}
    finally {await minimum;}
  }));
  router.post('/auth/password/recovery/finish',wrap(req=>service.finishRecovery(req.body,clientIp(req))));
  router.get('/admin/registration-sms', admin, wrap(() => service.getStatus()));
  router.put('/admin/registration-sms', admin, canEdit, wrap(req => {
    if (!limit('reg-sms-settings:' + clientIp(req), 10, 15 * 60_000)) return fail(429, 'REGISTRATION_SMS_RATE_LIMIT');
    return service.update(req.body);
  }));
  router.get('/admin/restaurants/registration-sms',admin,wrap(()=>service.getStatus('restaurant')));
  router.put('/admin/restaurants/registration-sms',admin,canEdit,wrap(req=>{
    if (!limit('reg-sms-settings:' + clientIp(req), 10, 15 * 60_000)) return fail(429, 'REGISTRATION_SMS_RATE_LIMIT');
    return service.update(req.body,'restaurant');
  }));
  router.get('/admin/registration-sms/recovery',admin,wrap(()=>service.getStatus('recovery')));
  router.put('/admin/registration-sms/recovery',admin,canEdit,wrap(req=>{
    if (!limit('reg-sms-settings:' + clientIp(req), 10, 15 * 60_000)) return fail(429, 'REGISTRATION_SMS_RATE_LIMIT');
    return service.update(req.body,'recovery');
  }));
  return router;
}
