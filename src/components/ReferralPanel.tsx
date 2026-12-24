import React,{useEffect,useRef,useState} from 'react';
import {api} from '../api.js';
import type {Language,City,Profession} from '../types.js';
import type {ReferralSummary} from '../../server/referral-types.js';
import {REFERRAL_TERMS} from '../../server/referral-types.js';
import {simpleReferralCopy,referralCopy,referralError,referralState,freeReferralCopy} from './referralCopy.js';

export const referralButton='min-h-11 w-full min-w-0 whitespace-normal break-words rounded-xl border-2 border-slate-500 bg-sky-100 px-3 py-2 text-sm font-semibold text-slate-950 disabled:opacity-50 active:translate-y-px active:brightness-95';
export const referralField='min-h-11 w-full min-w-0 rounded-xl border-2 border-slate-500 bg-white px-3 py-2 text-base text-slate-950';
// App normalizes public URLs before a registration form mounts. Capture the
// public invitation in this page's memory, without cookies or persistent storage.
const openingReferral=typeof window==='undefined'?'':new URLSearchParams(window.location.search).get('mb_ref')||'';
export function initialReferralCode(){
  if(typeof window==='undefined')return '';
  const code=new URLSearchParams(window.location.search).get('mb_ref')||openingReferral;
  return /^[a-z2-9]{8}$/i.test(code)?code.toUpperCase():'';
}
type NamedScope={cityId:string;professionId:string;cityName:string;professionName:string;amountMinor?:number};
type ReferralPreview={eligibleCategories:NamedScope[];deadline:string;discountPercent?:number};
type ReferralLookup={code:string;lang:Language;busy:boolean;preview?:ReferralPreview;error?:string};
export function ReferralRegistrationField({lang,value,onChange,cityId,professionId}:{lang:Language;value:string;onChange:(value:string)=>void;cityId?:string;professionId?:string}){
  const dialog=useRef<HTMLDialogElement>(null);
  const t=referralCopy[lang];
  const [lookup,setLookup]=useState<ReferralLookup|null>(null);
  const latestRequest=useRef<symbol|null>(null);
  const validCode=/^[A-Z2-9]{8}$/.test(value);
  const current=validCode&&lookup?.code===value&&lookup.lang===lang?lookup:null;
  const busy=current?.busy??false,preview=current?.preview,error=current?.error;
  const [availability,setAvailability]=useState<{active:boolean;freeTariff?:boolean}|null>(null);
  useEffect(()=>{let live=true;setAvailability(null);const query=cityId&&professionId?'?cityId='+encodeURIComponent(cityId)+'&professionId='+encodeURIComponent(professionId):'';
    api.request<{active:boolean;freeTariff?:boolean}>('/public/referral-campaign'+query,{cache:'no-store'}).then(v=>{if(live)setAvailability(v);}).catch(()=>{});return()=>{live=false;};},[cityId,professionId]);
  useEffect(()=>{
    latestRequest.current=null;
    setLookup(null);
    return()=>{latestRequest.current=null;};
  },[value,lang]);
  async function check(){
    if(!validCode||busy)return;
    const request=Symbol();
    latestRequest.current=request;
    setLookup({code:value,lang,busy:true});
    try{
      const result=await api.request<ReferralPreview>('/public/referrals/'+encodeURIComponent(value)+'?lang='+lang);
      if(latestRequest.current===request)setLookup({code:value,lang,busy:false,preview:result});
    }catch(e:any){
      if(latestRequest.current===request)setLookup({code:value,lang,busy:false,error:referralError(lang,e.code)});
    }
  }
  if(availability?.freeTariff)return value?<p role="status" data-referral-free-tariff className="break-words text-sm">{freeReferralCopy[lang].registration}</p>:null;
  if(!availability?.active&&!value)return null;
  return <div className="mb-referral-registration min-w-0 text-sm">
    <button type="button" className={referralButton} aria-haspopup="dialog" onClick={()=>dialog.current?.showModal()}>{t.optional}{value?' · '+value:''}</button>
    <dialog ref={dialog} aria-label={t.optional} className="mb-referral-code-dialog fixed inset-0 m-auto max-h-[calc(100dvh-32px)] w-[min(480px,calc(100vw-24px))] min-w-0 overflow-y-auto rounded-2xl border-2 border-slate-500 bg-slate-50 p-4 text-slate-950 shadow-2xl">
    <div className="min-w-0 space-y-3">
      <h3 className="break-words text-base font-bold">{t.optional}</h3>
      <input aria-label={t.code} className={referralField} value={value} maxLength={8} autoComplete="off" autoCapitalize="characters" spellCheck={false} onChange={e=>{latestRequest.current=null;setLookup(null);onChange(e.target.value.toUpperCase());}}/>
      <button type="button" className={referralButton} disabled={busy||!validCode} onClick={()=>void check()}>{busy?'…':t.check}</button>
      <p className="break-words">{preview?.discountPercent===30?({ka:'კოდით თქვენი პირველი ფასიანი TOP 15 შეძენა მოქმედ დადებით ტარიფზე 30%-ით იაფია. ადგილი მოქმედი წესებით ნაწილდება.',ru:'Первая платная покупка TOP 15 по коду на 30% дешевле положительного тарифа. Места распределяются по действующим правилам.',en:'Your first paid TOP 15 purchase with this code is 30% below the current positive tariff. Existing capacity rules apply.'}[lang]):preview?t.newUser:({ka:'კოდის მოქმედება და პირობები გადაამოწმეთ კოდის შემოწმების ღილაკით.',ru:'Проверьте действие и условия кода кнопкой проверки.',en:'Use the check button to verify the code and its terms.'}[lang])}</p>
      {preview&&<div role="status" className="space-y-1"><p>{t.valid}</p><ul className="list-inside list-disc break-words">{preview.eligibleCategories.map(s=><li key={s.cityId+s.professionId}>{s.cityName} · {s.professionName}{s.amountMinor!==undefined?` · ${(s.amountMinor/100).toFixed(2)} GEL`:''}</li>)}</ul><p>{t.deadline}: {new Date(preview.deadline).toLocaleString(lang==='ka'?'ka-GE':lang==='ru'?'ru-RU':'en-GB',{timeZone:'Asia/Tbilisi'})}</p></div>}
      {error&&<p role="alert" className="break-words text-red-800">{error}</p>}
      <button type="button" className={referralButton} onClick={()=>dialog.current?.close()}>{lang==='ka'?'დახურვა':lang==='ru'?'Закрыть':'Close'}</button>
    </div>
    </dialog>
  </div>;
}
export function ReferralPanel({lang,onUsed}:{lang:Language;onUsed:()=>void|Promise<void>}){
  const t=referralCopy[lang];const [data,setData]=useState<ReferralSummary|null>(null),[busy,setBusy]=useState(false),[accepted,setAccepted]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState('');
  const [categories,setCategories]=useState<NamedScope[]>([]),[open,setOpen]=useState(false);
  const reload=async()=>{const next=await api.request<ReferralSummary>('/craftsmen/me/referrals',{cache:'no-store'});setData(next);return next;};
  useEffect(()=>{let live=true,serial=0;
    const refresh=()=>{if(document.visibilityState!=='visible')return;const request=++serial;api.request<ReferralSummary>('/craftsmen/me/referrals',{cache:'no-store'}).then(v=>{if(live&&request===serial)setData(v);}).catch(()=>{if(live&&request===serial)setData(null);});};
    refresh();const timer=setInterval(refresh,60_000);window.addEventListener('focus',refresh);document.addEventListener('visibilitychange',refresh);return()=>{live=false;clearInterval(timer);window.removeEventListener('focus',refresh);document.removeEventListener('visibilitychange',refresh);};},[]);
  const scopeKey=data?.eligibleCategories?.map(s=>s.cityId+':'+s.professionId).join(',');
  useEffect(()=>{setCategories([]);if(!open||!data?.eligibleCategories)return;let live=true;(Promise.all([api.getCities(),api.getProfessions()]) as Promise<[City[],Profession[]]>).then(([cities,professions])=>{if(live)setCategories(data.eligibleCategories!.map(s=>({...s,cityName:cities.find(c=>c.id===s.cityId)?.name||'',professionName:professions.find(p=>p.id===s.professionId)?.name||''})));}).catch(()=>{});return()=>{live=false;};},[open,scopeKey,lang]);
  if(!data?.available)return null;
  async function act(path:string,body:unknown){if(busy)return;setBusy(true);setError('');setNotice('');try{await api.request(path,{method:'POST',body:JSON.stringify(body)});await reload();if(path.endsWith('/use'))await onUsed();}catch(e:any){setError(referralError(lang,e.code));}finally{setBusy(false);}}
  async function copy(){try{const fresh=await reload();if(!fresh.canShare||!fresh.code){setError(freeReferralCopy[lang].paused);return;}const link=new URL('/',window.location.origin);link.searchParams.set('mb_ref',fresh.code);await navigator.clipboard.writeText(link.href);setNotice(t.copied);}catch{setError(t.unavailable);}}
  return <details className="mb-referral-panel min-w-0 rounded-2xl border-2 border-slate-400 bg-slate-50 p-3 text-slate-950" onToggle={e=>setOpen(e.currentTarget.open)}>
    <summary className="cursor-pointer whitespace-normal break-words text-base font-bold">{data.pausedByFreeTariff?freeReferralCopy[lang].history:t.title}</summary>
    <div className="mt-3 min-w-0 space-y-3 text-sm leading-relaxed">
      <p>{data.pausedByFreeTariff?freeReferralCopy[lang].paused:data.program==='SIMPLE_V1'?simpleReferralCopy[lang].terms:t.terms}</p>
      {data.code&&<><div className="flex min-w-0 flex-wrap items-center justify-between gap-2">{!data.pausedByFreeTariff&&<span>{t.code}: <strong className="break-all font-mono text-lg">{data.code}</strong></span>}<span>{referralState(lang,data.status)}</span></div><p>{t.progress}: <strong>{data.progress||0}/3</strong> · {t.pending}: {data.pending||0}</p>{data.canShare&&<button type="button" className={referralButton} onClick={()=>void copy()}>{t.copy}</button>}</>}
      {!data.pausedByFreeTariff&&!!categories.length&&<div><p className="font-semibold">{t.eligible}</p><ul className="list-inside list-disc break-words">{categories.map(s=><li key={s.cityId+s.professionId}>{s.cityName} · {s.professionName}</li>)}</ul></div>}
      {data.canJoin&&<><label className="flex min-w-0 items-start gap-2"><input type="checkbox" className="mt-1 h-5 w-5 shrink-0" checked={accepted} onChange={e=>setAccepted(e.target.checked)}/><span>{t.accept}</span></label><button type="button" disabled={!accepted||busy} className={referralButton} onClick={()=>void act('/craftsmen/me/referrals/join',{accepted,termsVersion:data!.termsVersion||REFERRAL_TERMS})}>{busy?'…':t.join}</button></>}
      {data.rewardExpiresAt&&<p>{t.expires}: {new Date(data.rewardExpiresAt).toLocaleDateString(lang==='ka'?'ka-GE':lang==='ru'?'ru-RU':'en-GB')}</p>}
      {data.status==='AVAILABLE'&&<button type="button" disabled={busy} className={referralButton} onClick={()=>void act('/craftsmen/me/referrals/'+data.rewardId+'/use',{})}>{busy?'…':t.use}</button>}
      {!!data.history?.length&&<div className="space-y-2">{data.history.map(g=><div key={g.rewardId} className="min-w-0 space-y-1 rounded-xl border border-slate-400 p-2"><p className="break-words">{!data.pausedByFreeTariff&&<>{t.code}: {g.code} · </>}{referralState(lang,g.status)} · {g.progress}/3</p>{g.rewardExpiresAt&&<p>{t.expires}: {new Date(g.rewardExpiresAt).toLocaleDateString(lang)}</p>}{g.status==='AVAILABLE'&&<button type="button" className={referralButton} disabled={busy} onClick={()=>void act('/craftsmen/me/referrals/'+g.rewardId+'/use',{})}>{t.use}</button>}</div>)}</div>}
      {error&&<p role="alert" className="break-words text-red-800">{error}</p>}{notice&&<p role="status">{notice}</p>}
    </div>
  </details>;
}

export function ReferralPurchaseNotice({lang,cityId,professionId,amountMinor}:{lang:Language;cityId:string;professionId:string;amountMinor?:number}){
  const t=referralCopy[lang];const [info,setInfo]=useState<{qualifies:boolean;deadline:string}|null>(null);
  useEffect(()=>{setInfo(null);if(!cityId||!professionId||amountMinor===0)return;let live=true;api.request<{qualifies:boolean;deadline:string}|null>('/craftsmen/me/referrals/incoming?cityId='+encodeURIComponent(cityId)+'&professionId='+encodeURIComponent(professionId)).then(v=>{if(live)setInfo(v);}).catch(()=>{});return()=>{live=false;};},[cityId,professionId,amountMinor]);
  if(!info||amountMinor===0)return null;
  return <aside className="mb-referral-purchase min-w-0 space-y-1 rounded-xl border-2 border-slate-400 bg-slate-50 p-3 text-sm leading-relaxed text-slate-950"><p className="font-bold">{t.incoming}</p><p>{info.qualifies?t.qualifies:t.notQualifies}</p><p>{t.purchaseDeadline}: {new Date(info.deadline).toLocaleDateString(lang==='ka'?'ka-GE':lang==='ru'?'ru-RU':'en-GB')}</p></aside>;
}
