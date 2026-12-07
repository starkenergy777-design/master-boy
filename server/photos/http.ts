import {Router,type Request,type Response,type RequestHandler} from 'express';
import {randomUUID} from 'node:crypto';
import type {PoolClient} from 'pg';
import {db} from '../db.js';
import {storage} from '../storage.js';
import type {User} from '../types.js';
import {restaurantGate,requireRestaurantOwner,restaurantsEnabled} from '../restaurants/http.js';
import {RestaurantOwnerError,withOwnedDish} from '../restaurants/owner.js';
import {PhotoError,createPhotoService,managedPhotoId,type PhotoScope} from './service.js';
import {photoStorageFromEnv} from './supabase.js';

type AuthRequest=Request&{user?:User};
type Limit=(key:string,limit:number,ms:number)=>boolean;
const credentialsPresent=()=>Boolean(process.env.PHOTO_STORAGE_SUPABASE_URL&&process.env.PHOTO_STORAGE_SERVICE_KEY);
const writesEnabled=()=>process.env.MANAGED_PHOTOS_ENABLED==='true'&&credentialsPresent();
const photoService=(writable=true)=>createPhotoService(storage.extensionDatabase(),photoStorageFromEnv(process.env,writable));
const privateResponse:RequestHandler=(_req,res,next)=>{res.set('Cache-Control','no-store');res.locals.runtimeSnapshotHandled=true;next();};
const writeGate:RequestHandler=(_req,res,next)=>writesEnabled()?next():res.status(404).json({code:'MANAGED_PHOTOS_DISABLED'});
const uploadId=(input:unknown)=>{
  if(typeof input!=='string'||!managedPhotoId('/api/v1/photos/'+input))throw new PhotoError(400,'PHOTO_INVALID_UPLOAD');
  return input;
};
const dishScope=(ownerId:string,id:string):PhotoScope=>({kind:'restaurant-dish',ownerId,targetId:id});

function cleanError(res:Response,error:unknown) {
  if(error instanceof PhotoError||error instanceof RestaurantOwnerError)return res.status(error.status).json({code:error.code});
  return res.status(503).json({code:'PHOTO_STORAGE_UNAVAILABLE'});
}
type AsyncPhotoHandler=(req:AuthRequest,res:Response)=>Promise<unknown>;
const handle=(fn:AsyncPhotoHandler):RequestHandler=>(req,res)=>{void fn(req,res).catch(error=>cleanError(res,error));};

export async function retireManagedDishPhoto(client:PoolClient,ownerId:string,dishId:string,url:string|null) {
  if(managedPhotoId(url)) await createPhotoService(storage.extensionDatabase(),null).retire(client,dishScope(ownerId,dishId),url);
}

export function managedPhotoRouter(auth:RequestHandler,limit:Limit,clientIp:(req:Request)=>string) {
  const router=Router(),owner=requireRestaurantOwner(auth);
  // Reserve + confirm consume two requests; allow an owner to prepare all 50
  // menu photos while keeping signed capabilities and retained bytes bounded.
  const accountLimit:RequestHandler=(req:AuthRequest,res,next)=>limit('restaurant-photo:'+req.user!.id,120,60*60_000)?next():res.sendStatus(429);

  router.get('/photos/availability',privateResponse,(_req,res)=>res.json({enabled:restaurantsEnabled()&&writesEnabled()}));
  router.get('/photos/:id',privateResponse,handle(async(req,res)=>{
    if(!credentialsPresent())return res.sendStatus(404);
    if(!limit('managed-photo-read:'+clientIp(req),180,60_000))return res.sendStatus(429);
    const url=await photoService(false).publicReadUrl(uploadId(req.params.id),async current=>current.kind==='restaurant-dish'&&restaurantsEnabled());
    return res.redirect(302,url);
  }));
  router.post('/restaurants/me/dishes/:id/photo-upload',restaurantGate,privateResponse,writeGate,owner,accountLimit,handle(async(req,res)=>{
    const id=req.params.id,ownerId=req.user!.id;
    await withOwnedDish(storage.extensionDatabase(),ownerId,id,async()=>undefined);
    return res.status(201).json(await photoService().reserve(dishScope(ownerId,id)));
  }));
  router.put('/restaurants/me/dishes/:id/photo-upload',restaurantGate,privateResponse,writeGate,owner,accountLimit,handle(async(req,res)=>{
    const id=req.params.id,ownerId=req.user!.id;
    const service=photoService(),scope=dishScope(ownerId,id);
    const verified=await service.verify(uploadId(req.body?.uploadId),scope);
    const updated=await withOwnedDish(storage.extensionDatabase(),ownerId,id,async(client,dish)=>{
      const url=await service.commit(client,verified,async canonical=>{
        const update=await client.query('UPDATE public.restaurant_dishes SET photo_object_key=$1,updated_at=NOW() WHERE id=$2',[canonical,dish.id]);
        if(!update.rowCount)throw new PhotoError(404,'PHOTO_PROFILE_NOT_FOUND');
      });
      return {...dish,photoObjectKey:url};
    });
    return res.json(updated);
  }));
  router.get('/restaurants/me/dishes/:id/photo-view',restaurantGate,privateResponse,owner,handle(async(req,res)=>{
    if(!credentialsPresent())return res.sendStatus(404);
    const id=req.params.id,ownerId=req.user!.id;
    const photoId=await withOwnedDish(storage.extensionDatabase(),ownerId,id,async(_client,dish)=>managedPhotoId(dish.photoObjectKey));
    if(!photoId)return res.sendStatus(404);
    return res.json({url:await photoService(false).ownerReadUrl(photoId,dishScope(ownerId,id))});
  }));
  return router;
}

export function photoUploadCspOrigin() {
  if(!restaurantsEnabled()||!writesEnabled())return '';
  try{
    const url=new URL(process.env.PHOTO_STORAGE_SUPABASE_URL!);
    if(url.protocol==='https:'&&!url.username&&!url.password&&!url.port&&!url.search&&!url.hash&&url.pathname==='/'&&/^[a-z0-9-]+\.supabase\.co$/.test(url.hostname))return ' '+url.origin;
  }catch{/* Missing or invalid configuration fails closed. */}
  return '';
}

export function startManagedPhotoCleanup() {
  let stopped=false;
  let running:Promise<void>=Promise.resolve();
  const timer=setInterval(()=>{
    if(stopped||!restaurantsEnabled()||!credentialsPresent())return;
    stopped=true;
    running=storage.assertDeploymentWriter().then(()=>photoService(false).cleanup(1)).then(()=>undefined).catch(()=>{
      console.warn('[MASTER_BOY] Restaurant photo cleanup will retry.');
    }).finally(()=>{if(!closed)stopped=false;});
  },60_000);
  let closed=false;
  timer.unref();
  return {stop(){closed=true;stopped=true;clearInterval(timer);},done:()=>running};
}
