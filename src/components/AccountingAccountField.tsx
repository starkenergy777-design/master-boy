import React,{useEffect,useLayoutEffect,useRef,useState} from 'react';
import {api} from '../api.js';
import {accountingError} from './accountingCopy.js';
import type {Language} from '../types.js';
export const accountBtn='min-h-11 rounded-xl bg-cyan-700 px-4 py-2 text-sm font-bold text-white disabled:opacity-50';
export const accountInput='min-h-11 w-full min-w-0 rounded-xl border border-slate-600 bg-slate-950 p-3 text-white';
export const financeText=(lang:Language,ka:string,en:string,ru:string)=>lang==='ka'?ka:lang==='ru'?ru:en;
type AccountInfo={last4:string|null;owner?:string|null;bank?:string|null;version?:string|null;verified:boolean;vaultReady:boolean};
export function AccountingAccountField({lang,onSaved}:{lang:Language,onSaved?:()=>void|Promise<void>}){
 const t=(ka:string,en:string,ru:string)=>financeText(lang,ka,en,ru);
 const [open,setOpen]=useState(false),[mode,setMode]=useState<'edit'|'delete'>('edit'),[data,setData]=useState<AccountInfo|null>(null),[error,setError]=useState(''),[notice,setNotice]=useState(''),[busy,setBusy]=useState(false);
 const sectionRef=useRef<HTMLElement>(null);
 useLayoutEffect(()=>{
  if(!open||!sectionRef.current?.closest('[data-sa-personal-account]'))return;
  const viewport=sectionRef.current.closest('.mb-screen-viewport');
  if(viewport)viewport.scrollTop=0;
 },[open]);
 const load=()=>api.request<AccountInfo>('/accounting/own-account');
 useEffect(()=>{let current=true;load().then(v=>current&&setData(v)).catch(()=>current&&setError(t('ანგარიშის სერვისი მიუწვდომელია','Account service unavailable','Сервис недоступен')));return()=>{current=false;};},[lang,open]);
 const show=(next:'edit'|'delete')=>{setMode(next);setOpen(true);setError('');setNotice('');};
 const submit=async(e:React.FormEvent<HTMLFormElement>)=>{
  e.preventDefault();if(busy||!data)return;const form=e.currentTarget,f=new FormData(form);setBusy(true);setError('');setNotice('');
  try{
   const body=mode==='delete'?{version:data.version,password:f.get('password')}:{owner:f.get('owner'),bank:f.get('bank'),iban:f.get('iban'),password:f.get('password'),expectedVersion:data.version??null};
   const a=await api.request<AccountInfo>('/accounting/own-account'+(mode==='delete'?'/delete':''),{method:mode==='delete'?'POST':'PUT',body:JSON.stringify(body)});
   setData(a);setOpen(false);setNotice(mode==='delete'?t('ანგარიში წაშლილია','Account removed','Счёт удалён'):t('ანგარიში შენახულია','Account saved','Счёт сохранён'));
   try{await onSaved?.();}catch{setNotice(t('შენახულია; სია განაახლეთ','Saved; refresh the list','Сохранено; обновите список'));}
  }catch(e:any){setError(accountingError(lang,e));}finally{setBusy(false);const pw=form.elements.namedItem('password') as HTMLInputElement|null;if(pw)pw.value='';}
 };
 const saved=!!data?.last4;
 return <section ref={sectionRef} className="rounded-2xl border border-slate-700 bg-slate-900 p-3 space-y-3">
  <button type="button" className={accountBtn+' w-full'} disabled={busy} aria-expanded={open} onClick={()=>{if(open)setOpen(false);else show('edit');}}>{t('ჩემი საბანკო ანგარიში','My bank account','Мой банковский счёт')}</button>
  {data&&<div className="rounded-xl border border-slate-700 p-3 space-y-2 break-words">
   {saved?<><strong>{data.owner||''} {data.bank?' · '+data.bank:''}</strong><p>IBAN •••• {data.last4} · {data.verified?t('დადასტურებულია','Verified','Подтверждён'):t('დაუდასტურებელია','Unverified','Не подтверждён')}</p>
    {!open&&<div className="flex flex-wrap gap-2"><button type="button" className={accountBtn} onClick={()=>show('edit')}>{t('შეცვლა','Edit','Изменить')}</button><button type="button" className={accountBtn+' !bg-rose-700'} disabled={!data.version} onClick={()=>show('delete')}>{t('წაშლა','Remove','Удалить')}</button></div>}
   </>:<p>{t('ანგარიში ჯერ არ არის შენახული','No account saved','Счёт не сохранён')}</p>}
  </div>}
  {open&&<>{data&&!data.vaultReady&&<p role="alert">{t('დაცული საცავი არ არის გააქტიურებული','Secure vault not activated','Защищённое хранилище не настроено')}</p>}
   <form key={mode+':'+(data?.version??'new')} className="grid gap-3" onSubmit={submit}>
    {mode==='edit'?<><label>{t('ანგარიშის მფლობელი','Account holder','Владелец счёта')}<input name="owner" defaultValue={data?.owner??''} required maxLength={160} className={accountInput}/></label>
    <label>{t('ბანკი','Bank','Банк')}<input name="bank" defaultValue={data?.bank??''} required maxLength={100} className={accountInput}/></label>
    <label>IBAN<input name="iban" required maxLength={32} placeholder={saved?t('შეიყვანეთ სწორი IBAN სრულად','Enter the complete correct IBAN','Введите полный правильный IBAN'):undefined} className={accountInput} autoComplete="off"/></label>
    {saved&&<small>{t('ახალი ანგარიში ჩაანაცვლებს ძველს და ხელახლა დასჭირდება დადასტურება.','Replacement removes the old details and requires verification again.','Новые реквизиты заменят прежние и потребуют повторного подтверждения.')}</small>}</>:<p role="alert">{t('წაიშლება მხოლოდ მიმდინარე პირადი ანგარიში. გადარიცხვების ისტორია უცვლელი დარჩება.','Remove only the current personal account. Transfer history is retained.','Удаляются только текущие реквизиты. История переводов сохраняется.')}</p>}
    <label>{t('შენი მიმდინარე პაროლი','Your current password','Ваш текущий пароль')}<input name="password" type="password" autoComplete="current-password" required className={accountInput}/></label>
    <div className="flex flex-wrap gap-2"><button className={accountBtn+(mode==='delete'?' !bg-rose-700':'')} disabled={busy||!data||(mode==='edit'?!data.vaultReady:!data.version)}>{mode==='delete'?t('წაშლის დადასტურება','Confirm removal','Подтвердить удаление'):t('შენახვა','Save','Сохранить')}</button><button type="button" className={accountBtn+' !bg-slate-700'} disabled={busy} onClick={()=>{setOpen(false);setError('');}}>{t('გაუქმება','Cancel','Отмена')}</button></div>
   </form></>}
  {notice&&<p role="status" className="text-emerald-300">{notice}</p>}{error&&<p role="alert" className="text-rose-300">{error}</p>}
 </section>;
}
