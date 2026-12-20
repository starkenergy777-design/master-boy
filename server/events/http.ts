import {Router,type RequestHandler,type Response} from 'express';
import {EventDirectoryError,isEventCityKey,isEventId,isEventKind,isEventRevision,isEventStatus,parseEventCursor,parseEventInput,parseStaffEventCursor} from './model.js';
import {eventSchemaReady,getStaffEvent,listEvents,listEventsForStaff,saveEvent,setEventStatus,type EventPool} from './repository.js';

type EventRouterOptions = {
  pool: () => EventPool;
  requireAdmin: RequestHandler;
  enabled: () => boolean;
};
const reject = (res: Response) => res.status(400).json({code:'EVENT_INVALID_INPUT'});
function handleFailure(res: Response, error: unknown) {
  if (error instanceof EventDirectoryError) return res.status(error.status).json({code:error.code});
  console.warn('[MASTER_BOY] Event directory storage unavailable.');
  return res.status(503).json({code:'EVENT_STORAGE_UNAVAILABLE'});
}
function offsetParam(input: unknown): number | undefined {
  if (input === undefined) return 0;
  if (typeof input !== 'string' || !/^\d{1,5}$/.test(input)) return undefined;
  return Number(input);
}

export function createEventDirectoryRouter({pool,requireAdmin,enabled}: EventRouterOptions) {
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
    try { return await eventSchemaReady(pool()); }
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
    const cursor=after === undefined ? undefined : parseEventCursor(after);
    const offset=offsetParam(req.query.offset);
    if ((after !== undefined && (!cursor || req.query.offset !== undefined)) || offset === undefined || (kind !== undefined && !isEventKind(kind)) ||
        (cityId !== undefined && !isEventCityKey(cityId))) return reject(res);
    try {
      return res.json(await listEvents(pool(),{kind:isEventKind(kind)?kind:undefined,
        cityId:isEventCityKey(cityId)?cityId:undefined,offset,after:cursor}));
    } catch (error) { return handleFailure(res,error); }
  });
  router.use('/admin',requireAdmin);
  router.get('/admin/listings',async (req,res) => {
    const offset=offsetParam(req.query.offset);
    const {after}=req.query;
    const cursor=after===undefined?undefined:parseStaffEventCursor(after);
    if (offset===undefined || (after!==undefined&&(!cursor||req.query.offset!==undefined)))return reject(res);
    try { return res.json(await listEventsForStaff(pool(),offset,cursor)); }
    catch (error) { return handleFailure(res,error); }
  });
  router.get('/admin/listings/:id',async (req,res) => {
    if (!isEventId(req.params.id)) return reject(res);
    try { return res.json({listing:await getStaffEvent(pool(),req.params.id)}); }
    catch (error) { return handleFailure(res,error); }
  });
  router.post('/admin/listings',async (req,res) => {
    try {
      const input=parseEventInput(req.body);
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
    try { return res.json({listing:await setEventStatus(pool(),id,status,revision)}); }
    catch (error) { return handleFailure(res,error); }
  });
  return router;
}
