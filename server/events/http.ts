import {parseRentalSearch,rentalMatches,type RentalDetails} from '../../shared/holiday-rental.js';
import {Router,type RequestHandler,type Response,type Request} from 'express';
import {EventDirectoryError,isEventCityKey,isEventId,isEventKind,isEventRevision,isEventStatus,parseEventCursor,parseEventInput,parseStaffEventCursor,type EventKind} from './model.js';
import {eventSchemaReady,getStaffEvent,listEvents,listEventsForStaff,readPublicEventLogo,readPublicEventGalleryImage,saveEvent,setEventStatus,type EventPool} from './repository.js';

type EventRouterOptions = {
  pool: () => EventPool;
  requireAdmin: RequestHandler;
  enabled: () => boolean;
  ownerFilter?: ()=>Promise<boolean>;
  staffKinds?: (req:Request)=>Promise<EventKind[]>;
  mayPublish?: (id:string)=>Promise<boolean>;
  promoted?: (kind:EventKind,city:string)=>Promise<unknown[]>;

};
const reject = (res: Response) => res.status(400).json({code:'EVENT_INVALID_INPUT'});
function handleFailure(res: Response, error: unknown) {
  if (error instanceof EventDirectoryError) return res.status(error.status).json({code:error.code});
  console.warn('[MASTER_BOY] Holiday rental directory storage unavailable.');
  return res.status(503).json({code:'EVENT_STORAGE_UNAVAILABLE'});
}
function offsetParam(input: unknown): number | undefined {
  if (input === undefined) return 0;
  if (typeof input !== 'string' || !/^\d{1,5}$/.test(input)) return undefined;
  return Number(input);
}

export function createEventDirectoryRouter({pool,requireAdmin,enabled,ownerFilter,staffKinds,mayPublish,promoted}: EventRouterOptions) {
  const router = Router();
  router.use((req,res,next) => {
    res.set('Cache-Control','no-store');
    // Writes are committed in the event repository, behind the deployment writer fence.
    // Never serialize the unrelated in-memory state after this router handles a request.
    res.locals.runtimeSnapshotHandled = true;
    if (req.method === 'POST' || req.method === 'PATCH') {
      if (req.get('Sec-Fetch-Site') === 'cross-site') return res.sendStatus(403);
      if (!req.is('application/json')) return res.sendStatus(415);
    }
    return next();
  });
  const ready = async () => {
    try { return await eventSchemaReady(pool()) && (!ownerFilter || await ownerFilter()); }
    catch { return false; }
  };
  router.get('/availability',async (_req,res) => res.json({enabled:enabled() && await ready()}));
  router.use(async (_req,res,next) => {
    if (!enabled()) return res.status(404).json({code:'EVENT_DIRECTORY_DISABLED'});
    if (!await ready()) return res.status(503).json({code:'EVENT_STORAGE_UNAVAILABLE'});
    next();
  });
  router.get('/listings',async (req,res) => {
    const {kind,cityId,after} = req.query;
    const search=parseRentalSearch(req.query);
    if(!search)return reject(res);
    const cursor=after === undefined ? undefined : parseEventCursor(after);
    const offset=offsetParam(req.query.offset);
    if ((after !== undefined && (!cursor || req.query.offset !== undefined)) || offset === undefined || (kind !== undefined && !isEventKind(kind)) ||
        (cityId !== undefined && !isEventCityKey(cityId))) return reject(res);
    try {
      const page=await listEvents(pool(),{kind:isEventKind(kind)?kind:undefined,
        cityId:isEventCityKey(cityId)?cityId:undefined,offset,after:cursor,search,ownerFilter:Boolean(ownerFilter)});
      const featured=promoted&&isEventKind(kind)&&isEventCityKey(cityId)&&!cursor&&!offset?await promoted(kind,cityId):undefined;
      return res.json(featured===undefined?page:{...page,promoted:featured.filter(value=>rentalMatches(value as {rentalDetails:RentalDetails;capacity?:number},search))});
    } catch (error) { return handleFailure(res,error); }
  });
  router.get('/listings/:id/logo',async (req,res)=>{
    if(!isEventId(req.params.id))return reject(res);
    try{
      const bytes=await readPublicEventLogo(pool(),req.params.id,Boolean(ownerFilter));
      if(!bytes)return res.sendStatus(404);
      return res.set('X-Content-Type-Options','nosniff').type('image/webp').send(bytes);
    }catch(error){return handleFailure(res,error);}
  });
  router.get('/listings/:id/gallery/:revision/:position',async (req,res)=>{
    const {id,revision,position}=req.params;
    if(!isEventId(id)||!/^\d{1,10}$/.test(revision)||!isEventRevision(Number(revision))||!/^([1-8])$/.test(position))return reject(res);
    try {
      const bytes=await readPublicEventGalleryImage(pool(),id,Number(revision),Number(position),Boolean(ownerFilter));
      if(!bytes)return res.sendStatus(404);
      return res.set('X-Content-Type-Options','nosniff').type('image/webp').send(bytes);
    } catch(error){return handleFailure(res,error);}
  });
  router.use('/admin',requireAdmin);
  const permitted=(req:Request)=>staffKinds?staffKinds(req):Promise.resolve<EventKind[]>(['hall','organizer']);
  const noScope=(res:Response)=>res.status(403).json({code:'EVENT_STAFF_SCOPE_REQUIRED'});
  router.get('/admin/access',async(req,res)=>{
    try{return res.json({kinds:await permitted(req)});}catch(error){return handleFailure(res,error);}
  });
  router.get('/admin/listings',async (req,res) => {
    const offset=offsetParam(req.query.offset);
    const {after}=req.query;
    const cursor=after===undefined?undefined:parseStaffEventCursor(after);
    const {kind}=req.query;
    if (offset===undefined || (after!==undefined&&(!cursor||req.query.offset!==undefined)) ||
      kind!==undefined&&!isEventKind(kind))return reject(res);
    try {
      const kinds=await permitted(req);
      if(!kinds.length||isEventKind(kind)&&!kinds.includes(kind))return noScope(res);
      return res.json(await listEventsForStaff(pool(),offset,cursor,isEventKind(kind)?[kind]:kinds,Boolean(ownerFilter)));
    }
    catch (error) { return handleFailure(res,error); }
  });
  router.get('/admin/listings/:id',async (req,res) => {
    if (!isEventId(req.params.id)) return reject(res);
    try {
      const kinds=await permitted(req);
      if(!kinds.length)return noScope(res);
      const listing=await getStaffEvent(pool(),req.params.id,kinds,Boolean(ownerFilter));
      return res.json({listing});
    }
    catch (error) { return handleFailure(res,error); }
  });
  router.post('/admin/listings',async (req,res) => {
    try {
      const input=parseEventInput(req.body);
      const kinds=await permitted(req);
      if(!kinds.includes(input.kind))return noScope(res);
      if(input.id)await getStaffEvent(pool(),input.id,kinds);
      const {listing,replayed}=await saveEvent(pool(),input);
      return res.status(input.id || replayed ? 200 : 201).json({listing});
    } catch (error) { return handleFailure(res,error); }
  });
  router.patch('/admin/listings/:id/status',async (req,res) => {
    const {id}=req.params;
    const status: unknown=req.body?.status;
    const revision: unknown=req.body?.revision;
    if (!isEventId(id) || !isEventStatus(status) || !isEventRevision(revision)) return reject(res);
    if (status === 'APPROVED' && req.body?.publicationConfirmed !== true) {
      return res.status(400).json({code:'EVENT_PUBLICATION_CONFIRMATION_REQUIRED'});
    }
    try {
      const kinds=await permitted(req);
      if(!kinds.length)return noScope(res);
      await getStaffEvent(pool(),id,kinds);
      if(status==='APPROVED'&&mayPublish&&!await mayPublish(id))return res.status(409).json({code:'EVENT_REGISTRATION_REQUIRED'});
      return res.json({listing:await setEventStatus(pool(),id,status,revision)});
    }
    catch (error) { return handleFailure(res,error); }
  });
  return router;
}
