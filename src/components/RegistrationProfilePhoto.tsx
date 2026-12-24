import React, {useEffect,useRef,useState} from 'react';
import type {Language} from '../types.js';
import {compressOrganizerLogo} from '../events/organizerLogo.js';
import {photoPreviewUrl} from '../photo-url.js';

export const registrationPhotoCopy={
 ka:{label:'ფოტო (თუ გსურთ)',choose:'ფოტოს ატვირთვა',change:'ფოტოს შეცვლა',remove:'ფოტოს გაუქმება',working:'ფოტო იკუმშება…',error:'ფოტო ვერ დამუშავდა. სცადეთ სხვა JPEG, PNG ან WebP ფოტო (20 მბ-მდე).',selected:'ფოტო არჩეულია'},
 ru:{label:'Фото (по желанию)',choose:'Загрузить фото',change:'Заменить фото',remove:'Убрать фото',working:'Сжимаем фото…',error:'Не удалось обработать фото. Выберите другое JPEG, PNG или WebP до 20 МБ.',selected:'Фото выбрано'},
 en:{label:'Photo (optional)',choose:'Upload photo',change:'Replace photo',remove:'Remove photo',working:'Compressing photo…',error:'Could not process photo. Try another JPEG, PNG or WebP up to 20 MB.',selected:'Photo selected'}
};
export function RegistrationProfilePhoto({lang,value,change,pending,onPending}:{lang:Language;value:string;change:(value:string)=>void;pending:boolean;onPending:(value:boolean)=>void}){
 const c=registrationPhotoCopy[lang],input=useRef<HTMLInputElement>(null),version=useRef(0),[error,setError]=useState(false);
 useEffect(()=>()=>{version.current++;onPending(false);},[]);
 async function pick(file:File){
  const id=++version.current;setError(false);onPending(true);
  try{const image=await compressOrganizerLogo(file);if(id===version.current)change(image);}
  catch{if(id===version.current)setError(true);}
  finally{if(id===version.current)onPending(false);}
 }
 return <section className="mb-registration-upload min-w-0" aria-label={c.label}>
  <div className="mb-registration-upload-row flex min-w-0 items-center gap-2">
   <span className="text-xs min-w-0 flex-1">{c.label}</span>
   <input ref={input} type="file" aria-label={c.choose} accept="image/jpeg,image/png,image/webp" className="sr-only" tabIndex={-1} disabled={pending} onChange={e=>{const file=e.currentTarget.files?.[0];e.currentTarget.value='';if(file)void pick(file);}}/>
   {value&&<img src={photoPreviewUrl(value)} alt={c.selected} width={38} height={38} className="h-9 w-9 rounded object-cover shrink-0"/>}
   <button type="button" className="mb-registration-upload-button shrink-0 rounded-lg border border-emerald-800 bg-emerald-700 px-3 py-2 text-xs font-bold text-white" disabled={pending} onClick={()=>input.current?.click()}>{pending?c.working:value?c.change:c.choose}</button>
   {value&&<button type="button" aria-label={c.remove} title={c.remove} className="rounded border p-2 text-sm shrink-0" disabled={pending} onClick={()=>{setError(false);change('');}}>×</button>}
  </div>
  {error&&<p className="text-xs text-rose-600" role="alert">{c.error}</p>}
 </section>;
}
