import {createHash,randomBytes} from 'node:crypto';
import type {Request,Response} from 'express';
import type {Pool} from 'pg';

export const PUBLIC_CHAT_DAILY_LIMIT=4;
export const PUBLIC_CHAT_DEVICE_TTL_MS=24*60*60*1000;
export const PUBLIC_CHAT_MESSAGE_TTL_MS=5*60*1000;
export type DeviceLimit={key:string;used:number;expiresAt:number;serverNow:number};
export type PublicChatQuota={limit:number;remaining:number;resetAt:string;serverNow:string};
export interface PublicChatDeviceStore {
  find(key:string):Promise<DeviceLimit|null>;
  create(key:string):Promise<DeviceLimit>;
  claim(key:string):Promise<DeviceLimit|null>;
  refund(key:string):Promise<DeviceLimit|null>;
  cleanup():Promise<number|null>;
}
const row=(key:string,value:any):DeviceLimit|null=>value?{key,used:Number(value.used),expiresAt:new Date(value.expires_at).getTime(),serverNow:new Date(value.server_now).getTime()}:null;
const columns='used,expires_at,clock_timestamp() AS server_now';

// Only a random identifier's SHA-256 hash, a count and its fixed expiry are
// persisted. No IP, user agent, fingerprint or message text is stored here.
export class SqlPublicChatDeviceStore implements PublicChatDeviceStore {
  constructor(private sql:Pick<Pool,'query'>){}
  async find(key:string){return row(key,(await this.sql.query(`SELECT ${columns} FROM masterboy_public_chat.device_limits WHERE device_hash=$1 AND expires_at>clock_timestamp()`,[key])).rows[0]);}
  async create(key:string){return row(key,(await this.sql.query(`INSERT INTO masterboy_public_chat.device_limits(device_hash) VALUES($1) RETURNING ${columns}`,[key])).rows[0])!;}
  async claim(key:string){return row(key,(await this.sql.query(`UPDATE masterboy_public_chat.device_limits SET used=used+1 WHERE device_hash=$1 AND used<$2 AND expires_at>clock_timestamp() RETURNING ${columns}`,[key,PUBLIC_CHAT_DAILY_LIMIT])).rows[0]);}
  async refund(key:string){return row(key,(await this.sql.query(`UPDATE masterboy_public_chat.device_limits SET used=GREATEST(0,used-1) WHERE device_hash=$1 AND expires_at>clock_timestamp() RETURNING ${columns}`,[key])).rows[0]);}
  async cleanup(){
    await this.sql.query('DELETE FROM masterboy_public_chat.device_limits WHERE expires_at<=clock_timestamp()');
    const result=await this.sql.query('SELECT min(expires_at) AS next_expiry FROM masterboy_public_chat.device_limits');
    return result.rows[0]?.next_expiry?new Date(result.rows[0].next_expiry).getTime():null;
  }
}

// Development/test only. Production always uses the existing durable SQL store.
export class MemoryPublicChatDeviceStore implements PublicChatDeviceStore {
  private records=new Map<string,DeviceLimit>();
  constructor(private now=Date.now){}
  async find(key:string){const value=this.records.get(key);if(!value||value.expiresAt<=this.now()){this.records.delete(key);return null;}return {...value,serverNow:this.now()};}
  async create(key:string){const value={key,used:0,expiresAt:this.now()+PUBLIC_CHAT_DEVICE_TTL_MS,serverNow:this.now()};this.records.set(key,value);return {...value};}
  async claim(key:string){const value=this.records.get(key);if(!value||value.expiresAt<=this.now()||value.used>=PUBLIC_CHAT_DAILY_LIMIT)return null;value.used++;return {...value,serverNow:this.now()};}
  async refund(key:string){const value=this.records.get(key);if(!value||value.expiresAt<=this.now())return null;value.used=Math.max(0,value.used-1);return {...value,serverNow:this.now()};}
  async cleanup(){let next:number|null=null;for(const [key,value]of this.records){if(value.expiresAt<=this.now())this.records.delete(key);else next=next===null?value.expiresAt:Math.min(next,value.expiresAt);}return next;}
}

export const publicChatQuota=(state:DeviceLimit):PublicChatQuota=>({limit:PUBLIC_CHAT_DAILY_LIMIT,remaining:Math.max(0,PUBLIC_CHAT_DAILY_LIMIT-state.used),resetAt:new Date(state.expiresAt).toISOString(),serverNow:new Date(state.serverNow).toISOString()});
export function publicChatPolicy(store:()=>PublicChatDeviceStore,production=process.env.NODE_ENV==='production'){
  const name=production?'__Host-mb_public_jarvis':'mb_public_jarvis';
  return {
    async open(req:Request,res:Response){
      const cookies=(req.header('Cookie')||'').split(';').map(part=>part.trim()).filter(part=>part.startsWith(name+'='));
      const token=cookies.length===1?cookies[0].slice(name.length+1):'';
      if(/^[a-f0-9]{64}$/.test(token)){
        const existing=await store().find(createHash('sha256').update(token).digest('hex'));
        if(existing)return existing;
      }
      const fresh=randomBytes(32).toString('hex');
      const state=await store().create(createHash('sha256').update(fresh).digest('hex'));
      res.cookie(name,fresh,{httpOnly:true,secure:production,sameSite:'strict',path:'/',maxAge:Math.max(0,state.expiresAt-state.serverNow)});
      return state;
    },
    claim:(key:string)=>store().claim(key),
    refund:(key:string)=>store().refund(key),
    find:(key:string)=>store().find(key),
  };
}
export type PublicChatPolicy=ReturnType<typeof publicChatPolicy>;

type Turn={role:'user'|'assistant';content:string;expiresAt:number};
// Visitor-only conversation context, deliberately excluded from every database,
// runtime snapshot, private chat and log. All copies expire within five minutes.
export class PublicChatHistory {
  private entries=new Map<string,{turns:Turn[];timer:ReturnType<typeof setTimeout>}>();
  constructor(private now=Date.now,private timers={set:(run:()=>void,delay:number)=>setTimeout(run,delay),clear:(timer:ReturnType<typeof setTimeout>)=>clearTimeout(timer)}){}
  read(key:string){const turns=this.entries.get(key)?.turns.filter(turn=>turn.expiresAt>this.now())||[];return turns.map(({role,content})=>({role,content}));}
  append(key:string,message:string,reply:string,expiresAt:number){
    const old=this.entries.get(key);if(old)this.timers.clear(old.timer);
    const turns=(old?.turns||[]).filter(turn=>turn.expiresAt>this.now());
    if(expiresAt>this.now())turns.push({role:'user',content:message,expiresAt},{role:'assistant',content:reply,expiresAt});
    while(turns.length>8||turns.reduce((size,turn)=>size+turn.content.length,0)>16000)turns.shift();
    this.schedule(key,turns);
  }
  private schedule(key:string,turns:Turn[]){
    if(!turns.length){this.entries.delete(key);return;}
    if(this.entries.size>=512&&!this.entries.has(key)){const first=this.entries.keys().next().value;if(first)this.clear(first);}
    const timer=this.timers.set(()=>{const entry=this.entries.get(key);if(entry)this.schedule(key,entry.turns.filter(turn=>turn.expiresAt>this.now()));},Math.max(1,Math.min(...turns.map(turn=>turn.expiresAt))-this.now()));
    timer.unref?.();this.entries.set(key,{turns,timer});
  }
  clear(key:string){const entry=this.entries.get(key);if(entry)this.timers.clear(entry.timer);this.entries.delete(key);}
  stop(){for(const key of this.entries.keys())this.clear(key);}
}

// Reuse the existing server process, including cleanup with no visitors. On
// restart, expired counters are removed on the first tick. Expired rows never
// participate in a quota decision, even before physical cleanup completes.
export function startPublicChatRetention(cleanup:()=>Promise<number|null>,timers={set:(run:()=>void,delay:number)=>setTimeout(run,delay),clear:(timer:ReturnType<typeof setTimeout>)=>clearTimeout(timer)},now=Date.now){
  let stopped=false,timer:ReturnType<typeof setTimeout>|undefined,running=Promise.resolve();
  const tick=()=>{if(stopped)return;running=(async()=>{let delay=60000;try{const next=await cleanup();if(next!==null)delay=Math.max(50,Math.min(delay,next-now()));}catch{console.warn('[MASTER_BOY] Public chat counter cleanup unavailable.');}if(!stopped){timer=timers.set(tick,delay);timer.unref?.();}})();};
  tick();return {stop:()=>{stopped=true;if(timer)timers.clear(timer);},done:()=>running};
}
