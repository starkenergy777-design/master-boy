import {Router,type RequestHandler,type Request} from 'express';
import type {EventPool} from './repository.js';
import {EventDirectoryError,isEventId} from './model.js';
import {ownedEventOrder,quoteEventCommerce,reconcileEventOrder,startEventCommerce} from './commerce.js';
import {eventBogGateway} from './commerce-bog.js';
export function createEventCommerceRouter({pool,requireOwner,enabled,allowRequest=()=>true}:{pool:()=>EventPool;requireOwner:RequestHandler;enabled:()=>boolean|Promise<boolean>;allowRequest?:(ownerId:string,operation:string)=>boolean}){
 const router=Router();
 router.use(async(req,res,next)=>{
  res.set('Cache-Control','no-store');res.locals.runtimeSnapshotHandled=true;
  if(!await enabled())return res.status(404).json({code:'EVENT_DIRECTORY_DISABLED'});
  if(req.method==='POST'&&(req.get('Sec-Fetch-Site')==='cross-site'||!req.is('application/json')))return res.sendStatus(403);
  next();
 });
 router.use(requireOwner);
 const route=(fn:(req:Request,owner:string)=>Promise<unknown>):RequestHandler=>async(req,res)=>{
  const owner=(req as Request&{user?:{id:string}}).user?.id;
  if(!owner)return res.status(401).json({code:'AUTH_REQUIRED'});
  if(!allowRequest(owner,req.method==='POST'?'write':'read'))return res.status(429).json({code:'RATE_LIMITED'});
  if(!isEventId(req.params.listingId)||req.params.orderId!==undefined&&!isEventId(req.params.orderId))return res.status(400).json({code:'EVENT_INVALID_ORDER'});
  try{res.json(await fn(req,owner));}catch(e){if(e instanceof EventDirectoryError)res.status(e.status).json({code:e.code});else res.status(503).json({code:'EVENT_COMMERCE_UNAVAILABLE'});}
 };
 router.get('/:listingId',route(async(req,owner)=>({...await quoteEventCommerce(pool(),owner,req.params.listingId),paidCheckoutAvailable:eventBogGateway().available()})));
 router.post('/:listingId/orders',route((req,owner)=>startEventCommerce(pool(),owner,req.params.listingId,req.body??{},eventBogGateway())));
 router.get('/:listingId/orders/:orderId',route((req,owner)=>ownedEventOrder(pool(),owner,req.params.listingId,req.params.orderId)));
 router.post('/:listingId/orders/:orderId/reconcile',route(async(req,owner)=>{
  const db=pool();await ownedEventOrder(db,owner,req.params.listingId,req.params.orderId);
  const {rows:[o]}=await db.query("SELECT environment FROM masterboy_events.orders WHERE id=$1",[req.params.orderId]);
  if(o?.environment)await reconcileEventOrder(db,req.params.orderId,eventBogGateway(o.environment));
  return ownedEventOrder(db,owner,req.params.listingId,req.params.orderId);
 }));
 return router;
}
