import {Router,type RequestHandler,type Response} from 'express';
import {EventDirectoryError,isEventCityKey,isEventKind} from './model.js';
import type {PoolClient} from 'pg';
import {RegistrationSmsError} from '../registration-sms.js';
import type {EventPool} from './repository.js';
import {EventTariffCampaignConflict,isEventStaffId,loadEventSettings,parseEventCityFeeWrite,parseEventConfigWrite,parseEventBulkFeeWrite,saveEventBulkFees,
  parseEventStaffScopeWrite,resolveEventFees,saveEventCityFees,saveEventSettings,saveEventStaffScope} from './settings.js';

type EventSettingsRouterOptions = {
  pool: () => EventPool;
  requireSuperAdmin: RequestHandler;
  enabled: () => boolean | Promise<boolean>;
  eligibleStaff: (id:string) => boolean;
  assertSmsReady?: (client:PoolClient)=>Promise<void>;
};
const malformed=(res:Response)=>res.status(400).json({code:'EVENT_SETTINGS_INVALID_INPUT'});
function failure(res:Response,error:unknown) {
  if(error instanceof EventTariffCampaignConflict)return res.status(error.status).json({code:error.code,campaigns:error.campaigns,overrides:error.overrides});
  if (error instanceof RegistrationSmsError) return res.status(error.status).json({code:error.code});
  if (error instanceof EventDirectoryError) return res.status(error.status).json({code:error.code});
  console.warn('[MASTER_BOY] Event service settings unavailable.');
  return res.status(503).json({code:'EVENT_SERVICE_SETTINGS_UNAVAILABLE'});
}

export function createEventSettingsRouter({pool,requireSuperAdmin,enabled,eligibleStaff,assertSmsReady}:EventSettingsRouterOptions) {
  const router=Router();
  const guard:RequestHandler=async(req,res,next)=>{
    // These writes use a dedicated transaction, not the legacy snapshot.
    res.set('Cache-Control','no-store');
    res.locals.runtimeSnapshotHandled=true;
    if (!await enabled()) {res.status(404).json({code:'EVENT_SERVICE_SETTINGS_DISABLED'});return;}
    if (req.method==='PUT') {
      if (req.get('Sec-Fetch-Site')==='cross-site') {res.sendStatus(403);return;}
      if (!req.is('application/json')) {res.sendStatus(415);return;}
    }
    next();
  };
  router.get('/settings',guard,async(req,res)=>{
    const {kind,cityId}=req.query;
    if (!isEventKind(kind)||(cityId!==undefined&&!isEventCityKey(cityId))) return malformed(res);
    try {return res.json({settings:await resolveEventFees(pool(),kind,isEventCityKey(cityId)?cityId:undefined)});}
    catch(error) {return failure(res,error);}
  });
  router.get('/admin/settings/:kind',guard,requireSuperAdmin,async(req,res)=>{
    const {kind}=req.params;
    if (!isEventKind(kind)) return malformed(res);
    try {return res.json(await loadEventSettings(pool(),kind));}
    catch(error) {return failure(res,error);}
  });
  router.put('/admin/settings/:kind',guard,requireSuperAdmin,async(req,res)=>{
    const {kind}=req.params;
    if (!isEventKind(kind)) return malformed(res);
    try {return res.json(await saveEventSettings(pool(),kind,parseEventConfigWrite(req.body),assertSmsReady));}
    catch(error) {return failure(res,error);}
  });
  router.put('/admin/settings/:kind/bulk',guard,requireSuperAdmin,async(req,res)=>{
    const {kind}=req.params;
    if (!isEventKind(kind)) return malformed(res);
    try {return res.json(await saveEventBulkFees(pool(),kind,parseEventBulkFeeWrite(req.body)));}
    catch(error) {return failure(res,error);}
  });
  router.put('/admin/settings/:kind/cities/:cityId',guard,requireSuperAdmin,async(req,res)=>{
    const {kind,cityId}=req.params;
    if (!isEventKind(kind)||!isEventCityKey(cityId)) return malformed(res);
    try {return res.json(await saveEventCityFees(pool(),kind,cityId,parseEventCityFeeWrite(req.body)));}
    catch(error) {return failure(res,error);}
  });
  router.put('/admin/settings/:kind/staff/:userId',guard,requireSuperAdmin,async(req,res)=>{
    const {kind,userId}=req.params;
    if (!isEventKind(kind)||!isEventStaffId(userId)) return malformed(res);
    try {return res.json(await saveEventStaffScope(pool(),kind,userId,parseEventStaffScopeWrite(req.body),eligibleStaff));}
    catch(error) {return failure(res,error);}
  });
  return router;
}
