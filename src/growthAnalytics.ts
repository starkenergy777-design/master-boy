import {useEffect} from 'react';
import type {GrowthEvent} from '../server/growth-events.js';
const key='mb_growth_daily',disabledKey='mb_growth_disabled';
export function growthOptedOut(){try{return localStorage.getItem(disabledKey)==='1';}catch{return true;}}
export function setGrowthOptOut(disabled:boolean){try{if(disabled){localStorage.setItem(disabledKey,'1');localStorage.removeItem(key);fallback=undefined;sent.clear();}else localStorage.removeItem(disabledKey);return true;}catch{return false;}}
let fallback:{day:string;id:string;source:string;device:string}|undefined;
const sent=new Set<string>();
let sentDay='';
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
  if(saved?.day===day&&typeof saved.id==='string'&&typeof saved.source==='string'&&typeof saved.device==='string')return fallback=saved;
  fallback={day,id:crypto.randomUUID(),source:source(),device};
  localStorage.setItem(key,JSON.stringify(fallback));
 }catch{fallback??={day,id:crypto.randomUUID(),source:source(),device};if(fallback.day!==day)fallback={day,id:crypto.randomUUID(),source:source(),device};}
 return fallback;
}
function allowed(){
 return !growthOptedOut()&&window.top===window.self&&document.visibilityState==='visible'&&navigator.onLine&&!!crypto.randomUUID&&navigator.doNotTrack!=='1'&&!(navigator as any).globalPrivacyControl;
}
export function captureGrowthSource(){try{if(allowed())getDaily();}catch{}}
export function measure(event:GrowthEvent,fields:{city?:string;profession?:string;detail?:string}={}){
 try {
  if(!allowed())return;
  const daily=getDaily();
  if(sentDay!==daily.day){sent.clear();sentDay=daily.day;}
  const eventKey=JSON.stringify([event,fields.city||'',fields.profession||'',fields.detail||'']);
  if(sent.has(eventKey)||sent.size>=250)return;
  sent.add(eventKey);
  void fetch('/api/v1/public/growth-event',{method:'POST',mode:'same-origin',credentials:'same-origin',keepalive:true,
    headers:{'Content-Type':'application/json','X-Master-Boy-Browser':'session-v1'},
    body:JSON.stringify({id:daily.id,event,...fields})}).then(r=>{if(!r.ok)sent.delete(eventKey);}).catch(()=>{sent.delete(eventKey);});
 }catch{/* Measurement never prevents the requested action. */}
}
export function useGrowthVisit(staff:boolean){
 useEffect(()=>{
  if(staff)return;
  const visit=()=>{try{if(!allowed())return;const daily=getDaily();measure('visit');measure('source',{detail:daily.source});measure('device',{detail:daily.device});}catch{}};
  visit();document.addEventListener('visibilitychange',visit);const timer=setInterval(visit,60000);
  return()=>{document.removeEventListener('visibilitychange',visit);clearInterval(timer);};
 },[staff]);
}
export function useGrowthStep(event:'craft_standard_step'|'craft_guided_step'|'restaurant_registration_step',step:number,enabled=true){
 useEffect(()=>{if(enabled)measure(event,{detail:String(step)});},[event,step,enabled]);
}
