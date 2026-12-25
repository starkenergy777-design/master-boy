import type {PoolClient} from 'pg';
import {EventDirectoryError,isEventCityKey,isEventRevision,type EventKind} from './model.js';
import type {EventPool} from './repository.js';

type Sql = Pick<PoolClient,'query'>;
type Product = 'registration'|'top15'|'color';
export const EVENT_MAX_FEE_TETRI = 50000;
export type EventServiceFees = {
  kind: EventKind;
  registrationFeeTetri: number;
  top15FeeTetri: number;
  colorFeeTetri: number;
  smsEnabled: boolean;
};
export type EventServiceConfig = {
  kind: EventKind;
  registrationFeeTetri: number;
  top15FeeTetri: number;
  defaultColorFeeTetri: number;
  smsEnabled: boolean;
  revision: number;
};
export type EventCityFees = {
  cityId: string;
  registrationFeeTetri: number | null;
  top15FeeTetri: number | null;
  colorFeeTetri: number | null;
};
export type EventSettingsSnapshot = {
  settings: EventServiceConfig;
  cityFees: EventCityFees[];
  staffUserIds: string[];
};
type CampaignRevision = {id:string;revision:number};
type TariffConfirmation = {confirmPause?:CampaignRevision[]};
export type CampaignConflict = CampaignRevision & {cityId:string;startsAt:Date;endsAt:Date};
type TariffOverride = {cityId:string;product:Product;amountMinor:number};
export class EventTariffCampaignConflict extends EventDirectoryError {
  constructor(readonly campaigns:CampaignConflict[],readonly overrides:TariffOverride[]=[]) {
    super(409,'EVENT_TOP15_CAMPAIGNS_PAUSE_CONFIRMATION');
  }
}
export type EventConfigWrite = Omit<EventServiceConfig,'kind'> & TariffConfirmation;
type TariffPatch = Partial<Omit<EventCityFees,'cityId'>>;
export type EventCityFeeWrite = TariffPatch & {revision:number} & TariffConfirmation;
export type EventBulkFeeWrite = Partial<Record<keyof TariffPatch,number>> & {revision:number;confirmOverrides?:TariffOverride[]} & TariffConfirmation;
const tariffFields={registrationFeeTetri:'registration',top15FeeTetri:'top15',colorFeeTetri:'color'} as const;
const tariffKeys=Object.keys(tariffFields) as Array<keyof TariffPatch>;
export type EventStaffScopeWrite = {enabled: boolean; revision: number};
type SettingsRow = {revision: number; sms_enabled: boolean};
type FeeRow = {product: Product; amount_minor: number};

const invalid = (): never => {throw new EventDirectoryError(400,'EVENT_SETTINGS_INVALID_INPUT');};
const notReady = (): never => {throw new EventDirectoryError(503,'EVENT_SERVICE_SETTINGS_UNAVAILABLE');};
const cityUnavailable = (): never => {throw new EventDirectoryError(400,'EVENT_CITY_UNAVAILABLE');};
const fee = (value: unknown): value is number =>
  typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= EVENT_MAX_FEE_TETRI;
export const isEventStaffId = (value:unknown):value is string =>
  typeof value === 'string' && /^[A-Za-z0-9_-]{1,64}$/.test(value);

function object(value: unknown): Record<string,unknown> {
  if (!value || typeof value!=='object' || Array.isArray(value)) return invalid();
  return value as Record<string,unknown>;
}
function parseTariffConfirmation(v:unknown):TariffConfirmation {
  if(v===undefined)return {};
  if(!Array.isArray(v)||v.length>1000||!v.every(row=>row&&typeof row.id==='string'&&
      /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(row.id)&&isEventRevision(row.revision)))return invalid();
  if(new Set(v.map(row=>row.id)).size!==v.length)return invalid();
  return {confirmPause:v.map(({id,revision})=>({id,revision}))};
}
export function parseEventConfigWrite(value: unknown): EventConfigWrite {
  const {registrationFeeTetri,top15FeeTetri,defaultColorFeeTetri,smsEnabled,revision,confirmPause}=object(value);
  if (!fee(registrationFeeTetri)||!fee(top15FeeTetri)||!fee(defaultColorFeeTetri)||
      typeof smsEnabled!=='boolean'||!isEventRevision(revision)) return invalid();
  return {registrationFeeTetri,top15FeeTetri,defaultColorFeeTetri,smsEnabled,revision,...parseTariffConfirmation(confirmPause)};
}
function parseTariffPatch(value:unknown,allowInherit:boolean):EventCityFeeWrite {
  const fields=object(value),{revision,confirmPause}=fields;
  if(!isEventRevision(revision)||Object.keys(fields).some(k=>k!=='revision'&&k!=='confirmPause'&&!Object.hasOwn(tariffFields,k)))return invalid();
  const result:EventCityFeeWrite={revision};
  for(const field of tariffKeys){
    if(!Object.hasOwn(fields,field))continue;
    const amount=fields[field];
    if(!fee(amount)&&!(allowInherit&&amount===null))return invalid();
    result[field]=amount as number|null;
  }
  if(Object.keys(result).length===1)return invalid();
  return {...result,...parseTariffConfirmation(confirmPause)};
}
export const parseEventCityFeeWrite=(value:unknown)=>parseTariffPatch(value,true);
export function parseEventBulkFeeWrite(value:unknown):EventBulkFeeWrite {
  const {confirmOverrides,...fields}=object(value);
  const result=parseTariffPatch(fields,false) as EventBulkFeeWrite;
  if(confirmOverrides===undefined)return result;
  if(!Array.isArray(confirmOverrides)||confirmOverrides.length>3000||!confirmOverrides.every(row=>row&&
      isEventCityKey(row.cityId)&&Object.values(tariffFields).includes(row.product)&&fee(row.amountMinor)))return invalid();
  return {...result,confirmOverrides:confirmOverrides.map(({cityId,product,amountMinor})=>({cityId,product,amountMinor}))};
}
export function parseEventStaffScopeWrite(value: unknown): EventStaffScopeWrite {
  const {enabled,revision}=object(value);
  if (typeof enabled!=='boolean'||!isEventRevision(revision)) return invalid();
  return {enabled,revision};
}
async function settingsRow(sql: Sql,kind: EventKind,lock: 'none'|'share'|'write'='none'): Promise<SettingsRow> {
  const locking=lock==='share'?' FOR SHARE':lock==='write'?' FOR UPDATE':'';
  const {rows} = await sql.query<SettingsRow>(
    'SELECT sms_enabled,revision FROM masterboy_events.service_settings WHERE kind=$1'+locking,[kind]);
  if (!rows[0]) return notReady();
  return rows[0];
}

async function requireActiveCity(sql:Sql,cityId:string,lock=false) {
  if (!isEventCityKey(cityId)) return cityUnavailable();
  const {rows} = await sql.query('SELECT id FROM public.cities WHERE id=$1 AND is_active'+(lock?' FOR SHARE':''),[cityId]);
  if (!rows.length) return cityUnavailable();
}

function fromFeeRows(kind:EventKind,smsEnabled:boolean,rows:FeeRow[]):EventServiceFees {
  const map=new Map(rows.map(row=>[row.product,row.amount_minor]));
  const registrationFeeTetri=map.get('registration'),top15FeeTetri=map.get('top15'),colorFeeTetri=map.get('color');
  if (!fee(registrationFeeTetri)||!fee(top15FeeTetri)||!fee(colorFeeTetri)) return notReady();
  return {kind,registrationFeeTetri,top15FeeTetri,colorFeeTetri,smsEnabled};
}

/** For settlement/order creation pass a transaction client and lock=true,
 * keeping settings stable until the transaction commits. Public quotes use
 * one MVCC statement so a concurrent edit cannot mix old SMS and new prices. */
export async function resolveEventFees(sql: Sql,kind: EventKind,cityId?: string,lock=false):Promise<EventServiceFees> {
  if (cityId!==undefined&&!isEventCityKey(cityId)) return cityUnavailable();
  if (lock) await settingsRow(sql,kind,'share');
  const city=cityId??'';
  const {rows}=await sql.query<FeeRow & {sms_enabled:boolean;active_city:boolean}>(`
    SELECT defaults.product,COALESCE(local.amount_minor,defaults.amount_minor) AS amount_minor,
      settings.sms_enabled,($2='' OR EXISTS(SELECT 1 FROM public.cities c WHERE c.id=$2 AND c.is_active)) AS active_city
    FROM masterboy_events.service_settings settings
    JOIN masterboy_events.tariffs defaults ON defaults.kind=settings.kind AND defaults.city_id=''
    LEFT JOIN masterboy_events.tariffs local ON local.kind=defaults.kind AND local.product=defaults.product
      AND $2<>'' AND local.city_id=$2
    WHERE settings.kind=$1`,[kind,city]);
  if (!rows.length) return notReady();
  if (!rows[0].active_city) return cityUnavailable();
  if (lock&&cityId!==undefined) await requireActiveCity(sql,cityId,true);
  return fromFeeRows(kind,rows[0].sms_enabled,rows);
}

export async function staffHasEventScope(sql: Sql,userId: string,kind: EventKind,lock=false):Promise<boolean> {
  if (!isEventStaffId(userId)) return false;
  const {rows}=await sql.query<{enabled:boolean}>(
    'SELECT enabled FROM masterboy_events.staff_scopes WHERE kind=$1 AND user_id=$2'+(lock?' FOR SHARE':''),
    [kind,userId]);
  return rows[0]?.enabled===true;
}

async function transact<T>(pool: EventPool, fn: (client: PoolClient)=>Promise<T>):Promise<T> {
  const client=await pool.connect();
  let drop:Error|undefined;
  try {
    await client.query('BEGIN');
    const result=await fn(client);
    await client.query('COMMIT');
    return result;
  } catch(error) {
    try {await client.query('ROLLBACK');}
    catch {drop=new Error('EVENT_SETTINGS_ROLLBACK_FAILED');}
    throw error;
  } finally {client.release(drop);}
}
async function snapshot(sql:Sql,kind:EventKind,row:SettingsRow):Promise<EventSettingsSnapshot> {
  const fees=await resolveEventFees(sql,kind);
  const overrides=await sql.query<FeeRow & {city_id:string}>(`
    SELECT t.city_id,t.product,t.amount_minor FROM masterboy_events.tariffs t
    JOIN public.cities c ON c.id=t.city_id AND c.is_active
    WHERE t.kind=$1 AND t.city_id<>'' ORDER BY t.city_id,t.product`,[kind]);
  const grouped=new Map<string,EventCityFees>();
  for (const item of overrides.rows) {
    let target=grouped.get(item.city_id);
    if (!target) {
      target={cityId:item.city_id,registrationFeeTetri:null,top15FeeTetri:null,colorFeeTetri:null};
      grouped.set(item.city_id,target);
    }
    if (item.product==='registration') target.registrationFeeTetri=item.amount_minor;
    if (item.product==='top15') target.top15FeeTetri=item.amount_minor;
    if (item.product==='color') target.colorFeeTetri=item.amount_minor;
  }
  const {rows:scopes}=await sql.query<{user_id:string}>(
    'SELECT user_id FROM masterboy_events.staff_scopes WHERE kind=$1 AND enabled ORDER BY user_id',[kind]);
  return {
    settings:{kind,smsEnabled:row.sms_enabled,revision:row.revision,
      registrationFeeTetri:fees.registrationFeeTetri,top15FeeTetri:fees.top15FeeTetri,defaultColorFeeTetri:fees.colorFeeTetri},
    cityFees:[...grouped.values()],staffUserIds:scopes.map(scope=>scope.user_id),
  };
}

export const loadEventSettings=(pool:EventPool,kind:EventKind)=>
  transact(pool,async client=>snapshot(client,kind,await settingsRow(client,kind,'share')));

function checkRevision(row: SettingsRow,revision:number) {
  if (row.revision!==revision) throw new EventDirectoryError(409,'EVENT_SETTINGS_REVISION_CONFLICT');
}
async function mutate(pool:EventPool,kind:EventKind,revision:number,
  fn:(client:PoolClient,current:SettingsRow)=>Promise<void>,smsEnabled?:boolean):Promise<EventSettingsSnapshot> {
  return transact(pool,async client=>{
    const current=await settingsRow(client,kind,'write');
    checkRevision(current,revision);
    await fn(client,current);
    const {rows}=await client.query<SettingsRow>(`
      UPDATE masterboy_events.service_settings
      SET revision=revision+1,sms_enabled=COALESCE($2::boolean,sms_enabled) WHERE kind=$1
      RETURNING sms_enabled,revision`,[kind,smsEnabled??null]);
    if (!rows[0]) return notReady();
    return snapshot(client,kind,rows[0]);
  });
}
export async function setFee(sql:Sql,kind:EventKind,cityId:string,product:Product,amount:number|null) {
  if (amount===null) {
    await sql.query('DELETE FROM masterboy_events.tariffs WHERE kind=$1 AND city_id=$2 AND product=$3',[kind,cityId,product]);
    return;
  }
  await sql.query(`INSERT INTO masterboy_events.tariffs(kind,city_id,product,amount_minor)
    VALUES($1,$2,$3,$4) ON CONFLICT(kind,city_id,product)
    DO UPDATE SET amount_minor=EXCLUDED.amount_minor`,[kind,cityId,product,amount]);
}
// Called only under the category settings row's write lock, also held by
// campaign edits and checkout. An unconfirmed transaction rolls tariffs back.
async function pauseConflictingCampaigns(sql:Sql,kind:EventKind,scope:string,confirmation?:CampaignRevision[],
  defaultOnly=false,overrides:TariffOverride[]=[],confirmOverrides:TariffOverride[]=[],checkCampaigns=true){
  const installed=checkCampaigns&&(await sql.query("SELECT to_regclass('masterboy_events.top15_campaigns') IS NOT NULL AS ready")).rows[0]?.ready;
  const rows=installed?(await sql.query<CampaignConflict>(`
    SELECT c.id,c.revision,c.city_id AS "cityId",c.starts_at AS "startsAt",c.ends_at AS "endsAt"
    FROM masterboy_events.top15_campaigns c
    JOIN public.cities city ON city.id=c.city_id AND city.is_active
    JOIN masterboy_events.tariffs d ON d.kind=c.kind AND d.product='top15' AND d.city_id=''
    LEFT JOIN masterboy_events.tariffs l ON l.kind=c.kind AND l.product=d.product AND l.city_id=c.city_id
    WHERE c.kind=$1 AND ($2='' OR c.city_id=$2) AND c.is_current AND c.enabled
      AND c.ends_at>clock_timestamp() AND ($3=false OR l.city_id IS NULL)
      AND COALESCE(l.amount_minor,d.amount_minor)=0 ORDER BY c.city_id,c.id`,[kind,scope,defaultOnly])).rows:[];
  const confirmed=new Map((confirmation??[]).map(row=>[row.id,row.revision]));
  const overrideKey=(r:TariffOverride)=>`${r.cityId}:${r.product}:${r.amountMinor}`;
  const confirmedOverrides=new Set(confirmOverrides.map(overrideKey));
  if(rows.length!==confirmed.size||rows.some(row=>confirmed.get(row.id)!==row.revision)||
    overrides.length!==confirmedOverrides.size||overrides.some(row=>!confirmedOverrides.has(overrideKey(row))))
    throw new EventTariffCampaignConflict(rows,overrides);
  if(rows.length)await sql.query(`UPDATE masterboy_events.top15_campaigns SET enabled=false,revision=revision+1
    WHERE id=ANY($1::uuid[])`,[rows.map(row=>row.id)]);
}
export function saveEventSettings(pool:EventPool,kind:EventKind,write:EventConfigWrite,
  assertSmsReady?:(client:PoolClient)=>Promise<void>) {
  return mutate(pool,kind,write.revision,async (client,current)=>{
    if(write.smsEnabled&&!current.sms_enabled)await assertSmsReady?.(client);
    const before=(await resolveEventFees(client,kind)).top15FeeTetri;
    await setFee(client,kind,'','registration',write.registrationFeeTetri);
    await setFee(client,kind,'','top15',write.top15FeeTetri);
    await setFee(client,kind,'','color',write.defaultColorFeeTetri);
    if((before!==0&&write.top15FeeTetri===0)||write.confirmPause)
      await pauseConflictingCampaigns(client,kind,'',write.confirmPause,true);
  },write.smsEnabled);
}
export function saveEventCityFees(pool:EventPool,kind:EventKind,cityId:string,write:EventCityFeeWrite) {
  return mutate(pool,kind,write.revision,async client=>{
    await requireActiveCity(client,cityId,true);
    for(const field of tariffKeys) {
      const value=write[field];
      if(value!==undefined)await setFee(client,kind,cityId,tariffFields[field],value);
    }
    if(write.top15FeeTetri!==undefined||write.confirmPause)await pauseConflictingCampaigns(client,kind,cityId,write.confirmPause);
  });
}
// Replaces overrides for only the selected category and products; existing orders are immutable.
export function saveEventBulkFees(pool:EventPool,kind:EventKind,write:EventBulkFeeWrite) {
  return mutate(pool,kind,write.revision,async client=>{
    const replaced:TariffOverride[]=[];
    for(const field of tariffKeys) {
      const amount=write[field];
      if(amount===undefined)continue;
      const product=tariffFields[field];
      await setFee(client,kind,'',product,amount);
      const {rows}=await client.query<TariffOverride>(`DELETE FROM masterboy_events.tariffs tariff USING public.cities city
        WHERE tariff.kind=$1 AND tariff.city_id=city.id AND city.is_active AND tariff.product=$2
        RETURNING tariff.city_id AS "cityId",tariff.product,tariff.amount_minor AS "amountMinor"`,[kind,product]);
      replaced.push(...rows);
    }
    replaced.sort((a,b)=>a.cityId.localeCompare(b.cityId)||a.product.localeCompare(b.product));
    await pauseConflictingCampaigns(client,kind,'',write.confirmPause,false,replaced,write.confirmOverrides,
      write.top15FeeTetri!==undefined||write.confirmPause!==undefined);
  });
}
export function saveEventStaffScope(pool:EventPool,kind:EventKind,userId:string,write:EventStaffScopeWrite,
  eligibleStaff:(id:string)=>boolean) {
  if (!isEventStaffId(userId)) return invalid();
  return mutate(pool,kind,write.revision,async client=>{
    if (write.enabled&&!eligibleStaff(userId)) throw new EventDirectoryError(400,'EVENT_STAFF_INELIGIBLE');
    await client.query(`INSERT INTO masterboy_events.staff_scopes(kind,user_id,enabled)
      VALUES($1,$2,$3) ON CONFLICT(kind,user_id) DO UPDATE SET enabled=EXCLUDED.enabled`,[kind,userId,write.enabled]);
  });
}
