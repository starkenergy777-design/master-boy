import React,{useEffect,useState,useRef} from 'react';
import {api} from '../api.js';
import type {Language,Role} from '../types.js';
export const MEMBER_PUSH_VERSION='member-marketing-push-v1';
export const isMemberPushRole=(roles:Role[])=>roles.some(r=>r==='CRAFTSMAN'||r==='RESTAURANT_OWNER'||r==='EVENT_OWNER')&&!roles.some(r=>r==='ADMIN'||r==='SUPER_ADMIN'||r==='ACCOUNTANT'||r==='AD_PARTNER');
const route='/member-push/';
const copy={
  ka:{title:'აქციებისა და სიახლეების შეტყობინებები',description:'ნებაყოფლობით ვეთანხმები Master Boy-ისგან კვირაში ერთხელ სარეკლამო სიახლეების, აქციებისა და მოწვევების პუშ შეტყობინებების მიღებას. თანხმობა არ არის რეგისტრაციის პირობა; მისი გაუქმება ნებისმიერ დროს უფასოდ შეიძლება ამავე კაბინეტში.',enable:'ჩართე აქციები და სიახლეები',disable:'გამორთე შეტყობინებები',on:'ჩართულია',off:'გამორთულია',other:'ჩართულია ანგარიშზე; ამ მოწყობილობაზე არა',unavailable:'ამ მოწყობილობაზე პუშ შეტყობინებები მიუწვდომელია ან ბრაუზერში დაბლოკილია.',error:'შეტყობინებების პარამეტრი ვერ განახლდა. სცადეთ ხელახლა.',loading:'იტვირთება…',retry:'ხელახლა ცდა'},
  ru:{title:'Уведомления об акциях и новостях',description:'Я добровольно соглашаюсь получать не чаще раза в неделю рекламные push-уведомления, акции и приглашения Master Boy. Согласие не требуется для регистрации и может быть бесплатно отозвано в любое время в этом кабинете.',enable:'Включить акции и новости',disable:'Отключить уведомления',on:'Включены',off:'Отключены',other:'Включены для аккаунта; не на этом устройстве',unavailable:'Push-уведомления недоступны на этом устройстве или заблокированы браузером.',error:'Не удалось обновить настройки. Повторите попытку.',loading:'Загрузка…',retry:'Повторить'},
  en:{title:'Offers and news notifications',description:'I voluntarily agree to receive marketing push notifications about Master Boy news, offers and invitations at most once a week. Consent is not required to register and may be withdrawn free of charge at any time in this cabinet.',enable:'Enable offers and news',disable:'Turn off notifications',on:'Enabled',off:'Disabled',other:'Enabled for account; not on this device',unavailable:'Push notifications are unavailable on this device or blocked in the browser.',error:'Could not update notification settings. Try again.',loading:'Loading…',retry:'Retry'}
};
const supported=()=>typeof Notification!=='undefined'&&'serviceWorker' in navigator&&'PushManager' in window;
async function subscription(){if(!supported())return null;return (await (await navigator.serviceWorker.getRegistration())?.pushManager.getSubscription())??null;}
function post<T=any>(action:string,body:object={}){return api.request<T>(route+action,{method:'POST',body:JSON.stringify(body),signal:AbortSignal.timeout(10000)});}
async function status(){const sub=await subscription().catch(()=>null);return post<{enabled:boolean,device:boolean}>('status',{endpoint:sub?.endpoint??null});}
async function ready(){
  let timeout:ReturnType<typeof setTimeout>|undefined;
  try{return await Promise.race([navigator.serviceWorker.ready,new Promise<never>((_,reject)=>{timeout=setTimeout(()=>reject(Error('WORKER_TIMEOUT')),8000);})]);}
  finally{clearTimeout(timeout);}
}
async function enable(){
  if(!supported()||await Notification.requestPermission()!=='granted')throw Error('DENIED');
  const [{key},reg]=await Promise.all([post<{key:string}>('key'),ready()]);
  const raw=atob(key.replace(/-/g,'+').replace(/_/g,'/').padEnd(Math.ceil(key.length/4)*4,'='));
  // VAPID uses the same server key as the existing staff channel; the server
  // keeps the consent and recipient tables strictly separate.
  const existing=await reg.pushManager.getSubscription();
  const sub=existing??await reg.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:Uint8Array.from(raw,c=>c.charCodeAt(0))});
  try{await post('enable',{subscription:sub.toJSON(),consentVersion:MEMBER_PUSH_VERSION});}
  catch(e){if(!existing)await sub.unsubscribe().catch(()=>{});throw e;}
}
async function disable(){
  const sub=await subscription().catch(()=>null);
  const current=await post<{device:boolean}>('status',{endpoint:sub?.endpoint??null});
  await post('disable');
  if(current.device)await sub?.unsubscribe().catch(()=>{});
  try{(await (await navigator.serviceWorker?.getRegistration())?.getNotifications({tag:'masterboy-member-updates'}))?.forEach(n=>n.close());}catch{}
}
export async function detachMemberPush(){
  const sub=await subscription().catch(()=>null);if(!sub)return;
  try{if((await post<{device:boolean}>('status',{endpoint:sub.endpoint})).device)await sub.unsubscribe();}
  catch{/* Server-side session cleanup still applies on logout. */}
}
export function MemberPushPanel({lang}:{lang:Language}){
  const t=copy[lang];
  const changing=useRef(false);
  const [state,setState]=useState<{enabled:boolean,device:boolean}|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState(false);
  const refresh=async()=>{setError(false);try{const value=await status();if(typeof value?.enabled!=='boolean'||typeof value.device!=='boolean')throw Error('BAD_STATUS');setState(value);}catch{setError(true);}};
  useEffect(()=>{void refresh();},[]);
  const change=async(on:boolean)=>{if(changing.current)return;changing.current=true;setBusy(true);setError(false);try{await (on?enable():disable());await refresh();}catch{setError(true);try{const value=await status();if(typeof value?.enabled==='boolean')setState(value);}catch{}}finally{changing.current=false;setBusy(false);}};
  const capable=supported()&&Notification.permission!=='denied';
  return <section data-testid="member-push-panel" className="mx-3 my-2 rounded-2xl border border-teal-500/40 bg-slate-900 p-3 text-slate-100 space-y-2">
    <h2 className="font-bold">{t.title}</h2>
    <p className="text-sm">{t.description}</p>
    {!state&&!error&&<p role="status">{t.loading}</p>}
    {state&&<p role="status" className={state.enabled?'text-emerald-300':'text-slate-300'}>{state.enabled?(state.device&&capable?t.on:t.other):t.off}</p>}
    {!capable&&<p className="text-sm text-amber-300">{t.unavailable}</p>}
    {error&&<p role="alert" className="text-red-300">{t.error}</p>}
    <div className="flex flex-wrap gap-2">
      {state&&capable&&!state.device&&<button type="button" disabled={busy} onClick={()=>void change(true)} className="min-h-11 rounded-xl bg-emerald-700 px-4 py-2 font-bold text-white shadow-md">{t.enable}</button>}
      {state?.enabled&&<button type="button" disabled={busy} onClick={()=>void change(false)} className="min-h-11 rounded-xl bg-red-800 px-4 py-2 font-bold text-white">{t.disable}</button>}
      {error&&<button type="button" disabled={busy} onClick={()=>void refresh()} className="min-h-11 rounded-xl border px-3">{t.retry}</button>}
    </div>
  </section>;
}
