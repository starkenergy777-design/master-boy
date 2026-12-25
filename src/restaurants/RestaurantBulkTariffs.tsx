import {useTariffDialog} from '../components/TariffDialog.js';
import {saveRestaurantPrices,tariffCopy} from './tariffConflict.js';
import {useEffect,useState} from 'react';
import {api} from '../api.js';
import type {Language} from '../types.js';
import {usePageRefresh} from '../pageRefresh.js';
import {buttonClass,cityLabel,inputClass,panelClass,parseTetri,primaryClass,type CatalogCity} from './portalUtils.js';
const copy={
 ka:{title:'ფასები და ტარიფები',city:'ქალაქი',all:'ყველა ქალაქი',registration:'რეგისტრაციის ფასი',top15:'TOP 15-ის ფასი',color:'ბარათის ფასი (ფერი)',current:'მოქმედი ფასი',missing:'დაყენებული არ არის',mixed:'განსხვავდება ქალაქების მიხედვით',disable:'გაყიდვის გამორთვა',save:'არჩეული ფასების შენახვა',confirm:'დადასტურება: არჩეული ფასები ყველა აქტიურ ქალაქში შეიცვლება',dismiss:'გაუქმება',invalid:'შეიყვანეთ სწორი თანხა. რეგისტრაცია და TOP 15 შეიძლება იყოს უფასო. ფერის ფასი დადებითი უნდა იყოს ან გამორთეთ გაყიდვა.',error:'ფასების ჩატვირთვა ან შენახვა ვერ მოხერხდა.',saved:'ფასები შენახულია'},
 en:{title:'Prices and tariffs',city:'City',all:'All cities',registration:'Registration price',top15:'TOP 15 price',color:'Card highlight price',current:'Current price',missing:'Not configured',mixed:'Varies by city',disable:'Disable sales',save:'Save selected prices',confirm:'Confirm: change the selected prices in all active cities',dismiss:'Cancel',invalid:'Enter valid amounts. Registration and TOP 15 may be free. Use a positive price for color or disable sales.',error:'Could not load or save prices.',saved:'Prices saved'},
 ru:{title:'Цены и тарифы',city:'Город',all:'Все города',registration:'Цена регистрации',top15:'Цена TOP 15',color:'Цена выделения карточки',current:'Текущая цена',missing:'Не настроена',mixed:'Отличается по городам',disable:'Отключить продажи',save:'Сохранить выбранные цены',confirm:'Подтвердите изменение выбранных цен во всех активных городах',dismiss:'Отмена',invalid:'Введите допустимые суммы. Регистрация и TOP 15 могут быть бесплатными. Для цвета задайте положительную цену или отключите продажи.',error:'Не удалось загрузить или сохранить цены.',saved:'Цены сохранены'},
} as const;
const changes={
 ka:{heading:'ჩანაცვლდება შემდეგი ტარიფები:',exception:'ქალაქის ცალკე ტარიფი მოიხსნება',stale:'ტარიფები შეიცვალა. შეამოწმეთ და კვლავ დაადასტურეთ.',campaign:'მოქმედი უფასო აქციები არ გამოირთვება.'},
 en:{heading:'These tariffs will be replaced:',exception:'City override will be removed',stale:'Tariffs changed. Review and confirm again.',campaign:'Existing free promotions will stay on.'},
 ru:{heading:'Будут заменены следующие тарифы:',exception:'Отдельный тариф города будет снят',stale:'Тарифы изменились. Проверьте и повторите подтверждение.',campaign:'Действующие бесплатные акции сохранятся.'},
} as const;
const path='/admin/restaurants/tariffs';
const products=['registration','top15','color'] as const;
type Product=typeof products[number];
type PriceRow={cityId:string;registration:number|null;top15:number|null;color:number|null;registrationOverride:boolean;colorOverride:boolean};
const blank=():Record<Product,string>=>({registration:'',top15:'',color:''});

export function RestaurantBulkTariffs({lang,cities}:{lang:Language;cities:CatalogCity[]}){
 const {ask,dialog}=useTariffDialog(lang);
 const t=copy[lang],impact=changes[lang],refresh=usePageRefresh();
 const [rows,setRows]=useState<PriceRow[]|null>(null),[scope,setScope]=useState('*'),[drafts,setDrafts]=useState(blank);
 const [selected,setSelected]=useState<Partial<Record<Product,boolean>>>({}),[disable,setDisable]=useState(false);
 const [busy,setBusy]=useState(false),[confirm,setConfirm]=useState(false),[message,setMessage]=useState('');
 useEffect(()=>{const abort=new AbortController();setRows(null);setMessage('');
  void api.request<{cities:PriceRow[]}>(path,{signal:abort.signal}).then(r=>{if(!abort.signal.aborted)setRows(r.cities);}).catch(()=>{if(!abort.signal.aborted)setMessage(t.error);});
  return()=>abort.abort();
 },[refresh,t.error]);
 function clear(){setDrafts(blank());setSelected({});setDisable(false);setConfirm(false);}
 function label(value:number|null|undefined){return value==null?t.missing:`${(value/100).toFixed(2)} GEL`;}
 function current(product:Product){
  const values=(rows??[]).filter(row=>scope==='*'||scope===row.cityId).map(row=>row[product]);
  if(new Set(values).size>1)return t.mixed;
  return label(values[0]);
 }
 async function save(confirmed=false){
  const body:{cityId:string;expected?:PriceRow[]}&Partial<Record<Product,number|null>>={cityId:scope};
  for(const p of products){
   if(!selected[p])continue;
   if(p==='color'&&disable){body[p]=null;continue;}
   const value=parseTetri(drafts[p]);
   if(value===null||value<(p==='color'?1:0)||value>10000000){setMessage(t.invalid);return;}
   body[p]=value;
  }
  if(scope==='*'&&!confirmed){setConfirm(true);setMessage('');return;}
  if(rows)body.expected=rows.filter(r=>scope==='*'||r.cityId===scope);
  setBusy(true);setConfirm(false);setMessage('');
  try{if(!await saveRestaurantPrices(path,body,lang,cities,ask))return;
   setRows((await api.request<{cities:PriceRow[]}>(path)).cities);clear();setMessage(t.saved);
  }catch(e){
    if((e as {code?:string})?.code==='RESTAURANT_TARIFFS_CHANGED'){
      try{setRows((await api.request<{cities:PriceRow[]}>(path)).cities);setMessage(impact.stale);}
      catch{setMessage(t.error);}
    }else setMessage((e as {status?:number})?.status===423?tariffCopy[lang].locked:t.error);
   }finally{setBusy(false);}
 }
 return <section aria-label={t.title} className={panelClass}>
  {dialog}
  <label className="block">{t.city}<select className={inputClass} value={scope} disabled={busy||!rows} onChange={e=>{setScope(e.target.value);clear();setMessage('');}}>
   <option value="*">{t.all}</option>{cities.filter(c=>c.isActive&&rows?.some(r=>r.cityId===c.id)).map(c=><option key={c.id} value={c.id}>{cityLabel(c,lang)}</option>)}
  </select></label>
  {products.map(p=><div key={p} className="rounded-lg border border-slate-600 p-3">
   <label className="flex items-center gap-2"><input type="checkbox" checked={!!selected[p]} disabled={busy||!rows}
    onChange={e=>{const checked=e.target.checked;setSelected(prev=>({...prev,[p]:checked}));if(checked){const values=(rows??[]).filter(row=>scope==='*'||scope===row.cityId).map(row=>row[p]);const value=values.length&&new Set(values).size===1?values[0]:null;setDrafts(prev=>({...prev,[p]:value==null?'':(value/100).toFixed(2)}));if(p==='color')setDisable(false);}setConfirm(false);}}/>{t[p]}</label>
   {rows&&<p className="text-sm">{t.current}: {current(p)}</p>}
   {selected[p]&&<>
    <input className={inputClass} aria-label={t[p]+' (GEL)'} inputMode="decimal" value={drafts[p]} disabled={busy||(p==='color'&&disable)}
      onChange={e=>{setDrafts(prev=>({...prev,[p]:e.target.value}));setConfirm(false);}}/>
    {p==='color'&&<label className="mt-2 flex items-center gap-2"><input type="checkbox" checked={disable} disabled={busy} onChange={e=>{setDisable(e.target.checked);setConfirm(false);}}/>{t.disable}</label>}
   </>}
  </div>)}
  <button type="button" className={primaryClass} disabled={busy||!rows||!products.some(p=>selected[p])} onClick={()=>void save()}>{t.save}</button>
  {confirm&&<div className="space-y-2 rounded-lg border border-slate-600 p-3" role="group">
    <p className="font-semibold">{impact.heading}</p>
    <ul className="space-y-1 text-sm">{(rows??[]).flatMap(r=>products.filter(p=>selected[p]).map(p=>{
     const previous=r[p],next=p==='color'&&disable?null:parseTetri(drafts[p]);
     const override=p==='registration'?r.registrationOverride:p==='color'?r.colorOverride:false;
     const name=cities.find(c=>c.id===r.cityId);
     return previous!==next||override?<li key={r.cityId+':'+p}>{name?cityLabel(name,lang):r.cityId} · {t[p]}: {label(previous)} → {label(next)}{override?' · '+impact.exception:''}</li>:null;
    }))}</ul>
    {selected.top15&&parseTetri(drafts.top15)!==0&&<p>{impact.campaign}</p>}
    <div className="flex flex-wrap gap-2"><button type="button" className={buttonClass} disabled={busy} onClick={()=>void save(true)}>{t.confirm}</button><button type="button" className={buttonClass} onClick={()=>setConfirm(false)}>{t.dismiss}</button></div></div>}
  {message&&<p role="status">{message}</p>}
 </section>;
}
