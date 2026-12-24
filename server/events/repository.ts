import {type RentalDetails,type RentalSearch} from '../shared/holiday-rental.js';
import {createHash,randomUUID} from 'node:crypto';
import type {Pool, PoolClient} from 'pg';
import {
  businessKey, eventGalleryImage, EventDirectoryError, serializeEventCursor, serializeStaffEventCursor, type EventCursor, type EventInput, type EventKind, type EventListing,
  type EventStatus, type StaffEventListing, type StaffEventCursor,
} from './model.js';

export const activeEventOwnerSql=`(b.owner_user_id IS NULL OR EXISTS (
  SELECT 1 FROM public.users u WHERE u.id=b.owner_user_id AND u.status='ACTIVE' AND 'EVENT_OWNER'=ANY(u.roles::text[]))
  AND l.publication_consented_at IS NOT NULL AND EXISTS (SELECT 1 FROM masterboy_events.entitlements e JOIN masterboy_events.listings paid ON paid.id=e.listing_id
    WHERE paid.business_id=l.business_id AND paid.kind=l.kind AND e.product='registration'
      AND e.city_id='' AND e.expires_at>now()))`;

const futureNightSql=`l.rental_details IS NOT NULL AND
 ((l.rental_details->>'openUntil')::date - GREATEST((l.rental_details->>'openFrom')::date,(now() AT TIME ZONE 'Asia/Tbilisi')::date)) >
 (SELECT count(*) FROM jsonb_array_elements_text(l.rental_details->'blockedDates') AS days(day)
  WHERE day >= GREATEST(l.rental_details->>'openFrom',(now() AT TIME ZONE 'Asia/Tbilisi')::date::text) AND day < l.rental_details->>'openUntil')`;
export const publiclyAvailableSql=`l.status='APPROVED' AND NOT l.owner_hidden AND ${futureNightSql}`;

export type EventPool = Pick<Pool, 'query' | 'connect'>;
const missing = () => new EventDirectoryError(404, 'EVENT_LISTING_NOT_FOUND');
const businessConflict = () => new EventDirectoryError(409, 'EVENT_BUSINESS_DETAILS_CONFLICT');
const revisionConflict = () => new EventDirectoryError(409, 'EVENT_REVISION_CONFLICT');
const invalidCity = () => new EventDirectoryError(400, 'EVENT_CITY_UNAVAILABLE');
const listingColumns = 'l.id,l.kind,l.title,l.description,l.address,l.capacity,l.event_types,l.services,l.price_text,l.catering,l.rental_details,l.owner_hidden,l.publication_consented_at';
const logoColumn = "to_jsonb(l)->>'organizer_logo'";
const readonlyParams = `${listingColumns},l.photos,${logoColumn} AS organizer_logo`;
const galleryProjection = `ARRAY(SELECT CASE WHEN left(p.photo,23)='data:image/webp;base64,'
  THEN '/api/v1/events/listings/'||l.id||'/gallery/'||l.revision||'/'||p.position ELSE p.photo END
  FROM unnest(l.photos) WITH ORDINALITY p(photo,position) ORDER BY p.position)`;
const publicParams = `${listingColumns},${galleryProjection} AS photos,(${logoColumn}) IS NOT NULL AS has_logo`;
const staffListParams = `${listingColumns},${galleryProjection} AS photos,${logoColumn} AS organizer_logo`;
const cityProjection = `ARRAY(SELECT ids.city_id FROM unnest(l.city_ids) WITH ORDINALITY ids(city_id, ord)
  JOIN public.cities c ON c.id=ids.city_id AND c.is_active ORDER BY ids.ord)::varchar(64)[]`;
const base = 'FROM masterboy_events.listings l JOIN masterboy_events.businesses b ON b.id=l.business_id';
// Display the exact directory eligibility, not merely the moderation status.
const staffVisibilityProjection=(ownerFilter:boolean)=>`(${publiclyAvailableSql}
  ${ownerFilter?'AND '+activeEventOwnerSql:''}
  AND EXISTS(SELECT 1 FROM public.cities c WHERE c.id=ANY(l.city_ids) AND c.is_active)) AS publicly_visible`;


type ListingRow = {
  id: string; business_id: string; kind: EventKind; city_ids: string[]; title: string; description: string;
  address: string | null; capacity: number | null; event_types: string[]; services: string[];
  rental_details: RentalDetails; owner_hidden?:boolean;publication_consented_at?:string|null; photo_count?:number; publicly_visible?:boolean; organizer_logo?: string | null; has_logo?: boolean; price_text: string | null; photos: string[]; catering: boolean; name: string; phone: string; status: EventStatus; revision: number;
};
function toPublic(row: ListingRow): EventListing {
  const {id, kind, title, description, phone, photos, catering} = row;
  return {id, kind, cityIds: row.city_ids, businessName: row.name, title, description,
    phone, ...(row.address == null ? {} : {address: row.address}),
    ...(row.capacity == null ? {} : {capacity: row.capacity}),
    eventTypes: row.event_types, services: row.services,
    ...(row.has_logo ? {logoUrl: '/api/v1/events/listings/'+id+'/logo'} : {}),
    ...(row.price_text == null ? {} : {priceText: row.price_text}), photos, catering,rentalDetails:row.rental_details};
}
const toStaff = (row: ListingRow): StaffEventListing => ({...toPublic(row), ...(row.organizer_logo?{logo:row.organizer_logo}:{}), businessId: row.business_id, status: row.status, revision: row.revision,ownerHidden:row.owner_hidden===true,publicationConsentedAt:row.publication_consented_at??null,...(row.photo_count!==undefined?{photoCount:row.photo_count}:{}),...(typeof row.publicly_visible==='boolean'?{publiclyVisible:row.publicly_visible}:{})});

export async function eventSchemaReady(pool: EventPool): Promise<boolean> {
  // Resolve the actual schema and SELECT privileges without loading any business
  // rows. A partial migration or missing application grants keeps the gate shut.
  await pool.query(`SELECT l.revision,l.created_at,l.rental_details,l.owner_hidden,l.publication_consented_at,b.id,c.is_active,i.idempotency_key,i.fingerprint,i.listing_id
    FROM masterboy_events.listings l,masterboy_events.businesses b,public.cities c,
      masterboy_events.create_intents i LIMIT 0`);
  const {rows} = await pool.query<{ready: boolean}>(`SELECT
    has_table_privilege('masterboy_events.listings','INSERT')
    AND has_table_privilege('masterboy_events.listings','UPDATE')
    AND has_table_privilege('masterboy_events.businesses','INSERT')
    AND has_table_privilege('masterboy_events.businesses','UPDATE')
    AND has_table_privilege('masterboy_events.create_intents','INSERT')
    AND has_any_column_privilege('public.cities','UPDATE') AS ready`);
  return rows[0]?.ready === true;
}

// Search-only equivalence for Georgian, Latin and Cyrillic spellings. Keep the
// stored name unchanged; use exact normalized names (not fuzzy partial matches).
const settlementLetters=[
  ['აბგდევზთიკლმნოპჟრსტუფქღყშჩცძწჭხჯჰ','abgdevztiklmnopžrstupkğkščcǳcčxjh'],
  ['абвгдежзийклмнопрстуфхцчшщыэюяёъь','abvgdežziiklmnoprstupxcčššieuao  '],
  ['qfy','kpi'],
] as const;
const settlementPairs=[['дж','j'],['дз','ǳ'],['sh','š'],['ch','č'],['zh','ž'],['ts','c'],['dz','ǳ'],['kh','x'],['gh','ğ'],['ph','p']] as const;
const settlementFrom=settlementLetters.map(([from])=>from).join('');
const settlementTo=settlementLetters.map(([,to])=>to).join('');
const settlementMap=new Map(Array.from(settlementFrom,(letter,i)=>[letter,settlementTo[i]]));
export function settlementSearchKey(value:string):string {
  let key=value.toLowerCase();
  for(const [from,to] of settlementPairs)key=key.replaceAll(from,to);
  return Array.from(key,letter=>settlementMap.get(letter)??letter).join('').replace(/[\s\-’']/gu,'');
}
// The only interpolated values are fixed code constants; all user text is a
// bound parameter. Same normalization as settlementSearchKey, in one SQL query.
const literal=(value:string)=>"'"+value.replaceAll("'","''")+"'";
let settlementExpression="lower(l.rental_details->>'settlement')";
for(const [from,to] of settlementPairs)settlementExpression=`replace(${settlementExpression},${literal(from)},${literal(to)})`;
const settlementKeySql=`regexp_replace(translate(${settlementExpression},${literal(settlementFrom)},${literal(settlementTo)}),${literal("[[:space:]’'\\-]+")},'', 'g')`;
const jarvisTop15Sql=`EXISTS (SELECT 1 FROM masterboy_events.entitlements top
  JOIN public.cities ranked_city ON ranked_city.id=top.city_id AND ranked_city.is_active
  WHERE top.listing_id=l.id AND top.kind=l.kind AND top.product='top15'
    AND top.expires_at>now() AND top.city_id=ANY(l.city_ids)
    AND ($2::varchar IS NULL OR top.city_id=$2))`;

export async function listEvents(
  pool: EventPool, options: {kind?: EventKind; cityId?: string; offset?: number; after?: EventCursor; ownerFilter?:boolean;search?:RentalSearch;jarvisSettlementKeys?:string[];jarvisRank?:boolean} = {},
): Promise<{listings: EventListing[]; hasMore: boolean;nextCursor: string | null}> {
  const pageSize = 60;
  const result = await pool.query<ListingRow>(`
    SELECT ${publicParams},${cityProjection} AS city_ids,b.name,b.phone
    ${base}
    WHERE ${publiclyAvailableSql} ${options.ownerFilter?'AND '+activeEventOwnerSql:''} AND ($1::varchar IS NULL OR l.kind=$1)
      AND ($2::varchar IS NULL OR l.city_ids @> ARRAY[$2]::varchar(64)[])
      AND EXISTS (
        SELECT 1 FROM public.cities c WHERE c.is_active AND c.id=ANY(l.city_ids)
        AND ($2::varchar IS NULL OR c.id=$2)
      )
      AND ($7::text IS NULL OR l.rental_details->>'region'=$7)
      AND ($8::text IS NULL OR strpos(lower(l.rental_details->>'settlement'),lower($8))>0
        ${options.jarvisSettlementKeys?'OR '+settlementKeySql+'=ANY($13::text[])':''})
      AND ($9::int IS NULL OR (l.rental_details->>'nightlyMinor')::int<=$9)
      AND ($10::int IS NULL OR l.capacity>=$10)
      AND ($11::text IS NULL OR (l.rental_details->>'openFrom' <= $11 AND l.rental_details->>'openUntil' >= $12
        AND NOT EXISTS(SELECT 1 FROM jsonb_array_elements_text(l.rental_details->'blockedDates') AS dates(day)
          WHERE day >= $11 AND day < $12)))
      AND ($5::varchar IS NULL OR (l.title,l.id)>($5::varchar,$6::uuid))
    ORDER BY ${options.jarvisRank?`CASE WHEN ${jarvisTop15Sql} THEN 0 ELSE 1 END, `:''}l.title,l.id LIMIT $3 OFFSET $4
  `, [options.kind ?? null, options.cityId ?? null, pageSize+1, options.offset ?? 0,
    options.after?.title ?? null, options.after?.id ?? null,options.search?.region??null,options.search?.settlement??null,options.search?.maxMinor??null,options.search?.guests??null,options.search?.from??null,options.search?.until??null,...(options.jarvisSettlementKeys?[options.jarvisSettlementKeys]:[])]);
  const hasMore=result.rows.length > pageSize;
  return {listings:result.rows.slice(0,pageSize).map(toPublic),hasMore,
    nextCursor:hasMore&&!options.jarvisRank ? serializeEventCursor(result.rows[pageSize-1]) : null};
}

export async function listPromotedEvents(pool:EventPool,kind:EventKind,city:string) {
  const result=await pool.query<ListingRow&{color_highlighted:boolean}>(`
    SELECT ${publicParams},${cityProjection} AS city_ids,b.name,b.phone,
      EXISTS(SELECT 1 FROM masterboy_events.entitlements col WHERE col.listing_id=l.id
        AND col.kind=l.kind AND col.city_id=$2 AND col.product='color' AND col.expires_at>now()) color_highlighted
    ${base}
    JOIN masterboy_events.entitlements top ON top.listing_id=l.id AND top.product='top15'
      AND top.kind=l.kind AND top.city_id=$2 AND top.expires_at>now()
    WHERE l.kind=$1 AND ${publiclyAvailableSql} AND ${activeEventOwnerSql}
      AND $2=ANY(l.city_ids) AND EXISTS (SELECT 1 FROM public.cities c WHERE c.id=$2 AND c.is_active)
    ORDER BY l.title,l.id LIMIT 15
  `,[kind,city]);
  return result.rows.map(row=>({...toPublic(row),colorHighlighted:row.color_highlighted}));
}

export async function readPublicEventLogo(pool: EventPool,id:string,ownerFilter:boolean) {
  const {rows:[row]}=await pool.query<{logo:string|null}>(`SELECT ${logoColumn} AS logo ${base}
    WHERE l.id=$1 AND ${publiclyAvailableSql} ${ownerFilter?'AND '+activeEventOwnerSql:''}
      AND EXISTS(SELECT 1 FROM public.cities c WHERE c.id=ANY(l.city_ids) AND c.is_active)`,[id]);
  if(!row?.logo)return null;
  const prefix='data:image/webp;base64,';
  if(!row.logo.startsWith(prefix)||row.logo.length>prefix.length+32768)return null;
  return Buffer.from(row.logo.slice(prefix.length),'base64');
}

export async function readPublicEventGalleryImage(pool: EventPool,id:string,revision:number,position:number,ownerFilter:boolean) {
  const {rows:[row]}=await pool.query<{photo:string|null}>(`SELECT l.photos[$3::int] AS photo ${base}
    WHERE l.id=$1 AND l.revision=$2 AND ${publiclyAvailableSql} ${ownerFilter?'AND '+activeEventOwnerSql:''}
      AND EXISTS(SELECT 1 FROM public.cities c WHERE c.id=ANY(l.city_ids) AND c.is_active)`,[id,revision,position]);
  return eventGalleryImage(row?.photo);
}

export async function listEventsForStaff(pool: EventPool, offset = 0, after?: StaffEventCursor, kinds?: EventKind[],ownerFilter=false):
  Promise<{listings: StaffEventListing[]; hasMore: boolean; nextCursor: string | null}> {
  const pageSize=100;
  const result=await pool.query<ListingRow & {created_at_cursor:string}>(`
    SELECT ${staffListParams},${staffVisibilityProjection(ownerFilter)},l.business_id,l.city_ids,b.name,b.phone,l.status,l.revision,
      to_char(l.created_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS created_at_cursor
    ${base}
    WHERE ($3::timestamptz IS NULL OR (l.created_at,l.id)<($3::timestamptz,$4::uuid))
      AND ($5::varchar[] IS NULL OR l.kind=ANY($5::varchar[]))
    ORDER BY l.created_at DESC,l.id DESC LIMIT $1 OFFSET $2
  `, [pageSize+1,offset,after?.createdAt??null,after?.id??null,kinds??null]);
  const hasMore=result.rows.length>pageSize;
  const anchor=result.rows[pageSize-1];
  return {listings:result.rows.slice(0,pageSize).map(toStaff),hasMore,
    nextCursor:hasMore?serializeStaffEventCursor({createdAt:anchor.created_at_cursor,id:anchor.id}):null};
}

async function transact<T>(pool: EventPool, action: (client: PoolClient) => Promise<T>): Promise<T> {
  const client = await pool.connect();
  let releaseError: Error | undefined;
  try {
    await client.query('BEGIN');
    const value = await action(client);
    await client.query('COMMIT');
    return value;
  } catch (error) {
    try { await client.query('ROLLBACK'); } catch { releaseError = new Error('EVENT_TRANSACTION_ROLLBACK_FAILED'); }
    const pgError = error as {code?: unknown; constraint?: unknown} | null;
    if (pgError?.code === '23505') {
      if (pgError.constraint === 'event_single_organizer') {
        throw new EventDirectoryError(409, 'EVENT_ORGANIZER_ALREADY_EXISTS');
      }
      throw businessConflict();
    }
    throw error;
  } finally { client.release(releaseError); }
}

async function requireActiveCities(client: PoolClient, cityIds: string[]) {
  const {rows} = await client.query(
    'SELECT id FROM public.cities WHERE id=ANY($1::varchar[]) AND is_active ORDER BY id FOR SHARE',
    [cityIds]);
  if (rows.length !== cityIds.length) throw invalidCity();
}

export async function getStaffEvent(client: Pick<PoolClient, 'query'>, id: string,kinds?:EventKind[],ownerFilter?:boolean): Promise<StaffEventListing> {
  const {rows} = await client.query<ListingRow>(`
    SELECT ${readonlyParams},l.business_id,l.city_ids,b.name,b.phone,l.status,l.revision${ownerFilter===undefined?'':','+staffVisibilityProjection(ownerFilter)} ${base} WHERE l.id=$1 AND ($2::varchar[] IS NULL OR l.kind=ANY($2::varchar[]))`, [id,kinds??null]);
  if (!rows[0]) throw missing();
  return toStaff(rows[0]);
}

export function creationFingerprint(input: EventInput): string {
  // Fingerprint a fixed versioned set of validated fields, not raw JSON.
  const {businessId,kind,cityIds,businessName,title,description,phone,address,capacity,
    eventTypes,services,priceText,photos,catering,logo,rentalDetails} = input;
  return createHash('sha256').update(JSON.stringify([1,businessId ?? null,kind,[...cityIds].sort(),
    businessName,title,description,phone,address ?? null,capacity ?? null,
    eventTypes,services,priceText ?? null,photos,catering,rentalDetails,...(logo ? [logo] : [])])).digest('hex');
}

// Called only after the owning listing has been written under its existing lock.
export async function writeEventLogo(client:Pick<PoolClient,'query'>,id:string,logo:string|null|undefined) {
  if(logo !== undefined) await client.query(
    "UPDATE masterboy_events.listings SET organizer_logo=$2 WHERE id=$1",[id,logo]);
}

export function rentalContentUnchanged(previous:StaffEventListing,input:EventInput):boolean{
 const identity=(d:RentalDetails)=>[d.region,d.settlement,d.latitude,d.longitude];
 const oldContent=[previous.businessName,previous.phone,previous.title,previous.description,previous.address,previous.capacity,previous.cityIds,previous.eventTypes,previous.services,previous.photos,previous.catering,previous.logo??null,identity(previous.rentalDetails)];
 const newContent=[input.businessName,input.phone,input.title,input.description,input.address,input.capacity,input.cityIds,input.eventTypes,input.services,input.photos,input.catering,input.logo===undefined?previous.logo??null:input.logo,identity(input.rentalDetails)];
 return JSON.stringify(oldContent)===JSON.stringify(newContent);
}
export async function saveEvent(pool: EventPool, input: EventInput):
  Promise<{listing: StaffEventListing; replayed: boolean}> {
  return transact(pool, async client => {
    let businessId = input.businessId;let keepApproval=false;
    const id = input.id ?? randomUUID();
    if (!input.id) {
      if (!input.idempotencyKey) throw new EventDirectoryError(400, 'EVENT_INVALID_INPUT');
      const fingerprint = creationFingerprint(input);
      // Reserve the intent first. PostgreSQL serializes inserts on the unique
      // key; the deferred FK ensures a committed intent always has a listing.
      const {rows: inserted} = await client.query(`
        INSERT INTO masterboy_events.create_intents(idempotency_key,fingerprint,listing_id)
        VALUES($1,$2,$3) ON CONFLICT(idempotency_key) DO NOTHING RETURNING listing_id`,
        [input.idempotencyKey,fingerprint,id]);
      if (!inserted.length) {
        const {rows: existing} = await client.query<{fingerprint: string;listing_id: string}>(
          'SELECT fingerprint,listing_id FROM masterboy_events.create_intents WHERE idempotency_key=$1',
          [input.idempotencyKey]);
        if (existing[0]?.fingerprint !== fingerprint) {
          throw new EventDirectoryError(409, 'EVENT_CREATE_INTENT_CONFLICT');
        }
        return {listing: await getStaffEvent(client,existing[0].listing_id), replayed: true};
      }
    }
    if (input.id) {
      const {rows:[before]}=await client.query<{business_id:string}>('SELECT business_id FROM masterboy_events.listings WHERE id=$1',[id]);
      if(!before)throw missing();
      await client.query('SELECT id FROM masterboy_events.businesses WHERE id=$1 FOR UPDATE',[before.business_id]);
      const result = await client.query<{id: string; business_id: string; kind: EventKind; revision: number;city_ids:string[]}>(
        'SELECT id,business_id,kind,revision,city_ids FROM masterboy_events.listings WHERE id=$1 FOR UPDATE', [id]);
      const old = result.rows[0];
      if (!old) throw missing();
      if (old.revision !== input.revision) throw revisionConflict();
      if (old.kind !== input.kind) throw new EventDirectoryError(409, 'EVENT_KIND_IMMUTABLE');
      if (businessId && businessId !== old.business_id) throw businessConflict();
      businessId = old.business_id;
      await requireRentalCityChangeAllowed(client,id,old.city_ids,input.cityIds);
      const previous=await getStaffEvent(client,id);keepApproval=previous.status==='APPROVED'&&rentalContentUnchanged(previous,input);
      if(!keepApproval&&previous.status==='APPROVED')await requireRentalContentChangeAllowed(client,id);
    }
    await requireActiveCities(client,input.cityIds);
    const key = businessKey(input.businessName);
    if (!businessId) {
      // Lock the existing matching business, including when concurrent staff
      // submissions supplied the same normalized name and public phone.
      const {rows} = await client.query<{id: string}>(`
        INSERT INTO masterboy_events.businesses(id,name,name_key,phone) VALUES($1,$2,$3,$4)
        ON CONFLICT(name_key,phone) DO UPDATE SET name_key=EXCLUDED.name_key
        RETURNING id`, [randomUUID(),input.businessName,key,input.phone]);
      businessId = rows[0].id;
    } else {
      const selected = await client.query<{name: string; name_key: string; phone: string;owner_user_id?:string|null}>(
        "SELECT name,name_key,phone,to_jsonb(b)->>'owner_user_id' AS owner_user_id FROM masterboy_events.businesses b WHERE id=$1 FOR UPDATE",[businessId]);
      const business = selected.rows[0];
      if (!business) throw new EventDirectoryError(404, 'EVENT_BUSINESS_NOT_FOUND');
      if (!input.id) {
        if (key !== business.name_key || input.phone !== business.phone) throw businessConflict();
      } else if (input.businessName !== business.name || input.phone !== business.phone) {
        // This edit is reviewed with this listing, so it must not rewrite
        // contacts or names on any other already-published listing.
        const other = await client.query(
          'SELECT 1 FROM masterboy_events.listings WHERE business_id=$1 AND id<>$2 LIMIT 1',
          [businessId,id]);
        if (other.rows.length) throw businessConflict();
        await client.query('UPDATE masterboy_events.businesses SET name=$2,name_key=$3,phone=$4 WHERE id=$1',
          [businessId,input.businessName,key,input.phone]);
      }
    }
    if(!input.id){
      const {rows:[b]}=await client.query<{owner_user_id:string|null}>("SELECT to_jsonb(b)->>'owner_user_id' AS owner_user_id FROM masterboy_events.businesses b WHERE id=$1 FOR UPDATE",[businessId]);
      // Staff may add a draft on behalf of a host, but must respect the same limit.
      if(b?.owner_user_id){const {rows:[count]}=await client.query<{n:number}>('SELECT count(*)::int AS n FROM masterboy_events.listings WHERE business_id=$1',[businessId]);if(count.n>=50)throw new EventDirectoryError(409,'EVENT_LISTING_LIMIT');}
    }
    const fields = [input.cityIds,input.title,input.description,input.address ?? null,input.capacity ?? null,
      input.eventTypes,input.services,input.priceText ?? null,input.photos,input.catering,JSON.stringify(input.rentalDetails)];
    if (input.id) {
      await client.query(`UPDATE masterboy_events.listings SET city_ids=$2,title=$3,description=$4,address=$5,
        capacity=$6,event_types=$7,services=$8,price_text=$9,photos=$10,catering=$11,rental_details=$12,
        status=CASE WHEN status='BLOCKED' OR $13::boolean THEN status ELSE 'DRAFT' END,revision=revision+1,updated_at=now()
        WHERE id=$1`, [id,...fields,keepApproval]);
    } else {
      await client.query(`INSERT INTO masterboy_events.listings(id,business_id,kind,city_ids,title,description,
        address,capacity,event_types,services,price_text,photos,catering,rental_details)
        VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)`, [id,businessId,input.kind,...fields]);
    }
    await writeEventLogo(client,id,input.logo);
    return {listing: await getStaffEvent(client,id), replayed: false};
  });
}

// Listing row must be locked by the caller; the commerce writer locks the same row.
export async function requireRentalCityChangeAllowed(client:Pick<PoolClient,'query'>,id:string,previous:string[],next:string[]){
 if(previous.length===next.length&&previous.every((v,i)=>v===next[i]))return;
 const {rows:[guard]}=await client.query<{blocked:boolean}>(`SELECT EXISTS(
   SELECT 1 FROM masterboy_events.entitlements WHERE listing_id=$1 AND product IN ('top15','color') AND expires_at>now()
 ) OR EXISTS(SELECT 1 FROM masterboy_events.orders WHERE listing_id=$1 AND state IN ('PENDING','REVIEW')) AS blocked`,[id]);
 if(guard?.blocked)throw new EventDirectoryError(409,'RENTAL_CITY_CHANGE_BLOCKED');
}
export async function requireRentalContentChangeAllowed(client:Pick<PoolClient,'query'>,id:string){
 // Calendar-only edits are safe during checkout. Moderation-changing edits
 // must wait for a pending promotion receipt, or they could strand pre-paid funds.
 const {rows:[schema]}=await client.query<{ready:boolean}>("SELECT to_regclass('masterboy_events.orders') IS NOT NULL AS ready");
 if(!schema?.ready)return; // isolated legacy staff pilot has no commerce tables.
 const {rows:[guard]}=await client.query<{pending:boolean}>(`SELECT EXISTS(SELECT 1 FROM masterboy_events.orders
  WHERE listing_id=$1 AND product IN ('top15','color') AND state IN ('PENDING','REVIEW')) AS pending`,[id]);
 if(guard?.pending)throw new EventDirectoryError(409,'RENTAL_EDIT_PAYMENT_PENDING');
}
export async function ownerRentalPage(pool:EventPool,userId:string,after?:StaffEventCursor){
 const pageSize=12;
 const {rows:[business]}=await pool.query<{id:string;name:string;phone:string}>(`SELECT b.id,b.name,b.phone FROM masterboy_events.businesses b JOIN public.users u ON u.id=b.owner_user_id WHERE b.owner_user_id=$1 AND u.status='ACTIVE' AND 'EVENT_OWNER'=ANY(u.roles)`,[userId]);
 if(!business)throw missing();
 const {rows:counts}=await pool.query<{kind:EventKind;n:number;blocked:boolean}>(`SELECT kind,count(*)::int AS n,bool_or(status='BLOCKED') AS blocked FROM masterboy_events.listings WHERE business_id=$1 GROUP BY kind`,[business.id]);
 const {rows}=await pool.query<ListingRow&{created_at_cursor:string}>(`SELECT ${listingColumns},${staffVisibilityProjection(true)},ARRAY[]::text[] AS photos,cardinality(l.photos) AS photo_count,${logoColumn} AS organizer_logo,l.business_id,l.city_ids,b.name,b.phone,l.status,l.revision,
 to_char(l.created_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS created_at_cursor
 ${base} WHERE b.id=$1 AND ($2::timestamptz IS NULL OR (l.created_at,l.id)<($2::timestamptz,$3::uuid))
 ORDER BY l.created_at DESC,l.id DESC LIMIT $4`,[business.id,after?.createdAt??null,after?.id??null,pageSize+1]);
 const hasMore=rows.length>pageSize, page=rows.slice(0,pageSize);
 return {listings:page.map(toStaff),hasMore,nextCursor:hasMore?serializeStaffEventCursor({createdAt:page.at(-1)!.created_at_cursor,id:page.at(-1)!.id}):null,total:counts.reduce((n,r)=>n+r.n,0),kinds:counts.map(r=>r.kind),blockedKinds:counts.filter(r=>r.blocked).map(r=>r.kind),business:{businessName:business.name,phone:business.phone}};
}
export async function getOwnedRental(pool:EventPool,userId:string,id:string){
 const {rows}=await pool.query<ListingRow>(`SELECT ${readonlyParams},${staffVisibilityProjection(true)},l.business_id,l.city_ids,b.name,b.phone,l.status,l.revision ${base}
 JOIN public.users u ON u.id=b.owner_user_id WHERE l.id=$1 AND b.owner_user_id=$2 AND u.status='ACTIVE' AND 'EVENT_OWNER'=ANY(u.roles)`,[id,userId]);
 if(!rows[0])throw missing();return toStaff(rows[0]);
}

export async function setEventStatus(pool: EventPool, id: string, status: EventStatus, revision: number): Promise<StaffEventListing> {
  return transact(pool, async client => {
    const {rows} = await client.query<{city_ids: string[];status: EventStatus;revision: number}>(
      'SELECT city_ids,status,revision FROM masterboy_events.listings WHERE id=$1 FOR UPDATE', [id]);
    if (!rows[0]) throw missing();
    if (rows[0].revision !== revision) throw revisionConflict();
    if (rows[0].status === status) return getStaffEvent(client,id);
    if (status === 'APPROVED') await requireActiveCities(client,rows[0].city_ids);
    await client.query("UPDATE masterboy_events.listings SET status=$2::varchar,publication_consented_at=CASE WHEN $2::varchar='APPROVED' THEN COALESCE(publication_consented_at,now()) ELSE publication_consented_at END,revision=revision+1,updated_at=now() WHERE id=$1",[id,status]);
    return getStaffEvent(client,id);
  });
}
