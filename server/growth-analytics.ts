import {createHash} from 'node:crypto';
import type {Pool} from 'pg';
import {growthEvents,growthSources,growthDevices,growthSteps,growthSearchEvents,type GrowthEvent} from './growth-events.js';
export function parseGrowthEvent(body:unknown,validCity:(v:string)=>boolean,validProfession:(v:string)=>boolean){
 if(!body||typeof body!=='object')return null;
 const b=body as Record<string,unknown>;
 if(Object.keys(b).some(k=>!['id','event','city','profession','detail'].includes(k)))return null;
 if(typeof b.id!=='string'||! /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(b.id))return null;
 if(typeof b.event!=='string'||!growthEvents.includes(b.event as GrowthEvent))return null;
 const event=b.event as GrowthEvent,city=b.city??'',profession=b.profession??'',detail=b.detail??'';
 if(typeof city!=='string'||typeof profession!=='string'||typeof detail!=='string')return null;
 if(!growthSearchEvents.has(event)&&(city||profession))return null;
 if(city&&!validCity(city)||profession&&(!event.startsWith('craft_')||!validProfession(profession)))return null;
 if(event==='source'){if(!growthSources.includes(detail as any))return null;}
 else if(event==='device'){if(!growthDevices.includes(detail as any))return null;}
 else if(growthSteps[event]){if(!/^\d{1,2}$/.test(detail)||Number(detail)<1||Number(detail)>growthSteps[event]!)return null;}
 else if(detail)return null;
 return {id:createHash('sha256').update(b.id.toLowerCase()).digest('hex'),event,city,profession,detail};
}
type EventRow=NonNullable<ReturnType<typeof parseGrowthEvent>>;
let nextCleanup=0;
export async function writeGrowthEvent(pool:Pool,row:EventRow){
 await pool.query(`INSERT INTO masterboy_growth.daily_events(day,browser_id,event,city_id,profession_id,detail)
 VALUES ((now() AT TIME ZONE 'Asia/Tbilisi')::date,$1,$2,$3,$4,$5) ON CONFLICT DO NOTHING`,[row.id,row.event,row.city,row.profession,row.detail]);
 if(Date.now()>=nextCleanup){
  nextCleanup=Date.now()+3600000;
  // This never touches accounts, payments, or photos.
  await pool.query("DELETE FROM masterboy_growth.daily_events WHERE day < (now() AT TIME ZONE 'Asia/Tbilisi')::date - 34");
 }
}
export async function readGrowthAnalytics(pool:Pool,days:number){
 const [meta,counts,breakdown,trend,sourceBreakdown]=await Promise.all([
  pool.query('SELECT started_at FROM masterboy_growth.started WHERE singleton=true'),
  pool.query(`SELECT event,detail,count(DISTINCT (day,browser_id))::int AS n FROM masterboy_growth.daily_events
   WHERE day >= (now() AT TIME ZONE 'Asia/Tbilisi')::date - ($1::int-1) GROUP BY event,detail ORDER BY event,detail`,[days]),
  pool.query(`SELECT event,city_id AS city,profession_id AS profession,count(*)::int AS n FROM masterboy_growth.daily_events
   WHERE day >= (now() AT TIME ZONE 'Asia/Tbilisi')::date - ($1::int-1) AND event IN ('craft_search','craft_empty','restaurant_search','restaurant_empty','craft_profile','craft_call','craft_message','restaurant_menu','restaurant_call','restaurant_directions')
   GROUP BY event,city_id,profession_id ORDER BY n DESC,event,city,profession LIMIT 100`,[days]),
  pool.query(`SELECT day::text,event,count(DISTINCT browser_id)::int AS n FROM masterboy_growth.daily_events
    WHERE day >= (now() AT TIME ZONE 'Asia/Tbilisi')::date - ($1::int-1) AND event IN ('visit','craft_search','restaurant_search','craft_call','restaurant_call','craft_registration_submit','restaurant_registration_submit')
    GROUP BY day,event ORDER BY day DESC,event`,[days]),
  pool.query(`SELECT s.detail AS source,e.event,count(DISTINCT (e.day,e.browser_id))::int AS n
    FROM masterboy_growth.daily_events e JOIN masterboy_growth.daily_events s ON s.day=e.day AND s.browser_id=e.browser_id AND s.event='source'
    WHERE e.day >= (now() AT TIME ZONE 'Asia/Tbilisi')::date - ($1::int-1)
      AND e.event IN ('visit','craft_search','restaurant_search','craft_call','restaurant_call','craft_registration_submit','restaurant_registration_submit','craft_registration_success','restaurant_registration_success')
    GROUP BY s.detail,e.event ORDER BY s.detail,e.event`,[days])
 ]);
 return {startedAt:meta.rows[0]?.started_at,days,counts:counts.rows,breakdown:breakdown.rows,trend:trend.rows,sourceBreakdown:sourceBreakdown.rows};
}
// Independent, bounded budget: anonymous analytics cannot exhaust auth/SMS buckets.
let windowStart=0,globalEvents=0;const perIp=new Map<string,number>();
export function allowGrowthEvent(ip:string,now=Date.now()){
 if(now-windowStart>=60000){windowStart=now;globalEvents=0;perIp.clear();}
 if(globalEvents>=180||(perIp.get(ip)||0)>=40)return false;
 globalEvents++;perIp.set(ip,(perIp.get(ip)||0)+1);return true;
}

import type {db as runtimeDb} from './db.js';
import type {Language} from './types.js';
export async function readGrowthSnapshot(pool:Pool,db:typeof runtimeDb,days:number,lang:Language,restaurantsEnabled:boolean){
    const data=await readGrowthAnalytics(pool,days);
    const cutoff=new Date();cutoff.setTime(cutoff.getTime()+4*3600000);cutoff.setUTCHours(0,0,0,0);
    cutoff.setUTCDate(cutoff.getUTCDate()-days+1);const since=cutoff.getTime()-4*3600000;
    const payments=Array.from(db.paymentIntents.values())
      .filter((p:any)=>p.createdAt&&Date.parse(p.createdAt)>=since&&p.amountMinor>0&&p.providerCheckout?.environment==='live');
    const kinds=['REGISTRATION','GUIDED_REGISTRATION','LISTING','TOP15','ADDITIONAL_PROFESSION'] as const;
    const craftOrders=kinds.map(kind=>{
      const orders=payments.filter(p=>kind==='GUIDED_REGISTRATION'
        ?p.providerCheckout?.kind==='REGISTRATION'&&!!p.providerCheckout.guidedRegistrationId
        :p.providerCheckout?.kind===kind&&(kind!=='REGISTRATION'||!p.providerCheckout.guidedRegistrationId));
      return {kind,created:orders.length,confirmed:orders.filter((p:any)=>p.status==='SUCCEEDED'&&!p.providerCheckout.needsReview&&!(p.providerCheckout.verifiedRefundMinor>0)).length,
        pending:orders.filter((p:any)=>p.status==='PENDING'&&!p.providerCheckout.needsReview).length,failed:orders.filter((p:any)=>p.status==='FAILED').length};
    });
    const activeCraftsmen=Array.from(db.craftsmen.values()).filter(c=>db.isPublicCraftsmanEligible(c)&&db.hasActiveProfession(c,c.professionId));
    const combinations=new Set<string>();
    for(const c of activeCraftsmen)for(const p of db.professions)if(db.hasActiveProfession(c,p.id))combinations.add(c.cityId+':'+p.id);
    const supply={craftsmen:activeCraftsmen.length,craftNew:activeCraftsmen.filter(c=>Date.parse(c.createdAt)>=since).length,
      craftTop15:db.getActiveTop15Memberships().length,filled:combinations.size,total:db.cities.filter(c=>c.isActive).length*db.professions.length};
    let restaurant=null;
    if(restaurantsEnabled){
      const rr=await pool.query(`SELECT count(*)::int AS active,count(*) FILTER(WHERE created_at>=to_timestamp($1/1000.0))::int AS new
        FROM public.restaurants WHERE status='ACTIVE'`,[since]);
      const oo=await pool.query(`SELECT count(*) FILTER(WHERE state='ACTIVE' AND ends_at>now())::int AS active,
        count(*) FILTER(WHERE created_at>=to_timestamp($1/1000.0) AND environment='live' AND amount_minor>0)::int AS created,
        count(*) FILTER(WHERE created_at>=to_timestamp($1/1000.0) AND environment='live' AND amount_minor>0 AND state IN ('ACTIVE','EXPIRED') AND gross_minor=amount_minor AND refunded_minor=0)::int AS confirmed,
        count(*) FILTER(WHERE created_at>=to_timestamp($1/1000.0) AND environment='live' AND amount_minor>0 AND state='PENDING')::int AS pending,
        count(*) FILTER(WHERE created_at>=to_timestamp($1/1000.0) AND environment='live' AND amount_minor>0 AND state='FAILED')::int AS failed
        FROM masterboy_restaurant_top15.orders`,[since]);
      restaurant={...rr.rows[0],top15:oo.rows[0].active,orders:{...oo.rows[0],active:undefined}};
    }
    return {...data,supply,craftOrders,restaurant,cities:db.cities.filter(c=>c.isActive).map(c=>({id:c.id,name:db.getLocalizedName(c,lang)})),
       professions:db.professions.map(p=>({id:p.id,name:db.getLocalizedName(p,lang)}))};
}
