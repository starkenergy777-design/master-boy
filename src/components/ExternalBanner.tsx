import React,{useEffect,useRef,useState} from 'react';
import type {Language} from '../types.js';
import {api} from '../api.js';
import {usePageRefresh} from '../pageRefresh.js';

const LIMIT=240;
type Entry={text:string;revision:string|null};
export const externalBannerTitle={ka:'გარე ბანერის ტექსტი',ru:'Текст внешнего баннера',en:'Public banner text'} as const;
const copy={
 ka:{title:'გარე ბანერის ტექსტი',hint:'შენახული ტექსტი საჯაროდ გამოჩნდება მობილურის მთავარ გვერდზე. მაქსიმუმ 240 სიმბოლო.',empty:'ტექსტი არ არის გამოქვეყნებული.',add:'ტექსტის დამატება',edit:'რედაქტირება',save:'შენახვა',remove:'წაშლა',confirm:'ტექსტი ყველასთვის წაიშალოს?',cancel:'გაუქმება',saved:'ტექსტი გამოქვეყნდა.',deleted:'ტექსტი წაიშალა.',loading:'იტვირთება…',failed:'მოთხოვნა ვერ დადასტურდა. გადაამოწმეთ შენახული ტექსტი.',conflict:'ტექსტი სხვა სესიაში შეიცვალა. გადაამოწმეთ შენახული ვერსია.',reload:'შენახული ტექსტის გადამოწმება',preview:'ტელევიზორის ეკრანი'},
 ru:{title:'Текст внешнего баннера',hint:'Сохранённый текст будет виден на главной странице мобильной версии. Максимум 240 символов.',empty:'Текст не опубликован.',add:'Добавить текст',edit:'Редактировать',save:'Сохранить',remove:'Удалить',confirm:'Удалить текст для всех?',cancel:'Отмена',saved:'Текст опубликован.',deleted:'Текст удалён.',loading:'Загрузка…',failed:'Не удалось подтвердить запрос. Проверьте сохранённый текст.',conflict:'Текст изменён в другом сеансе. Проверьте сохранённую версию.',reload:'Проверить сохранённый текст',preview:'Экран телевизора'},
 en:{title:'Public banner text',hint:'Saved text is publicly displayed on the mobile homepage. Maximum 240 characters.',empty:'No text published.',add:'Add text',edit:'Edit',save:'Save',remove:'Delete',confirm:'Delete the text for everyone?',cancel:'Cancel',saved:'Text published.',deleted:'Text deleted.',loading:'Loading…',failed:'The request could not be confirmed. Check the saved text.',conflict:'Text changed in another session. Check the saved version.',reload:'Check saved text',preview:'TV screen'}
} as const;
function validEntry(value:unknown):value is Entry{
 return !!value&&typeof value==='object'&&'text'in value&&typeof value.text==='string'&&value.text.length<=LIMIT&&'revision'in value&&(value.revision===null||typeof value.revision==='string');
}
function RetroTV({text,label}:{text:string;label:string}){
 return <div className="mb-retro-tv" role="region" aria-label={label}>
    <div className="mb-retro-tv-screen"><p aria-live="polite">{text}</p></div>
    <div className="mb-retro-tv-controls" aria-hidden="true"><i/><i/><span/></div>
 </div>;
}
export function ExternalBanner({lang}:{lang:Language}){
 const [text,setText]=useState(''),refresh=usePageRefresh();
 useEffect(()=>{
   let alive=true,controller:AbortController|null=null,serial=0;
   const load=()=>{
     if(document.visibilityState!=='visible')return;
     controller?.abort();controller=new AbortController();
     const current=++serial;
     api.request<{text:string}>('/public/external-banner',{signal:controller.signal,cache:'no-store'}).then(data=>{
       if(alive&&current===serial&&typeof data?.text==='string'&&data.text.length<=LIMIT)setText(data.text);
     }).catch(()=>{if(alive&&current===serial)setText('');});
   };
   load();const timer=setInterval(load,60000);
   document.addEventListener('visibilitychange',load);
   return()=>{alive=false;controller?.abort();clearInterval(timer);document.removeEventListener('visibilitychange',load);};
 },[refresh]);
 return <section data-testid="mobile-retro-banner" className="mb-mobile-retro-banner"><RetroTV text={text} label={copy[lang].preview}/></section>;
}
export function ExternalBannerAdminPanel({lang}:{lang:Language}){
 const t=copy[lang], [saved,setSaved]=useState<Entry|null>(null),[draft,setDraft]=useState(''),[editing,setEditing]=useState(false),[deleting,setDeleting]=useState(false),[busy,setBusy]=useState(false),[failed,setFailed]=useState(''),[notice,setNotice]=useState(''),[attempt,setAttempt]=useState(0);
 const locked=useRef(false),mounted=useRef(false);
 useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;};},[]);
 useEffect(()=>{
   const c=new AbortController();setSaved(null);setFailed('');setNotice('');setEditing(false);setDeleting(false);
   api.request<Entry>('/admin/external-banner',{signal:c.signal,cache:'no-store'}).then(v=>{
    if(!c.signal.aborted){if(!validEntry(v))throw Error('Invalid banner entry');setSaved(v);setDraft(v.text);}
   }).catch(()=>{if(!c.signal.aborted)setFailed(t.failed);});
   return()=>c.abort();
 },[attempt,lang]);
 async function save(value:string){
   if(!saved||locked.current||value.length>LIMIT)return;
   if(value===saved.text&&!deleting){setEditing(false);return;}
   locked.current=true;setBusy(true);setFailed('');setNotice('');
   try{
    const result=await api.request<Entry>('/admin/external-banner',{method:'PUT',body:JSON.stringify({text:value,expectedRevision:saved.revision})});
    if(!validEntry(result)||result.revision===null||result.text!==value.trim())throw Error('Unconfirmed edit');
    if(mounted.current){setSaved(result);setDraft(result.text);setEditing(false);setDeleting(false);setNotice(value.trim()?t.saved:t.deleted);}
   }catch(error:any){
    if(mounted.current){setFailed(error?.code==='BANNER_CHANGED'?t.conflict:t.failed);}
   }finally{locked.current=false;if(mounted.current)setBusy(false);}
 }
 return <section data-external-banner-admin className="superadmin-panel rounded-2xl p-4 space-y-3">
  <p className="text-sm">{t.hint}</p>
  {failed&&<div role="alert" className="space-y-2"><p>{failed}</p><button type="button" disabled={busy} onClick={()=>setAttempt(n=>n+1)} className="min-h-11 rounded-xl border px-3 py-2">{t.reload}</button></div>}
  {notice&&<p role="status" className="text-emerald-400 font-semibold">{notice}</p>}
  {!saved&&!failed&&<p role="status">{t.loading}</p>}
  {saved&&<>
    <RetroTV text={saved.text} label={t.preview}/>
    {!saved.text&&!editing&&<p>{t.empty}</p>}
    {editing?<div className="space-y-2">
      <label className="block font-semibold text-sm" htmlFor="external-banner-message">{t.title}</label>
      <textarea id="external-banner-message" maxLength={LIMIT} rows={5} value={draft} disabled={busy} onChange={e=>setDraft(e.target.value)} className="w-full min-w-0 rounded-xl border border-slate-600 bg-slate-950 p-3 text-base text-white"/>
      <div className="text-xs text-right">{draft.length}/{LIMIT}</div>
      <div className="flex flex-wrap gap-2"><button type="button" data-banner-save disabled={busy||!draft.trim()||!!failed} onClick={()=>void save(draft)} className="min-h-11 rounded-xl bg-emerald-700 px-4 py-2 font-bold text-white">{t.save}</button><button type="button" disabled={busy} onClick={()=>{setEditing(false);setDraft(saved.text);}} className="min-h-11 rounded-xl border px-3 py-2">{t.cancel}</button></div>
    </div>:!deleting?<div className="flex flex-wrap gap-2"><button type="button" data-banner-edit disabled={busy||!!failed} onClick={()=>{setDraft(saved.text);setEditing(true);setNotice('');}} className="min-h-11 rounded-xl bg-emerald-700 px-4 py-2 font-bold text-white">{saved.text?t.edit:t.add}</button>
      {!!saved.text&&<button type="button" data-banner-delete disabled={busy||!!failed} onClick={()=>{setDeleting(true);setNotice('');}} className="min-h-11 rounded-xl bg-rose-700 px-4 py-2 font-bold text-white">{t.remove}</button>}</div>:
      <div role="group" aria-label={t.confirm} className="space-y-2"><p>{t.confirm}</p><div className="flex gap-2"><button type="button" data-banner-confirm-delete disabled={busy||!!failed} onClick={()=>void save('')} className="min-h-11 rounded-xl bg-rose-700 px-4 py-2 font-bold text-white">{t.remove}</button><button type="button" disabled={busy} onClick={()=>setDeleting(false)} className="min-h-11 rounded-xl border px-3 py-2">{t.cancel}</button></div></div>}
  </>}
 </section>;
}
