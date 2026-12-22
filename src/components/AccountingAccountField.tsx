import React,{useEffect,useState} from 'react';
import {api} from '../api.js';
import {accountingError} from './accountingCopy.js';
import type {Language} from '../types.js';
export const accountBtn='min-h-11 rounded-xl bg-cyan-700 px-4 py-2 text-sm font-bold text-white disabled:opacity-50';
export const accountInput='min-h-11 w-full min-w-0 rounded-xl border border-slate-600 bg-slate-950 p-3 text-white';
export const financeText=(lang:Language,ka:string,en:string,ru:string)=>lang==='ka'?ka:lang==='ru'?ru:en;
export function AccountingAccountField({lang,onSaved}:{lang:Language,onSaved?:()=>void|Promise<void>}){
 const t=(ka:string,en:string,ru:string)=>financeText(lang,ka,en,ru);
 const [open,setOpen]=useState(false),[data,setData]=useState<any>(null),[error,setError]=useState(''),[busy,setBusy]=useState(false);
 useEffect(()=>{let current=true;if(open)api.request('/accounting/own-account').then(v=>current&&setData(v)).catch(()=>current&&setError(t('ანგარიშის სერვისი მიუწვდომელია','Account service unavailable','Сервис недоступен')));return()=>{current=false;};},[open,lang]);
 return <section className="rounded-2xl border border-slate-700 bg-slate-900 p-3 space-y-3">
  <button type="button" className={accountBtn+' w-full'} aria-expanded={open} onClick={()=>{setOpen(!open);setError('');}}>{t('ჩემი საბანკო ანგარიში','My bank account','Мой банковский счёт')}</button>
  {open&&<><p>{data?.last4?'•••• '+data.last4:'—'} {data?.verified?t('დადასტურებულია','Verified','Подтверждён'):t('დაუდასტურებელია','Unverified','Не подтверждён')}</p>
  {data&&!data.vaultReady&&<p role="alert">{t('დაცული საცავი არ არის გააქტიურებული','Secure vault not activated','Защищённое хранилище не настроено')}</p>}
  <form className="grid gap-3" onSubmit={async e=>{e.preventDefault();if(busy)return;const form=e.currentTarget,f=new FormData(form);setBusy(true);setError('');try{const a=await api.request<any>('/accounting/own-account',{method:'PUT',body:JSON.stringify({owner:f.get('owner'),bank:f.get('bank'),iban:f.get('iban'),password:f.get('password')})});setData({...a,vaultReady:true});form.reset();await onSaved?.();}catch(e:any){setError(accountingError(lang,e));}finally{setBusy(false);(form.elements.namedItem('password') as HTMLInputElement).value='';}}}>
   <label>{t('ანგარიშის მფლობელი','Account holder','Владелец счёта')}<input name="owner" required maxLength={160} className={accountInput}/></label>
   <label>{t('ბანკი','Bank','Банк')}<input name="bank" required maxLength={100} className={accountInput}/></label>
   <label>IBAN<input name="iban" required maxLength={32} className={accountInput} autoComplete="off"/></label>
   <label>{t('შენი მიმდინარე პაროლი','Your current password','Ваш текущий пароль')}<input name="password" type="password" autoComplete="current-password" required className={accountInput}/></label>
   <button className={accountBtn} disabled={busy||!data?.vaultReady}>{t('შენახვა','Save','Сохранить')}</button>
  </form></>}{error&&<p role="alert" className="text-rose-300">{error}</p>}
 </section>;
}
