import type {Pool,PoolClient} from 'pg';
import {Router,type RequestHandler,type Request} from 'express';
import {lockRestaurantTop15Tariffs,resolveRestaurantCampaigns,RestaurantTop15Error} from './top15.js';

const registration='masterboy_restaurant_top15.registration_tariffs',top='masterboy_restaurant_top15.city_config';
const color='masterboy_card_color.restaurant_city_prices',globalColor='masterboy_card_color.prices';
type Query=Pick<Pool|PoolClient,'query'>;
type PriceRow={cityId:string;registration:number;top15:number|null;color:number|null;registrationOverride:boolean;colorOverride:boolean};
type Patch={cityId:string;registration?:number;top15?:number;color?:number|null;expected?:PriceRow[];confirmPause?:unknown};
const own=(p:object,k:string)=>Object.prototype.hasOwnProperty.call(p,k);
class TariffError extends Error{constructor(readonly status:number,readonly code:string){super(code)}}
const fail=(status:number,code:string):never=>{throw new TariffError(status,code)};
const price=(value:unknown,min:number)=>typeof value==='number'&&Number.isSafeInteger(value)&&value>=min&&value<=10000000;
function parse(raw:unknown):Patch{
 if(!raw||typeof raw!=='object'||Array.isArray(raw))return fail(400,'RESTAURANT_TARIFF_INVALID');
 const p=raw as Patch;
 if(typeof p.cityId!=='string'||!/^([a-z0-9_-]{1,64}|\*)$/i.test(p.cityId)||
    !['registration','top15','color'].some(k=>own(p,k)) ||
    Object.keys(p).some(k=>!['cityId','registration','top15','color','expected','confirmPause'].includes(k)) ||
    (own(p,'registration')&&!price(p.registration,0)) || (own(p,'top15')&&!price(p.top15,0)) ||
    (own(p,'color')&&p.color!==null&&!price(p.color,1)) ||
    ((p.cityId==='*'||p.expected!==undefined)&&(!Array.isArray(p.expected)||p.expected.length>1000||p.expected.some(x=>!x||typeof x.cityId!=='string'
      ||typeof x.registrationOverride!=='boolean'||typeof x.colorOverride!=='boolean'||!price(x.registration,0)
      ||x.top15!==null&&!price(x.top15,0)||x.color!==null&&!price(x.color,1)))))return fail(400,'RESTAURANT_TARIFF_INVALID');
 return p;
}
async function check(q:Query,actor:string){
 if(!(await q.query("SELECT 1 FROM public.users WHERE id=$1 AND status='ACTIVE' AND 'SUPER_ADMIN'=ANY(roles::text[])",[actor])).rows.length)
  fail(403,'RESTAURANT_TARIFF_FORBIDDEN');
 const {rows:[r]}=await q.query(`SELECT to_regclass('${registration}') IS NOT NULL AND to_regclass('${color}') IS NOT NULL AS ready`);
 if(!r?.ready)fail(503,'RESTAURANT_TARIFF_UNAVAILABLE');
}
async function readTariffs(q:Query){
 return (await q.query<PriceRow>(`SELECT c.id AS "cityId",COALESCE(r.amount_minor,d.amount_minor) AS registration,
  t.amount_minor AS top15,CASE WHEN co.city_id IS NULL THEN cg.amount_minor ELSE co.amount_minor END AS color,
  (r.scope IS NOT NULL) AS "registrationOverride",(co.city_id IS NOT NULL) AS "colorOverride"
  FROM public.cities c CROSS JOIN ${registration} d CROSS JOIN ${globalColor} cg
  LEFT JOIN ${registration} r ON r.scope=c.id LEFT JOIN ${top} t ON t.city_id=c.id
  LEFT JOIN ${color} co ON co.city_id=c.id WHERE c.is_active AND d.scope='*' AND cg.kind='restaurant' ORDER BY c.id`)).rows;
}
export async function restaurantBulkTariffs(pool:Pool,actor:string){
 await check(pool,actor);
 return {cities:await readTariffs(pool)};
}
export async function saveRestaurantBulkTariffs(pool:Pool,actor:string,input:unknown){
 const p=parse(input), c=await pool.connect();
 try{
  await c.query('BEGIN');await check(c,actor);
  const {rows}=await c.query("SELECT id FROM public.cities WHERE is_active AND ($1='*' OR id=$1) ORDER BY id FOR SHARE",[p.cityId]);
  if(!rows.length)fail(404,'RESTAURANT_TARIFF_INVALID_CITY');
  if(p.registration!==undefined)await c.query(`SELECT scope FROM ${registration} WHERE scope='*' FOR UPDATE`);
  if(p.top15!==undefined)await lockRestaurantTop15Tariffs(c);
  if(p.color!==undefined)await c.query(`SELECT kind FROM ${globalColor} WHERE kind='restaurant' FOR UPDATE`);
  if(p.cityId==='*'||p.expected!==undefined){
   const current=(await readTariffs(c)).filter(r=>p.cityId==='*'||r.cityId===p.cityId),expected=new Map(p.expected!.map(x=>[x.cityId,x]));
   if(p.expected!.length!==current.length||expected.size!==current.length||current.some(x=>{
    const prior=expected.get(x.cityId);
    return !prior||(p.registration!==undefined&&(x.registration!==prior.registration||x.registrationOverride!==prior.registrationOverride))
     ||(p.top15!==undefined&&x.top15!==prior.top15)||(p.color!==undefined&&(x.color!==prior.color||x.colorOverride!==prior.colorOverride));
   }))fail(409,'RESTAURANT_TARIFFS_CHANGED');
  }
  if(p.registration!==undefined){
   if(p.cityId==='*')await c.query(`DELETE FROM ${registration} WHERE scope<>'*' AND scope IN (SELECT id FROM public.cities WHERE is_active)`);
   await c.query(`INSERT INTO ${registration}(scope,amount_minor) VALUES($1,$2) ON CONFLICT(scope) DO UPDATE SET amount_minor=excluded.amount_minor`,[p.cityId,p.registration]);
  }
  if(p.top15!==undefined){
   await resolveRestaurantCampaigns(c,p.cityId,p.top15,p.confirmPause);
   await c.query(`INSERT INTO ${top}(city_id,amount_minor,updated_by) SELECT id,$2,$3 FROM public.cities WHERE is_active AND ($1='*' OR id=$1) ORDER BY id
    ON CONFLICT(city_id) DO UPDATE SET amount_minor=excluded.amount_minor,updated_by=excluded.updated_by,updated_at=clock_timestamp()`,[p.cityId,p.top15,actor]);
  }
  if(p.color!==undefined){
   if(p.cityId==='*'){
    await c.query(`UPDATE ${globalColor} SET amount_minor=$1,updated_by=$2,updated_at=clock_timestamp() WHERE kind='restaurant'`,[p.color,actor]);
    await c.query(`DELETE FROM ${color} WHERE city_id IN (SELECT id FROM public.cities WHERE is_active)`);
   }else await c.query(`INSERT INTO ${color}(city_id,amount_minor,updated_by) VALUES($1,$2,$3)
    ON CONFLICT(city_id) DO UPDATE SET amount_minor=excluded.amount_minor,updated_by=excluded.updated_by,updated_at=clock_timestamp()`,[p.cityId,p.color,actor]);
  }
  await c.query('COMMIT');return {ok:true,affectedCities:rows.length};
 }catch(e){await c.query('ROLLBACK').catch(()=>{});throw e}finally{c.release()}
}
export function restaurantBulkTariffRouter(deps:{pool:()=>Pool;gate:RequestHandler;requireSuperAdmin:RequestHandler;checkConfigLock:RequestHandler;limit:(key:string,max:number,ms:number)=>boolean}){
 const r=Router();
 const action=(write:boolean):RequestHandler=>async(req:Request&{user?:{id:string}},res)=>{
  res.set('Cache-Control','no-store');
  const actor=req.user?.id;if(!actor){res.sendStatus(401);return;}
  if(write&&!deps.limit('restaurant-tariffs:'+actor,15,60000)){res.sendStatus(429);return;}
  try{res.json(await(write?saveRestaurantBulkTariffs(deps.pool(),actor,req.body):restaurantBulkTariffs(deps.pool(),actor)));}
  catch(e){
    if(e instanceof RestaurantTop15Error){res.status(e.status).json({code:e.code,...e.details});return;}
    res.status(e instanceof TariffError?e.status:503).json({code:e instanceof TariffError?e.code:'RESTAURANT_TARIFF_UNAVAILABLE'});}
 };
 r.get('/admin/restaurants/tariffs',deps.gate,deps.requireSuperAdmin,action(false));
 r.put('/admin/restaurants/tariffs',deps.gate,deps.requireSuperAdmin,deps.checkConfigLock,action(true));
 return r;
}
