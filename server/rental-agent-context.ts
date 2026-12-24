import type {Pool} from 'pg';
import {db} from './db.js';
import {storage} from './storage.js';
import {agentSecrets,safeAgentValue} from './agent-context.js';
import {activeEventOwnerSql,listEvents,publiclyAvailableSql,settlementSearchKey} from './events/repository.js';
import {eventOwnerModeEnabled} from './events/service-integration.js';
import {rentalRegions,parseRentalSearch,rentalCost,rentalNights} from './shared/holiday-rental.js';
import type {Language,User} from './types.js';
import type {EventKind} from './events/model.js';

const kinds:EventKind[]=['hall','organizer'];
const productName=(kind:string)=>kind==='hall'?'apartment':'holiday_home';
const parseKind=(value:unknown)=>value==='apartment'?'hall':value==='holiday_home'?'organizer':undefined;
type ManagementLookup={query?:string;kind?:EventKind;cityId?:string;page:number};
const scopeNotice='All counts represent the selected verified scope. Details are paginated; missing/unavailable is never zero.';
export async function readRentalAgentContext(pool:Pool,actor:User|null,request='',lang:Language='ka',now=Date.now(),lookup?:ManagementLookup){
  const requested=actor?.status==='ACTIVE'?(actor.roles.includes('SUPER_ADMIN')?'SUPER_ADMIN':actor.roles.includes('ADMIN')?'ADMIN':actor.roles.includes('EVENT_OWNER')?'EVENT_OWNER':'PUBLIC'):'PUBLIC';
  if(actor?.status!=='ACTIVE'&&actor)throw Error('AGENT_ACCESS_DENIED');
  const client=await pool.connect();
  try{
    await client.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
    await client.query("SET LOCAL statement_timeout='4s'");
    if(requested!=='PUBLIC'){
      const verified=await client.query("SELECT id FROM public.users WHERE id=$1 AND status='ACTIVE' AND $2=ANY(roles::text[])",[actor!.id,requested]);
      if(!verified.rows.length)throw Error('AGENT_ACCESS_DENIED');
    }
    const allowed=requested==='ADMIN'?(await client.query<{kind:EventKind}>('SELECT kind FROM masterboy_events.staff_scopes WHERE user_id=$1 AND enabled=true',[actor!.id])).rows.map(r=>r.kind).filter(k=>kinds.includes(k)):kinds;
    const scope=requested==='ADMIN'&&!allowed.length?'PUBLIC':requested;
    const qKinds=scope==='PUBLIC'?kinds:allowed;
    const owner=scope==='EVENT_OWNER'?actor!.id:null;
    const page=lookup?.page??Math.min(10000,Math.max(1,Number(request.match(/(?:page|გვერდი|страниц[аыу]?)\s*[:#]?\s*(\d+)/i)?.[1]||1)));
    const base=' FROM masterboy_events.listings l JOIN masterboy_events.businesses b ON b.id=l.business_id LEFT JOIN public.users u ON u.id=b.owner_user_id ';
    const filter=scope==='PUBLIC'?`l.kind=ANY($1::varchar[]) AND ($2::varchar IS NULL) AND ${publiclyAvailableSql} AND ${activeEventOwnerSql} AND EXISTS(SELECT 1 FROM public.cities c WHERE c.is_active AND c.id=ANY(l.city_ids))`:'l.kind=ANY($1::varchar[]) AND ($2::varchar IS NULL OR b.owner_user_id=$2)';
    const lookupClause=' AND ($3::text IS NULL OR strpos(lower(b.name),lower($3))>0 OR strpos(lower(l.title),lower($3))>0 OR strpos(lower(l.rental_details->>\'settlement\'),lower($3))>0 OR b.owner_user_id=$3 OR l.id::text=$3) AND ($4::varchar IS NULL OR l.kind=$4) AND ($5::varchar IS NULL OR $5=ANY(l.city_ids))';
    const selectedFilter=filter+lookupClause;
    const args=[qKinds,owner,lookup?.query??null,lookup?.kind??null,lookup?.cityId??null];
    const publicVisible=`(${publiclyAvailableSql} AND ${activeEventOwnerSql} AND EXISTS(SELECT 1 FROM public.cities c WHERE c.is_active AND c.id=ANY(l.city_ids)))`;
    const registeredSql=`EXISTS(SELECT 1 FROM masterboy_events.entitlements e JOIN masterboy_events.listings paid ON paid.id=e.listing_id WHERE paid.business_id=l.business_id AND paid.kind=l.kind AND e.product='registration' AND e.city_id='' AND e.expires_at>now())`;
    const topReservedSql=`EXISTS(SELECT 1 FROM masterboy_events.entitlements e WHERE e.listing_id=l.id AND e.product='top15' AND e.expires_at>now())`;
    const topLivePaidSql=`EXISTS(SELECT 1 FROM masterboy_events.entitlements e JOIN masterboy_events.orders o ON o.id=e.order_id WHERE e.listing_id=l.id AND e.product='top15' AND e.expires_at>now() AND o.environment='live' AND o.amount_minor>0 AND o.state='ACTIVE')`;
    const records=await client.query(`SELECT l.id,l.kind,l.title,l.city_ids,l.status,l.owner_hidden,l.capacity,b.id AS business_id,b.name AS business_name,
       l.rental_details->>'region' AS region,l.rental_details->>'settlement' AS settlement,
       (l.rental_details->>'nightlyMinor')::int AS nightly_minor,COALESCE((l.rental_details->>'oneTimeFeeMinor')::int,0) AS fee_minor,COALESCE((l.rental_details->>'depositMinor')::int,0) AS deposit_minor,
       l.rental_details->>'openFrom' AS open_from,l.rental_details->>'openUntil' AS open_until,l.rental_details->'blockedDates' AS blocked_dates,
       ${publicVisible} AS publicly_visible,
       ${registeredSql} AS registered,
       (SELECT max(expires_at)::text FROM masterboy_events.entitlements e WHERE e.listing_id=l.id AND e.product='top15' AND e.expires_at>now()) AS top15_expires_at,
       (SELECT max(expires_at)::text FROM masterboy_events.entitlements e WHERE e.listing_id=l.id AND e.product='color' AND e.expires_at>now()) AS color_expires_at,
       b.owner_user_id,u.status AS owner_status,count(*) OVER()::int AS total
       ${base} WHERE ${selectedFilter} ORDER BY l.created_at DESC,l.id LIMIT 26 OFFSET $6`,[...args,(page-1)*25]);
    const aggregate=(await client.query(`SELECT count(*)::int AS listings,count(DISTINCT b.owner_user_id)::int AS hosts,count(DISTINCT b.id)::int AS businesses,
       count(DISTINCT b.owner_user_id) FILTER (WHERE u.status='ACTIVE' AND 'EVENT_OWNER'=ANY(u.roles::text[]))::int AS active_host_accounts,
       count(DISTINCT b.owner_user_id) FILTER (WHERE u.status='BLOCKED')::int AS blocked_host_accounts,
       count(DISTINCT b.owner_user_id) FILTER (WHERE u.status='DELETED')::int AS deleted_host_accounts,
       count(*) FILTER (WHERE b.owner_user_id IS NULL)::int AS staff_managed_listings,
       count(*) FILTER (WHERE ${registeredSql})::int AS registered_listings,
       count(*) FILTER (WHERE b.owner_user_id IS NOT NULL AND NOT (${registeredSql}))::int AS unregistered_host_listings,
       count(*) FILTER (WHERE ${topReservedSql})::int AS active_top15_reserved_listings,
       count(*) FILTER (WHERE (${topReservedSql}) AND NOT ${publicVisible})::int AS nonvisible_reserved_listings,
       count(*) FILTER (WHERE ${topLivePaidSql})::int AS active_live_paid_top15_listings,
       count(*) FILTER(WHERE ${publicVisible})::int AS visible_listings,count(*) FILTER(WHERE l.status='DRAFT')::int AS draft_listings,
       count(*) FILTER(WHERE l.status='BLOCKED')::int AS blocked_listings,count(*) FILTER(WHERE l.owner_hidden)::int AS hidden_listings
       ${base} WHERE ${selectedFilter}`,args)).rows[0];
    const breakdown=(await client.query(`SELECT l.kind,l.city_ids[1] AS city_id,count(*)::int AS listings,count(DISTINCT b.owner_user_id)::int AS hosts,
       count(*) FILTER(WHERE ${publicVisible})::int AS visible_listings,count(*) FILTER(WHERE l.status='DRAFT')::int AS draft_listings,
       count(*) FILTER(WHERE l.status='BLOCKED')::int AS blocked_listings
       ${base} WHERE ${selectedFilter} GROUP BY l.kind,l.city_ids[1] ORDER BY l.kind,l.city_ids[1]`,args)).rows.map(({kind,...r})=>({propertyType:productName(kind),...r}));
    const pricing=(await client.query(`SELECT d.kind,d.product,c.id AS city_id,COALESCE(t.amount_minor,d.amount_minor) AS amount_minor,s.sms_enabled
       FROM masterboy_events.tariffs d JOIN masterboy_events.service_settings s ON s.kind=d.kind CROSS JOIN public.cities c
       LEFT JOIN masterboy_events.tariffs t ON t.kind=d.kind AND t.product=d.product AND t.city_id=c.id
       WHERE d.city_id='' AND c.is_active AND d.kind=ANY($1::varchar[]) ORDER BY d.kind,c.id,d.product`,[kinds])).rows.map(({kind,...r})=>({propertyType:productName(kind),...r,currency:'GEL'}));
    const campaigns=(await client.query(`SELECT c.kind,c.city_id,c.starts_at,c.ends_at,c.enabled,c.claim_limit,
      (SELECT count(*)::int FROM masterboy_events.top15_campaign_claims a WHERE a.campaign_id=c.id) AS used,
      (SELECT count(DISTINCT listing_id)::int FROM (
        SELECT listing_id FROM masterboy_events.entitlements e WHERE e.kind=c.kind AND e.city_id=c.city_id AND e.product='top15' AND e.expires_at>now()
        UNION SELECT listing_id FROM masterboy_events.orders o WHERE o.kind=c.kind AND o.city_id=c.city_id AND o.product='top15' AND o.state IN ('PENDING','REVIEW')
      ) occupied) AS occupied
      FROM masterboy_events.top15_campaigns c JOIN public.cities city ON city.id=c.city_id
      WHERE c.is_current AND city.is_active AND ($1::boolean OR (c.enabled AND c.starts_at<=now() AND c.ends_at>now())) ORDER BY c.kind,c.city_id`,[scope==='SUPER_ADMIN'])).rows.map(({kind,city_id,starts_at,ends_at,enabled,claim_limit,used,occupied})=>({propertyType:productName(kind),cityId:city_id,startsAt:starts_at,endsAt:ends_at,enabled,budgetAvailable:used<claim_limit,slotAvailable:occupied<15,...(scope==='SUPER_ADMIN'?{limit:claim_limit,used,occupied}:{}),amountMinor:0}));
    const privateFinance=scope==='SUPER_ADMIN'||scope==='EVENT_OWNER';
    const orderFilter=selectedFilter;
    const orders=privateFinance?(await client.query(`SELECT o.id,o.listing_id,o.kind,o.city_id,o.product,o.state,o.amount_minor,o.environment,o.settled_minor,o.refunded_minor,o.created_at,o.paid_at,count(*) OVER()::int AS total
        FROM masterboy_events.orders o JOIN masterboy_events.listings l ON l.id=o.listing_id JOIN masterboy_events.businesses b ON b.id=l.business_id
        WHERE ${orderFilter} ORDER BY o.created_at DESC,o.id LIMIT 101 OFFSET $6`,[...args,(page-1)*100])).rows:[];
    const orderTotals=privateFinance?(await client.query(`SELECT o.kind,o.product,o.state,o.environment,count(*)::int AS orders,sum(o.amount_minor)::bigint AS amount_minor,
         sum(o.settled_minor)::bigint AS settled_minor,sum(o.refunded_minor)::bigint AS refunded_minor
       FROM masterboy_events.orders o JOIN masterboy_events.listings l ON l.id=o.listing_id JOIN masterboy_events.businesses b ON b.id=l.business_id
       WHERE ${orderFilter} GROUP BY o.kind,o.product,o.state,o.environment ORDER BY o.kind,o.product,o.state,o.environment`,args)).rows.map(({kind,...r})=>({propertyType:productName(kind),...r})):undefined;
    await client.query('COMMIT');
    const mapped=records.rows.slice(0,25).map(({kind,owner_user_id,owner_status,business_id,business_name,total,...r})=>scope==='PUBLIC'?{
      propertyType:productName(kind),id:r.id,title:r.title,cityIds:r.city_ids,capacity:r.capacity,region:r.region,settlement:r.settlement,nightlyMinor:r.nightly_minor,oneTimeFeeMinor:r.fee_minor,depositMinor:r.deposit_minor,openFrom:r.open_from,openUntil:r.open_until,blockedDates:r.blocked_dates,isTop15:!!r.top15_expires_at,
    }:{propertyType:productName(kind),...r,businessId:business_id,hostName:business_name,ownerStatus:owner_status,...(scope==='SUPER_ADMIN'||scope==='EVENT_OWNER'?{ownerUserId:owner_user_id}:{})});
    // No private bank records, phone numbers, emails, payment URLs, address/coordinates,
    // raw gallery data or credentials enter the provider context.
    const result={state:'AVAILABLE',scope,checkedAt:new Date(now).toISOString(),notice:scopeNotice,
      service:'Holiday rentals: apartments and holiday homes/cottages; direct contact, no platform booking',
      ...(lookup?{selection:'Exact matching subset; not platform totals'}:{}),
      regionCatalog:rentalRegions.map(r=>({id:r[0],name:r[lang==='ka'?1:lang==='ru'?2:3]})),
      pricing,publicCampaigns:campaigns,aggregate:scope==='PUBLIC'?{visibleListings:aggregate.visible_listings}:aggregate,
      breakdown:scope==='PUBLIC'?breakdown.map(({propertyType,city_id,visible_listings})=>({propertyType,cityId:city_id,visibleListings:visible_listings})):breakdown,
      properties:{items:mapped,page,pageSize:25,total:aggregate.listings,hasMore:page*25<aggregate.listings},
      ...(privateFinance?{orders:{items:orders.slice(0,100).map(({kind,total,...r})=>({propertyType:productName(kind),...r,currency:'GEL'})),page,pageSize:100,total:orderTotals!.reduce((n,r)=>n+r.orders,0),hasMore:page*100<orderTotals!.reduce((n,r)=>n+r.orders,0)},orderTotals}:{}),
    };
    return safeAgentValue(JSON.parse(JSON.stringify(result)),agentSecrets());
  }catch(e){await client.query('ROLLBACK').catch(()=>{});throw e;}finally{client.release();}
}
export async function rentalAgentContext(actor:User|null,request:string,lang:Language){
  if(!eventOwnerModeEnabled())return {state:'DISABLED',service:'Holiday rentals'};
  try{
    const context=await readRentalAgentContext(storage.extensionDatabase(),actor,request,lang);
    const operations=await storage.operationSwitches.read().then(state=>({registrationPaused:state.registration.paused,purchasesPaused:state.purchase.paused}),()=>({registrationPaused:null,purchasesPaused:null}));
    return {...context,operations};
  }
  catch{return {state:'UNAVAILABLE',notice:'Current holiday rental records cannot be verified. Do not infer no listings or prices.'};}
}

const searchCopy={
 ka:{unavailable:'ბინების მიმდინარე მონაცემები ვერ გადავამოწმე. სცადეთ ძებნა „ბინები დასასვენებლად“ განყოფილებაში.',invalid:'მიუთითეთ ადგილი. თარიღების მითითების შემთხვევაში შეიყვანეთ ორივე სწორი თარიღი.',none:'მითითებული პირობებით საჯარო თავისუფალი ბინა ვერ მოიძებნა.',night:'ღამე',fee:'ერთჯერადი საფასური',deposit:'დასაბრუნებელი დეპოზიტი',total:'სულ ქირა და ერთჯერადი საფასური',dates:'ჩასვლა → გასვლა',nights:'ღამე',guests:'სტუმარი',more:'დამატებითი შედეგები მოძებნეთ ბინების განყოფილებაში.',note:'ეს არის გამქირავებლის მითითებული ხელმისაწვდომობა. დაჯავშნა არ შესრულებულა; დასადასტურებლად დაუკავშირდით გამქირავებელს.'},
 ru:{unavailable:'Не удалось проверить актуальные данные. Повторите поиск в разделе жилья для отдыха.',invalid:'Укажите место. Если нужны даты, укажите обе корректные даты.',none:'По этим условиям публичных доступных объектов не найдено.',night:'ночь',fee:'разовый сбор',deposit:'возвратный депозит',total:'всего аренда и разовый сбор',dates:'Заезд → выезд',nights:'ночей',guests:'гостей',more:'Другие результаты в разделе жилья для отдыха.',note:'Доступность указана хозяином. Бронь не сделана; свяжитесь с хозяином для подтверждения.'},
 en:{unavailable:'I could not verify current holiday rental data. Try the Holiday rentals directory.',invalid:'Please provide a valid location; if dates are specified, provide both valid dates.',none:'No available published rentals match these criteria.',night:'night',fee:'one-time fee',deposit:'refundable deposit',total:'total rent plus fee',dates:'Check-in → check-out',nights:'nights',guests:'guests',more:'Find additional matches in Holiday rentals.',note:'Availability is host-entered. Nothing has been booked; contact the host to confirm.'}
};
export async function publicRentalSearchReply(raw:string,lang:Language,pool?:Pool):Promise<string|null>{
  let plan:any;try{plan=JSON.parse(raw.trim().replace(/^\x60\x60\x60(?:json)?\s*|\s*\x60\x60\x60$/gi,''));}catch{return null;}
  if(plan?.type!=='rental_search')return null;
  const t=searchCopy[lang];
  if(!eventOwnerModeEnabled())return t.unavailable;
  if(Object.keys(plan).some(k=>!['type','kind','cityId','region','settlement','from','until','guests','maxMinor'].includes(k))||
     plan.kind!==undefined&&!parseKind(plan.kind)||plan.cityId!==undefined&&(typeof plan.cityId!=='string'||!db.cities.some(c=>c.id===plan.cityId&&c.isActive))||
     (!plan.cityId&&!plan.region&&!(typeof plan.settlement==='string'&&plan.settlement.trim()))||
     plan.settlement!==undefined&&(typeof plan.settlement!=='string'||!plan.settlement.trim()||/[\u0000-\u001f\u007f]/u.test(plan.settlement))||
     plan.guests!==undefined&&(!Number.isSafeInteger(plan.guests)||plan.guests<1||plan.guests>100)||
     plan.maxMinor!==undefined&&(!Number.isSafeInteger(plan.maxMinor)||plan.maxMinor<1||plan.maxMinor>10000000))return t.invalid;
  const filters=parseRentalSearch({...plan,...(plan.guests!==undefined?{guests:String(plan.guests)}:{}),...(plan.maxMinor!==undefined?{maxMinor:String(plan.maxMinor)}:{})});
  if(!filters)return t.invalid;
  try{
    const keys=filters.settlement?new Set([settlementSearchKey(filters.settlement)]):undefined;
    // Use official multilingual city aliases as well as transliteration, while
    // retaining the explicit settlement limitation (tariff cities cover villages).
    if(keys){
      const matching=db.cities.filter(c=>c.isActive&&Object.values(c.name).some(name=>keys.has(settlementSearchKey(name))));
      for(const city of matching)for(const name of Object.values(city.name))keys.add(settlementSearchKey(name));
      keys.delete('');
      if(!keys.size)return t.invalid;
    }
    const found=await listEvents(pool??storage.extensionDatabase(),{kind:parseKind(plan.kind),cityId:plan.cityId,ownerFilter:true,search:filters,jarvisRank:true,...(keys?{jarvisSettlementKeys:[...keys]}:{})});
    if(!found.listings.length)return t.none;
    const amount=(v:number)=>(v/100).toFixed(2)+' GEL';
    const output=found.listings.slice(0,5).map(row=>{
      const r=row.rentalDetails!,cost=filters.from&&filters.until?rentalCost(r,rentalNights(filters.from,filters.until)):null;
      const money=[amount(r.nightlyMinor)+' / '+t.night, ...(r.oneTimeFeeMinor?[t.fee+': '+amount(r.oneTimeFeeMinor)]:[]), ...(r.depositMinor?[t.deposit+': '+amount(r.depositMinor)]:[]), ...(cost?[t.total+': '+amount(cost.lodgingMinor)]:[])];
      return [row.title,r.settlement,...(row.capacity?[String(row.capacity)+' '+t.guests]:[]), ...money,row.phone].join(' · ');
    });
    return [...(filters.from&&filters.until?[t.dates+': '+filters.from+' → '+filters.until+' ('+rentalNights(filters.from,filters.until)+' '+t.nights+')']:[]),...output,...(found.hasMore||found.listings.length>5?[t.more]:[]),t.note].join('\n');
  }catch{return t.unavailable;}
}

/** An actual named management query is interpreted by the model, then verified
 * against the caller and current SQL records. No role/SQL from the model is trusted. */
export async function managedRentalLookupReply(raw:string,lang:Language,actor:User,pool?:Pool):Promise<string|null>{
  let plan:any;try{plan=JSON.parse(raw.trim().replace(/^\x60\x60\x60(?:json)?\s*|\s*\x60\x60\x60$/gi,''));}catch{return null;}
  if(plan?.type!=='rental_management_lookup')return null;
  const t={
    ka:{invalid:'მიუთითეთ განსახილველი გამქირავებლის ან განცხადების სახელი, დასახლება, ქალაქი ან საცხოვრებლის ტიპი.',denied:'ამ მონაცემებზე დაშვება არ გაქვთ.',none:'ამ დაშვების ფარგლებში შესაბამისი ჩანაწერი ვერ მოიძებნა.',match:'შესაბამისი განცხადებები',host:'გამქირავებელი',status:'სტატუსი',reg:'რეგისტრაცია',on:'აქტიურია',off:'არ არის აქტიური',visible:'საჯაროდ ჩანს',hidden:'საჯაროდ არ ჩანს',top:'TOP 15 ვადა',color:'ფერის ვადა',more:'დარჩენილი შედეგებისთვის მოითხოვეთ შემდეგი გვერდი.',payment:'შეკვეთები',night:'ღამე'},
    ru:{invalid:'Укажите имя хозяина, название объявления, населённый пункт, город или тип жилья.',denied:'У вас нет доступа к этим данным.',none:'В пределах вашего доступа подходящих записей не найдено.',match:'Найденные объявления',host:'Хозяин',status:'Статус',reg:'Регистрация',on:'активна',off:'не активна',visible:'публично',hidden:'не опубликовано',top:'TOP 15 до',color:'Цвет до',more:'Запросите следующую страницу для остальных результатов.',payment:'Заказы',night:'ночь'},
    en:{invalid:'Please specify the host, property title, settlement, city or property type.',denied:'You do not have access to those records.',none:'No matching records within your verified access.',match:'Matching listings',host:'Host',status:'Status',reg:'Registration',on:'active',off:'inactive',visible:'publicly visible',hidden:'not publicly visible',top:'TOP 15 expires',color:'Color expires',more:'Request the next page for other matching records.',payment:'Orders',night:'night'}
  }[lang];
  if(!eventOwnerModeEnabled())return searchCopy[lang].unavailable;
  if(actor.status!=='ACTIVE'||!actor.roles.some(r=>r==='SUPER_ADMIN'||r==='ADMIN'||r==='EVENT_OWNER'))return t.denied;
  if(Object.keys(plan).some(k=>!['type','query','kind','cityId','page'].includes(k))||plan.query!==undefined&&(typeof plan.query!=='string'||!plan.query.trim()||plan.query.length>120)||
     plan.kind!==undefined&&!parseKind(plan.kind)||plan.cityId!==undefined&&(typeof plan.cityId!=='string'||!db.cities.some(c=>c.id===plan.cityId))||
     plan.page!==undefined&&(!Number.isInteger(plan.page)||plan.page<1||plan.page>10000)||(!plan.query&&!plan.kind&&!plan.cityId&&plan.page===undefined))return t.invalid;
  try{
    const context=await readRentalAgentContext(pool??storage.extensionDatabase(),actor,'',lang,Date.now(),{query:plan.query?.trim(),kind:parseKind(plan.kind),cityId:plan.cityId,page:plan.page??1});
    if(context.scope==='PUBLIC')return t.denied;
    const rows=context.properties.items;
    if(!rows.length)return t.none;
    const translateStatus=(status:string)=>({ka:{DRAFT:'მონახაზი',APPROVED:'დამტკიცებულია',BLOCKED:'დაბლოკილია'},ru:{DRAFT:'Черновик',APPROVED:'Одобрено',BLOCKED:'Заблокировано'},en:{DRAFT:'Draft',APPROVED:'Approved',BLOCKED:'Blocked'}}[lang][status as 'DRAFT'|'APPROVED'|'BLOCKED']??status);
    const localDate=(str:string)=>new Intl.DateTimeFormat(lang==='ka'?'ka-GE':lang==='ru'?'ru-RU':'en-GB',{timeZone:'Asia/Tbilisi',dateStyle:'medium'}).format(new Date(str));
    const details=rows.map((r:any)=>[r.title,t.host+': '+r.hostName,r.settlement,t.status+': '+translateStatus(r.status),t.reg+': '+(r.registered?t.on:t.off),r.publicly_visible?t.visible:t.hidden,
      (r.nightly_minor/100).toFixed(2)+' GEL/'+t.night,...(r.top15_expires_at?[t.top+': '+localDate(r.top15_expires_at)]:[]),...(r.color_expires_at?[t.color+': '+localDate(r.color_expires_at)]:[])].join(' · '));
    const orderTotals=context.orderTotals??[];
    const orders=context.orders?.total??0;
    const financial=context.orders?[t.payment+': '+orders,...orderTotals.map((r:any)=>[r.propertyType,r.product,r.state,r.environment??'FREE',r.orders,((Number(r.settled_minor)-Number(r.refunded_minor))/100).toFixed(2)+' GEL (settled − refunded)'].join(' · '))]:[];
    return [t.match+': '+context.properties.total,...details,...financial,...(context.properties.hasMore?[t.more]:[])].join('\n');
  }catch{return searchCopy[lang].unavailable;}
}
