import {activeEventOwnerSql,publiclyAvailableSql} from './events/repository.js';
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
// The existing measurement start anchors 30 consecutive Georgia calendar-day
// cycles. A cycle boundary never changes accounts, orders or any other table.
export const growthCycleFirstDaySql = `((started_at AT TIME ZONE 'Asia/Tbilisi')::date +
  GREATEST(0, ((now() AT TIME ZONE 'Asia/Tbilisi')::date - (started_at AT TIME ZONE 'Asia/Tbilisi')::date) / 30) * 30)`;
const growthCycleQuery = `SELECT ${growthCycleFirstDaySql} AS first_day FROM masterboy_growth.started WHERE singleton=true`;
export async function pruneGrowthEvents(pool:Pool) {
  const {rows}=await pool.query(`SELECT now() AS "serverNow",
    ((${growthCycleFirstDaySql}+30)::timestamp AT TIME ZONE 'Asia/Tbilisi') AS "resetAt"
    FROM masterboy_growth.started WHERE singleton=true`);
  if(!rows[0])throw Error('NO_MEASUREMENT_WINDOW');
  await pool.query(`DELETE FROM masterboy_growth.daily_events WHERE day < (${growthCycleQuery})`);
  return rows[0] as {serverNow:Date;resetAt:Date};
}
export function startGrowthRetention(cleanup:()=>Promise<{serverNow:Date;resetAt:Date}>, timers={
  schedule:(callback:()=>void,delay:number)=>setTimeout(callback,delay),
  cancel:(timer:ReturnType<typeof setTimeout>)=>clearTimeout(timer)
}){
  let stopped=false,timer:ReturnType<typeof setTimeout>|undefined;
  let running:Promise<void>=Promise.resolve();
  const tick=()=>{
    if(stopped)return;
    running=(async()=>{
      let delay=60_000;
      try{
        const window=await cleanup();
        // Wake at the exact next boundary, recheck hourly, retry failures after one minute.
        delay=Math.max(50,Math.min(3_600_000,+new Date(window.resetAt)-+new Date(window.serverNow)));
      }catch{console.warn('[MASTER_BOY] Growth analytics retention cleanup unavailable.');}
      if(!stopped){timer=timers.schedule(tick,delay);timer.unref?.();}
    })();
  };
  tick();
  return {stop:()=>{stopped=true;if(timer)timers.cancel(timer);},done:()=>running};
}
export async function writeGrowthEvent(pool:Pool,row:EventRow){
 await pool.query(`INSERT INTO masterboy_growth.daily_events(day,browser_id,event,city_id,profession_id,detail)
 VALUES ((now() AT TIME ZONE 'Asia/Tbilisi')::date,$1,$2,$3,$4,$5) ON CONFLICT DO NOTHING`,[row.id,row.event,row.city,row.profession,row.detail]);

}
export async function readGrowthAnalytics(pool:Pool,days:number,fullBreakdown=false){
 const meta=await pool.query(`SELECT GREATEST(started_at,(${growthCycleFirstDaySql})::timestamp AT TIME ZONE 'Asia/Tbilisi') AS started_at,
    ${growthCycleFirstDaySql}::text AS cycle_day,
    (now() AT TIME ZONE 'Asia/Tbilisi')::date::text AS today,
    ((${growthCycleFirstDaySql}+30)::timestamp AT TIME ZONE 'Asia/Tbilisi') AS reset_at
    FROM masterboy_growth.started WHERE singleton=true`);
 const window=meta.rows[0];
 if(!window)throw Error('NO_MEASUREMENT_WINDOW');
 const args=[days,window.cycle_day,window.today];
 const [searchCombinations,counts,breakdown,trend,sourceBreakdown]=await Promise.all([
  pool.query(`SELECT event,count(*)::int AS searches,count(*) FILTER (WHERE empty)::int AS empty
    FROM (
      SELECT regexp_replace(event,'_empty$','_search') AS event, bool_or(event LIKE '%_empty') AS empty
      FROM masterboy_growth.daily_events
      WHERE day BETWEEN GREATEST($2::date,$3::date - ($1::int-1)) AND $3::date
        AND event=ANY($4::text[])
      GROUP BY day,browser_id,city_id,profession_id,regexp_replace(event,'_empty$','_search')
      HAVING bool_or(event LIKE '%_search')
    ) combinations GROUP BY event ORDER BY event`,[...args,[...growthSearchEvents].filter(e=>/_(search|empty)$/.test(e))]),
  pool.query(`SELECT event,detail,count(DISTINCT (day,browser_id))::int AS n FROM masterboy_growth.daily_events
   WHERE day BETWEEN GREATEST($2::date,$3::date - ($1::int-1)) AND $3::date GROUP BY event,detail ORDER BY event,detail`,args),
  pool.query(`SELECT event,city_id AS city,profession_id AS profession,count(*)::int AS n FROM masterboy_growth.daily_events
   WHERE day BETWEEN GREATEST($2::date,$3::date - ($1::int-1)) AND $3::date AND event=ANY($4::text[])
   GROUP BY event,city_id,profession_id ORDER BY n DESC,event,city,profession ${fullBreakdown?'':'LIMIT 100'}`,[...args,[...growthSearchEvents]]),
  pool.query(`SELECT day::text,event,count(DISTINCT browser_id)::int AS n FROM masterboy_growth.daily_events
    WHERE day BETWEEN GREATEST($2::date,$3::date - ($1::int-1)) AND $3::date AND event NOT IN ('source','device')
    GROUP BY day,event ORDER BY day DESC,event`,args),
  pool.query(`SELECT s.detail AS source,e.event,count(DISTINCT (e.day,e.browser_id))::int AS n
    FROM masterboy_growth.daily_events e JOIN masterboy_growth.daily_events s ON s.day=e.day AND s.browser_id=e.browser_id AND s.event='source'
    WHERE e.day BETWEEN GREATEST($2::date,$3::date - ($1::int-1)) AND $3::date
      AND e.event NOT IN ('source','device')
    GROUP BY s.detail,e.event ORDER BY s.detail,e.event`,args)
 ]);
 return {startedAt:window.started_at,resetAt:window.reset_at,observedThrough:window.today,days,
   todayObserved:trend.rows.find(r=>r.day===window.today&&r.event==='visit')?.n??0,
   searchCombinations:searchCombinations.rows,counts:counts.rows,breakdown:breakdown.rows,trend:trend.rows,sourceBreakdown:sourceBreakdown.rows};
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
type OrderStats={kind:string;created:number;confirmed:number;pending:number;failed:number;review:number;refunded:number;other:number;free:number};
const emptyOrder=(kind:string):OrderStats=>({kind,created:0,confirmed:0,pending:0,failed:0,review:0,refunded:0,other:0,free:0});
const orderTotals=(kind:string,rows:{bucket:string;n:number}[]):OrderStats=>{
 const totals=emptyOrder(kind);
 for(const r of rows){
   if(r.bucket==='free')totals.free+=r.n;
   else if(['confirmed','pending','failed','review','refunded','other'].includes(r.bucket)){
     totals[r.bucket as 'confirmed']+=r.n;totals.created+=r.n;
   }
 }
 return totals;
};
// Only constant schema/table/column names are used; never accept SQL names from the browser.
const ledgerSpecs={
 restaurantTop:{table:'masterboy_restaurant_top15.orders',gross:'gross_minor',kindExpr:"'RESTAURANT'",success:"state IN ('ACTIVE','EXPIRED')",free:true},
 restaurantRegistration:{table:'masterboy_restaurant_top15.registration_orders',gross:'settled_minor',kindExpr:"'RESTAURANT_REGISTRATION'",success:"state='ACTIVE'",free:false},
 colors:{table:'masterboy_card_color.orders',gross:'gross_minor',kindExpr:"CASE kind WHEN 'craftsman' THEN 'CRAFT_COLOR' ELSE 'RESTAURANT_COLOR' END",success:"state='PAID'",free:false},
 events:{table:'masterboy_events.orders',gross:'settled_minor',kindExpr:"upper(kind)||'_'||upper(product)",success:"state='ACTIVE'",free:true}
} as const;
type DatedBucket={day:string;bucket:string;n:number};
function datedOrderTotals(kind:string,rows:DatedBucket[],includeDaily:boolean){
 const total=orderTotals(kind,rows);
 if(!includeDaily)return total;
 const byDay=new Map<string,DatedBucket[]>();
 for(const row of rows){const prior=byDay.get(row.day)??[];prior.push(row);byDay.set(row.day,prior);}
 return {...total,daily:[...byDay.entries()].sort(([a],[b])=>a.localeCompare(b)).map(([day,values])=>({day,...orderTotals(kind,values)}))};
}
async function ledgerStats(pool:Pool,spec:typeof ledgerSpecs[keyof typeof ledgerSpecs],since:number,kinds:string[],includeDaily=false){
 const result=await pool.query<{kind:string;bucket:string;n:number;day:string}>(`SELECT kind,bucket,day,count(*)::int AS n FROM (
   SELECT ${spec.kindExpr} AS kind,(created_at AT TIME ZONE 'Asia/Tbilisi')::date::text AS day,CASE
   WHEN amount_minor=0 THEN 'free'
   WHEN state='REVIEW' THEN 'review'
   WHEN state='REFUNDED' OR refunded_minor>0 THEN 'refunded'
   WHEN ${spec.success} AND ${spec.gross}=amount_minor AND refunded_minor=0 AND bank_id IS NOT NULL THEN 'confirmed'
   WHEN ${spec.success} THEN 'review'
   WHEN state='PENDING' THEN 'pending'
   WHEN state='FAILED' THEN 'failed' ELSE 'other' END AS bucket
   FROM ${spec.table}
   WHERE created_at>=to_timestamp($1/1000.0)
   AND ((environment='live' AND amount_minor>0)${spec.free?` OR (amount_minor=0 AND environment IS NULL AND ${spec.success})`:''})
 ) observed GROUP BY kind,bucket,day`,[since]);
 return kinds.map(kind=>datedOrderTotals(kind,result.rows.filter(r=>r.kind===kind),includeDaily));
}
const eventOrderKinds=['HALL_REGISTRATION','HALL_TOP15','HALL_COLOR','ORGANIZER_REGISTRATION','ORGANIZER_TOP15','ORGANIZER_COLOR'];
async function eventSupply(pool:Pool,since:number){
 const {rows}=await pool.query(`WITH eligible AS (
   SELECT l.id,l.kind,l.city_ids,l.created_at
   FROM masterboy_events.listings l JOIN masterboy_events.businesses b ON b.id=l.business_id
   WHERE ${publiclyAvailableSql} AND EXISTS(SELECT 1 FROM public.cities c WHERE c.is_active AND c.id=ANY(l.city_ids))
   AND ${activeEventOwnerSql}
 ), visible AS (
   SELECT e.kind,count(*)::int AS top15 FROM masterboy_events.entitlements e
   JOIN eligible l ON l.id=e.listing_id AND e.kind=l.kind AND e.city_id=ANY(l.city_ids)
   JOIN public.cities c ON c.id=e.city_id AND c.is_active
   JOIN masterboy_events.orders o ON o.id=e.order_id
   WHERE e.product='top15' AND e.expires_at>now() AND o.environment IS DISTINCT FROM 'sandbox' GROUP BY e.kind
 ), supply AS (
   SELECT kind,count(*)::int AS active,count(*) FILTER(WHERE created_at>=to_timestamp($1/1000.0))::int AS new FROM eligible GROUP BY kind
 )
 SELECT k.kind,COALESCE(s.active,0)::int AS active,COALESCE(s.new,0)::int AS new,COALESCE(v.top15,0)::int AS top15
 FROM (VALUES ('hall'),('organizer')) k(kind) LEFT JOIN supply s USING(kind) LEFT JOIN visible v USING(kind) ORDER BY k.kind`,[since]);
 return rows as {kind:string;active:number;new:number;top15:number}[];
}
export type GrowthAccess={eventKinds:readonly ('hall'|'organizer')[];newFinancial:boolean;fullBreakdown?:boolean};
export async function readGrowthSnapshot(pool:Pool,db:typeof runtimeDb,days:number,lang:Language,restaurantsEnabled:boolean,eventsEnabled=process.env.EVENTS_DIRECTORY_ENABLED==='true',access:GrowthAccess={eventKinds:['hall','organizer'],newFinancial:true}){
 const raw=await readGrowthAnalytics(pool,days,access.fullBreakdown===true);
 const allowed=(event:string)=>!event.startsWith('apartment_')&&!event.startsWith('holiday_home_')||access.eventKinds.some(kind=>event.startsWith((kind==='hall'?'apartment':'holiday_home')+'_'));
 const data={...raw,searchCombinations:raw.searchCombinations.filter(r=>allowed(r.event)),counts:raw.counts.filter(r=>allowed(r.event)),breakdown:raw.breakdown.filter(r=>allowed(r.event)),trend:raw.trend.filter(r=>allowed(r.event)),sourceBreakdown:raw.sourceBreakdown.filter(r=>allowed(r.event))};
 // Real financial/source records are not deleted or hidden when anonymous usage resets.
 const cutoff=new Date();cutoff.setTime(cutoff.getTime()+4*3600000);cutoff.setUTCHours(0,0,0,0);
 cutoff.setUTCDate(cutoff.getUTCDate()-days+1);const since=cutoff.getTime()-4*3600000;
 const payments=Array.from(db.paymentIntents.values()).filter(p=>p.createdAt&&Date.parse(p.createdAt)>=since&&p.amountMinor>0&&p.providerCheckout?.environment==='live');
 const kinds=['REGISTRATION','GUIDED_REGISTRATION','LISTING','TOP15','ADDITIONAL_PROFESSION'] as const;
 const cities=new Set(db.cities.filter(c=>c.isActive).map(c=>c.id));
 const activeCraftsmen=Array.from(db.craftsmen.values()).filter(c=>cities.has(c.cityId)&&db.isPublicCraftsmanEligible(c)&&db.professions.some(p=>db.hasActiveProfession(c,p.id)));
 const combinations=new Set<string>();
 for(const c of activeCraftsmen)for(const p of db.professions)if(db.hasActiveProfession(c,p.id))combinations.add(c.cityId+':'+p.id);
 const supply={craftsmen:activeCraftsmen.length,craftNew:activeCraftsmen.filter(c=>Date.parse(c.createdAt)>=since).length,
   craftTop15:db.getActiveTop15Memberships().filter(m=>cities.has(m.cityId)).length,filled:combinations.size,total:cities.size*db.professions.length};
 const unavailable:string[]=[];
 const read=async<T>(key:string,action:()=>Promise<T>):Promise<T|null>=>{
   try{return await action();}catch{unavailable.push(key);return null;}
 };
 // Free activations do not create paid checkout intents. Count each membership once.
 const freeTop15=await read('craft_free_top15',async()=>{
   const result=await pool.query<DatedBucket>(`WITH activations AS (
     SELECT coalesce(membership_id::text,id::text) AS membership,starts_at AS activated
       FROM public.top15_offer_uses
       WHERE status='ACTIVATED' AND snapshot->>'amountMinor'='0' AND starts_at>=to_timestamp($1/1000.0) AND starts_at<=now()
     UNION ALL
     SELECT coalesce(target_id::text,id::text),created_at FROM public.audit_logs
       WHERE action='TOP15_FREE_BASE_ACTIVATED' AND created_at>=to_timestamp($1/1000.0) AND created_at<=now()
   ), unique_activations AS (SELECT min(activated) AS activated FROM activations GROUP BY membership)
   SELECT (activated AT TIME ZONE 'Asia/Tbilisi')::date::text AS day,'free' AS bucket,count(*)::int AS n
     FROM unique_activations GROUP BY day ORDER BY day`,[since]);
   return result.rows;
 });
 const craftOrders=kinds.map(kind=>{
  const orders=payments.filter(p=>kind==='GUIDED_REGISTRATION'
    ?p.providerCheckout?.kind==='REGISTRATION'&&!!p.providerCheckout.guidedRegistrationId
    :p.providerCheckout?.kind===kind&&(kind!=='REGISTRATION'||!p.providerCheckout.guidedRegistrationId));
  const rows=orders.map(p=>({day:new Date(Date.parse(p.createdAt)+4*3600000).toISOString().slice(0,10),n:1,bucket:p.providerCheckout?.needsReview?'review':
    (p.providerCheckout?.verifiedRefundMinor??0)>0?'refunded':p.status==='SUCCEEDED'?'confirmed':
    p.status==='PENDING'?'pending':p.status==='FAILED'?'failed':'other' }));
  if(kind==='TOP15' && freeTop15)rows.push(...freeTop15);
  return datedOrderTotals(kind,rows,access.fullBreakdown===true);
 });
 const [restaurantSupply,restaurantTop,restaurantReg,colors,events,eventOrders]=await Promise.all([
   restaurantsEnabled?read('restaurant_supply',async()=>{
     const rr=await pool.query(`WITH visible AS (
       SELECT r.id,r.created_at FROM public.restaurants r JOIN public.cities c ON c.id=r.city_id
       JOIN public.users u ON u.id=r.owner_user_id WHERE r.status='ACTIVE' AND c.is_active AND u.status='ACTIVE' AND 'RESTAURANT_OWNER'=ANY(u.roles::text[])
     ) SELECT count(*)::int AS active,count(*) FILTER(WHERE created_at>=to_timestamp($1/1000.0))::int AS new,
       (SELECT count(*)::int FROM masterboy_restaurant_top15.orders o JOIN visible v ON v.id=o.restaurant_id
       WHERE o.state='ACTIVE' AND o.ends_at>now() AND o.environment IS DISTINCT FROM 'sandbox') AS top15 FROM visible`,[since]);
     return rr.rows[0];
   }):null,
   restaurantsEnabled?read('restaurant_top15',()=>ledgerStats(pool,ledgerSpecs.restaurantTop,since,['RESTAURANT'],access.fullBreakdown===true)):null,
   restaurantsEnabled&&access.newFinancial?read('restaurant_registration',()=>ledgerStats(pool,ledgerSpecs.restaurantRegistration,since,['RESTAURANT_REGISTRATION'],access.fullBreakdown===true)):null,
   access.newFinancial?read('color_orders',()=>ledgerStats(pool,ledgerSpecs.colors,since,restaurantsEnabled?['CRAFT_COLOR','RESTAURANT_COLOR']:['CRAFT_COLOR'],access.fullBreakdown===true)):null,
   eventsEnabled&&access.eventKinds.length?read('event_supply',()=>eventSupply(pool,since)):null,
   eventsEnabled&&access.newFinancial?read('event_orders',()=>ledgerStats(pool,ledgerSpecs.events,since,eventOrderKinds,access.fullBreakdown===true)):null
 ]);
 const scopedEvents=events?.filter(e=>access.eventKinds.includes(e.kind as 'hall'|'organizer'))??null;
 const restaurant=restaurantSupply&&restaurantTop?{...restaurantSupply,orders:restaurantTop[0]}:null;
 return {...data,supply,craftOrders,restaurant,restaurantSupply,events:scopedEvents,extraOrders:[...(restaurantTop&&!restaurant?[...restaurantTop]:[]),...(restaurantReg??[]),...(colors??[]),...(eventOrders??[])],
    unavailable,restaurantsEnabled,eventsEnabled,eventKinds:access.eventKinds,cities:db.cities.filter(c=>c.isActive).map(c=>({id:c.id,name:db.getLocalizedName(c,lang)})),
    professions:db.professions.map(p=>({id:p.id,name:db.getLocalizedName(p,lang)}))};
}
