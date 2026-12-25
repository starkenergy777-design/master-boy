import {normalizedRestaurantIban} from './iban.js';
import {highlightedIds} from '../card-color-public.js';
import { randomUUID } from 'node:crypto';
import type { Pool, PoolClient } from 'pg';

const table = 'masterboy_restaurant_top15.orders';
const configs = 'masterboy_restaurant_top15.city_config';
const bankAccounts = 'masterboy_restaurant_top15.bank_accounts';
const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i;
const bankId = /^[A-Za-z0-9_-]{1,128}$/;
export type RestaurantBankEnvironment = 'sandbox' | 'live';

export class RestaurantTop15Error extends Error {
  constructor(public readonly status: number, public readonly code: string, public readonly details?:object) { super(code); }
}
const fail = (status: number, code: string): never => { throw new RestaurantTop15Error(status, code); };
type Query = Pick<Pool, 'query'> | Pick<PoolClient, 'query'>;
export type RestaurantTop15Campaign = { id: string; limit: number; startsAt: string; endsAt: string };
export type RestaurantTop15Config = { amountMinor: number; campaign: RestaurantTop15Campaign | null; expectedCampaign?:RestaurantTop15Campaign|null; confirmReplacement?:boolean; replacementPrice?:number; expectedPrice?:number|null };

async function transaction<T>(pool: Pool, work: (db: PoolClient) => Promise<T>): Promise<T> {
  const db = await pool.connect();
  try {
    await db.query('BEGIN');
    const result = await work(db);
    await db.query('COMMIT');
    return result;
  } catch (error) {
    await db.query('ROLLBACK').catch(() => {});
    throw error;
  } finally { db.release(); }
}

async function requireSuperAdmin(db: Query, userId: string, lock = false) {
  const p = await db.query(`SELECT id FROM public.users WHERE id=$1 AND status='ACTIVE'
    AND 'SUPER_ADMIN'=ANY(roles::text[]) ${lock ? 'FOR SHARE' : ''}`, [userId]);
  if (!p.rows.length) fail(403, 'RESTAURANT_TOP15_FORBIDDEN');
}
async function ownerVenue(db: PoolClient, ownerId: string, restaurantId: string) {
  await db.query("SELECT set_config('masterboy.restaurant_owner_id',$1,true)",[ownerId]);
  const result = await db.query(`SELECT r.id,r.city_id,r.status, u.status AS owner_status,c.is_active,to_jsonb(r)->>'registration_started_at' AS registration_started_at
    FROM public.restaurants r JOIN public.users u ON u.id=r.owner_user_id JOIN public.cities c ON c.id=r.city_id
    WHERE r.id=$1 AND r.owner_user_id=$2 AND u.status='ACTIVE' AND 'RESTAURANT_OWNER'=ANY(u.roles::text[])`, [restaurantId, ownerId]);
  return result.rows[0] ?? fail(404, 'RESTAURANT_TOP15_NOT_FOUND');
}
async function lockCity(db: PoolClient, cityId: string) {
  const r = await db.query(`SELECT * FROM ${configs} WHERE city_id=$1 FOR UPDATE`, [cityId]);
  return r.rows[0] ?? fail(409, 'RESTAURANT_TOP15_CITY_NOT_CONFIGURED');
}
async function expireSlots(db: PoolClient, cityId: string) {
  await db.query(`UPDATE ${table} SET state='EXPIRED',updated_at=clock_timestamp()
    WHERE city_id=$1 AND state='ACTIVE' AND ends_at <= clock_timestamp()`, [cityId]);
  // A never-linked order has never exposed a redirect. A very late verified
  // payment for it goes to review, not into a slot that may have been reallocated.
  await db.query(`UPDATE ${table} SET state='STALE',updated_at=clock_timestamp()
    WHERE city_id=$1 AND state='PENDING' AND bank_id IS NULL AND created_at <= clock_timestamp()-interval '15 minutes'`, [cityId]);
}
export async function lockRestaurantTop15Tariffs(q:Query){
 await q.query("SELECT pg_advisory_xact_lock(hashtext('masterboy_restaurant_top15.tariffs'))");
}
export async function setRestaurantTop15CityConfig(pool: Pool, adminId: string, cityId: string, config: RestaurantTop15Config) {
  if (!Number.isInteger(config?.amountMinor) || config.amountMinor < 0 || config.amountMinor > 10_000_000) fail(400, 'INVALID_RESTAURANT_TOP15_PRICE');
  const c = config.campaign, expected=config.expectedCampaign;
  const valid=(v:RestaurantTop15Campaign|null)=>v===null||!!v&&uuid.test(v.id)&&Number.isInteger(v.limit)
    &&v.limit>=1&&v.limit<=100_000&&Number.isFinite(Date.parse(v.startsAt))&&Number.isFinite(Date.parse(v.endsAt))
    &&Date.parse(v.startsAt)<Date.parse(v.endsAt);
  if(!valid(c)||expected!==undefined&&!valid(expected))fail(400,'INVALID_RESTAURANT_TOP15_CAMPAIGN');
  return transaction(pool, async db => {
    await requireSuperAdmin(db, adminId, true);
    const city = await db.query('SELECT id FROM public.cities WHERE id=$1 AND is_active=true FOR SHARE', [cityId]);
    if (!city.rows.length) fail(404, 'RESTAURANT_TOP15_CITY_NOT_FOUND');
    await lockRestaurantTop15Tariffs(db);
    if(config.expectedPrice!==undefined){
      const prior=await db.query(`SELECT amount_minor FROM ${configs} WHERE city_id=$1 FOR UPDATE`,[cityId]);
      if((prior.rows[0]?.amount_minor??null)!==config.expectedPrice)fail(409,'RESTAURANT_TARIFFS_CHANGED');
    }
    await db.query(`INSERT INTO ${configs}(city_id,amount_minor,updated_by) VALUES($1,$2,$3) ON CONFLICT DO NOTHING`, [cityId,config.amountMinor,adminId]);
    const current=await lockCity(db,cityId);
    const old=configView(current).campaign;
    const matches=old===null ? expected==null : !!expected&&old.id===expected.id&&old.limit===expected.limit
      &&new Date(old.startsAt).getTime()===Date.parse(expected.startsAt)&&new Date(old.endsAt).getTime()===Date.parse(expected.endsAt);
    if(!matches)fail(409,'RESTAURANT_CAMPAIGN_CHANGED');
    if(old&&c?.id!==old.id&&config.confirmReplacement!==true)fail(409,'RESTAURANT_CAMPAIGN_CONFIRM_REQUIRED');
    let amountMinor=expected===undefined?config.amountMinor:current.amount_minor;
    if(c && amountMinor===0){
      if(config.replacementPrice===undefined)return fail(409,'RESTAURANT_CAMPAIGN_FREE_TARIFF_CONFLICT');
      if(config.expectedPrice===undefined || !Number.isSafeInteger(config.replacementPrice) ||
          config.replacementPrice < 1 || config.replacementPrice > 10_000_000)fail(400,'INVALID_RESTAURANT_TOP15_PRICE');
      amountMinor=config.replacementPrice;
    }else if(config.replacementPrice!==undefined)fail(409,'RESTAURANT_TARIFFS_CHANGED');
    if(c) {
      const r = await db.query(`SELECT COUNT(*)::int AS used FROM ${table} WHERE city_id=$1 AND campaign_id=$2`, [cityId,c.id]);
      if(r.rows[0].used>c.limit) throw new RestaurantTop15Error(409,'RESTAURANT_TOP15_CAMPAIGN_LIMIT_BELOW_USED',{used:r.rows[0].used});
    }
    const result = await db.query(`UPDATE ${configs} SET amount_minor=$2,campaign_id=$3,campaign_limit=$4,campaign_starts_at=$5,campaign_ends_at=$6,
      updated_by=$7,updated_at=clock_timestamp() WHERE city_id=$1 RETURNING *`, [cityId,amountMinor,c?.id??null,c?.limit??null,c?.startsAt??null,c?.endsAt??null,adminId]);
    return configView(result.rows[0]);
  });
}
// Called inside the price transaction, under the same advisory lock for both editors.
export async function resolveRestaurantCampaigns(db:PoolClient,cityId:string,amount:number,confirmation:unknown){
  if(amount!==0){
    if(confirmation!==undefined)fail(409,'RESTAURANT_TARIFFS_CHANGED');
    return;
  }
  const {rows}=await db.query(`SELECT t.* FROM ${configs} t JOIN public.cities c ON c.id=t.city_id
    WHERE c.is_active AND ($1='*' OR t.city_id=$1) AND t.campaign_id IS NOT NULL
    ORDER BY t.city_id FOR UPDATE OF t`,[cityId]);
  const conflicts=rows.filter(r=>new Date(r.campaign_ends_at).getTime()>Date.now())
    .map(r=>({cityId:r.city_id,amountMinor:r.amount_minor,...configView(r).campaign!}));
  if(confirmation===undefined && conflicts.length)
    throw new RestaurantTop15Error(409,'RESTAURANT_TOP15_CONFIRM_PAUSE',{conflicts});
  if(confirmation!==undefined && (!Array.isArray(confirmation)||confirmation.length!==conflicts.length||
    conflicts.some((row,i)=>Object.entries(row).some(([key,v])=>confirmation[i]?.[key]!==v))))
    fail(409,'RESTAURANT_TARIFFS_CHANGED');
  // Only unassign the current offer. Previously allocated orders retain their terms and campaign IDs.
  if(rows.length)await db.query(`UPDATE ${configs} SET campaign_id=NULL,campaign_limit=NULL,
    campaign_starts_at=NULL,campaign_ends_at=NULL WHERE city_id=ANY($1::text[])`,[rows.map(r=>r.city_id)]);
}
export async function setRestaurantTop15Prices(pool:Pool,adminId:string,cityId:string,amountMinor:number,expected?:unknown,confirmPause?:unknown){
  if(!Number.isSafeInteger(amountMinor)||amountMinor<0||amountMinor>10000000||(cityId!=='*'&&!/^[a-z0-9_-]{1,64}$/i.test(cityId)))
    return fail(400,'INVALID_RESTAURANT_TOP15_PRICE');
  return transaction(pool,async db=>{
    await requireSuperAdmin(db,adminId,true);
    await lockRestaurantTop15Tariffs(db);
    if(cityId==='*'||expected!==undefined){
     const {rows}=await db.query(`SELECT c.id AS "cityId",t.amount_minor AS "amountMinor" FROM public.cities c
       LEFT JOIN ${configs} t ON t.city_id=c.id WHERE c.is_active AND ($1='*' OR c.id=$1) ORDER BY c.id`,[cityId]);
     const entries=Array.isArray(expected)?expected:[], prior=new Map(entries.map(x=>[x?.cityId,x?.amountMinor]));
     if(entries.length!==rows.length||prior.size!==rows.length||rows.some(r=>!prior.has(r.cityId)||prior.get(r.cityId)!==r.amountMinor))
      fail(409,'RESTAURANT_TARIFFS_CHANGED');
    }
    await resolveRestaurantCampaigns(db,cityId,amountMinor,confirmPause);
    const result=await db.query(`INSERT INTO ${configs}(city_id,amount_minor,updated_by)
      SELECT id,$2,$3 FROM public.cities WHERE is_active AND ($1='*' OR id=$1) ORDER BY id
      ON CONFLICT (city_id) DO UPDATE SET amount_minor=excluded.amount_minor,
        updated_by=excluded.updated_by,updated_at=clock_timestamp()`,[cityId,amountMinor,adminId]);
    if(!result.rowCount)fail(404,'RESTAURANT_TOP15_CITY_NOT_FOUND');
    return {updated:result.rowCount};
  });
}
function configView(row: any) {
  return {cityId:row.city_id,amountMinor:row.amount_minor,currency:'GEL',
    campaign:row.campaign_id?{id:row.campaign_id,limit:row.campaign_limit,startsAt:new Date(row.campaign_starts_at).toISOString(),endsAt:new Date(row.campaign_ends_at).toISOString()}:null};
}
function orderView(row: any) {
  return {id:row.id,requestKey:row.client_request_id,restaurantId:row.restaurant_id,cityId:row.city_id,amountMinor:row.amount_minor,currency:'GEL' as const,
    state:row.state,startsAt:row.starts_at??null,endsAt:row.ends_at??null,
    redirectUrl:row.state==='PENDING'?(row.redirect_url??null):null,
    campaignId:row.campaign_id??null};
}
async function availableAmount(db: Query, row: any, restaurantId: string) {
  if(row.campaign_id) {
    const r = await db.query(`SELECT clock_timestamp() >= $3::timestamptz AND clock_timestamp() < $4::timestamptz
      AND COUNT(*) < $5::int AND NOT COALESCE(bool_or(restaurant_id=$6),false) AS available
      FROM ${table} WHERE city_id=$1 AND campaign_id=$2`,
    [row.city_id,row.campaign_id,row.campaign_starts_at,row.campaign_ends_at,row.campaign_limit,restaurantId]);
    if(r.rows[0].available) return {amountMinor:0,campaignId:row.campaign_id as string};
  }
  return {amountMinor:row.amount_minor as number,campaignId:null};
}
async function registrationDeadline(db:Query,venue:any,restaurantId:string) {
  if(!venue.registration_started_at)return null;
  const result=await db.query(`SELECT greatest($2::timestamptz,COALESCE(max(CASE WHEN state='REFUNDED' AND ends_at IS NOT NULL THEN least(ends_at,updated_at) ELSE ends_at END),$2::timestamptz))+interval '168 hours' AS deadline
    FROM ${table} WHERE restaurant_id=$1`,[restaurantId,venue.registration_started_at]);
  return new Date(result.rows[0].deadline).toISOString();
}
async function ownedBankAccount(db:Query,ownerId:string,restaurantId:string):Promise<string|null>{
  const result=await db.query(`SELECT iban FROM ${bankAccounts} WHERE restaurant_id=$1 AND owner_user_id=$2`,[restaurantId,ownerId]);
  return result.rows[0]?.iban??null;
}
async function saveOwnedBankAccount(db:Query,ownerId:string,restaurantId:string,iban:string){
  await db.query(`INSERT INTO ${bankAccounts}(restaurant_id,owner_user_id,iban) VALUES($1,$2,$3)
    ON CONFLICT(restaurant_id) DO UPDATE SET iban=excluded.iban,updated_at=clock_timestamp()`,
    [restaurantId,ownerId,iban]);
}
export async function updateRestaurantBankAccount(pool:Pool,ownerId:string,restaurantId:string,raw:unknown){
  const iban=normalizedRestaurantIban(raw);
  if(!iban)return fail(422,'INVALID_RESTAURANT_BANK_ACCOUNT');
  return transaction(pool,async db=>{
    const venue=await ownerVenue(db,ownerId,restaurantId);
    await lockCity(db,venue.city_id);
    const fresh=await ownerVenue(db,ownerId,restaurantId);
    if(fresh.status!=='ACTIVE'||!fresh.is_active||fresh.city_id!==venue.city_id)fail(409,'RESTAURANT_TOP15_NOT_ELIGIBLE');
    await saveOwnedBankAccount(db,ownerId,restaurantId,iban);
    return {bankAccount:iban};
  });
}
export async function quoteRestaurantTop15(pool: Pool, ownerId: string, restaurantId: string) {
  return transaction(pool,async db=>{
    const venue=await ownerVenue(db,ownerId,restaurantId);
    if(venue.status!=='ACTIVE'||!venue.is_active) fail(409,'RESTAURANT_TOP15_NOT_ELIGIBLE');
    const result=await db.query(`SELECT * FROM ${configs} WHERE city_id=$1`,[venue.city_id]);
    const config=result.rows[0]??fail(409,'RESTAURANT_TOP15_CITY_NOT_CONFIGURED');
    const offer=await availableAmount(db,config,restaurantId);
    const occupied=(await db.query(`SELECT COUNT(*)::int AS occupied FROM ${table} WHERE city_id=$1
      AND ((state='PENDING' AND (bank_id IS NOT NULL OR created_at>clock_timestamp()-interval '15 minutes'))
        OR (state='ACTIVE' AND ends_at>clock_timestamp()))`,[venue.city_id])).rows[0].occupied as number;
    const active=(await db.query(`SELECT * FROM ${table} WHERE restaurant_id=$1 AND city_id=$2
      AND ((state='ACTIVE' AND ends_at>clock_timestamp()) OR state='PENDING') ORDER BY created_at DESC LIMIT 1`,[restaurantId,venue.city_id])).rows[0];
    return { ...offer, cityId:venue.city_id, currency:'GEL', durationDays:30, occupied, freeSlots:15-occupied, registrationGraceEndsAt:await registrationDeadline(db,venue,restaurantId),bankAccount:await ownedBankAccount(db,ownerId,restaurantId),
      ...(active?{currentOrder:orderView(active)}:{}) };
  });
}
export type StartRestaurantTop15Request = {
  ownerId:string; restaurantId:string; requestKey:string; expectedAmountMinor:number; expectedCampaignId?:string|null;
  termsVersion?:string; environment?:RestaurantBankEnvironment; bankAccount?:unknown;
};
export async function startRestaurantTop15(pool: Pool, input: StartRestaurantTop15Request) {
  if(!uuid.test(input.requestKey)||!Number.isSafeInteger(input.expectedAmountMinor)||input.expectedAmountMinor<0||
    input.expectedCampaignId!=null&&(typeof input.expectedCampaignId!=='string'||!uuid.test(input.expectedCampaignId)))
    fail(400,'INVALID_RESTAURANT_TOP15_REQUEST');
  return transaction(pool, async db=>{
    const venue=await ownerVenue(db,input.ownerId,input.restaurantId);
    // The configuration row serializes every allocator for this city. Venue city is immutable while active.
    const config=await lockCity(db,venue.city_id);
    await expireSlots(db,venue.city_id);
    const retry=await db.query(`SELECT * FROM ${table} WHERE restaurant_id=$1 AND client_request_id=$2`,[input.restaurantId,input.requestKey]);
    if(retry.rows[0]) {
      if(retry.rows[0].amount_minor!==input.expectedAmountMinor||input.expectedCampaignId!==undefined&&retry.rows[0].campaign_id!==input.expectedCampaignId) fail(409,'RESTAURANT_TOP15_REQUEST_CONFLICT');
      return orderView(retry.rows[0]);
    }
    // Recheck following the allocator lock; drafts/blocked accounts cannot buy.
    const fresh=await ownerVenue(db,input.ownerId,input.restaurantId);
    if(fresh.status!=='ACTIVE'||!fresh.is_active||fresh.city_id!==venue.city_id) fail(409,'RESTAURANT_TOP15_NOT_ELIGIBLE');
    const existing=await db.query(`SELECT 1 FROM ${table} WHERE restaurant_id=$1 AND state IN ('PENDING','ACTIVE')`,[input.restaurantId]);
    if(existing.rows.length) fail(409,'RESTAURANT_TOP15_ALREADY_EXISTS');
    const deadline=await registrationDeadline(db,fresh,input.restaurantId);
    if(deadline&&Date.parse(deadline)<=Date.now()) fail(409,'RESTAURANT_REGISTRATION_EXPIRED');
    const offer=await availableAmount(db,config,input.restaurantId);
    if(offer.amountMinor!==input.expectedAmountMinor||input.expectedCampaignId!==undefined&&offer.campaignId!==input.expectedCampaignId) fail(409,'RESTAURANT_TOP15_PRICE_CHANGED');
    const isPaid=offer.amountMinor>0;
    if(isPaid&&(!input.environment||!['sandbox','live'].includes(input.environment)||!input.termsVersion||!/^[-.a-zA-Z0-9_]{1,100}$/.test(input.termsVersion)))
      fail(409,'RESTAURANT_TOP15_PAID_CHECKOUT_UNAVAILABLE');
    const slot=await db.query(`SELECT slot FROM generate_series(1,15) AS g(slot) WHERE NOT EXISTS(
      SELECT 1 FROM ${table} o WHERE o.city_id=$1 AND o.slot=g.slot AND o.state IN ('PENDING','ACTIVE'))
      ORDER BY slot LIMIT 1`,[venue.city_id]);
    if(!slot.rows.length) fail(409,'RESTAURANT_TOP15_CITY_FULL');
    if(isPaid){
      const supplied=input.bankAccount!==undefined;
      const iban=normalizedRestaurantIban(supplied?input.bankAccount:await ownedBankAccount(db,input.ownerId,input.restaurantId));
      if(!iban)return fail(422,supplied?'INVALID_RESTAURANT_BANK_ACCOUNT':'RESTAURANT_BANK_ACCOUNT_REQUIRED');
      if(supplied)await saveOwnedBankAccount(db,input.ownerId,input.restaurantId,iban);
    }
    const result=await db.query(`WITH moment AS (SELECT clock_timestamp() AS ts)
      INSERT INTO ${table}(id,client_request_id,restaurant_id,city_id,slot,amount_minor,campaign_id,environment,terms_version,state,starts_at,ends_at)
      SELECT $1,$2,$3,$4,$5,$6,$7,$8,$9,CASE WHEN $6>0 THEN 'PENDING' ELSE 'ACTIVE' END,
        CASE WHEN $6=0 THEN ts END, CASE WHEN $6=0 THEN ts+interval '720 hours' END FROM moment RETURNING *`,
      [randomUUID(),input.requestKey,input.restaurantId,venue.city_id,slot.rows[0].slot,offer.amountMinor,offer.campaignId,isPaid?input.environment:null,isPaid?input.termsVersion:null]);
    return orderView(result.rows[0]);
  });
}
export async function getRestaurantTop15OwnerOrder(pool: Pool, ownerId: string, restaurantId: string, id: string) {
  if(!uuid.test(id)) fail(404,'RESTAURANT_TOP15_NOT_FOUND');
  return transaction(pool,async db=>{
    await ownerVenue(db,ownerId,restaurantId);
    const r=await db.query(`SELECT * FROM ${table} WHERE id=$1 AND restaurant_id=$2`,[id,restaurantId]);
    if(!r.rows.length) fail(404,'RESTAURANT_TOP15_NOT_FOUND');
    return orderView(r.rows[0]);
  });
}
export async function restaurantTop15AdminSummary(pool: Pool, adminId: string) {
  await requireSuperAdmin(pool,adminId);
  const r=await pool.query(`SELECT c.*,COALESCE(x.occupied,0)::int AS occupied,COALESCE(x.paid,0)::int AS paid,
    COALESCE(x.campaign_used,0)::int AS campaign_used,
    COALESCE(x.reviews,0)::int AS reviews, COALESCE(x.gross,0)::text AS gross,COALESCE(x.refunds,0)::text AS refunds
    FROM ${configs} c LEFT JOIN LATERAL (SELECT
      COUNT(*) FILTER (WHERE (state='PENDING' AND (bank_id IS NOT NULL OR created_at>clock_timestamp()-interval '15 minutes')) OR (state='ACTIVE' AND ends_at>clock_timestamp())) AS occupied,
      COUNT(*) FILTER (WHERE state='ACTIVE' AND ends_at>clock_timestamp() AND amount_minor>0) AS paid,
      COUNT(*) FILTER (WHERE c.campaign_id IS NOT NULL AND campaign_id=c.campaign_id) AS campaign_used,
      COUNT(*) FILTER (WHERE review_reason IS NOT NULL) AS reviews,
      SUM(gross_minor) FILTER (WHERE environment='live') AS gross,
      SUM(refunded_minor) FILTER (WHERE environment='live') AS refunds
      FROM ${table} WHERE city_id=c.city_id) x ON true ORDER BY c.city_id`);
  return r.rows.map(row=>({...configView(row),occupied:row.occupied,freeSlots:15-row.occupied,paidSlots:row.paid,
    campaignUsed:row.campaign_used,reviewCount:row.reviews,grossMinor:row.gross,refundedMinor:row.refunds,
    netMinor:(BigInt(row.gross)-BigInt(row.refunds)).toString()}));
}

export async function listRankedRestaurants(pool: Pool, cityId: string, offset=0, rankingWindow?:number) {
  if(!Number.isInteger(offset)||offset<0||offset>1_000_000) fail(400,'INVALID_RESTAURANT_OFFSET');
  // Anchor a client's successive pages to the current half-hour. Restart the
  // list on a stale window instead of silently duplicating/skipping the prefix.
  const current=Math.floor(Date.now()/1_800_000);
  if(rankingWindow!==undefined&&rankingWindow!==current) fail(409,'RESTAURANT_RANKING_WINDOW_CHANGED');
  const r=await pool.query(`SELECT r.id,r.city_id,r.name,r.address,r.phone,r.latitude,r.longitude,r.description,r.business_kind,
    o.id::text AS membership_id,o.ends_at AS membership_end,o.id IS NOT NULL AS is_top15,COALESCE(o.amount_minor>0,false) AS is_paid_placement
    FROM public.restaurants r JOIN public.cities c ON c.id=r.city_id JOIN public.users u ON u.id=r.owner_user_id
    LEFT JOIN ${table} o ON o.restaurant_id=r.id AND o.city_id=r.city_id AND o.state='ACTIVE' AND o.ends_at>clock_timestamp()
    WHERE r.city_id=$1 AND r.status='ACTIVE' AND c.is_active=true AND u.status='ACTIVE' AND 'RESTAURANT_OWNER'=ANY(u.roles::text[])
    ORDER BY (o.id IS NULL),CASE WHEN o.id IS NOT NULL THEN md5(r.id||':'||$3::text) END,r.name,r.id
    LIMIT 51 OFFSET $2`,[cityId,offset,current]);
  const highlights=await highlightedIds(pool,'restaurant',r.rows.slice(0,50).map(row=>row.membership_id).filter(Boolean));
  return {restaurants:r.rows.slice(0,50).map(row=>({id:row.id,cityId:row.city_id,name:row.name,address:row.address,
    phone:row.phone,latitude:Number(row.latitude),longitude:Number(row.longitude),description:row.description,businessKind:row.business_kind??null,
    isTop15:row.is_top15,isPaidPlacement:row.is_paid_placement,...(row.is_top15&&highlights.has(row.membership_id)?{highlightUntil:new Date(row.membership_end).toISOString()}:{})})),hasMore:r.rows.length>50,rankingWindow:current};
}

function internalBankView(row:any) {
  return { id:row.id as string, environment:row.environment as RestaurantBankEnvironment,
    state:row.state as string, amountMinor:row.amount_minor as number, bankId:row.bank_id as string|null,
    redirectUrl:row.redirect_url as string|null, createdAt:row.created_at as Date };
}

export async function loadRestaurantBankOrder(pool:Pool,id:string) {
  if(!uuid.test(id)) return null;
  const r=await pool.query(`SELECT * FROM ${table} WHERE id=$1 AND amount_minor>0`,[id]);
  return r.rows[0]?internalBankView(r.rows[0]):null;
}
async function lockOrder(db:PoolClient,id:string) {
  const lookup=await db.query(`SELECT city_id FROM ${table} WHERE id=$1`,[id]);
  if(!lookup.rows[0]) fail(404,'RESTAURANT_TOP15_NOT_FOUND');
  await lockCity(db,lookup.rows[0].city_id);
  const r=await db.query(`SELECT * FROM ${table} WHERE id=$1 FOR UPDATE`,[id]);
  return r.rows[0]??fail(404,'RESTAURANT_TOP15_NOT_FOUND');
}
export async function attachRestaurantTop15Checkout(pool:Pool,id:string,start:{environment:RestaurantBankEnvironment;bankId:string;redirectUrl:string}) {
  const url=new URL(start.redirectUrl);
  const expectedHost=start.environment==='sandbox'?'payment-sandbox.bog.ge':'payment.bog.ge';
  if(!uuid.test(id)||!bankId.test(start.bankId)||url.protocol!=='https:'||url.hostname!==expectedHost
    ||url.username||url.password||url.port||url.href.length>2048) fail(422,'INVALID_RESTAURANT_BANK_CHECKOUT');
  return transaction(pool,async db=>{
    const row=await lockOrder(db,id);
    if(row.environment!==start.environment||(row.bank_id&&row.bank_id!==start.bankId)) fail(409,'RESTAURANT_BANK_ORDER_MISMATCH');
    if(row.state!=='PENDING') return orderView(row);
    if(row.redirect_url) return orderView(row);
    const r=await db.query(`UPDATE ${table} SET bank_id=$2,redirect_url=$3,updated_at=clock_timestamp() WHERE id=$1 RETURNING *`,[id,start.bankId,url.href]);
    return orderView(r.rows[0]);
  });
}

export type VerifiedRestaurantBankReceipt = {
  externalOrderId:string; environment:RestaurantBankEnvironment; bankId:string; currency:'GEL';
  requestedMinor:number; settledMinor:number; refundedMinor:number;
  state:'PENDING'|'AUTHORIZED'|'SUCCEEDED'|'FAILED'|'REFUND_CONFIRMED'|'REFUND_REVIEW';
};

/** Only call with details obtained by the server from the existing Bank of
 * Georgia receipt API. A callback body can trigger a read; it cannot settle. */
export async function applyRestaurantTop15BankStatus(pool:Pool,input:VerifiedRestaurantBankReceipt) {
  if(!uuid.test(input.externalOrderId)||!bankId.test(input.bankId)||input.currency!=='GEL'
    ||!['sandbox','live'].includes(input.environment)
    ||!['PENDING','AUTHORIZED','SUCCEEDED','FAILED','REFUND_CONFIRMED','REFUND_REVIEW'].includes(input.state)
    ||![input.requestedMinor,input.settledMinor,input.refundedMinor].every(x=>Number.isSafeInteger(x)&&x>=0)
    ||input.requestedMinor<1||input.settledMinor>input.requestedMinor||input.refundedMinor>input.settledMinor)
    fail(422,'INVALID_RESTAURANT_BANK_RECEIPT');
  return transaction(pool,async db=>{
    const row=await lockOrder(db,input.externalOrderId);
    if(row.environment!==input.environment||row.amount_minor!==input.requestedMinor
      ||row.bank_id&&row.bank_id!==input.bankId) fail(409,'RESTAURANT_BANK_ORDER_MISMATCH');
    const id=row.id;
    if(row.state==='REFUNDED') return orderView(row);
    let state=row.state, review=row.review_reason, start=false;
    let gross=Math.max(row.gross_minor,input.settledMinor), refund=Math.max(row.refunded_minor,input.refundedMinor);
    if(input.state==='SUCCEEDED') {
      if(input.refundedMinor>0) fail(422,'INVALID_RESTAURANT_BANK_RECEIPT');
      if(row.starts_at||row.state==='REVIEW') return orderView(row); // disallow reactivation or changing a past 30-day term
      if(input.settledMinor!==row.amount_minor) {
        state='REVIEW'; review='PAYMENT_AMOUNT_MISMATCH';
      } else if(row.state!=='PENDING') {
        state='REVIEW'; review='PAYMENT_AFTER_RESERVATION_RELEASED';
      } else {
        // Do not acquire another row lock late: owner writes lock the venue
        // before the city allocator. The public join rechecks visibility.
        const venue=await db.query(`SELECT 1 FROM public.restaurants r JOIN public.cities c ON c.id=r.city_id
          JOIN public.users u ON u.id=r.owner_user_id
          WHERE r.id=$1 AND r.city_id=$2 AND r.status='ACTIVE' AND c.is_active AND u.status='ACTIVE'
          AND 'RESTAURANT_OWNER'=ANY(u.roles::text[])`,[row.restaurant_id,row.city_id]);
        if(venue.rows.length){state='ACTIVE';start=true;}
        else {state='REVIEW';review='PAYMENT_FOR_INELIGIBLE_RESTAURANT';}
      }
    } else if(input.state==='FAILED') {
      if(row.state==='PENDING'&&input.settledMinor===0) state='FAILED';
      else if(row.state==='PENDING') {state='REVIEW';review='FAILED_STATUS_WITH_SETTLED_AMOUNT';}
      else return orderView(row);
    } else if(input.state==='REFUND_CONFIRMED') {
      if(input.refundedMinor<1) fail(422,'INVALID_RESTAURANT_BANK_RECEIPT');
      if(refund===gross) { state='REFUNDED'; review=null; }
      else { if(row.state==='PENDING') state='REVIEW'; review='PARTIAL_REFUND'; }
    } else if(input.state==='REFUND_REVIEW') {
      if(row.state==='PENDING') state='REVIEW';
      review='REFUND_AMOUNT_UNKNOWN';
    } else {
      if(row.state==='PENDING'&&row.bank_id) await db.query(`UPDATE ${table} SET updated_at=clock_timestamp() WHERE id=$1`,[id]);
      return orderView(row);
    }
    const r=await db.query(`WITH moment AS (SELECT clock_timestamp() AS ts)
      UPDATE ${table} SET state=$2,review_reason=$3,gross_minor=$4,refunded_minor=$5,bank_id=$6,redirect_url=NULL,
      starts_at=CASE WHEN $7 THEN moment.ts ELSE starts_at END,
      ends_at=CASE WHEN $7 THEN moment.ts+interval '720 hours' ELSE ends_at END,
      updated_at=moment.ts FROM moment WHERE id=$1 RETURNING *`,[id,state,review,gross,refund,input.bankId,start]);
    return orderView(r.rows[0]);
  });
}

export async function listRestaurantTop15BankPending(pool:Pool,limit=25) {
  if(!Number.isInteger(limit)||limit<1||limit>100) fail(422,'INVALID_RESTAURANT_BANK_BATCH');
  const r=await pool.query(`SELECT * FROM ${table} WHERE state='PENDING' AND bank_id IS NOT NULL
    ORDER BY updated_at,id LIMIT $1`,[limit]);
  return r.rows.map(internalBankView);
}
