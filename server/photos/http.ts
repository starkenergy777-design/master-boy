import {Router,type Request,type Response,type RequestHandler} from 'express';
import {randomUUID} from 'node:crypto';
import type {PoolClient} from 'pg';
import {db} from '../db.js';
import {storage} from '../storage.js';
import type {CraftsmanPhoto,User} from '../types.js';
import {restaurantGate,requireRestaurantOwner,restaurantsEnabled} from '../restaurants/http.js';
import {RestaurantOwnerError,withOwnedDish} from '../restaurants/owner.js';
import {PhotoError,createPhotoService,managedPhotoId,registrationPhotoScope,type PhotoScope} from './service.js';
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
const craftScope=(ownerId:string)=>{
  const craft=[...db.craftsmen.values()].find(c=>c.userId===ownerId&&c.status!=='DELETED');
  if(!craft)throw new PhotoError(404,'PHOTO_PROFILE_NOT_FOUND');
  return {craft,scope:{kind:'craftsman',ownerId,targetId:craft.id} as const};
};
const dishScope=(ownerId:string,id:string):PhotoScope=>({kind:'restaurant-dish',ownerId,targetId:id});

function cleanError(res:Response,error:unknown) {
  if(error instanceof PhotoError||error instanceof RestaurantOwnerError)return res.status(error.status).json({code:error.code});
  return res.status(503).json({code:'PHOTO_STORAGE_UNAVAILABLE'});
}
type AsyncPhotoHandler=(req:AuthRequest,res:Response)=>Promise<unknown>;
const handle=(fn:AsyncPhotoHandler):RequestHandler=>(req,res)=>{void fn(req,res).catch(error=>cleanError(res,error));};

async function lockCraft(client:PoolClient,scope:PhotoScope) {
  const exists=await client.query(`SELECT c.id FROM public.craftsmen c JOIN public.users u ON u.id=c.user_id
    WHERE c.id=$1 AND c.user_id=$2 AND c.status NOT IN ('DELETED','PURGED','BLOCKED')
    AND u.status='ACTIVE' AND 'CRAFTSMAN'=ANY(u.roles) FOR NO KEY UPDATE OF c`,[scope.targetId,scope.ownerId]);
  if(!exists.rows.length)throw new PhotoError(404,'PHOTO_PROFILE_NOT_FOUND');
}

async function commitCraftPhoto(ownerId:string,id:string,proof?:unknown):Promise<CraftsmanPhoto> {
  const {craft,scope}=craftScope(ownerId);
  const service=photoService();
  const draft=proof===undefined?undefined:registrationPhotoScope(proof);
  const verified=await service.verify(id,draft??scope);
  return storage.withRuntimeWriteLock(async()=>{
    const client=await storage.extensionDatabase().connect();
    let saved!:CraftsmanPhoto;
    try{
      await client.query('BEGIN');
      await lockCraft(client,scope);
      await service.commit(client,verified,async url=>{
        const result=await client.query('SELECT id,created_at FROM public.craftsman_photos WHERE craftsman_id=$1 ORDER BY is_primary DESC,display_order,id FOR UPDATE',[craft.id]);
        if(result.rows.length>1||(draft&&result.rows.length))throw new PhotoError(409,'PHOTO_EXISTING_PROFILE_PHOTO');
        const old=result.rows[0];
        const now=new Date().toISOString();
        saved={id:old?.id??randomUUID(),craftsmanId:craft.id,url,isPrimary:true,displayOrder:0,createdAt:old?new Date(old.created_at).toISOString():now,updatedAt:now};
        if(old)await client.query('UPDATE public.craftsman_photos SET url=$1,is_primary=true,display_order=0,updated_at=$2 WHERE id=$3 AND craftsman_id=$4',[url,now,old.id,craft.id]);
        else await client.query('INSERT INTO public.craftsman_photos(id,craftsman_id,url,is_primary,display_order,created_at,updated_at) VALUES($1,$2,$3,true,0,$4,$4)', [saved.id,craft.id,url,now]);
      },draft?scope:undefined);
      await client.query('COMMIT');
      const current=db.craftsmen.get(craft.id);
      if(current?.userId===ownerId)current.photos=[saved];
      return saved;
    }catch(error){await client.query('ROLLBACK').catch(()=>{});throw error;}finally{client.release();}
  });
}

export async function retireManagedDishPhoto(client:PoolClient,ownerId:string,dishId:string,url:string|null) {
  if(managedPhotoId(url)) await createPhotoService(storage.extensionDatabase(),null).retire(client,dishScope(ownerId,dishId),url);
}

/** A legacy link or explicit removal can replace a managed photo without orphaning it. */
export async function replaceManagedCraftWithLegacy(ownerId:string,photoId:string,nextUrl:string|null) {
  const {scope,craft}=craftScope(ownerId);
  return storage.withRuntimeWriteLock(async()=>{
    const client=await storage.extensionDatabase().connect();
    try{
      await client.query('BEGIN');await lockCraft(client,scope);
      const result=await client.query('SELECT url,created_at FROM public.craftsman_photos WHERE id=$1 AND craftsman_id=$2 FOR UPDATE',[photoId,craft.id]);
      if(!result.rows.length||!managedPhotoId(result.rows[0].url))throw new PhotoError(409,'PHOTO_ALREADY_CHANGED');
      const now=new Date().toISOString();
      if(nextUrl===null) await client.query('DELETE FROM public.craftsman_photos WHERE id=$1 AND craftsman_id=$2',[photoId,craft.id]);
      else await client.query('UPDATE public.craftsman_photos SET url=$1,is_primary=true,display_order=0,updated_at=$2 WHERE id=$3 AND craftsman_id=$4',[nextUrl,now,photoId,craft.id]);
      await createPhotoService(storage.extensionDatabase(),null).retire(client,scope,result.rows[0].url);
      await client.query('COMMIT');
      const saved=nextUrl===null?null:{id:photoId,craftsmanId:craft.id,url:nextUrl,isPrimary:true,displayOrder:0,createdAt:new Date(result.rows[0].created_at).toISOString(),updatedAt:now};
      const current=db.craftsmen.get(craft.id);
      if(current?.userId===ownerId)current.photos=saved?[saved]:[];
      return saved;
    }catch(error){await client.query('ROLLBACK').catch(()=>{});throw error;}finally{client.release();}
  });
}

export function managedPhotoRouter(auth:RequestHandler,craftAuth:RequestHandler,limit:Limit) {
  const router=Router(),owner=requireRestaurantOwner(auth);
  const accountLimit:RequestHandler=(req:AuthRequest,res,next)=>limit('managed-photo:'+req.user!.id,20,60*60_000)?next():res.sendStatus(429);

  router.get('/photos/availability',privateResponse,(_req,res)=>res.json({enabled:writesEnabled()}));
  router.post('/photos/registration',privateResponse,writeGate,handle(async(req,res)=>{
    if(!limit('managed-photo-registration:'+req.ip,8,60*60_000))return res.sendStatus(429);
    const {draftProof,...result}=await photoService().reserveRegistration();
    return res.status(201).json({...result,proof:draftProof});
  }));
  router.get('/photos/:id',privateResponse,handle(async(req,res)=>{
    if(!credentialsPresent())return res.sendStatus(404);
    if(!limit('managed-photo-read:'+req.ip,180,60_000))return res.sendStatus(429);
    const url=await photoService(false).publicReadUrl(uploadId(req.params.id),async current=>current.kind!=='restaurant-dish'||restaurantsEnabled());
    return res.redirect(302,url);
  }));
  router.post('/craftsmen/me/photo-upload',privateResponse,writeGate,craftAuth,accountLimit,handle(async(req,res)=>{
    const {scope}=craftScope(req.user!.id);
    return res.status(201).json(await photoService().reserve(scope));
  }));
  router.put('/craftsmen/me/photo-upload',privateResponse,writeGate,craftAuth,accountLimit,handle(async(req,res)=>{
    return res.json({photo:await commitCraftPhoto(req.user!.id,uploadId(req.body?.uploadId))});
  }));
  router.post('/craftsmen/me/photo-upload/registration',privateResponse,writeGate,craftAuth,accountLimit,handle(async(req,res)=>{
    registrationPhotoScope(req.body?.proof);
    return res.json({photo:await commitCraftPhoto(req.user!.id,uploadId(req.body?.uploadId),req.body.proof)});
  }));
  router.get('/craftsmen/me/photo-view',privateResponse,craftAuth,handle(async(req,res)=>{
    if(!credentialsPresent())return res.sendStatus(404);
    const {craft,scope}=craftScope(req.user!.id);
    const id=managedPhotoId(craft.photos[0]?.url);
    if(!id)return res.sendStatus(404);
    return res.json({url:await photoService(false).ownerReadUrl(id,scope)});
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
  if(!writesEnabled())return '';
  try{
    const url=new URL(process.env.PHOTO_STORAGE_SUPABASE_URL!);
    if(url.protocol==='https:'&&!url.username&&!url.password&&!url.port&&!url.search&&!url.hash&&url.pathname==='/'&&/^[a-z0-9-]+\.supabase\.co$/.test(url.hostname))return ' '+url.origin;
  }catch{/* Missing or invalid configuration fails closed. */}
  return '';
}

export function startManagedPhotoCleanup() {
  if(!credentialsPresent())return;
  let running=false;
  const timer=setInterval(()=>{
    if(running)return;
    running=true;
    void Promise.resolve().then(()=>photoService(false).cleanup(8)).catch(()=>{
      console.warn('[MASTER_BOY] Managed photo cleanup will retry.');
    }).finally(()=>{running=false;});
  },10*60_000);
  timer.unref();
}
