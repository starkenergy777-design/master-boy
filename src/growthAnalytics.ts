import {useEffect} from 'react';
import type {GrowthEvent} from '../server/growth-events.js';
const key='mb_growth_daily',disabledKey='mb_growth_disabled';
export function growthOptedOut(){try{return localStorage.getItem(disabledKey)==='1';}catch{return true;}}
export function setGrowthOptOut(disabled:boolean){try{if(disabled){localStorage.setItem(disabledKey,'1');localStorage.removeItem(key);fallback=undefined;sent.clear();pending.clear();cancelRetry();}else localStorage.removeItem(disabledKey);return true;}catch{return false;}}
let fallback:{day:string;id:string;source:string;device:string}|undefined;
const sent=new Set<string>();
type Pending={body:string;day:string;attempts:number;next:number;inFlight:boolean};
const pending=new Map<string,Pending>();
let retryTimer:ReturnType<typeof setTimeout>|undefined;
function cancelRetry(){if(retryTimer!==undefined)clearTimeout(retryTimer);retryTimer=undefined;}
function scheduleRetry(){
 cancelRetry();
 if(!allowed()||!pending.size)return;
 const next=Math.min(...Array.from(pending.values()).filter(v=>!v.inFlight).map(v=>v.next));
 if(Number.isFinite(next))retryTimer=setTimeout(flushGrowth,Math.max(250,next-Date.now()));
}
function flushGrowth(){
 if(!allowed())return;
 const daily=getDaily();
 for(const [key,row] of pending){
  if(row.day!==daily.day){pending.delete(key);continue;}
  if(row.inFlight||row.next>Date.now())continue;
  row.inFlight=true;row.attempts++;
  void fetch('/api/v1/public/growth-event',{method:'POST',mode:'same-origin',credentials:'same-origin',keepalive:true,
   headers:{'Content-Type':'application/json','X-Master-Boy-Browser':'session-v1'},body:row.body,
   ...(typeof AbortSignal!=='undefined'&&typeof AbortSignal.timeout==='function'?{signal:AbortSignal.timeout(8000)}:{})})
   .then(r=>{if(r.ok||r.status<500&&r.status!==429&&r.status!==408){
     if(pending.get(key)===row){pending.delete(key);if(r.ok)sent.add(key);}
   }else throw Error('retry');})
   .catch(()=>{if(pending.get(key)===row){if(row.attempts>=5)pending.delete(key);else row.next=Date.now()+Math.min(60000,1000*2**row.attempts);}})
   .finally(()=>{row.inFlight=false;scheduleRetry();});
 }
 scheduleRetry();
}
let sentDay='';
const dailyUuid=/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i;
function secureDailyId(){
 if(typeof crypto.randomUUID==='function')return crypto.randomUUID();
 const bytes=crypto.getRandomValues(new Uint8Array(16));bytes[6]=(bytes[6]&15)|64;bytes[8]=(bytes[8]&63)|128;
 const hex=Array.from(bytes,b=>b.toString(16).padStart(2,'0')).join('');
 return hex.slice(0,8)+'-'+hex.slice(8,12)+'-'+hex.slice(12,16)+'-'+hex.slice(16,20)+'-'+hex.slice(20);
}
function getDaily(){
 const day=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Tbilisi',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
 if(fallback?.day===day)return fallback;
 const source=()=>{try{
   const url=new URL(location.href);
   if(url.searchParams.has('mb_ref'))return 'referral';
   const campaign=(url.searchParams.get('utm_source')||'').toLowerCase();
   if(['google','facebook','instagram','tiktok'].includes(campaign))return campaign;
   const host=new URL(document.referrer).hostname.toLowerCase();
   if(host===location.hostname)return 'direct';
   if(/(^|\.)google\.[a-z.]+$/.test(host))return 'google';
   if(/(^|\.)facebook\.com$|(^|\.)fb\.com$/.test(host))return 'facebook';
   if(/(^|\.)instagram\.com$/.test(host))return 'instagram';
   if(/(^|\.)tiktok\.com$/.test(host))return 'tiktok';
   return 'other';
 }catch{return 'direct';}};
 const device=/Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent)||navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1?'mobile':'desktop';
 try {
  const saved=JSON.parse(localStorage.getItem(key)||'null');
  if(saved?.day===day&&typeof saved.id==='string'&&dailyUuid.test(saved.id)&&['direct','google','facebook','instagram','tiktok','referral','other'].includes(saved.source)&&['mobile','desktop'].includes(saved.device))return fallback=saved;
  fallback={day,id:secureDailyId(),source:source(),device};
  localStorage.setItem(key,JSON.stringify(fallback));
 }catch{fallback??={day,id:secureDailyId(),source:source(),device};if(fallback.day!==day)fallback={day,id:secureDailyId(),source:source(),device};}
 return fallback;
}
function allowed(){
 return !growthOptedOut()&&window.top===window.self&&document.visibilityState==='visible'&&navigator.onLine&&typeof crypto!=='undefined'&&(typeof crypto.randomUUID==='function'||typeof crypto.getRandomValues==='function')&&navigator.doNotTrack!=='1'&&!(navigator as any).globalPrivacyControl;
}
export function captureGrowthSource(){try{if(allowed())getDaily();}catch{}}
export function measure(event:GrowthEvent,fields:{city?:string;profession?:string;detail?:string}={}){
 try {
  if(!allowed())return;
  const daily=getDaily();
  if(sentDay!==daily.day){sent.clear();pending.clear();sentDay=daily.day;}
  const eventKey=JSON.stringify([event,fields.city||'',fields.profession||'',fields.detail||'']);
  if(sent.has(eventKey)||pending.has(eventKey)||sent.size+pending.size>=250)return;
  pending.set(eventKey,{body:JSON.stringify({id:daily.id,event,...fields}),day:daily.day,attempts:0,next:Date.now(),inFlight:false});
  flushGrowth();
 }catch{/* Measurement never prevents the requested action. */}
}
export function useGrowthVisit(staff:boolean){
 useEffect(()=>{
  if(staff){pending.clear();cancelRetry();return;}
  const visit=()=>{try{if(!allowed())return;const daily=getDaily();measure('visit');measure('source',{detail:daily.source});measure('device',{detail:daily.device});flushGrowth();}catch{}};
  const onPreference=(event:StorageEvent)=>{if(event.key===disabledKey&&growthOptedOut()){pending.clear();sent.clear();fallback=undefined;cancelRetry();}};
  window.addEventListener('storage',onPreference);
  visit();document.addEventListener('visibilitychange',visit);window.addEventListener('online',visit);window.addEventListener('pageshow',visit);const timer=setInterval(visit,60000);
  return()=>{document.removeEventListener('visibilitychange',visit);window.removeEventListener('online',visit);window.removeEventListener('pageshow',visit);window.removeEventListener('storage',onPreference);clearInterval(timer);cancelRetry();};
 },[staff]);
}
export function useGrowthStep(event:'craft_standard_step'|'craft_guided_step'|'restaurant_registration_step'|'apartment_registration_step'|'holiday_home_registration_step',step:number,enabled=true){
 useEffect(()=>{if(enabled)measure(event,{detail:String(step)});},[event,step,enabled]);
}

export function GrowthStepMarker({event,step}:{event:Parameters<typeof useGrowthStep>[0];step:number}){useGrowthStep(event,step);return null;}
