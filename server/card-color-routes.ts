import type {Request,RequestHandler,Router} from 'express';
import {storage} from './storage.js';
import {ColorError,validColorKind,validColorId,colorQuote,colorPrices,setColorPrice,restaurantColorAdminPrices,setRestaurantColorCityPrice,setColorGrant,startColorPurchase,reconcileColor,listColorReviews} from './card-color.js';
type AuthReq=Request&{user?:{id:string;roles:string[]}};
export function mountColorRoutes(router:Router,deps:{requireAuth:RequestHandler;requireSuperAdmin:RequestHandler;checkConfigLock:RequestHandler;rateLimit:(key:string,max:number,ms:number)=>boolean;merchantReady:(userId:string,kind:string)=>boolean}){
 const wrap=(action:(req:AuthReq)=>Promise<unknown>,mutates=false):RequestHandler=>async(req:AuthReq,res)=>{
  res.set('Cache-Control','no-store');
  if(mutates)res.locals.runtimeSnapshotHandled=true;
  const actor=req.user?.id;
  if(!actor)return res.sendStatus(401);
  if(!deps.rateLimit('card-color:'+actor+':'+(mutates?'write':'read'),mutates?15:120,60000))return res.status(429).json({code:'RATE_LIMITED'});
  if(req.params.kind!==undefined&&(!validColorKind(req.params.kind)||req.params.kind==='restaurant'&&process.env.RESTAURANTS_ENABLED!=='true'))return res.sendStatus(404);
  if(req.params.id!==undefined&&!validColorId(req.params.id))return res.sendStatus(400);
  try{return res.json(await action(req));}
  catch(e){return res.status(e instanceof ColorError?e.status:503).json({code:e instanceof ColorError?e.code:'COLOR_UNAVAILABLE'});}
 };
 const owner=(req:AuthReq)=>{
  const role=req.params.kind==='restaurant'?'RESTAURANT_OWNER':'CRAFTSMAN';
  if(!req.user?.roles.includes(role)||req.user.roles.some(r=>r==='ADMIN'||r==='SUPER_ADMIN'))throw new ColorError(403,'COLOR_FORBIDDEN');
 };
 router.get('/card-colors/:kind/:id',deps.requireAuth,wrap(async req=>{
  owner(req);return colorQuote(storage.extensionDatabase(),req.params.kind as any,req.params.id,req.user!.id);
 }));
 router.post('/card-colors/:kind/:id/purchase',deps.requireAuth,wrap(async req=>{
  owner(req);if(!deps.merchantReady(req.user!.id,req.params.kind))throw new ColorError(503,'COLOR_PAYMENT_UNAVAILABLE');
  return startColorPurchase(storage.extensionDatabase(),req.params.kind as any,req.params.id,req.user!.id,req.body);
 },true));
 router.post('/card-color-orders/:id/status',deps.requireAuth,wrap(async req=>{
  const r=await reconcileColor(storage.extensionDatabase(),req.params.id,req.user!.id);
  if(!r)throw new ColorError(404,'COLOR_NOT_FOUND');return r;
 },true));
 router.get('/admin/card-colors/prices',deps.requireSuperAdmin,wrap(async req=>colorPrices(storage.extensionDatabase(),req.user!.id)));
 router.get('/admin/card-colors/prices/restaurant/cities',deps.requireSuperAdmin,wrap(async req=>{
  if(process.env.RESTAURANTS_ENABLED!=='true')throw new ColorError(404,'COLOR_UNAVAILABLE');
  return restaurantColorAdminPrices(storage.extensionDatabase(),req.user!.id);
 }));
 router.put('/admin/card-colors/prices/restaurant/cities',deps.requireSuperAdmin,deps.checkConfigLock,wrap(async req=>{
  if(process.env.RESTAURANTS_ENABLED!=='true')throw new ColorError(404,'COLOR_UNAVAILABLE');
  return setRestaurantColorCityPrice(storage.extensionDatabase(),req.user!.id,req.body?.scope,req.body?.amountMinor,req.body?.inherit,req.body?.expected);
 },true));

 router.put('/admin/card-colors/prices/:kind',deps.requireSuperAdmin,deps.checkConfigLock,wrap(async req=>setColorPrice(storage.extensionDatabase(),req.user!.id,req.params.kind as any,req.body?.amountMinor),true));
 router.get('/admin/card-colors/reviews/:kind',deps.requireSuperAdmin,wrap(async req=>listColorReviews(storage.extensionDatabase(),req.user!.id,req.params.kind as any)));
 router.get('/admin/card-colors/:kind/:id',deps.requireSuperAdmin,wrap(async req=>colorQuote(storage.extensionDatabase(),req.params.kind as any,req.params.id,req.user!.id,true)));
 router.put('/admin/card-colors/:kind/:id',deps.requireSuperAdmin,wrap(async req=>setColorGrant(storage.extensionDatabase(),req.user!.id,req.params.kind as any,req.params.id,req.body?.enabled),true));
}
