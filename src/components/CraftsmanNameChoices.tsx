import React,{useState,useRef,useEffect} from 'react';
import {api} from '../api.js';
import type {Language} from '../types.js';
import {usePhoneDismiss} from '../mobileBack.js';
export const nameChoiceCopy={
  ka:{hint:'ჩაწერეთ თქვენი სახელი ან აირჩიეთ თავისუფალი ნიკნეიმი',open:'ნიკნეიმის არჩევა',error:'ნიკნეიმები ვერ ჩაიტვირთა. სცადეთ ხელახლა.',taken:'ეს ნიკნეიმი უკვე დაკავებულია. აირჩიეთ სხვა.'},
  ru:{hint:'Введите своё имя или выберите свободный никнейм',open:'Выбрать никнейм',error:'Не удалось загрузить варианты. Повторите попытку.',taken:'Этот никнейм уже занят. Выберите другой.'},
  en:{hint:'Enter your name or choose an available nickname',open:'Choose nickname',error:'Could not load suggestions. Please retry.',taken:'This nickname is taken. Choose another.'},
};
export function CraftsmanNameChoices({lang,onSelect}:{lang:Language;onSelect:(name:string)=>void}){
  const [names,setNames]=useState<string[]>([]),[busy,setBusy]=useState(false),[error,setError]=useState(false);
  const t=nameChoiceCopy[lang];
  const dialog=useRef<HTMLDialogElement>(null),[open,setOpen]=useState(false);
  usePhoneDismiss(open,()=>setOpen(false));
  useEffect(()=>{if(open)dialog.current?.showModal();else dialog.current?.close();},[open]);
  return <><button type="button" className="mb-name-choice-trigger" onClick={async()=>{setOpen(true);setBusy(true);setError(false);try{const r=await api.request<{names:string[]}>('/craftsmen/nicknames');setNames(r.names);}catch{setError(true);}finally{setBusy(false);}}}>{lang==='ka'?'სახელი / ნიკნეიმი ▾':lang==='ru'?'Имя / никнейм ▾':'Name / nickname ▾'}</button>
    <dialog ref={dialog} className="mb-name-choices" onCancel={()=>setOpen(false)}><p>{t.hint}</p>
      {busy&&<p role="status">…</p>}<div className="flex flex-wrap gap-2">{names.map(name=><button key={name} type="button" onClick={()=>{onSelect(name);setOpen(false);}}>{name}</button>)}</div>
      {error&&<p role="alert">{t.error}</p>}<button type="button" onClick={()=>setOpen(false)}>{lang==='ka'?'დახურვა':lang==='ru'?'Закрыть':'Close'}</button>
    </dialog></>;
}
