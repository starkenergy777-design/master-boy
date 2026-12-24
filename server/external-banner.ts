import {randomUUID} from 'node:crypto';
import type {Pool} from 'pg';
import {inspectWebP} from './photos/webp.js';

export const EXTERNAL_BANNER_MAX=240;
const KEY='externalBannerText';
export type BannerMode='ADMIN'|'PARTNER';
export type BannerContent={text:string;photo:string;revision:string|null};
export type TelevisionGrant={until:string;restored:boolean};
export type ExternalBannerEntry=BannerContent&{mode:BannerMode;partnerId:string|null;manualUntil:string|null;grants:Record<string,TelevisionGrant>};
const emptyContent=():BannerContent=>({text:'',photo:'',revision:null});
const empty=():ExternalBannerEntry=>({...emptyContent(),mode:'ADMIN',partnerId:null,manualUntil:null,grants:{}});
export const validBannerText=(v:unknown):v is string=>typeof v==='string'&&v.length<=EXTERNAL_BANNER_MAX&&
 !/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(v);
export const validBannerRevision=(v:unknown):v is string|null=>v===null||typeof v==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);
export const validPartnerId=(v:unknown):v is string=>typeof v==='string'&&/^[A-Za-z0-9_:-]{1,128}$/.test(v);
export function validBannerPhoto(v:unknown):v is string {
 if(v==='')return true;
 if(typeof v!=='string'||v.length>133359||!/^data:image\/webp;base64,[A-Za-z0-9+/]+={0,2}$/.test(v))return false;
 try{
  const encoded=v.slice('data:image/webp;base64,'.length),bytes=Buffer.from(encoded,'base64');
  if(bytes.toString('base64')!==encoded)return false;
  inspectWebP(bytes);return true;
 }catch{return false;}
}
export function parseExternalBanner(value:unknown):ExternalBannerEntry{
 if(value==null)return empty();
 if(typeof value==='object'&&'text'in value&&'revision'in value&&validBannerText(value.text)&&typeof value.revision==='string'&&validBannerRevision(value.revision)){
   const raw=value as Record<string,unknown>;
   const mode=raw.mode??'ADMIN',partnerId=raw.partnerId??null,photo=raw.photo??'',manualUntil=raw.manualUntil??null,grants=raw.grants??{};
   if(typeof grants!=='object'||grants===null||Array.isArray(grants))throw Error('Invalid TV grants');
   const checkedGrants:Record<string,TelevisionGrant>=Object.create(null);
   for(const [id,grant] of Object.entries(grants)){
    if(!validPartnerId(id)||!grant||typeof grant!=='object'||typeof grant.until!=='string'||!Number.isFinite(Date.parse(grant.until))||new Date(grant.until).toISOString()!==grant.until||typeof grant.restored!=='boolean')throw Error('Invalid TV grant');
    checkedGrants[id]={until:grant.until,restored:grant.restored};
   }
   if((mode==='ADMIN'||mode==='PARTNER')&&(partnerId===null||validPartnerId(partnerId))&&(mode!=='PARTNER'||partnerId!==null)&&validBannerPhoto(photo)&&(manualUntil===null||(mode==='PARTNER'&&typeof manualUntil==='string'&&Number.isFinite(Date.parse(manualUntil))&&new Date(manualUntil).toISOString()===manualUntil)))
    return {text:value.text,revision:value.revision,photo,mode,partnerId,manualUntil,grants:Object.fromEntries(Object.entries(checkedGrants))};
 }
 throw Error('Invalid external banner setting');
}
function partnerRow(row:any):BannerContent{
 if(!row)return emptyContent();
 if(!validBannerText(row.message)||!validBannerPhoto(row.photo)||typeof row.revision!=='string'||!validBannerRevision(row.revision))throw Error('Invalid partner banner');
 return {text:row.message,photo:row.photo,revision:row.revision};
}
// Admin text stays in its original protected JSON key; older saved text is
// read without any migration or reset. Each partner has an independent row.
export function createExternalBannerStore(getPool:()=>Pick<Pool,'query'>|null){
 let memory=empty();
 const partners=new Map<string,BannerContent>();
 async function read():Promise<ExternalBannerEntry>{
   const pool=getPool();
   if(!pool)return {...memory};
   const {rows:[row]}=await pool.query("SELECT secret_value->($1::text) AS value FROM public.server_secrets WHERE secret_name='provider_config'",[KEY]);
   return parseExternalBanner(row?.value);
 }
 async function change(value:ExternalBannerEntry,expected:string|null):Promise<ExternalBannerEntry|null>{
   const pool=getPool();
   if(!pool){if(memory.revision!==expected)return null;memory=value;return {...value};}
   const {rows:[row]}=await pool.query(`INSERT INTO public.server_secrets AS current_config(secret_name,secret_value,updated_at)
    SELECT 'provider_config',jsonb_build_object($1::text,$2::jsonb),NOW()
    WHERE $3::text IS NULL OR EXISTS(SELECT 1 FROM public.server_secrets WHERE secret_name='provider_config')
    ON CONFLICT(secret_name) DO UPDATE SET secret_value=jsonb_set(COALESCE(current_config.secret_value,'{}'::jsonb),ARRAY[$1::text],$2::jsonb,true),updated_at=NOW()
    WHERE current_config.secret_value->($1::text)->>'revision' IS NOT DISTINCT FROM $3::text
    RETURNING secret_value->($1::text) AS value`,[KEY,JSON.stringify(value),expected]);
   return row?parseExternalBanner(row.value):null;
 }
 return {
  read,
  clearLocalPartner(adId:string,revision:string){
   if(getPool())return;
   if(partners.has(adId))partners.set(adId,{text:'',photo:'',revision});
   if(memory.partnerId===adId)memory={...memory,mode:'ADMIN',partnerId:null,manualUntil:null,revision};
  },
  async write(text:string,expected:string|null,photo?:string):Promise<ExternalBannerEntry|null>{
   if(!validBannerText(text)||!validBannerRevision(expected)||(photo!==undefined&&!validBannerPhoto(photo)))throw Error('Invalid banner edit');
   const current=await read();
   if(current.mode!=='ADMIN'||current.revision!==expected)return null;
   return change({...current,text:text.trim(),photo:photo??current.photo,revision:randomUUID()},expected);
  },
  async switchMode(mode:BannerMode,partnerId:string|null,expected:string|null,manualDays?:number):Promise<ExternalBannerEntry|null>{
   if((manualDays!==undefined&&(mode!=='PARTNER'||!Number.isInteger(manualDays)||manualDays<1||manualDays>3650))||!validBannerRevision(expected)||(mode!=='ADMIN'&&mode!=='PARTNER')||(mode==='PARTNER'&&!validPartnerId(partnerId)))throw Error('Invalid mode');
   const current=await read();
   if(current.revision!==expected)return null;
   const prior=mode==='PARTNER'&&partnerId&&Object.hasOwn(current.grants,partnerId)?current.grants[partnerId]:undefined;
   const manualUntil=manualDays===undefined?(prior&&Date.parse(prior.until)>Date.now()?prior.until:null):new Date(Date.now()+manualDays*86400000).toISOString();
   const grants={...current.grants};
   if(manualDays!==undefined&&manualUntil&&partnerId)grants[partnerId]={until:manualUntil,restored:false};
   return change({...current,mode,partnerId:mode==='PARTNER'?partnerId:current.partnerId,manualUntil,grants,revision:randomUUID()},expected);
  },
  async restoreAccess(adId:string,expected:string|null):Promise<ExternalBannerEntry|null>{
   if(!validPartnerId(adId)||!validBannerRevision(expected))throw Error('Invalid TV access restore');
   const current=await read(),grant=Object.hasOwn(current.grants,adId)?current.grants[adId]:undefined;
   if(current.revision!==expected||!grant||grant.restored||Date.parse(grant.until)+4*86400000>Date.now())return null;
   return change({...current,grants:{...current.grants,[adId]:{...grant,restored:true}},revision:randomUUID()},expected);
  },
  async readPartner(adId:string):Promise<BannerContent>{
   if(!validPartnerId(adId))throw Error('Invalid ad');
   const pool=getPool();
   if(!pool)return {...(partners.get(adId)??emptyContent())};
   const {rows:[row]}=await pool.query('SELECT message,photo,revision::text FROM masterboy_tv.partner_content WHERE ad_id=$1',[adId]);
   return partnerRow(row);
  },
  async writePartner(adId:string,text:string,photo:string,expected:string|null,sourceRevision:string|null,paidEntitled=false,paidOwnerId:string|null=null,paymentEnvironment:'live'|'sandbox'='live',legacyFixture=false):Promise<BannerContent|null>{
   if(!validPartnerId(adId)||!validBannerText(text)||!validBannerPhoto(photo)||!validBannerRevision(expected)||!validBannerRevision(sourceRevision))throw Error('Invalid partner edit');
   const value={text:text.trim(),photo,revision:randomUUID()};
   const pool=getPool();
   if(!pool){
    if(memory.mode!=='PARTNER'||memory.partnerId!==adId||memory.revision!==sourceRevision||(!paidEntitled&&!(memory.manualUntil!==null&&Date.parse(memory.manualUntil)>Date.now()))||(partners.get(adId)?.revision??null)!==expected)return null;
    partners.set(adId,value);return value;
   }
   // The shared control row is locked before editing; a concurrent switch or
   // stale source version cannot publish an edit under a different tenant.
   const {rows:[row]}=await pool.query(`WITH control AS (
     SELECT secret_value->($1::text) AS state FROM public.server_secrets
     WHERE secret_name='provider_config' AND secret_value->($1::text)->>'mode'='PARTNER'
       AND secret_value->($1::text)->>'partnerId'=$2 AND secret_value->($1::text)->>'revision' IS NOT DISTINCT FROM $6::text
       AND ((secret_value->($1::text)->>'manualUntil')::timestamptz>clock_timestamp()
         OR ($8::boolean AND ($11::boolean OR EXISTS(
          SELECT 1 FROM masterboy_tv.orders o WHERE o.ad_id=$2 AND o.owner_id=$9 AND o.environment=$10 AND o.state='ACTIVE'
           AND o.settled_minor=o.amount_minor AND o.refunded_minor=0 AND o.starts_at<=clock_timestamp() AND o.expires_at>clock_timestamp()
         ))))
     FOR UPDATE
   )
   INSERT INTO masterboy_tv.partner_content AS current(ad_id,message,photo,revision,updated_at)
   SELECT $2,$3,$4,$5::uuid,NOW() FROM control
   WHERE $7::text IS NULL OR EXISTS(SELECT 1 FROM masterboy_tv.partner_content WHERE ad_id=$2)
   ON CONFLICT(ad_id) DO UPDATE SET message=EXCLUDED.message,photo=EXCLUDED.photo,revision=EXCLUDED.revision,updated_at=NOW()
   WHERE current.revision::text IS NOT DISTINCT FROM $7::text
   RETURNING message,photo,revision::text`,[KEY,adId,value.text,photo,value.revision,sourceRevision,expected,paidEntitled,paidOwnerId,paymentEnvironment,legacyFixture]);
   return row?partnerRow(row):null;
  }
 };
}
