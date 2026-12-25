import {randomUUID} from 'node:crypto';
import type {PoolClient} from 'pg';
import {resolveEventFees,setFee,EVENT_MAX_FEE_TETRI} from './settings.js';
import type {EventPool} from './repository.js';
import {EventDirectoryError,isEventId,type EventKind} from './model.js';

type Sql=Pick<PoolClient,'query'>;
type CampaignRow={id:string;kind:EventKind;city_id:string;revision:number;enabled:boolean;claim_limit:number;starts_at:Date;ends_at:Date;used:number;running:boolean};
export type EventCampaignWrite={revision:number;enabled:boolean;limit:number;startsAt:string;endsAt:string;replace?:boolean;confirmReplaceId?:string;replacementPrice?:number};
const fail=(status:number,code:string):never=>{throw new EventDirectoryError(status,code);};
const DAY=86_400_000;
const view=(r:CampaignRow)=>({id:r.id,kind:r.kind,cityId:r.city_id,revision:r.revision,enabled:r.enabled,limit:r.claim_limit,startsAt:r.starts_at,endsAt:r.ends_at,used:r.used});
const projection=`SELECT c.*,(SELECT count(*)::int FROM masterboy_events.top15_campaign_claims claimed WHERE claimed.campaign_id=c.id) AS used,
   (c.enabled AND c.starts_at<=clock_timestamp() AND c.ends_at>clock_timestamp()) AS running
   FROM masterboy_events.top15_campaigns c`;
export async function eventCampaignsReady(sql:Sql){
 return (await sql.query<{ready:boolean}>(`SELECT to_regclass('masterboy_events.top15_campaigns') IS NOT NULL
   AND to_regclass('masterboy_events.top15_campaign_claims') IS NOT NULL AS ready`)).rows[0]?.ready===true;
}
export async function listEventCampaigns(pool:EventPool,kind:EventKind){
 if(!await eventCampaignsReady(pool))fail(503,'EVENT_CAMPAIGN_UNAVAILABLE');
 return (await pool.query<CampaignRow>(projection+' WHERE c.kind=$1 AND c.is_current ORDER BY c.city_id',[kind])).rows.map(view);
}
export function parseEventCampaignWrite(raw:unknown):EventCampaignWrite {
 if(!raw||typeof raw!=='object'||Array.isArray(raw))return fail(400,'EVENT_INVALID_CAMPAIGN');
 const {revision,enabled,limit,startsAt,endsAt,replace,confirmReplaceId,replacementPrice}=raw as Record<string,unknown>;
 const stamp=(s:unknown):s is string=>typeof s==='string'&&/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{3})?Z$/.test(s)&&Number.isFinite(Date.parse(s))&&new Date(s).toISOString()===(s.length===20?s.slice(0,-1)+'.000Z':s);
 if(typeof revision!=='number'||!Number.isSafeInteger(revision)||revision<0||revision>=2147483647||
   typeof enabled!=='boolean'||typeof limit!=='number'||!Number.isSafeInteger(limit)||limit<1||limit>100000||
   !stamp(startsAt)||!stamp(endsAt)||Date.parse(endsAt)<=Date.parse(startsAt)||Date.parse(endsAt)-Date.parse(startsAt)>366*DAY||
   replace!==undefined&&typeof replace!=='boolean'||confirmReplaceId!==undefined&&(!replace||!isEventId(confirmReplaceId)))return fail(400,'EVENT_INVALID_CAMPAIGN');
 if(replacementPrice!==undefined&&(!enabled||typeof replacementPrice!=='number'||!Number.isSafeInteger(replacementPrice)||
    replacementPrice<1||replacementPrice>EVENT_MAX_FEE_TETRI))return fail(400,'EVENT_INVALID_CAMPAIGN');
 return {revision,enabled,limit,startsAt,endsAt,replace,confirmReplaceId,replacementPrice};
}
export async function saveEventCampaign(pool:EventPool,kind:EventKind,cityId:string,raw:EventCampaignWrite){
 const input=parseEventCampaignWrite(raw),c=await pool.connect();
 try{
  await c.query('BEGIN');
  if(!await eventCampaignsReady(c))fail(503,'EVENT_CAMPAIGN_UNAVAILABLE');
  // Same lock and lock order as checkout; quote+claim and config cannot race.
  if(!(await c.query('SELECT kind FROM masterboy_events.service_settings WHERE kind=$1 FOR UPDATE',[kind])).rows.length)fail(503,'EVENT_CAMPAIGN_UNAVAILABLE');
  if(!(await c.query('SELECT id FROM public.cities WHERE id=$1 AND is_active FOR SHARE',[cityId])).rows.length)fail(404,'EVENT_CITY_UNAVAILABLE');
  const existing=(await c.query<CampaignRow>(projection+' WHERE c.kind=$1 AND c.city_id=$2 AND c.is_current',[kind,cityId])).rows[0];
  if((existing?.revision??0)!==input.revision)fail(409,'EVENT_CAMPAIGN_REVISION_CONFLICT');
  const revision=input.revision+1;
  if(input.enabled&&(await resolveEventFees(c,kind,cityId)).top15FeeTetri===0){
   if(input.replacementPrice===undefined)return fail(409,'EVENT_CAMPAIGN_FREE_TARIFF_CONFLICT');
   await setFee(c,kind,cityId,'top15',input.replacementPrice);
   await c.query('UPDATE masterboy_events.service_settings SET revision=revision+1 WHERE kind=$1',[kind]);
  }else if(input.replacementPrice!==undefined)fail(409,'EVENT_SETTINGS_REVISION_CONFLICT');
  if(input.replace&&existing&&input.confirmReplaceId!==existing.id)fail(409,'EVENT_CAMPAIGN_REPLACEMENT_CONFIRMATION');
  if(!input.replace&&existing&&input.limit<existing.used)fail(409,'EVENT_CAMPAIGN_LIMIT_BELOW_USED');
  let id=existing?.id;
  if(!existing||input.replace){
   if(existing)await c.query('UPDATE masterboy_events.top15_campaigns SET enabled=false,is_current=false WHERE id=$1',[existing.id]);
   id=randomUUID();
   await c.query(`INSERT INTO masterboy_events.top15_campaigns(id,kind,city_id,revision,enabled,claim_limit,starts_at,ends_at)
    VALUES($1,$2,$3,$4,$5,$6,$7,$8)`,[id,kind,cityId,revision,input.enabled,input.limit,input.startsAt,input.endsAt]);
  }else{
   await c.query('UPDATE masterboy_events.top15_campaigns SET revision=$2,enabled=$3,claim_limit=$4,starts_at=$5,ends_at=$6 WHERE id=$1',
    [id,revision,input.enabled,input.limit,input.startsAt,input.endsAt]);
  }
  const result=(await c.query<CampaignRow>(projection+' WHERE c.id=$1',[id])).rows[0];
  await c.query('COMMIT');return view(result);
 }catch(e){await c.query('ROLLBACK').catch(()=>{});throw e;}finally{c.release();}
}
export async function eventCampaignQuote(sql:Sql,kind:EventKind,cityId:string,listingId:string){
 const {rows:[row]}=await sql.query<CampaignRow>(projection+` WHERE c.kind=$1 AND c.city_id=$2 AND c.is_current
  AND c.enabled AND c.starts_at<=clock_timestamp() AND c.ends_at>clock_timestamp()
  AND NOT EXISTS (SELECT 1 FROM masterboy_events.top15_campaign_claims used WHERE used.campaign_id=c.id AND used.listing_id=$3)`,[kind,cityId,listingId]);
 return row&&row.used<row.claim_limit?{id:row.id,endsAt:row.ends_at,remaining:row.claim_limit-row.used}:null;
}
export async function recordEventCampaignClaim(sql:Sql,campaignId:string,listingId:string,orderId:string){
 await sql.query('INSERT INTO masterboy_events.top15_campaign_claims(campaign_id,listing_id,order_id) VALUES($1,$2,$3)',[campaignId,listingId,orderId]);
}
export async function eventOrderCampaignId(sql:Sql,orderId:string){
 return (await sql.query<{campaign_id:string}>('SELECT campaign_id FROM masterboy_events.top15_campaign_claims WHERE order_id=$1',[orderId])).rows[0]?.campaign_id;
}
