import type {Pool} from 'pg';
import {storage} from './storage.js';
import {agentRole} from './agent-rules.js';
import {agentSecrets,safeAgentValue} from './agent-context.js';
import {restaurantRegistrationFee,restaurantRegistrationTableReady} from './restaurants/registration-commerce.js';
import {restaurantColorFees} from './card-color.js';
import type {User} from './types.js';

// Only server-authenticated actors may select a private projection. Client text,
// saved rules and shared-room invocations cannot supply a role or an owner id.
export async function readRestaurantAgentContext(pool:Pool,actor:User|null,request='',now=Date.now()) {
  const role=actor?agentRole(actor):null;
  if(actor&&!role)throw new Error('AGENT_ACCESS_DENIED');
  const scope=role==='SUPER_ADMIN'?'SUPER_ADMIN':role==='RESTAURANT_OWNER'?'RESTAURANT_OWNER':'PUBLIC';
  const page=Math.min(10000,Math.max(1,Number(request.match(/(?:page|გვერდი|страниц[аыу]?)\s*[:#]?\s*(\d+)/i)?.[1]||1)));
  const client=await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query('SET TRANSACTION READ ONLY');
    await client.query("SET LOCAL statement_timeout='3s'");
    if(scope!=='PUBLIC') {
      const verified=await client.query("SELECT id FROM public.users WHERE id=$1 AND status='ACTIVE' AND $2=ANY(roles::text[])",[actor!.id,scope]);
      if(!verified.rows.length)throw new Error('AGENT_ACCESS_DENIED');
    }
    await client.query("SELECT set_config('masterboy.restaurant_owner_id',$1,true),set_config('masterboy.restaurant_staff_id',$2,true)",
      [scope==='RESTAURANT_OWNER'?actor!.id:'',scope==='SUPER_ADMIN'?actor!.id:'']);
    const pricing=await client.query(`SELECT c.city_id,c.amount_minor,c.campaign_starts_at,c.campaign_ends_at,
      CASE WHEN c.campaign_id IS NOT NULL AND clock_timestamp()>=c.campaign_starts_at AND clock_timestamp()<c.campaign_ends_at
        THEN GREATEST(0,c.campaign_limit-(SELECT count(*)::int FROM masterboy_restaurant_top15.orders o WHERE o.city_id=c.city_id AND o.campaign_id=c.campaign_id)) ELSE 0 END AS campaign_available,
      (SELECT count(*)::int FROM masterboy_restaurant_top15.orders o WHERE o.city_id=c.city_id AND
        ((o.state='ACTIVE' AND o.ends_at>clock_timestamp()) OR (o.state='PENDING' AND (o.bank_id IS NOT NULL OR o.created_at>clock_timestamp()-interval '15 minutes')))) AS occupied
      FROM masterboy_restaurant_top15.city_config c JOIN public.cities city ON city.id=c.city_id WHERE city.is_active=true ORDER BY c.city_id LIMIT 100`);
    const venues=await client.query(`SELECT r.id,r.city_id,r.name,r.address,r.phone,r.business_kind,left(r.description,500) AS description,r.status,r.owner_user_id,u.phone AS owner_phone,
      EXISTS(SELECT 1 FROM masterboy_restaurant_top15.orders o WHERE o.restaurant_id=r.id AND o.city_id=r.city_id AND o.state='ACTIVE' AND o.ends_at>clock_timestamp()) AS is_top15,
      count(*) OVER()::int AS total
      FROM public.restaurants r JOIN public.users u ON u.id=r.owner_user_id JOIN public.cities c ON c.id=r.city_id
      WHERE to_jsonb(r)->>'registration_removed_at' IS NULL AND CASE WHEN $1::boolean THEN true WHEN $2::varchar IS NOT NULL THEN r.owner_user_id=$2 ELSE (r.status='ACTIVE' AND c.is_active=true AND u.status='ACTIVE' AND 'RESTAURANT_OWNER'=ANY(u.roles::text[])) END
      ORDER BY r.created_at DESC,r.id LIMIT 26 OFFSET $3`,[scope==='SUPER_ADMIN',scope==='RESTAURANT_OWNER'?actor!.id:null,(page-1)*25]);
    const rows=venues.rows.slice(0,25),ids=rows.map(r=>r.id);
    const dishes=ids.length?await client.query(`SELECT d.restaurant_id,d.name,left(d.description,300) AS description,d.price_tetri,d.is_available FROM public.restaurant_dishes d
      JOIN public.restaurants r ON r.id=d.restaurant_id WHERE d.restaurant_id=ANY($1::varchar[])
        AND (r.owner_user_id=$2 OR (d.is_available=true AND r.status='ACTIVE'))
      ORDER BY d.restaurant_id,d.display_order,d.id LIMIT 51`,[ids,scope==='RESTAURANT_OWNER'?actor!.id:null]):{rows:[]};
    const orders=scope==='PUBLIC'?{rows:[]}:await client.query(`SELECT o.id,o.restaurant_id,o.city_id,o.slot,o.amount_minor,o.state,o.starts_at,o.ends_at,o.created_at,
      o.gross_minor,o.refunded_minor,o.review_reason, count(*) OVER()::int AS total
      FROM masterboy_restaurant_top15.orders o JOIN public.restaurants r ON r.id=o.restaurant_id
      WHERE ($1::boolean OR r.owner_user_id=$2) ORDER BY o.created_at DESC,o.id LIMIT 101 OFFSET $3`,
      [scope==='SUPER_ADMIN',scope==='RESTAURANT_OWNER'?actor!.id:null,(page-1)*100]);
    const cityIds=(await client.query('SELECT id FROM public.cities WHERE is_active ORDER BY id LIMIT 100')).rows.map(r=>r.id as string);
    const registrationPricing=[];
    if(await restaurantRegistrationTableReady(client))for(const cityId of cityIds) registrationPricing.push({cityId,amountMinor:await restaurantRegistrationFee(client,cityId),currency:'GEL'});
    const colorReady=(await client.query("SELECT to_regclass('masterboy_card_color.prices') IS NOT NULL AS ready")).rows[0]?.ready;
    const colorPricing=colorReady?await restaurantColorFees(client,cityIds):[];
    const records={
      state:'AVAILABLE',scope,checkedAt:new Date(now).toISOString(),registrationPricing,colorPricing,
      pricing:pricing.rows.map(r=>({cityId:r.city_id,amountMinor:r.amount_minor,currency:'GEL',durationDays:30,
        freeCampaign:{availableActivations:r.campaign_available,startsAt:r.campaign_starts_at,endsAt:r.campaign_ends_at},
        occupied:r.occupied,freeSlots:Math.max(0,15-r.occupied)})),
      restaurants:{items:rows.map(r=>({id:r.id,cityId:r.city_id,name:r.name,businessKind:r.business_kind??null,address:r.address,description:r.description,status:r.status,isTop15:r.is_top15,
        ...(scope!=='PUBLIC'?{phone:r.phone,ownerUserId:r.owner_user_id,...(scope==='SUPER_ADMIN'?{ownerPhone:r.owner_phone}:{})}:{}),
        menu:dishes.rows.slice(0,50).filter(d=>d.restaurant_id===r.id).map(d=>({name:d.name,description:d.description,priceTetri:d.price_tetri,isAvailable:d.is_available}))})),
        page,pageSize:25,total:venues.rows[0]?.total??0,hasMore:venues.rows.length>25,menuHasMore:dishes.rows.length>50,
        menuScope:scope==='RESTAURANT_OWNER'?'Own menu including unavailable dishes':'Published available menus only; unpublished menus are not supplied'},
      orders:{items:orders.rows.slice(0,100).map(o=>({id:o.id,restaurantId:o.restaurant_id,cityId:o.city_id,slot:o.slot,amountMinor:o.amount_minor,currency:'GEL',
        state:o.state,startsAt:o.starts_at,endsAt:o.ends_at,createdAt:o.created_at,grossMinor:o.gross_minor,refundedMinor:o.refunded_minor,reviewReason:o.review_reason,
        remainingSeconds:o.ends_at?Math.max(0,Math.floor((new Date(o.ends_at).getTime()-now)/1000)):null})),
        page,pageSize:100,total:orders.rows[0]?.total??0,hasMore:orders.rows.length>100},
    };
    await client.query('COMMIT');
    // Explicit columns above exclude checkout URLs, bank ids, auth proofs and
    // credentials. Existing redaction also applies to untrusted descriptions.
    return safeAgentValue(JSON.parse(JSON.stringify(records)),agentSecrets());
  } catch(error) {
    await client.query('ROLLBACK').catch(()=>{});
    throw error;
  } finally {client.release();}
}

export async function restaurantAgentContext(actor:User|null=null,request='') {
  if(process.env.RESTAURANTS_ENABLED!=='true')return {state:'DISABLED'};
  try{return await readRestaurantAgentContext(storage.extensionDatabase(),actor,request);}
  catch{return {state:'UNAVAILABLE',notice:'Current restaurant records could not be verified. Do not invent records, prices or payment status.'};}
}

