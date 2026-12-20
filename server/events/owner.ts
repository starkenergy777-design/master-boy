import {randomBytes,randomUUID} from 'node:crypto';
import {json,Router,type Request,type Response,type RequestHandler} from 'express';
import {db,hashPassword} from '../db.js';
import {storage} from '../storage.js';
import {canonicalRestaurantPhone} from '../restaurants/http.js';
import {issueSession} from '../browser-session.js';
import {RegistrationSmsError} from '../registration-sms.js';
import type {User} from '../types.js';
import {businessKey,EventDirectoryError,isEventKind,parseEventInput,type EventKind} from './model.js';
import {getStaffEvent,writeEventLogo} from './repository.js';

// Eight 100 KB organizer photos expand to 1,066,688 bytes in base64, before listing fields.
export const eventRegistrationJson=json({limit:'1200kb'});

type EventPurpose = 'event-hall' | 'event-organizer' | 'event-both';
const purposeFor = (kinds: EventKind[]):EventPurpose => kinds.length===2?'event-both':kinds[0]==='hall'?'event-hall':'event-organizer';
type Sms = {requireProof(phone:string,purpose:EventPurpose,proof:unknown):Promise<unknown>};
type Dependencies = {
  requireAuth:RequestHandler;
  rateLimit:(key:string,limit:number,ms:number)=>boolean;
  clientIp:(request:Request)=>string;
  sms:Sms;
  registrationFee:(kind:EventKind,cityId:string)=>Promise<number>;
  enabled?:()=>boolean|Promise<boolean>;
};
type AuthRequest = Request & {user?:User};
const conflict=()=>new EventDirectoryError(409,'EVENT_ACCOUNT_ALREADY_EXISTS');
function handle(res:Response,error:unknown){
  if(error instanceof EventDirectoryError||error instanceof RegistrationSmsError) return res.status(error.status).json({code:error.code});
  if((error as {code?:string})?.code==='23505') return res.status(409).json({code:'EVENT_ACCOUNT_ALREADY_EXISTS'});
  return res.status(503).json({code:'EVENT_DIRECTORY_UNAVAILABLE'});
}
export function createEventOwnerRouter(deps:Dependencies) {
  const router=Router();
  const gate:RequestHandler=async(_req,res,next)=>{
    res.locals.runtimeSnapshotHandled=true;
    res.set('Cache-Control','no-store');
    if(!(await (deps.enabled?.() ?? process.env.EVENTS_DIRECTORY_ENABLED==='true'))) return res.status(404).json({code:'EVENTS_DISABLED'});
    next();
  };
  router.post('/auth/event-owner/register',gate,async(req,res)=>{
    if(!deps.rateLimit('event-owner-register-ip:'+deps.clientIp(req),8,60*60_000)) return res.sendStatus(429);
    const phone=canonicalRestaurantPhone(req.body?.accountPhone);
    const password=req.body?.password;
    const listings=req.body?.listings;
    if(!phone||typeof password!=='string'||password.length<12||password.length>128||!Array.isArray(listings)||listings.length<1||listings.length>2){
      return res.status(400).json({code:'EVENT_INVALID_INPUT'});
    }
    if(!deps.rateLimit('event-owner-register-phone:'+phone,4,60*60_000))return res.sendStatus(429);
    try{
      const parsed=listings.map((row:unknown)=>{
        if(!row||typeof row!=='object') throw new EventDirectoryError(400,'EVENT_INVALID_INPUT');
        const values=row as Record<string,unknown>;
        if(!isEventKind(values.kind)) throw new EventDirectoryError(400,'EVENT_INVALID_INPUT');
        return parseEventInput({...values,id:undefined,businessId:undefined,revision:undefined,idempotencyKey:randomUUID()});
      });
      const [first]=parsed;
      const kinds=parsed.map(p=>p.kind);
      if(new Set(kinds).size!==kinds.length||parsed.some(p=>p.businessName!==first.businessName||p.phone!==first.phone)){
        throw new EventDirectoryError(400,'EVENT_INVALID_INPUT');
      }
      const fees=await Promise.all(parsed.map(p=>deps.registrationFee(p.kind,p.cityIds[0])));
      if(fees.some(fee=>!Number.isSafeInteger(fee)||fee<0)) throw new EventDirectoryError(503,'EVENT_REGISTRATION_QUOTE_UNAVAILABLE');
      // Signup only creates non-public DRAFT listings. Commerce must establish
      // one registration entitlement per kind before any owner draft can be approved.
      const result=await storage.withRuntimeWriteLock(async()=>{
        if(canonicalRestaurantPhone(db.bootstrap.phone)===phone||[...db.users.values()].some(u=>canonicalRestaurantPhone(u.phone)===phone)) throw conflict();
        await deps.sms.requireProof(phone,purposeFor(kinds),req.body?.registrationSmsProof);
        const user:User={id:randomUUID(),phone,password:hashPassword(password),roles:['EVENT_OWNER'],status:'ACTIVE',createdAt:new Date().toISOString()};
        const pool=storage.extensionDatabase();
        const client=await pool.connect();
        try{
          await client.query('BEGIN');
          const allCities=[...new Set(parsed.flatMap(p=>p.cityIds))];
          const valid=await client.query('SELECT id FROM public.cities WHERE is_active AND id=ANY($1::varchar[])',[allCities]);
          if(valid.rows.length!==allCities.length) throw new EventDirectoryError(400,'EVENT_INVALID_CITY');
          await client.query("INSERT INTO public.users(id,phone,password_hash,roles,status) VALUES($1,$2,$3,ARRAY['EVENT_OWNER']::public.user_role[],'ACTIVE')",[user.id,phone,user.password]);
          const businessId=randomUUID();
          await client.query('INSERT INTO masterboy_events.businesses(id,name,name_key,phone,owner_user_id) VALUES($1,$2,$3,$4,$5)',[businessId,first.businessName,businessKey(first.businessName),first.phone,user.id]);
          const saved=[];
          for(const data of parsed){
            const id=randomUUID();
            await client.query(`INSERT INTO masterboy_events.listings(id,business_id,kind,city_ids,title,description,address,capacity,event_types,services,price_text,photos,catering)
              VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)`,[id,businessId,data.kind,data.cityIds,data.title,data.description,data.address??null,data.capacity??null,data.eventTypes,data.services,data.priceText??null,data.photos,data.catering]);
            await writeEventLogo(client,id,data.logo);
            saved.push(await getStaffEvent(client,id));
          }
          await client.query('COMMIT');
          db.users.set(user.id,user);
          return {user,listings:saved};
        }catch(error){await client.query('ROLLBACK').catch(()=>{});throw error;}finally{client.release();}
      });
      const token='mb_sess_'+randomBytes(24).toString('hex');
      db.sessions.set(token,{userId:result.user.id,createdAt:Date.now()});
      const {id,roles,status}=result.user;
      return res.status(201).json({...issueSession(req,res,token),user:{id,phone,roles,status},listings:result.listings});
    }catch(error){return handle(res,error);}
  });
  router.get('/events/me',gate,deps.requireAuth,async(req:AuthRequest,res)=>{
    if(!req.user?.roles.includes('EVENT_OWNER')) return res.status(403).json({code:'EVENT_OWNER_REQUIRED'});
    try{
      const pool=storage.extensionDatabase();
      const ids=await pool.query(`SELECT l.id FROM masterboy_events.listings l JOIN masterboy_events.businesses b ON b.id=l.business_id
        WHERE b.owner_user_id=$1 ORDER BY l.kind,l.id LIMIT 50`,[req.user.id]);
      return res.json({listings:await Promise.all(ids.rows.map(row=>getStaffEvent(pool,row.id)))});
    }catch(error){return handle(res,error);}
  });
  const save:RequestHandler=async(req:AuthRequest,res)=>{
    if(!req.user?.roles.includes('EVENT_OWNER'))return res.status(403).json({code:'EVENT_OWNER_REQUIRED'});
    if(!deps.rateLimit('event-owner-save:'+req.user.id,45,60_000))return res.sendStatus(429);
    try{
      const editing=typeof req.params.id==='string';
      const input=parseEventInput({...req.body,id:editing?req.params.id:undefined,businessId:undefined,
        idempotencyKey:editing?undefined:randomUUID()});
      const pool=storage.extensionDatabase();
      if(!editing){
        const existing=await pool.query(`SELECT 1 FROM masterboy_events.listings l JOIN masterboy_events.businesses b ON b.id=l.business_id WHERE b.owner_user_id=$1 AND l.kind=$2 LIMIT 1`,[req.user.id,input.kind]);
        if(!existing.rows.length)await deps.sms.requireProof(req.user.phone,purposeFor([input.kind]),req.body.registrationSmsProof);
      }
      const client=await pool.connect();
      try{
        await client.query('BEGIN');
        const own=await client.query(`SELECT b.id,b.name,b.name_key,b.phone,u.phone AS account_phone
          FROM masterboy_events.businesses b JOIN public.users u ON u.id=b.owner_user_id
          WHERE b.owner_user_id=$1 AND u.status='ACTIVE' AND 'EVENT_OWNER'=ANY(u.roles) FOR UPDATE OF b,u`,[req.user.id]);
        const business=own.rows[0];
        if(!business)throw new EventDirectoryError(404,'EVENT_BUSINESS_NOT_FOUND');
        if(business.name_key!==businessKey(input.businessName)||business.phone!==input.phone)throw new EventDirectoryError(409,'EVENT_BUSINESS_CONFLICT');
        const id=input.id??randomUUID();
        if(editing){
          const rows=await client.query(`SELECT kind,revision,status FROM masterboy_events.listings
            WHERE id=$1 AND business_id=$2 FOR UPDATE`,[id,business.id]);
          const old=rows.rows[0];
          if(!old)throw new EventDirectoryError(404,'EVENT_NOT_FOUND');
          if(old.kind!==input.kind||old.revision!==input.revision||old.status==='BLOCKED')throw new EventDirectoryError(409,'EVENT_REVISION_CONFLICT');
        }else{
          const existing=await client.query(`SELECT kind,status FROM masterboy_events.listings WHERE business_id=$1 LIMIT 50`,[business.id]);
          if(existing.rows.length>=50 || (input.kind==='organizer'&&existing.rows.some(row=>row.kind==='organizer')) ||
             existing.rows.some(row=>row.kind===input.kind&&row.status==='BLOCKED'))throw new EventDirectoryError(409,'EVENT_LISTING_LIMIT');
        }
        const cities=await client.query('SELECT id FROM public.cities WHERE is_active AND id=ANY($1::varchar[])',[input.cityIds]);
        if(cities.rows.length!==input.cityIds.length)throw new EventDirectoryError(400,'EVENT_INVALID_CITY');
        const values=[id,business.id,input.kind,input.cityIds,input.title,input.description,input.address??null,input.capacity??null,input.eventTypes,input.services,input.priceText??null,input.photos,input.catering];
        if(editing) await client.query(`UPDATE masterboy_events.listings SET city_ids=$4,title=$5,description=$6,address=$7,capacity=$8,event_types=$9,
          services=$10,price_text=$11,photos=$12,catering=$13,status='DRAFT',revision=revision+1,updated_at=now()
          WHERE id=$1 AND business_id=$2 AND kind=$3`,values);
        else await client.query(`INSERT INTO masterboy_events.listings(id,business_id,kind,city_ids,title,description,address,capacity,event_types,services,price_text,photos,catering)
          VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)`,values);
        await writeEventLogo(client,id,input.logo);
        const listing=await getStaffEvent(client,id);
        await client.query('COMMIT');
        return res.status(editing?200:201).json({listing});
      }catch(error){await client.query('ROLLBACK').catch(()=>{});throw error;}finally{client.release();}
    }catch(error){return handle(res,error);}
  };
  router.post('/events/me/listings',gate,deps.requireAuth,save);
  router.patch('/events/me/listings/:id',gate,deps.requireAuth,save);
  return router;
}
