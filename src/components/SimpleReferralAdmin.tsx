import React,{useState} from 'react';
import {usePromotionSwitch} from './TariffDialog.js';
import {api} from '../api.js';
import type {Language} from '../types.js';
import {referralButton} from './ReferralPanel.js';
import {simpleReferralCopy,referralCopy,freeReferralCopy} from './referralCopy.js';
export function SimpleReferralReviews({lang,reviews,onChanged}:{lang:Language;reviews:Array<{id:string;name:string;phone:string}>;onChanged:()=>Promise<void>}){
 const t=referralCopy[lang],[notes,setNotes]=useState<Record<string,string>>({}),[verified,setVerified]=useState<Record<string,boolean>>({}),[busy,setBusy]=useState(''),[error,setError]=useState(false);
 if(!reviews.length)return null;
 async function approve(id:string){if(busy||!verified[id]||(notes[id]||'').trim().length<10)return;setBusy(id);setError(false);try{await api.request('/admin/top15/referrals/identity/'+encodeURIComponent(id),{method:'POST',body:JSON.stringify({confirmed:true,note:notes[id]})});await onChanged();}catch{setError(true);}finally{setBusy('');}}
 return <details className="min-w-0 rounded-2xl border-2 border-slate-400 bg-slate-50 p-3 text-slate-950"><summary className="cursor-pointer font-bold">{t.reviews}</summary><div className="mt-3 space-y-3">{reviews.map(r=><article key={r.id} className="min-w-0 space-y-2 rounded-xl border border-slate-400 p-3"><p className="break-words">{r.name}</p><a href={'tel:'+r.phone}>{r.phone}</a><textarea aria-label={t.note} placeholder={t.note} maxLength={300} className="min-h-11 w-full min-w-0 rounded-xl border-2 border-slate-500 bg-white p-3 text-base" value={notes[r.id]||''} onChange={e=>setNotes(old=>({...old,[r.id]:e.target.value}))}/><label className="flex items-start gap-2"><input type="checkbox" checked={!!verified[r.id]} onChange={e=>setVerified(old=>({...old,[r.id]:e.target.checked}))}/><span>{t.identityConfirm}</span></label><button type="button" className={referralButton} disabled={!!busy||!verified[r.id]||(notes[r.id]||'').trim().length<10} onClick={()=>void approve(r.id)}>{t.verify}</button></article>)}{error&&<p role="alert" className="text-red-800">{t.unavailable}</p>}</div></details>;
}
export function SimpleReferralAdmin({lang,state,locked,onChanged,cities,professions,onOpenPrices}:{lang:Language;
 cities?:{id:string;name:string}[];professions?:{id:string;name:string}[];onOpenPrices?:()=>void;state:{enabled:boolean;pausedByFreeTariff?:boolean;participants:number;limit:number};locked:boolean;onChanged:()=>Promise<void>}){
 const {change,dialog,ask}=usePromotionSwitch(lang,cities,professions);
 async function showPrices(){
   const [reason,confirm]={
     ka:['მოწვევის ფასდაკლება არ მოქმედებს. პროგრამის არცერთ აქტიურ კატეგორიაში TOP 15-ის დადებითი ფასი არ არის დაყენებული.','TOP 15-ის ტარიფების შეცვლა'],
     ru:['Скидка за приглашение недоступна. Ни в одной активной категории программы нет положительной цены TOP 15.','Изменить тарифы TOP 15'],
     en:['Invitation discounts are unavailable. No active category in this program has a positive TOP 15 price.','Edit TOP 15 prices']
   }[lang];
   if(await ask({reason,details:[],confirm})!==null)onOpenPrices?.();
 }
 const t=simpleReferralCopy[lang],[busy,setBusy]=useState(false),[error,setError]=useState(false),[open,setOpen]=useState(true);
 async function toggle(){if(busy)return;setBusy(true);setError(false);try{
   const result=await change('referral',confirmPause=>api.request<{pausedByFreeTariff?:boolean}>('/admin/top15/referrals/simple',
     {method:'POST',body:JSON.stringify({enabled:!state.enabled,confirmPause})}));
   if(result===null)return;
   await onChanged();window.dispatchEvent(new Event('mb-promotion-changed'));
   if(result.pausedByFreeTariff&&onOpenPrices)await showPrices();
 }catch(e){
   if(onOpenPrices&&(e as {code?:string}).code==='REFERRAL_CATEGORY_INVALID')await showPrices();
   else setError(true);
 }finally{setBusy(false);}}
 return <details open={open} onToggle={e=>setOpen(e.currentTarget.open)} className="mb-referral-admin min-w-0 rounded-2xl border-2 border-slate-400 bg-slate-50 p-3 text-slate-950">{dialog}<summary className="cursor-pointer break-words text-base font-bold">{t.title}</summary><div className="mt-3 min-w-0 space-y-3 text-sm leading-relaxed"><p>{t.terms}</p><p role="status" className="font-bold">{state.pausedByFreeTariff?freeReferralCopy[lang].admin:state.enabled?t.active:t.paused} · {t.members}: {state.participants}/{state.limit}</p>
 {state.pausedByFreeTariff&&onOpenPrices&&<button type="button" className={referralButton} disabled={busy||locked} onClick={showPrices}>{lang==='ka'?'TOP 15-ის ტარიფების შეცვლა':lang==='ru'?'Изменить тарифы TOP 15':'Edit TOP 15 prices'}</button>}<button type="button" aria-pressed={state.enabled} aria-busy={busy} disabled={busy||locked} onClick={()=>void toggle()} className={referralButton+' active:translate-y-px active:brightness-95'}>{busy?t.busy:state.enabled?t.off:t.on}</button>{error&&<p role="alert" className="text-red-800">{t.error}</p>}</div></details>;
}
