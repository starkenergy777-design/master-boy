import {useEffect,useId,useRef,useState} from 'react';
import './eventDirectory.css';
import type {Language} from '../types.js';
import {compressDishPhoto} from '../restaurants/compressDishPhoto.js';

const prefix='data:image/webp;base64,';
export const maxEventGalleryPhotos=8;
export const isEventGalleryUpload=(value:string)=>value.startsWith(prefix)&&value.length<=prefix.length+133336;
export const galleryItems=(value:string)=>value.split(/\r?\n/).map(photo=>photo.trim()).filter(Boolean);
export const eventGalleryCopy={
  ka:{label:'გალერეის ფოტოები',choose:'აირჩიე ფოტოები',hint:'მაქსიმუმ 8 ფოტო. JPG, PNG ან WebP, თითო 20 მბ-მდე. დაამატე მხოლოდ ფოტოები, რომელთა გამოქვეყნების უფლებაც გაქვს.',limit:'გალერეაში მაქსიმუმ 8 ფოტოა დაშვებული.',error:'ზოგი ფოტო ვერ დამუშავდა. სცადე სხვა JPG, PNG ან WebP ფაილი.',pending:'ფოტოები მუშავდება…',remove:'ფოტოს ამოღება'},
  ru:{label:'Фотографии галереи',choose:'Выберите фотографии',hint:'До 8 фотографий JPG, PNG или WebP, не более 20 МБ каждая. Добавляйте только фотографии, которые вы вправе публиковать.',limit:'В галерее может быть до 8 фотографий.',error:'Не удалось обработать некоторые фотографии. Попробуйте другой файл JPG, PNG или WebP.',pending:'Подготовка фотографий…',remove:'Убрать фото'},
  en:{label:'Gallery photos',choose:'Choose photos',hint:'Up to 8 JPG, PNG, or WebP images, 20 MB each. Only add photos you have permission to publish.',limit:'The gallery can hold up to 8 photos.',error:'Some photos could not be prepared. Try another JPG, PNG, or WebP file.',pending:'Preparing photos…',remove:'Remove photo'},
} as const;

function preview(value:string){
  if(isEventGalleryUpload(value))return value;
  try{const url=new URL(value);return url.protocol==='https:'&&!url.username&&!url.password?url.href:undefined;}
  catch{return undefined;}
}

export function EventGalleryPreviews({lang,photos,onRemove}:{lang:Language;photos:string[];onRemove?:(index:number)=>void}){
  const t=eventGalleryCopy[lang];
  return <ul className="flex flex-wrap gap-2">{photos.map((photo,index)=>{
    const src=preview(photo);
    return <li key={index} className="grid w-24 justify-items-center gap-1 rounded-lg border border-slate-600 p-1">
      {src&&<img src={src} alt={t.label+' '+(index+1)} referrerPolicy="no-referrer" className="h-20 w-20 rounded object-contain" loading="lazy"/>}
      {onRemove&&<button type="button" aria-label={t.remove+' '+(index+1)} className="min-h-11 text-sm" onClick={()=>onRemove(index)}>{t.remove}</button>}
    </li>;
  })}</ul>;
}

export function EventGalleryPicker({lang,value,onChange,onPending,uploadButtonLabel}:{lang:Language;value:string;uploadButtonLabel?:string;onChange:(value:string)=>void;onPending:(pending:boolean)=>void}){
  const t=eventGalleryCopy[lang],id=useId(),mounted=useRef(false),working=useRef(false);
  const fileInput=useRef<HTMLInputElement>(null);
  const [pending,setPending]=useState(false),[notice,setNotice]=useState<'limit'|'error'|null>(null);
  const callbacks=useRef({onPending,onChange});callbacks.current={onPending,onChange};
  useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;if(working.current)callbacks.current.onPending(false);};},[]);
  const photos=galleryItems(value);
  async function select(files:File[]){
    if(working.current||!files.length)return;
    if(files.length>maxEventGalleryPhotos-photos.length){setNotice('limit');return;}
    working.current=true;callbacks.current.onPending(true);setPending(true);setNotice(null);
    const next=[...photos];let failed=false;
    try{
      for(const file of files){
        if(!mounted.current)break;
        try{
          const blob=await compressDishPhoto(file);
          const content=new Uint8Array(await blob.arrayBuffer());
          let binary='';
          for(let i=0;i<content.length;i+=8192)binary+=String.fromCharCode(...content.subarray(i,i+8192));
          const encoded=prefix+btoa(binary);
          if(!next.includes(encoded))next.push(encoded);
        } catch{failed=true;}
      }
      if(mounted.current){if(next.length!==photos.length)callbacks.current.onChange(next.join('\n'));if(failed)setNotice('error');}
    } finally {
      working.current=false;
      if(mounted.current){callbacks.current.onPending(false);setPending(false);}
    }
  }
  const disabled=pending||photos.length>=maxEventGalleryPhotos;
  return <fieldset className="min-w-0 space-y-2 md:col-span-2">
    <legend className="font-semibold">{t.label} ({photos.length}/{maxEventGalleryPhotos})</legend>
    {uploadButtonLabel?<button type="button" disabled={disabled} aria-describedby={id+'-hint'}
      data-testid="event-gallery-upload-button"
      className="mb-event-gallery-upload mb-1 min-h-12 max-w-full rounded-xl border px-4 py-2 font-bold disabled:opacity-50"
      onClick={()=>fileInput.current?.click()}>{uploadButtonLabel}</button>:<label className="block" htmlFor={id}>{t.choose}</label>}
    <input ref={fileInput} id={id} type="file" hidden={!!uploadButtonLabel} multiple accept="image/jpeg,image/png,image/webp" data-testid="event-gallery-input"
      className={uploadButtonLabel?'hidden':'block w-full min-w-0 text-sm file:mr-2 file:rounded file:px-2 file:py-2'} aria-describedby={id+'-hint'}
      disabled={disabled}
      onChange={e=>{const files=Array.from(e.currentTarget.files??[]);e.currentTarget.value='';void select(files);}}/>
    <p id={id+'-hint'} className="text-sm text-slate-300">{t.hint}</p>
    {pending&&<p role="status">{t.pending}</p>}
    {notice&&<p role="alert" className="text-rose-300">{t[notice]}</p>}
    <EventGalleryPreviews lang={lang} photos={photos} onRemove={pending?undefined:index=>{setNotice(null);onChange(photos.filter((_,i)=>i!==index).join('\n'));}}/>
  </fieldset>;
}
