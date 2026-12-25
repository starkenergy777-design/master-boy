import {Router,type Request,type Response,type RequestHandler} from 'express';
import {randomBytes,randomUUID} from 'node:crypto';
import {db,hashPassword} from '../db.js';
import {issueSession} from '../browser-session.js';
import {storage} from '../storage.js';
import type {User} from '../types.js';
import {
  RestaurantOwnerError,parseRestaurantInput,parseDishInput,
  getOwnedRestaurant,updateOwnedRestaurant,listOwnedDishes,createOwnedDish,updateOwnedDish,removeOwnedDish,
  listManagedRestaurants,setManagedRestaurantStatus,
} from './owner.js';
import type {PoolClient} from 'pg';
import {prepareRestaurantRegistration,openRestaurantRegistrationCheckout,readRestaurantRegistrationOrder,restaurantRegistrationTariffs,saveRestaurantRegistrationTariff,restaurantRegistrationFee} from './registration-commerce.js';
import type {ExistingRestaurantBogGateway} from './top15-bank.js';
import {setRestaurantTop15Prices,RestaurantTop15Error} from './top15.js';
import {RegistrationSmsError} from '../registration-sms.js';

type AuthRequest = Request & {user?:User};
type RateLimit = (key:string,limit:number,windowMs:number)=>boolean;
type RetirePhoto = (client:PoolClient,ownerId:string,dishId:string,url:string|null)=>Promise<void>;

export const restaurantsEnabled=()=>process.env.RESTAURANTS_ENABLED==='true';
export const restaurantGate:RequestHandler=(_req,res,next)=>{
  res.locals.runtimeSnapshotHandled=true;
  res.set('Cache-Control','no-store');
  if(!restaurantsEnabled())return res.status(404).json({code:'RESTAURANTS_DISABLED'});
  next();
};
export function canonicalRestaurantPhone(input:unknown) {
  if(typeof input!=='string'||input.length>32||!/^[0-9+ ()-]+$/.test(input))return null;
  const digits=input.replace(/\D/g,'');
  if(/^5\d{8}$/.test(digits))return '+995'+digits;
  if(/^9955\d{8}$/.test(digits))return '+'+digits;
  return null;
}
const validId=(id:string)=>/^[a-z0-9_-]{1,64}$/i.test(id);
async function respond(res:Response,action:()=>Promise<unknown>,status=200) {
  try{return res.status(status).json(await action());}
  catch(error){
    if(error instanceof RestaurantOwnerError||error instanceof RestaurantTop15Error)return res.status(error.status).json({code:error.code,...(error instanceof RestaurantTop15Error?error.details:{})});
    if((error as {code?:string})?.code==='23505')return res.status(409).json({code:'PHONE_ALREADY_USED'});
    return res.status(503).json({code:'RESTAURANT_SERVICE_UNAVAILABLE'});
  }
}
export const requireRestaurantOwner=(auth:RequestHandler):RequestHandler=> (req:AuthRequest,res,next)=>{
  auth(req,res,()=>{
    if(!req.user?.roles.includes('RESTAURANT_OWNER'))return res.status(403).json({code:'RESTAURANT_OWNER_REQUIRED'});
    next();
  });
};

export function restaurantOwnerRouter(auth:RequestHandler,staffAdmin:RequestHandler,limit:RateLimit,retirePhoto:RetirePhoto,clientIp:(req:Request)=>string, requireSmsProof?:(phone:string,proof:unknown)=>Promise<void>, options?:{requireSuperAdmin:RequestHandler;checkConfigLock:RequestHandler;bank:()=>ExistingRestaurantBogGateway}) {
  const router=Router();
  const owner=requireRestaurantOwner(auth);
  const memberWrite:RequestHandler=(req:AuthRequest,res,next)=>limit('restaurant-owner-write:'+req.user!.id,45,60_000)?next():res.sendStatus(429);
  const moderatorWrite:RequestHandler=(req:AuthRequest,res,next)=>limit('restaurant-management:'+req.user!.id,30,60_000)?next():res.sendStatus(429);

  router.post('/auth/restaurant/register',restaurantGate,async(req,res)=>{
    if(!limit('restaurant-registration-ip:'+clientIp(req),8,60*60_000))return res.sendStatus(429);
    const phone=canonicalRestaurantPhone(req.body?.accountPhone);
    const password=req.body?.password;
    if(!phone||typeof password!=='string'||password.length<12||password.length>128)return res.status(400).json({code:'INVALID_RESTAURANT_CREDENTIALS'});
    if(!limit('restaurant-registration-phone:'+phone,4,60*60_000))return res.sendStatus(429);
    await respond(res,async()=>{
      const input=parseRestaurantInput(req.body);
      if(!input.businessKind)throw new RestaurantOwnerError(400,'INVALID_RESTAURANT_BUSINESS_KIND');
      const pool=storage.extensionDatabase(),bank=options?.bank();
      const result=await storage.withRuntimeWriteLock(async()=>{
        if(!db.cities.some(city=>city.id===input.cityId&&city.isActive))throw new RestaurantOwnerError(400,'INVALID_RESTAURANT_CITY');
        const result=await prepareRestaurantRegistration(pool,{venue:input,phone,password,passwordHash:hashPassword(password),
          expectedAmountMinor:req.body?.expectedAmountMinor,termsVersion:req.body?.acceptedTermsVersion,bank,purchasesPaused:res.locals.operationSwitches?.purchase.paused,requireSms:async()=>{
            try{await requireSmsProof?.(phone,req.body?.registrationSmsProof);}
            catch(error){if(error instanceof RegistrationSmsError)throw new RestaurantOwnerError(error.status,error.code);throw error;}
            if(canonicalRestaurantPhone(db.bootstrap.phone)===phone||Array.from(db.users.values()).some(u=>canonicalRestaurantPhone(u.phone)===phone))
              throw new RestaurantOwnerError(409,'PHONE_ALREADY_USED');
          }});
        if('credentials' in result&&result.credentials){
          const {credentials,restaurant,createdAt}=result;
          const user:User={id:credentials.userId,phone,password:credentials.passwordHash,roles:['RESTAURANT_OWNER'],status:'ACTIVE',createdAt};
          db.users.set(user.id,user);
          const sessionToken='mb_sess_'+randomBytes(24).toString('hex');
          db.sessions.set(sessionToken,{userId:user.id,createdAt:Date.now()});
          return {response:{...issueSession(req,res,sessionToken),user:{id:user.id,phone:user.phone,roles:user.roles,status:user.status},restaurant}};
        }
        return {order:result.order};
      });
      return result.order?{payment:await openRestaurantRegistrationCheckout(pool,result.order,bank)}:result.response;
    },201);
  });
  router.get('/auth/restaurant/registration-price',restaurantGate,(req,res)=>{
    if(!limit('restaurant-registration-price:'+clientIp(req),45,60_000))return res.sendStatus(429);
    if(typeof req.query.cityId!=='string')return res.sendStatus(400);
    const cityId=req.query.cityId;
    return respond(res,async()=>({amountMinor:await restaurantRegistrationFee(storage.extensionDatabase(),cityId),
      termsVersion:options?.bank().activeFinancialTermsVersion,paymentAvailable:options?.bank().isAvailable()??false}));
  });
  router.get('/auth/restaurant/registration-payment/:id',restaurantGate,(req,res)=>{
    if(!limit('restaurant-registration-payment-status:'+clientIp(req),30,60_000))return res.sendStatus(429);
    return respond(res,async()=>await readRestaurantRegistrationOrder(storage.extensionDatabase(),req.params.id) ??
      (()=>{throw new RestaurantOwnerError(404,'RESTAURANT_REGISTRATION_ORDER_NOT_FOUND');})());
  });
  if(options){
    router.get('/admin/restaurants/registration-tariffs',restaurantGate,options.requireSuperAdmin,(req:AuthRequest,res)=>
      respond(res,()=>restaurantRegistrationTariffs(storage.extensionDatabase(),req.user!.id)));
    router.put('/admin/restaurants/registration-tariffs',restaurantGate,options.requireSuperAdmin,options.checkConfigLock,(req:AuthRequest,res)=>{
      if(!limit('restaurant-tariff-admin:'+req.user!.id,20,60_000))return res.sendStatus(429);
      const {scope,amountMinor,replaceAll,expected}=req.body??{};
      if(typeof scope!=='string'||amountMinor!==null&&typeof amountMinor!=='number'||typeof replaceAll!=='boolean')return res.sendStatus(400);
      return respond(res,()=>saveRestaurantRegistrationTariff(storage.extensionDatabase(),req.user!.id,scope,amountMinor,replaceAll,expected));
    });
    router.put('/admin/restaurants/top15-tariffs',restaurantGate,options.requireSuperAdmin,options.checkConfigLock,(req:AuthRequest,res)=>{
      if(!limit('restaurant-tariff-admin:'+req.user!.id,20,60_000))return res.sendStatus(429);
      const {cityId,amountMinor,expected}=req.body??{};
      if(typeof cityId!=='string'||typeof amountMinor!=='number')return res.sendStatus(400);
      return respond(res,()=>setRestaurantTop15Prices(storage.extensionDatabase(),req.user!.id,cityId,amountMinor,expected,req.body.confirmPause));
    });
  }
  router.get('/restaurants/me',restaurantGate,owner,(req:AuthRequest,res)=>respond(res,()=>getOwnedRestaurant(storage.extensionDatabase(),req.user!.id)));
  router.put('/restaurants/me',restaurantGate,owner,memberWrite,(req:AuthRequest,res)=>respond(res,()=>updateOwnedRestaurant(storage.extensionDatabase(),req.user!.id,parseRestaurantInput(req.body))));
  router.get('/restaurants/me/dishes',restaurantGate,owner,(req:AuthRequest,res)=>respond(res,()=>listOwnedDishes(storage.extensionDatabase(),req.user!.id)));
  router.post('/restaurants/me/dishes',restaurantGate,owner,memberWrite,(req:AuthRequest,res)=>respond(res,()=>createOwnedDish(storage.extensionDatabase(),req.user!.id,randomUUID(),parseDishInput(req.body)),201));
  router.put('/restaurants/me/dishes/:id',restaurantGate,owner,memberWrite,(req:AuthRequest,res)=>{
    if(!validId(req.params.id))return res.sendStatus(400);
    return respond(res,()=>updateOwnedDish(storage.extensionDatabase(),req.user!.id,req.params.id,parseDishInput(req.body)));
  });
  router.delete('/restaurants/me/dishes/:id',restaurantGate,owner,memberWrite,(req:AuthRequest,res)=>{
    if(!validId(req.params.id))return res.sendStatus(400);
    const ownerId=req.user!.id;
    return respond(res,async()=>{
      await removeOwnedDish(storage.extensionDatabase(),ownerId,req.params.id,(client,dish)=>retirePhoto(client,ownerId,dish.id,dish.photoObjectKey));
      return {success:true};
    });
  });
  router.get('/admin/restaurants',restaurantGate,staffAdmin,(req:AuthRequest,res)=>{
    const offset=req.query.offset??'0';
    if(typeof offset!=='string'||!/^\d{1,5}$/.test(offset))return res.sendStatus(400);
    return respond(res,()=>listManagedRestaurants(storage.extensionDatabase(),req.user!.id,Number(offset),{
      q:req.query.q,cityId:req.query.cityId,status:req.query.status,top15:req.query.top15,
    }));
  });
  router.patch('/admin/restaurants/:id/status',restaurantGate,staffAdmin,moderatorWrite,(req:AuthRequest,res)=>{
    const status=req.body?.status;
    if(!validId(req.params.id)||(status!=='ACTIVE'&&status!=='BLOCKED'))return res.sendStatus(400);
    return respond(res,()=>setManagedRestaurantStatus(storage.extensionDatabase(),req.user!.id,req.params.id,status));
  });
  return router;
}
