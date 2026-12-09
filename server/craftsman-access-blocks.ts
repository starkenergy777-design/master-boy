import {createHash, randomBytes, randomUUID} from 'node:crypto';
import {isIP} from 'node:net';
import type {Request, Response, RequestHandler} from 'express';
import type {Pool, PoolClient} from 'pg';

const production=()=>process.env.NODE_ENV==='production';
export const accessBlocksEnabled=()=>process.env.CRAFTSMAN_ACCESS_BLOCKS_ENABLED==='true';
const cookieName=()=>production()?'__Host-mb-access-browser':'mb-access-browser';
const fingerprint=(value:string)=>createHash('sha256').update(value).digest('hex');
const validToken=/^[a-f0-9]{64}$/;
const days=24*60*60*1000;
export const blockPhone=(value:unknown)=>typeof value==='string'&&value.length<=64?value.replace(/\D/g,''):'';
export const blockBankAccount=(value:unknown)=>typeof value==='string'&&value.length<=64?value.replace(/[\s-]/g,'').toUpperCase():'';
type Sql=Pick<Pool,'query'>;

export function canonicalAccessIp(value:string|undefined):string|null {
  if(!value||value.includes('%')||!isIP(value))return null;
  if(isIP(value)===4)return value;
  const host=new URL('http://['+value+']/').hostname.slice(1,-1);
  const mapped=host.match(/^::ffff:([a-f0-9]{1,4}):([a-f0-9]{1,4})$/);
  if(!mapped)return host;
  const a=parseInt(mapped[1],16),b=parseInt(mapped[2],16);
  return [a>>8,a&255,b>>8,b&255].join('.');
}
export function verifiedAccessIp(req:Request):string|null {
  // Never attach a production proxy's socket address to a customer.
  const edge=canonicalAccessIp(req.header('CF-Connecting-IP')?.trim());
  return edge??(production()?null:canonicalAccessIp(req.socket.remoteAddress));
}
function accessToken(req:Request):string|null {
  const fields=(req.header('Cookie')??'').split(';').map(c=>c.trim());
  const matches=fields.filter(c=>c.startsWith(cookieName()+'=')).map(c=>c.slice(cookieName().length+1));
  return matches.length===1&&validToken.test(matches[0])?matches[0]:null;
}

type Observation={ip:string|null; browserId:string; firstSeen:string; lastSeen:string};
type Profile={id:string;name:string;cityId:string;professionId:string};
export type AccessBlockMode='partial'|'full';
export type BlockCaseInput={userId:string;mode:AccessBlockMode;profiles:Profile[];phones:string[];bankAccounts:string[];blockedBy:string;blockedAt:string};
type BlockCaseRow={user_id:string;case_id:string;blocked_at:Date|string|null;blocked_by:string|null;
  mode:AccessBlockMode;phones:string[];bank_accounts:string[];profiles:Profile[];observed:Observation[]};
const evidenceColumns='user_id,case_id,blocked_at,blocked_by,mode,phones,bank_accounts,profiles,observed';

export class AccessBlockIndex {
  private cases=new Map<string,BlockCaseRow>();
  private phones=new Map<string,Set<string>>();
  private bankAccounts=new Map<string,Set<string>>();
  private watchIps=new Map<string,Set<string>>();
  private blockedIps=new Map<string,Set<string>>();
  private browsers=new Map<string,Set<string>>();
  ready=false;
  watchIpAddresses() {return Array.from(this.watchIps.keys());}
  isWatchIp(ip:string|null) {return ip!==null&&this.watchIps.has(ip);}

  private change(row:BlockCaseRow, add:boolean) {
    const edit=(index:Map<string,Set<string>>,keys:(string|null)[])=>{
      for(const key of keys){
        if(!key)continue;
        if(add){const set=index.get(key)??new Set<string>();set.add(row.user_id);index.set(key,set);}
        else {const set=index.get(key);set?.delete(row.user_id);if(!set?.size)index.delete(key);}
      }
    };
    edit(this.phones,row.phones);
    edit(this.bankAccounts,row.bank_accounts);
    const ips=row.observed.map(o=>canonicalAccessIp(o.ip??undefined));
    edit(this.watchIps,ips);
    if(row.mode==='full')edit(this.blockedIps,ips);
    edit(this.browsers,row.observed.map(o=>o.browserId));
  }

  set(row:BlockCaseRow) {this.remove(row.user_id);this.cases.set(row.user_id,row);this.change(row,true);}
  remove(id:string) {const row=this.cases.get(id);if(row)this.change(row,false);this.cases.delete(id);}
  containsUser(id:string) {return this.cases.has(id);}
  hasCases() {return this.cases.size>0;}
  async load(db:Sql) {
    const {rows}=await db.query<BlockCaseRow>(`SELECT ${evidenceColumns} FROM masterboy_block.cases WHERE released_at IS NULL
      AND EXISTS(SELECT 1 FROM public.users u WHERE u.id=masterboy_block.cases.user_id AND u.status='BLOCKED')`);
    for(const id of this.cases.keys())this.remove(id);
    for(const row of rows)this.set(row);
    this.ready=true;
  }
  matchesPhone(phone:unknown){return this.phones.has(blockPhone(phone));}
  matchesBank(value:unknown){return this.bankAccounts.has(blockBankAccount(value));}
  matchesConnection(req:Request) {
    const ip=verifiedAccessIp(req), token=accessToken(req);
    return Boolean(ip&&this.blockedIps.has(ip)||token&&this.browsers.has(fingerprint(token)));
  }
}
export const accessBlockIndex=new AccessBlockIndex();

export function accessBlockGuard(index:AccessBlockIndex=accessBlockIndex):RequestHandler {
  return (req,res,next)=>{
    if(!accessBlocksEnabled())return next();
    // Keep health checks and the existing signed bank notification path independent.
    if((req.method==='GET'||req.method==='HEAD')&&req.path==='/health' ||
       req.method==='POST'&&/^\/api\/v1\/payments\/bog\/callback\/(live|sandbox)\/?$/i.test(req.path))return next();
    if(!index.ready)return res.status(503).set('Cache-Control','no-store').json({code:'ACCESS_CONTROL_UNAVAILABLE'});
    if(index.matchesConnection(req))return denyBlockedAccess(res);
    return next();
  };
}
export function denyBlockedAccess(res:Response) {
  return res.status(403).set('Cache-Control','private, no-store').set('X-Robots-Tag','noindex')
    .json({code:'ACCESS_RESTRICTED',message:'ამ მოთხოვნისთვის წვდომა შეზღუდულია.'});
}

export async function recordCraftsmanAccess(db:Sql, req:Request, res:Response, userId:string):Promise<void> {
  const old=accessToken(req), token=old??randomBytes(32).toString('hex');
  await db.query(`
    INSERT INTO masterboy_block.observed_access(user_id,browser_id,ip)
    SELECT id,$2,$3::inet FROM public.users
    WHERE id=$1 AND status='ACTIVE' AND 'CRAFTSMAN'=ANY(roles)
      AND NOT (roles && ARRAY['ADMIN','SUPER_ADMIN']::public.user_role[])
    ON CONFLICT(user_id,browser_id,ip_key) DO UPDATE SET last_seen=now()`,
    [userId,fingerprint(token),verifiedAccessIp(req)]);
  await db.query(`
    DELETE FROM masterboy_block.observed_access old WHERE user_id=$1
    AND (last_seen < now()-interval '30 days' OR (browser_id,ip_key) NOT IN (
      SELECT browser_id,ip_key FROM masterboy_block.observed_access
      WHERE user_id=$1 ORDER BY last_seen DESC,browser_id,ip_key LIMIT 8
    ))`,[userId]);
  res.cookie(cookieName(),token,{path:'/',httpOnly:true,secure:production(),sameSite:'lax',maxAge:90*days});
}
// Observe already-authenticated craftsmen who move onto a watched connection.
// Anonymous requests and ordinary cabinet calls on unlisted IPs do not write.
const watchedObservations=new Map<string,number>();
export function isWatchedCraftsmanConnection(req:Request) {
  return accessBlockIndex.isWatchIp(verifiedAccessIp(req)) && accessToken(req)!==null;
}
export async function observeWatchedCraftsmanAccess(db:Sql,req:Request,res:Response,userId:string) {
  const ip=verifiedAccessIp(req),token=accessToken(req);
  if(!token||!accessBlockIndex.isWatchIp(ip))return;
  const now=Date.now(),key=userId+':'+ip+':'+fingerprint(token);
  if((watchedObservations.get(key)??0)>now)return;
  if(watchedObservations.size>=4096){
    for(const [k,until] of watchedObservations)if(until<=now)watchedObservations.delete(k);
    if(watchedObservations.size>=4096)watchedObservations.delete(watchedObservations.keys().next().value!);
  }
  watchedObservations.set(key,now+15*60*1000);
  try{await recordCraftsmanAccess(db,req,res,userId);}
  catch(error){watchedObservations.delete(key);throw error;}
}

export async function activeSharedIpProfiles(db:Sql,index=accessBlockIndex) {
  const ips=index.watchIpAddresses();
  if(!ips.length)return [];
  const {rows}=await db.query<{id:string}>(`
    SELECT DISTINCT c.id
    FROM masterboy_block.observed_access a
    JOIN public.users u ON u.id=a.user_id
    JOIN public.craftsmen c ON c.user_id=u.id
    WHERE a.ip_key<>'' AND a.ip_key=ANY($1::text[]) AND a.last_seen>=now()-interval '30 days'
      AND u.status='ACTIVE' AND 'CRAFTSMAN'=ANY(u.roles) AND c.status NOT IN ('BLOCKED','DELETED','PURGED')
    ORDER BY c.id`,[ips]);
  return rows.map(row=>row.id);
}

export async function pruneCraftsmanAccess(db:Sql) {
  await db.query("DELETE FROM masterboy_block.observed_access WHERE last_seen < now()-interval '30 days'");
}

export async function saveBlockCase(sql:PoolClient,input:BlockCaseInput):Promise<BlockCaseRow> {
  const phones=[...new Set(input.phones.map(blockPhone).filter(Boolean))];
  const bank=[...new Set(input.bankAccounts.map(blockBankAccount).filter(Boolean))];
  const {rows}=await sql.query<BlockCaseRow>(`
    INSERT INTO masterboy_block.cases(user_id,case_id,blocked_at,blocked_by,mode,phones,bank_accounts,profiles,observed)
    VALUES ($1::varchar(64),$2,$3,$4,$5,$6,$7,$8::jsonb,COALESCE((
      SELECT jsonb_agg(jsonb_build_object('ip',host(ip),'browserId',browser_id,'firstSeen',first_seen,'lastSeen',last_seen)
        ORDER BY last_seen DESC,browser_id,ip_key)
      FROM (SELECT * FROM masterboy_block.observed_access
        WHERE user_id=$1::varchar(64) AND last_seen >= now()-interval '30 days'
        ORDER BY last_seen DESC,browser_id,ip_key LIMIT 8) verified
    ),'[]'::jsonb))
    ON CONFLICT(user_id) DO UPDATE SET case_id=EXCLUDED.case_id,blocked_at=EXCLUDED.blocked_at,
      blocked_by=EXCLUDED.blocked_by,mode=EXCLUDED.mode,phones=EXCLUDED.phones,bank_accounts=EXCLUDED.bank_accounts,
      profiles=EXCLUDED.profiles,observed=EXCLUDED.observed,released_at=NULL
    WHERE masterboy_block.cases.released_at IS NOT NULL
    RETURNING ${evidenceColumns}`,[input.userId,randomUUID(),input.blockedAt,input.blockedBy,input.mode,phones,bank,JSON.stringify(input.profiles)]);
  if(rows[0])return rows[0];
  const current=await sql.query<BlockCaseRow>(`SELECT ${evidenceColumns} FROM masterboy_block.cases WHERE user_id=$1 AND released_at IS NULL`,[input.userId]);
  if(!current.rows[0])throw new Error('Active block case could not be saved');
  return current.rows[0];
}
export async function releaseBlockCase(sql:Sql,userId:string) {
  // There is no hidden continued block after an authorized unblock; audit
  // remains available to security operators, but identifiers are cleared.
  await sql.query(`UPDATE masterboy_block.cases SET released_at=now(),phones='{}',bank_accounts='{}',profiles='[]',observed='[]'
    WHERE user_id=$1 AND released_at IS NULL`,[userId]);
}

export async function getBlockReport(db:Sql,profileId:string,actorId:string,action:'VIEW'|'EXPORT') {
  const reportId=randomUUID();
  const {rows}=await db.query<BlockCaseRow&{accessed_at:Date|string}>(`
    WITH selected AS (
      SELECT c.* FROM masterboy_block.cases c
      JOIN public.craftsmen p ON p.user_id=c.user_id AND p.id=$1
      JOIN public.users target ON target.id=c.user_id AND target.status='BLOCKED'
      JOIN public.users actor ON actor.id=$2::varchar(64) AND actor.status='ACTIVE'
        AND actor.roles && ARRAY['ADMIN','SUPER_ADMIN']::public.user_role[]
      WHERE c.released_at IS NULL
    ), audit AS (
      INSERT INTO masterboy_block.report_access(id,user_id,case_id,actor_id,action)
      SELECT $3,user_id,case_id,$2::varchar(64),$4 FROM selected RETURNING case_id,accessed_at
    )
    SELECT selected.*,audit.accessed_at FROM selected JOIN audit USING(case_id)`,[profileId,actorId,reportId,action]);
  const row=rows[0];
  if(!row)return null;
  const report={schemaVersion:1,caseId:row.case_id,accountId:row.user_id,blockedAt:row.blocked_at,blockedBy:row.blocked_by,mode:row.mode,
    profiles:row.profiles,phones:row.phones,bankAccounts:row.bank_accounts,
    // This non-authenticating reference is not the browser cookie, hash or session token.
    observations:row.observed.map(({browserId,...other})=>({...other,browserReference:fingerprint('report:'+browserId).slice(0,24)})),
    recordedAt:row.accessed_at,accessedBy:actorId,reportId};
  return action==='EXPORT'?{...report,checksumSha256:fingerprint(JSON.stringify(report))}:report;
}
