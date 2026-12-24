import {randomUUID} from 'node:crypto';
import type {Pool} from 'pg';

export const EXTERNAL_BANNER_MAX=240;
const KEY='externalBannerText';
export type ExternalBannerEntry={text:string;revision:string|null};
const empty=():ExternalBannerEntry=>({text:'',revision:null});
export const validBannerText=(v:unknown):v is string=>typeof v==='string'&&v.length<=EXTERNAL_BANNER_MAX&&
 !/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(v);
export const validBannerRevision=(v:unknown):v is string|null=>v===null||typeof v==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);
function parse(value:unknown):ExternalBannerEntry{
 if(value==null)return empty();
 if(typeof value==='object'&&'text'in value&&'revision'in value&&validBannerText(value.text)&&typeof value.revision==='string'&&validBannerRevision(value.revision))
   return {text:value.text,revision:value.revision};
 throw Error('Invalid external banner setting');
}
// Reuse the existing protected, durable settings row. Only this JSON key is
// selected or atomically replaced; unrelated provider and operation data survive.
export function createExternalBannerStore(getPool:()=>Pick<Pool,'query'>|null){
 let memory=empty();
 return {
  async read():Promise<ExternalBannerEntry>{
   const pool=getPool();
   if(!pool)return {...memory};
   const {rows:[row]}=await pool.query("SELECT secret_value->($1::text) AS value FROM public.server_secrets WHERE secret_name='provider_config'",[KEY]);
   return parse(row?.value);
  },
  async write(text:string,expected:string|null):Promise<ExternalBannerEntry|null>{
   if(!validBannerText(text)||!validBannerRevision(expected))throw Error('Invalid banner edit');
   const value={text:text.trim(),revision:randomUUID()};
   const pool=getPool();
   if(!pool){if(memory.revision!==expected)return null;memory=value;return {...value};}
   const {rows:[row]}=await pool.query(`INSERT INTO public.server_secrets AS current_config(secret_name,secret_value,updated_at)
    SELECT 'provider_config',jsonb_build_object($1::text,$2::jsonb),NOW()
    WHERE $3::text IS NULL OR EXISTS(SELECT 1 FROM public.server_secrets WHERE secret_name='provider_config')
    ON CONFLICT(secret_name) DO UPDATE SET secret_value=jsonb_set(COALESCE(current_config.secret_value,'{}'::jsonb),ARRAY[$1::text],$2::jsonb,true),updated_at=NOW()
    WHERE current_config.secret_value->($1::text)->>'revision' IS NOT DISTINCT FROM $3::text
    RETURNING secret_value->($1::text) AS value`,[KEY,JSON.stringify(value),expected]);
   return row?parse(row.value):null;
  }
 };
}
