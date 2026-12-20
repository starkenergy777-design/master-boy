import type {RequestHandler} from 'express';
import type {User} from '../types.js';
import type {EventPool} from './repository.js';
import type {EventKind} from './model.js';
import {eventRegistrationPaid} from './commerce.js';
import {resolveEventFees,staffHasEventScope} from './settings.js';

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

export async function eventRegistrationSmsEnabled(pool:EventPool,purpose:'event-hall'|'event-organizer'|'event-both'){
  if(!eventOwnerModeEnabled())return false;
  if(purpose==='event-both'){
    const types=await Promise.all([resolveEventFees(pool,'hall'),resolveEventFees(pool,'organizer')]);
    return types.some(x=>x.smsEnabled);
  }
  return (await resolveEventFees(pool,purpose==='event-hall'?'hall':'organizer')).smsEnabled;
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
