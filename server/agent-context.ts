import {db} from './db.js';
import type {User} from './types.js';
import {agentRole, redactAgentText} from './agent-rules.js';

const secretKey = /password|passwd|hash|secret|token|api.?key|credential|proof|signature|authorization|checkout|redirecturl/i;
export function agentSecrets(): string[] {
  const values: string[] = [...db.sessions.keys()];
  const visit = (value: any, key = '') => {
    if (typeof value === 'string') { if (secretKey.test(key) && value.length >= 8) values.push(value); return; }
    if (Array.isArray(value)) value.forEach(item => visit(item, key));
    else if (value && typeof value === 'object') Object.entries(value).forEach(([name,item]) => visit(item, name));
  };
  [Array.from(db.users.values()), db.providerConfig, db.bootstrap, db.configLock, db.backendConfig].forEach(value => visit(value));
  for (const key of ['geminiApiKey','openAiApiKey'] as const) if (typeof db[key] === 'string') values.push(db[key]!);
  return values;
}

export function safeAgentValue(value: any, secrets: readonly string[], depth=0): any {
  if (depth > 10) return null;
  if (typeof value === 'string') return redactAgentText(value, secrets);
  if (Array.isArray(value)) return value.map(item => safeAgentValue(item, secrets, depth+1));
  if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).filter(([key]) => !secretKey.test(key)).map(([key,item]) => [key,safeAgentValue(item,secrets,depth+1)]));
  return value;
}

// Defense in depth: also redact private identifiers outside the caller's view
// if a provider unexpectedly echoes them rather than using the scoped context.
export function filterAgentReply(text: string, user: User): string {
  const role=agentRole(user);
  let result=redactAgentText(text,agentSecrets());
  if(role==='SUPER_ADMIN')return result;
  const allowed=new Set<string>([user.phone.replace(/\D/g,'')]);
  const allowedBanks=new Set<string>();
  for(const c of db.craftsmen.values()) {
    if(role==='ADMIN'||role==='CRAFTSMAN'&&c.userId===user.id)allowed.add(c.phone.replace(/\D/g,''));
    if(role==='CRAFTSMAN'&&c.userId===user.id&&c.bankAccount)allowedBanks.add(c.bankAccount.replace(/\s|-/g,'').toUpperCase());
  }
  const privatePhones=new Set([...db.users.values()].map(x=>x.phone.replace(/\D/g,'')));
  for(const c of db.craftsmen.values())privatePhones.add(c.phone.replace(/\D/g,''));
  result=result.replace(/(?:\+?995[\s-]?)?5\d{2}(?:[\s-]?\d{2}){3}\b/g,value=>{
    const digits=value.replace(/\D/g,'');const normalized=digits.length===9?'995'+digits:digits;
    return (privatePhones.has(normalized)||privatePhones.has(normalized.slice(3)))&&!allowed.has(normalized)&&!allowed.has(normalized.slice(3))?'[hidden]':value;
  });
  return result.replace(/\bGE\d{2}(?:[\s-]?[A-Z0-9]){18}\b/gi,value=>allowedBanks.has(value.replace(/\s|-/g,'').toUpperCase())?value:'[hidden]')
    .replace(/\b(?!GE)[A-Z]{2}\d{2}(?:[\s-]?[A-Z0-9]){11,30}\b/gi,'[hidden]');
}

export function buildAgentContext(user: User, request: string, aliases: Array<{userId:string;code:string}> = [], onlineUsers: ReadonlySet<string> = new Set(), now=Date.now(), craftsmanView?: {
  include: (craftsman: import('./types.js').Craftsman) => boolean;
  ignoreNameWords: ReadonlySet<string>;
}) {
  const role = agentRole(user);
  if (!role) throw new Error('AGENT_ACCESS_DENIED');
  const superadmin = role === 'SUPER_ADMIN';
  const ownOnly = role === 'CRAFTSMAN' || role === 'RESTAURANT_OWNER' || role === 'EVENT_OWNER';
  const allCraftsmen = [...db.craftsmen.values()].filter(c => role !== 'RESTAURANT_OWNER' && role !== 'EVENT_OWNER' && c.status !== 'DELETED' && (!ownOnly || c.userId === user.id) && (!craftsmanView || craftsmanView.include(c)));
  const needle = request.replace(/[^\d]/g,'');
  const phones=(request.match(/(?:\+?995[\s-]?)?5\d{2}(?:[\s-]?\d{2}){3}\b/g)||[]).map(value=>value.replace(/\D/g,'').slice(-9));
  const words=new Set(request.toLocaleLowerCase().split(/[^\p{L}\p{N}]+/u).filter(value=>value.length>=3));
  const matches = allCraftsmen.filter(c => (needle.length >= 6 && c.phone.replace(/\D/g,'').includes(needle)) || phones.includes(c.phone.replace(/\D/g,'').slice(-9)) ||
    c.name.trim().toLocaleLowerCase().split(/\s+/).some(word=>word.length>=3&&words.has(word)&&!craftsmanView?.ignoreNameWords.has(word)) || request.includes(c.id));
  const selected = matches.length ? matches : allCraftsmen;
  const ids = new Set(selected.map(c => c.id));
  const page = Math.min(10000,Math.max(1,Number(request.match(/(?:page|გვერდი|страниц[аыу]?)\s*[:#]?\s*(\d+)/i)?.[1] || 1)));
  const paged = <T,>(items:T[]) => ({items:items.slice((page-1)*100,page*100),total:items.length,page,pageSize:100,hasMore:items.length>page*100});
  const remaining = (expiry: unknown) => { const end=typeof expiry==='number'?expiry:Date.parse(String(expiry||''));return Number.isFinite(end)?Math.max(0,Math.floor((end-now)/1000)):null; };
  const iso = (value:number) => Number.isFinite(value)?new Date(value).toISOString():null;
  const listings=[...db.craftsmanListings.values()].filter(x=>ids.has(x.craftsmanId));
  const memberIds=new Set(db.getActiveTop15Memberships().map(x=>x.id));
  const context = {
    capturedAt:new Date(now).toISOString(), verifiedActor:{id:user.id,role,phone:user.phone},
    craftsmen:paged(selected.map(c=>({id:c.id,userId:c.userId,name:c.name,phone:c.phone,phoneVisible:c.phoneVisible,description:c.description,status:c.status,cityId:c.cityId,professionId:c.professionId,workingHours:c.workingHours,photos:c.photos,createdAt:c.createdAt,updatedAt:c.updatedAt,...(role!=='ADMIN'?{bankAccount:c.bankAccount||null}:{})}))),
    listings:paged(listings.map(x=>({id:x.id,craftsmanId:x.craftsmanId,status:x.status,startsAt:x.startsAt,expiresAt:x.expiresAt,graceEndsAt:x.graceEndsAt,remainingSeconds:remaining(x.expiresAt),lastPaymentId:x.lastPaymentId}))),
    additionalProfessions:paged([...db.additionalProfessionListings.values()].filter(x=>ids.has(x.craftsmanId)).map(x=>({craftsmanId:x.craftsmanId,professionId:x.professionId,status:x.status,expiresAt:x.expiresAt,remainingSeconds:remaining(x.expiresAt)}))),
    top15Memberships:paged([...db.top15Memberships.values()].filter(x=>ids.has(x.craftsmanId)).map(x=>({id:x.id,craftsmanId:x.craftsmanId,cityId:x.cityId,professionId:x.professionId,status:x.status,eligibleNow:memberIds.has(x.id),startsAt:x.startsAt,expiresAt:x.expiresAt,remainingSeconds:remaining(x.expiresAt),specialOffer:x.specialOffer||null}))),
    reservations:paged([...db.top15Reservations.values()].filter(x=>ids.has(x.craftsmanId)).map(x=>({id:x.id,craftsmanId:x.craftsmanId,cityId:x.cityId,professionId:x.professionId,status:x.status,amountMinor:x.amountMinor,currency:x.currency,expiresAt:iso(x.expiresAt),remainingSeconds:remaining(x.expiresAt)}))),
    payments:paged([...db.paymentIntents.values()].filter(x=>(superadmin&&!matches.length)||!!x.craftsmanId&&ids.has(x.craftsmanId)).map(x=>({id:x.id,craftsmanId:x.craftsmanId,status:x.status,amountMinor:x.amountMinor,currency:x.currency,productType:x.productType,createdAt:x.createdAt,serviceStartsAt:x.serviceStartsAt,serviceEndsAt:x.serviceEndsAt,...(superadmin?{bankPaymentId:x.bankPaymentId||null,pendingRegistration:x.providerCheckout?.registration?{name:x.providerCheckout.registration.craftsman.name,phone:x.providerCheckout.registration.craftsman.phone,bankAccount:x.providerCheckout.registration.craftsman.bankAccount,status:'PENDING_BANK_CONFIRMATION'}:undefined}:{})}))),
    registrationDrafts:superadmin?paged([...db.craftsmanDrafts.entries()].map(([userId,draft])=>({userId,step:draft.step,updatedAt:draft.updatedAt,data:draft.data}))):undefined,
    users:paged([...db.users.values()].filter(x=>x.status!=='DELETED'&&(superadmin||x.id===user.id)).map(x=>({id:x.id,phone:x.phone,roles:x.roles,status:x.status,createdAt:x.createdAt,adminSharePercent:x.adminSharePercent}))),
    administrators:superadmin?paged([...db.users.values()].filter(x=>x.roles.includes('ADMIN')&&!x.roles.includes('SUPER_ADMIN')&&x.status!=='DELETED').map(x=>({id:x.id,phone:x.phone,code:aliases.find(a=>a.userId===x.id)?.code||null,status:x.status,online:x.status==='ACTIVE'&&onlineUsers.has(x.id),createdAt:x.createdAt}))):{selfCode:aliases.find(x=>x.userId===user.id)?.code||null},
    sessions:superadmin?paged([...db.sessions.values()].filter(x=>now-x.createdAt<=12*60*60*1000&&db.users.get(x.userId)?.status==='ACTIVE').map(x=>({userId:x.userId,startedAt:new Date(x.createdAt).toISOString(),expiresAt:new Date(x.createdAt+12*60*60*1000).toISOString()}))):undefined,
    audit:superadmin?paged([...db.auditLog].sort((a,b)=>b.createdAt.localeCompare(a.createdAt)).map(x=>({actorId:x.actorId,action:x.action,targetType:x.targetType,targetId:x.targetId,createdAt:x.createdAt,reason:x.reason}))):undefined,
    historyNotice:superadmin?'Login/logout history is available only for recorded events. Current sessions are not a complete historical log. No session tokens are included.':undefined,
    reports:paged(db.aiReports.filter(x=>superadmin||!ownOnly||!!x.craftsmanId&&ids.has(x.craftsmanId)).map(x=>({id:x.id,type:x.type,craftsmanId:x.craftsmanId,periodFrom:x.periodFrom,periodTo:x.periodTo,createdAt:x.createdAt,...(superadmin?{content:x.content}:{})}))),
    supportMessages:superadmin?paged(db.supportMessages):ownOnly?paged(db.supportMessages.filter(x=>ids.has(x.craftsmanId))):undefined,
    advertisements:superadmin?paged([...db.advertisements.values()].map(x=>({id:x.id,company_name:x.company_name,phone_number:x.phone_number,expires_at:x.expires_at,is_active:x.is_active,payment_status:x.payment_status,price_gel:x.price_gel,days_duration:x.days_duration}))):undefined,
    catalog:{cities:db.cities,professions:db.professions},
    pricing:{listing:{amountMinor:db.listingPrice.amountMinor,currency:db.listingPrice.currency,updatedAt:db.listingPrice.updatedAt},top15:paged([...db.top15Prices.values()].map(x=>({cityId:x.cityId,professionId:x.professionId,amountMinor:x.amountMinor,currency:x.currency,updatedAt:x.updatedAt})))},
    paymentProviderEnabled:db.providerConfig.payment.some(p=>p.isActive),
    merchant:superadmin?{recipient:db.recipientAccount,disclosure:db.merchantDisclosure}:undefined,
  };
  return safeAgentValue(context,agentSecrets());
}
