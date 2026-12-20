import type {Request, RequestHandler, Response, Router} from 'express';
import type {Pool} from 'pg';
import {openRestaurantTop15,reconcileRestaurantTop15BankOrder,type ExistingRestaurantBogGateway} from './top15-bank.js';
import {loadRestaurantBankOrder,getRestaurantTop15OwnerOrder,quoteRestaurantTop15,updateRestaurantBankAccount,RestaurantTop15Error} from './top15.js';

type OwnerRouteDeps = {
  enabled:RequestHandler;
  requireOwner:RequestHandler;
  pool():Pool;
  getOwnedRestaurant(pool:Pool,ownerId:string):Promise<{id:string}|null>;
  allowRequest?(ownerId:string, operation:'quote'|'start'|'status'):boolean;
  // Omit until the production-aligned callback/receipt adapter is verified.
  bank?:ExistingRestaurantBogGateway;
  receiptBank?(environment:'live'|'sandbox'):ExistingRestaurantBogGateway;
};

export function mountRestaurantTop15OwnerRoutes(router:Router,deps:OwnerRouteDeps) {
  function route(operation:'quote'|'start'|'status',cb:(req:Request,res:Response,data:{pool:Pool;ownerId:string;restaurantId:string})=>Promise<unknown>):RequestHandler {
    return async(req,res)=>{
      res.set('Cache-Control','no-store');
      if(req.method==='POST') res.locals.runtimeSnapshotHandled=true;
      const ownerId=(req as Request&{user?:{id:string}}).user?.id;
      if(!ownerId) {res.status(401).json({code:'AUTH_REQUIRED'});return;}
      if(deps.allowRequest&&!deps.allowRequest(ownerId,operation)){res.status(429).json({code:'RATE_LIMITED'});return;}
      try {
        const pool=deps.pool();
        const venue=await deps.getOwnedRestaurant(pool,ownerId);
        if(!venue){res.status(404).json({code:'RESTAURANT_TOP15_NOT_FOUND'});return;}
        await cb(req,res,{pool,ownerId,restaurantId:venue.id});
      } catch(error) {
        if(error instanceof RestaurantTop15Error) res.status(error.status).json({code:error.code});
        else res.status(503).json({code:'RESTAURANT_TOP15_UNAVAILABLE'});
      }
    };
  }
  router.get('/restaurants/me/top15',deps.enabled,deps.requireOwner,route('quote',async(_req,res,{pool,ownerId,restaurantId})=>{
    const quote=await quoteRestaurantTop15(pool,ownerId,restaurantId);
    res.json({...quote,paidCheckoutAvailable:deps.bank?.isAvailable()===true,termsVersion:deps.bank?.activeFinancialTermsVersion});
  }));
  router.post('/restaurants/me/top15',deps.enabled,deps.requireOwner,route('start',async(req,res,{pool,ownerId,restaurantId})=>{
    const {requestKey,expectedAmountMinor,expectedCampaignId,acceptedTermsVersion,bankAccount}=req.body??{};
    if(typeof requestKey!=='string'||!Number.isSafeInteger(expectedAmountMinor)||expectedAmountMinor<0
      ||acceptedTermsVersion!==undefined&&typeof acceptedTermsVersion!=='string'){
      res.status(400).json({code:'INVALID_RESTAURANT_TOP15_REQUEST'});return;
    }
    const order=await openRestaurantTop15(pool,{ownerId,restaurantId,requestKey,expectedAmountMinor,expectedCampaignId,acceptedTermsVersion,bankAccount},deps.bank);
    res.status(201).json(order);
  }));
  router.put('/restaurants/me/top15/bank-account',deps.enabled,deps.requireOwner,route('start',async(req,res,{pool,ownerId,restaurantId})=>{
    res.json(await updateRestaurantBankAccount(pool,ownerId,restaurantId,req.body?.bankAccount));
  }));
  router.post('/restaurants/me/top15/:orderId/reconcile',deps.enabled,deps.requireOwner,route('status',async(req,res,{pool,ownerId,restaurantId})=>{
    const owned=await getRestaurantTop15OwnerOrder(pool,ownerId,restaurantId,String(req.params.orderId));
    const order=await loadRestaurantBankOrder(pool,owned.id);
    if(order?.bankId&&deps.bank)await reconcileRestaurantTop15BankOrder(pool,order.id,deps.receiptBank?.(order.environment)??deps.bank);
    res.json(await getRestaurantTop15OwnerOrder(pool,ownerId,restaurantId,owned.id));
  }));
  router.get('/restaurants/me/top15/:orderId',deps.enabled,deps.requireOwner,route('status',async(req,res,{pool,ownerId,restaurantId})=>{
    res.json(await getRestaurantTop15OwnerOrder(pool,ownerId,restaurantId,String(req.params.orderId)));
  }));
}
