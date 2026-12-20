import {useEffect,useId,useRef,useState} from 'react';
import type {Language} from '../types.js';
import {compressOrganizerLogo,organizerLogoUrl,publicOrganizerLogoUrl} from './organizerLogo.js';
import './eventDirectory.css';

const copy={
 ka:{label:'პროფილის ლოგო',hint:'აირჩიე PNG, JPG ან WebP (20 მბ-მდე). ლოგო კვადრატში სრულად ჩაეტევა და ბარათის დამტკიცების შემდეგ გამოჩნდება.',processing:'ლოგო მუშავდება…',error:'ლოგო ვერ დამუშავდა. სცადე უფრო მარტივი PNG, JPG ან WebP.',remove:'ლოგოს მოცილება'},
 ru:{label:'Логотип профиля',hint:'Выберите PNG, JPG или WebP (до 20 МБ). Логотип целиком поместится в квадрате и появится после одобрения карточки.',processing:'Обрабатываем логотип…',error:'Не удалось обработать логотип. Попробуйте более простой PNG, JPG или WebP.',remove:'Удалить логотип'},
 en:{label:'Profile logo',hint:'Choose a PNG, JPG, or WebP (up to 20 MB). The whole logo fits in a square and appears after your listing is approved.',processing:'Preparing logo…',error:'Could not prepare this logo. Try a simpler PNG, JPG, or WebP.',remove:'Remove logo'},
} as const;

export function EventOrganizerLogo({logo,alt='',preview=false,publicListingId}:{logo:unknown;alt?:string;preview?:boolean;publicListingId?:string}){
 const src=publicListingId?publicOrganizerLogoUrl(logo,publicListingId):organizerLogoUrl(logo);
 // Key the individual image so a successful replacement renders even after
 // a previous image failed to decode.
 return src?<LogoImage key={src} src={src} alt={alt} preview={preview}/>:null;
}
function LogoImage({src,alt,preview}:{src:string;alt:string;preview:boolean}){
 const [failed,setFailed]=useState(false);
 return failed?null:<img className="mb-event-organizer-logo" data-testid={preview?'organizer-logo-preview':'organizer-card-logo'}
   src={src} alt={alt} width={64} height={64} decoding="async" loading={preview?'eager':'lazy'} onError={()=>setFailed(true)}/>;
}

export function OrganizerLogoPicker({lang,logo,onChange,onPending}:{lang:Language;logo?:string|null;onChange:(logo:string|null)=>void;onPending:(pending:boolean)=>void}){
 const t=copy[lang],id=useId(),hint=useId(),generation=useRef(0),input=useRef<HTMLInputElement>(null);
 const callbacks=useRef({onChange,onPending});callbacks.current={onChange,onPending};
 const [processing,setProcessing]=useState(false),[error,setError]=useState(false);
 useEffect(()=>()=>{generation.current++;},[]);
 async function pick(file:File){
  const token=++generation.current;
  setError(false);setProcessing(true);callbacks.current.onPending(true);
  input.current?.setCustomValidity(t.processing);
  try{
   const logo=await compressOrganizerLogo(file);
   if(generation.current!==token)return;
   callbacks.current.onChange(logo);
  }catch{
   if(generation.current===token)setError(true);
  }finally{
   if(generation.current===token){
    input.current?.setCustomValidity('');
    setProcessing(false);callbacks.current.onPending(false);
   }
  }
 }
 function remove(){
  generation.current++;input.current?.setCustomValidity('');
  setProcessing(false);setError(false);callbacks.current.onChange(null);callbacks.current.onPending(false);
 }
 return <div className="grid min-w-0 gap-2">
  <label className="font-semibold" htmlFor={id}>{t.label}</label>
  <EventOrganizerLogo logo={logo} alt={t.label} preview/>
  <input ref={input} id={id} aria-describedby={hint} type="file" accept="image/png,image/jpeg,image/webp" data-testid="organizer-logo-input"
   className="min-h-11 w-full min-w-0 max-w-full rounded-lg border border-slate-600 bg-slate-950 px-2 py-2 text-base text-slate-100"
   onChange={event=>{const file=event.currentTarget.files?.[0];event.currentTarget.value='';if(file)void pick(file);}}/>
  <p id={hint} className="text-sm text-slate-300">{t.hint}</p>
  {processing&&<p role="status">{t.processing}</p>}
  {error&&<p role="alert">{t.error}</p>}
  {logo&&<button type="button" className="min-h-11 justify-self-start rounded-lg border border-slate-500 px-3 py-2" onClick={remove}>{t.remove}</button>}
 </div>;
}
