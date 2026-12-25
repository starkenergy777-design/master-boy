import React,{useEffect,useId,useRef,useState} from 'react';
import {createPortal} from 'react-dom';
import type {Language} from '../types.js';

type Options={reason:string;details:string[];confirm:string;maxTetri?:number};
const copy={
 ka:['პარამეტრების წინააღმდეგობა','გაუქმება','ახალი საბაზო ფასი ლარში','უკვე გაცემული ადგილები და გადახდები არ შეიცვლება.','გამორთე 0-ლარიანი ტარიფი და ჩართე აქცია'],
 ru:['Конфликт настроек','Отмена','Новая базовая цена в лари','Выданные места и платежи сохранятся.','Отключить нулевой тариф и включить акцию'],
 en:['Conflicting settings','Cancel','New standard price in GEL','Existing placements and payments will stay unchanged.','Replace the zero tariff and enable the promotion']
};
export const replaceZero=(lang:Language)=>copy[lang][4];

// Render above the cabinet, including on narrow phones and inside nested forms.
export function useTariffDialog(lang:Language){
 const [options,setOptions]=useState<Options|null>(null);
 const [price,setPrice]=useState('');
 const ref=useRef<HTMLDialogElement>(null),id=useId();
 const resolve=useRef<((result:number|null)=>void)|null>(null);
 const ask=(request:Options)=>new Promise<number|null>(finish=>{
   if(resolve.current){finish(null);return;}
   resolve.current=finish;setPrice('');setOptions(request);
 });
 const close=(result:number|null)=>{
   const finish=resolve.current;resolve.current=null;
   ref.current?.close();setOptions(null);finish?.(result);
 };
 useEffect(()=>{
   const el=ref.current;
   if(!el)return;
   el.showModal();
   return ()=>el.close();
 },[options]);
 useEffect(()=>()=>{resolve.current?.(null);resolve.current=null;},[]);
 const [heading,cancel,label,keep]=copy[lang];
 const value=price.trim().replace(',','.');
 const amount=/^\d{1,8}(\.\d{1,2})?$/.test(value)?Math.round(Number(value)*100):0;
 const max=options?.maxTetri;
 const dialog=options&&createPortal(
   <dialog ref={ref} aria-labelledby={id} aria-modal="true" onCancel={e=>{e.preventDefault();close(null);}}
     className="m-auto w-[min(92vw,30rem)] max-h-[85dvh] overflow-auto rounded-2xl bg-white text-slate-950 p-4 shadow-xl backdrop:bg-black/60">
    <div className="space-y-3 text-sm leading-relaxed break-words">
     <h2 id={id} className="font-bold text-lg">{heading}</h2>
     <p>{options.reason}</p>
     <ul className="space-y-2">{options.details.map((text,i)=><li className="bg-slate-100 rounded-lg p-2" key={i}>{text}</li>)}</ul>
     {max!==undefined&&<label className="block font-semibold">{label} (0.01 – {max/100})
      <input value={price} onChange={e=>setPrice(e.target.value)} inputMode="decimal" className="mt-1 w-full rounded-lg border p-2 text-base"/>
     </label>}
     <p>{keep}</p>
     <div className="grid gap-2 sticky bottom-0 bg-white py-1">
      <button type="button" className="min-h-11 rounded-lg border border-slate-400 font-semibold" onClick={()=>close(null)}>{cancel}</button>
      <button type="button" className="min-h-11 rounded-lg bg-blue-800 p-2 text-white font-bold disabled:opacity-50"
        disabled={max!==undefined&&(amount<1||amount>max)} onClick={()=>close(max===undefined?0:amount)}>{options.confirm}</button>
     </div>
    </div>
   </dialog>,document.body);
 return {ask,dialog};
}

type Promotion={id:string;version:number}&(
 |{type:'offer';amountMinor:number;durationMonths:number;used:number;limit:number;cityId?:string|null;professionId?:string|null}
 |{type:'referral';discount:number}
 |{type:'legacy';startsAt:string;endsAt:string}
);
const promotionText={
 ka:['ერთდროულად მხოლოდ ერთი სპეციალური TOP 15 შეთავაზება შეიძლება იყოს ჩართული.','უფასო TOP 15 შეთავაზება და მოწვევის პროგრამა ერთდროულად ვერ იმოქმედებს.','მოწვევის პროგრამა','თვე','გამოყენებულია','შეაჩერე ჩამოთვლილი პროგრამები და გააგრძელე','ყველა ქალაქი','ყველა პროფესია'],
 en:['Only one special TOP 15 offer can be active at a time.','Free TOP 15 offers and the invitation program cannot run together.','Invitation program','months','used','Pause listed programs and continue','All cities','All professions'],
 ru:['Одновременно может действовать только одно специальное предложение TOP 15.','Бесплатное предложение TOP 15 несовместимо с программой приглашений.','Программа приглашений','мес.','использовано','Приостановить указанные программы и продолжить','Все города','Все профессии']
};
export function usePromotionSwitch(lang:Language,cities:{id:string;name:string}[]=[],professions:{id:string;name:string}[]=[]){
 const {ask,dialog}=useTariffDialog(lang);
 async function change<T>(target:'offer'|'referral',send:(confirmPause?:object[])=>Promise<T>){
   try{return await send();}
   catch(error){
     const e=error as {code?:string;data?:{conflicts?:Promotion[]}};
     const rows=e.data?.conflicts;
     if(e.code!=='PROMOTION_SWITCH_REQUIRED'||!Array.isArray(rows)||!rows.length)throw error;
     const t=promotionText[lang];
     const legacy={ka:'მოწვევის ორი პროგრამა ერთდროულად ვერ იმოქმედებს.',ru:'Две программы приглашений не могут работать одновременно.',en:'Only one invitation program may run at a time.'};
     const reason=[rows.some(r=>r.type==='offer')?t[target==='offer'?0:1]:'',
       rows.some(r=>r.type==='referral')?t[1]:'',rows.some(r=>r.type==='legacy')?legacy[lang]:''].filter(Boolean).join(' ');
     const date=(v:string)=>new Date(v).toLocaleDateString(lang,{timeZone:'Asia/Tbilisi'});
     const details=rows.map(r=>r.type==='legacy'?t[2]+' · '+date(r.startsAt)+' – '+date(r.endsAt):
       r.type==='referral'?t[2]+' · '+r.discount+'%':
       ['TOP 15',cities.find(c=>c.id===r.cityId)?.name??r.cityId??t[6],
        professions.find(p=>p.id===r.professionId)?.name??r.professionId??t[7],
        (r.amountMinor/100).toFixed(2)+' ₾',r.durationMonths+' '+t[3],t[4]+' '+r.used+'/'+r.limit].join(' · '));
     if(await ask({reason,details,confirm:t[5]})===null)return null;
     return send(rows.map(({type,id,version})=>({type,id,version})));
   }
 }
 return {change,dialog,ask};
}
