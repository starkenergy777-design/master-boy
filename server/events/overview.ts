import {Router,type Request,type RequestHandler} from 'express';
import {isEventKind,type EventKind} from './model.js';
import type {EventPool} from './repository.js';

type StaffRequest=Request&{user?:{roles:string[]}};
type Options={pool:()=>EventPool;requireAdmin:RequestHandler;enabled:()=>boolean|Promise<boolean>;
  allowedKinds:(req:StaffRequest)=>EventKind[]|Promise<EventKind[]>};
type Days=7|30|90;
type Row={cityId:string;profiles:number;top15Active:number;top15Free:number;top15Paid:number;slotsRemaining:number};
type Finance={cityId:string;grossMinor:number;refundedMinor:number;pending:number;review:number};
type OverviewRow=Row & {financial?:Omit<Finance,'cityId'> & {netMinor:number}};

export async function readEventOverview(pool:EventPool,kind:EventKind,days:Days,financial:boolean):Promise<{kind:EventKind;days:Days;cities:OverviewRow[]}> {
  const {rows}=await pool.query<Row>(`
    WITH eligible AS (
      SELECT l.id,l.city_ids
      FROM masterboy_events.listings l JOIN masterboy_events.businesses b ON b.id=l.business_id
      WHERE l.kind=$1 AND l.status='APPROVED' AND (
        b.owner_user_id IS NULL OR (
          EXISTS(SELECT 1 FROM public.users u WHERE u.id=b.owner_user_id AND u.status='ACTIVE' AND 'EVENT_OWNER'=ANY(u.roles::text[]))
          AND EXISTS(SELECT 1 FROM masterboy_events.entitlements e
            JOIN masterboy_events.listings paid ON paid.id=e.listing_id
            WHERE paid.business_id=l.business_id AND paid.kind=l.kind AND e.product='registration' AND e.city_id='' AND e.expires_at>now())
        )
      )
    ), profile_counts AS (
      SELECT city.id AS city_id,count(DISTINCT l.id)::int AS profiles
      FROM eligible l JOIN public.cities city ON city.id=ANY(l.city_ids) AND city.is_active GROUP BY city.id
    ), visible AS (
      SELECT e.city_id,count(*)::int AS active,
        count(*) FILTER(WHERE o.amount_minor=0)::int AS free,
        count(*) FILTER(WHERE o.amount_minor>0 AND o.environment='live' AND o.bank_id IS NOT NULL AND o.state='ACTIVE'
          AND o.settled_minor=o.amount_minor AND o.refunded_minor=0)::int AS paid
      FROM masterboy_events.entitlements e JOIN eligible l ON l.id=e.listing_id AND e.city_id=ANY(l.city_ids)
      JOIN masterboy_events.orders o ON o.id=e.order_id AND o.kind=e.kind AND o.product=e.product AND o.city_id=e.city_id
      WHERE e.kind=$1 AND e.product='top15' AND e.expires_at>now() AND o.environment IS DISTINCT FROM 'sandbox'
      GROUP BY e.city_id
    ), reserved AS (
      SELECT city_id,count(DISTINCT listing_id)::int AS occupied FROM (
        SELECT city_id,listing_id FROM masterboy_events.entitlements WHERE kind=$1 AND product='top15' AND expires_at>now()
        UNION
        SELECT city_id,listing_id FROM masterboy_events.orders WHERE kind=$1 AND product='top15' AND state IN ('PENDING','REVIEW')
      ) slots GROUP BY city_id
    )
    SELECT city.id AS "cityId",COALESCE(p.profiles,0) AS profiles,COALESCE(v.active,0) AS "top15Active",
      COALESCE(v.free,0) AS "top15Free",COALESCE(v.paid,0) AS "top15Paid",GREATEST(15-COALESCE(r.occupied,0),0) AS "slotsRemaining"
    FROM public.cities city LEFT JOIN profile_counts p ON p.city_id=city.id
      LEFT JOIN visible v ON v.city_id=city.id LEFT JOIN reserved r ON r.city_id=city.id
    WHERE city.is_active ORDER BY city.id`,[kind]);
  if (!financial) return {kind,days,cities:rows};
  // Period is a cohort by settlement date; refunds are cumulative for these
  // orders, not refund cash-flow during the selected calendar interval.
  const {rows:finance}=await pool.query<Finance>(`
    SELECT city_id AS "cityId",
      COALESCE(sum(settled_minor) FILTER(WHERE verified),0)::float8 AS "grossMinor",
      COALESCE(sum(refunded_minor) FILTER(WHERE verified),0)::float8 AS "refundedMinor",
      count(*) FILTER(WHERE state='PENDING' AND created_at>=now()-make_interval(days=>$2::int))::int AS pending,
      count(*) FILTER(WHERE state='REVIEW' AND created_at>=now()-make_interval(days=>$2::int))::int AS review
    FROM (
      SELECT city_id,state,created_at,settled_minor,refunded_minor,
        (state IN ('ACTIVE','REFUNDED') AND bank_id IS NOT NULL AND paid_at>=now()-make_interval(days=>$2::int)
          AND settled_minor=amount_minor AND amount_minor>0) AS verified
      FROM masterboy_events.orders WHERE kind=$1 AND product='top15' AND environment='live'
    ) actual GROUP BY city_id`,[kind,days]);
  const byCity=new Map(finance.map(row=>[row.cityId,row]));
  return {kind,days,cities:rows.map(row=>{
    const money=byCity.get(row.cityId);
    const {grossMinor=0,refundedMinor=0,pending=0,review=0}=money??{};
    return {...row,financial:{grossMinor,refundedMinor,netMinor:grossMinor-refundedMinor,pending,review}};
  })};
}

export function createEventOverviewRouter({pool,requireAdmin,enabled,allowedKinds}:Options) {
  const router=Router();
  router.get('/admin/overview/:kind',async(_req,res,next)=>{
    res.set('Cache-Control','no-store');
    if(!await enabled()){res.status(404).json({code:'EVENT_DIRECTORY_DISABLED'});return;}
    next();
  },requireAdmin,async(req:StaffRequest,res)=>{
    const {kind}=req.params;
    const days=req.query.days??'30';
    if(!isEventKind(kind)||(days!=='7'&&days!=='30'&&days!=='90'))return res.status(400).json({code:'EVENT_OVERVIEW_INVALID_INPUT'});
    try {
      if(!(await allowedKinds(req)).includes(kind))return res.status(403).json({code:'FORBIDDEN'});
      return res.json(await readEventOverview(pool(),kind,Number(days) as Days,req.user?.roles.includes('SUPER_ADMIN')===true));
    } catch {
      return res.status(503).json({code:'EVENT_OVERVIEW_UNAVAILABLE'});
    }
  });
  return router;
}
