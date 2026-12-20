import type {RequestHandler} from 'express';
import type {User} from '../types.js';
import type {EventPool} from './repository.js';
import {EventDirectoryError,type EventKind} from './model.js';
import type {EventSmsPolicy,EventSmsPurpose} from '../registration-sms.js';
import {eventRegistrationPaid} from './commerce.js';
import {staffHasEventScope} from './settings.js';

export const eventOwnerModeEnabled=()=>process.env.EVENTS_DIRECTORY_ENABLED==='true'&&process.env.EVENTS_OWNER_ENABLED==='true';

export async function eventOwnerModeReady(pool:EventPool) {
  try{
    await pool.query(`SELECT b.owner_user_id,s.sms_enabled,t.amount_minor,a.user_id,o.id,e.order_id
      FROM masterboy_events.businesses b,masterboy_events.service_settings s,masterboy_events.tariffs t,
      masterboy_events.staff_scopes a,masterboy_events.orders o,masterboy_events.entitlements e LIMIT 0`);
    return true;
  }catch{return false;}
}

export async function eventKindsForStaff(pool:EventPool,user:User|undefined):Promise<EventKind[]>{
  if(!user||user.status!=='ACTIVE')return [];
  if(user.roles.includes('SUPER_ADMIN'))return ['hall','organizer'];
  if(!user.roles.includes('ADMIN'))return [];
  if(!eventOwnerModeEnabled()&&!await eventOwnerModeReady(pool))return ['hall','organizer']; // The older staff-only pilot has no staff scope schema.
  const kinds:EventKind[]=['hall','organizer'];
  const permissions=await Promise.all(kinds.map(kind=>staffHasEventScope(pool,user.id,kind)));
  return kinds.filter((_kind,i)=>permissions[i]);
}

export async function mayPublishEventOwnerListing(pool:EventPool,id:string){
  if(!eventOwnerModeEnabled()&&!await eventOwnerModeReady(pool))return true;
  const {rows:[row]}=await pool.query(`SELECT b.owner_user_id,u.status FROM masterboy_events.listings l
    JOIN masterboy_events.businesses b ON b.id=l.business_id
    LEFT JOIN public.users u ON u.id=b.owner_user_id WHERE l.id=$1`,[id]);
  if(!row)return false;
  if(!row.owner_user_id)return true; // Existing staff-created listings are not new registrations.
  return row.status==='ACTIVE'&&await eventRegistrationPaid(pool,id);
}

export async function eventRegistrationSmsPolicy(pool:EventPool,purpose:EventSmsPurpose):Promise<EventSmsPolicy>{
  if(!eventOwnerModeEnabled())return {enabled:false,revision:'disabled'};
  const kinds:EventKind[]=purpose==='event-both'?['hall','organizer']:[purpose==='event-hall'?'hall':'organizer'];
  const {rows}=await pool.query<{sms_enabled:boolean;sms_revision:string}>(`
    SELECT sms_enabled,sms_revision::text FROM masterboy_events.service_settings
    WHERE kind=ANY($1::varchar[]) ORDER BY kind`,[kinds]);
  if(rows.length!==kinds.length)throw new EventDirectoryError(503,'EVENT_SERVICE_SETTINGS_UNAVAILABLE');
  return {enabled:rows.some(row=>row.sms_enabled),revision:rows.map(row=>row.sms_revision).join(':')};
}

export const requireEventOwner=(requireAuth:RequestHandler):RequestHandler=>(req,res,next)=>{
  requireAuth(req,res,()=>{
    const user=(req as typeof req&{user?:User}).user;
    if(user?.status!=='ACTIVE'||!user.roles.includes('EVENT_OWNER')){
      res.status(403).json({code:'EVENT_OWNER_REQUIRED'});return;
    }
    next();
  });
};
