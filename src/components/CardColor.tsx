import { ServicePolicyLinks } from './ServicePolicyLinks.js';
import {useEffect,useState,useRef} from 'react';
import {api} from '../api.js';
import type {Language} from '../types.js';
import {cityLabel,type CatalogCity} from '../restaurants/portalUtils.js';
import {COLOR_TERMS_VERSION,colorTerms} from '../../server/card-color-terms.js';
import {usePageRefresh} from '../pageRefresh.js';
import {usePhoneDismiss} from '../mobileBack.js';

type Kind='craftsman'|'restaurant';
type Order={id:string;state:string;amountMinor:number;requestKey:string;redirectUrl:string|null;reviewReason?:string};
type Quote={amountMinor:number|null;highlighted:boolean;granted:boolean;paid:boolean;endsAt:string;paidCheckoutAvailable:boolean;
 purchase?:{id:string;state:string;amount_minor:number;request_key:string;redirect_url:string|null;review_reason:string|null}};
const copy={
 ka:{title:'ბარათის გამორჩეული ფერი',buy:'ფერის ყიდვა',enabled:'ფერი ჩართულია',off:'ფერი გამორთულია',grant:'ფერის უფასოდ ჩართვა',ungrant:'უფასო ფერის გამორთვა',paid:'ფერი შეძენილია',until:'TOP 15-ის ვადის ბოლომდე',price:'ფერის ფასი',disabled:'ფასიანი შეძენა ჯერ მიუწვდომელია',save:'შენახვა',disable:'გაყიდვის გამორთვა',terms:'გავეცანი და ვეთანხმები ფერის შეძენის პირობებს',pending:'ბანკის დადასტურების მოლოდინში',continue:'გადახდის გაგრძელება',check:'გადახდის შემოწმება',review:'გადახდას დამატებითი შემოწმება სჭირდება',failed:'გადახდა არ დასრულდა',refunded:'თანხა დაბრუნებულია',error:'ფერის ინფორმაცია ვერ ჩაიტვირთა ან შეიცვალა. განაახლეთ.',retry:'განახლება',close:'დახურვა',cabinet:'კაბინეტში შესვლა',login:'გადახდის შესამოწმებლად შედით თქვენს ანგარიშში',craft:'ხელოსნების ფერის ტარიფი',restaurant:'რესტორნებისა და საცხობების ფერის ტარიფი',reviews:'გადასამოწმებელი ფერის გადახდები',saved:'შენახულია',expiring:'TOP 15-ის ვადა მალე იწურება. შეძენა მიუწვდომელია'},
 ru:{title:'Цветовое выделение карточки',buy:'Купить цвет',enabled:'Цвет включён',off:'Цвет выключен',grant:'Включить цвет бесплатно',ungrant:'Выключить бесплатный цвет',paid:'Цвет куплен',until:'До конца текущего TOP 15',price:'Цена цвета',disabled:'Покупка пока недоступна',save:'Сохранить',disable:'Отключить продажи',terms:'Прочитал и принимаю условия покупки цвета',pending:'Ожидание подтверждения банка',continue:'Продолжить оплату',check:'Проверить платёж',review:'Платёж требует проверки',failed:'Оплата не завершена',refunded:'Средства возвращены',error:'Не удалось получить данные цвета или они изменились. Обновите.',retry:'Обновить',close:'Закрыть',cabinet:'Открыть кабинет',login:'Войдите в аккаунт для проверки платежа',craft:'Тариф цвета для мастеров',restaurant:'Тариф цвета для ресторанов и пекарен',reviews:'Платежи за цвет на проверке',saved:'Сохранено',expiring:'TOP 15 скоро заканчивается. Покупка недоступна'},
 en:{title:'Featured card color',buy:'Buy card color',enabled:'Color enabled',off:'Color disabled',grant:'Enable complimentary color',ungrant:'Disable complimentary color',paid:'Color purchased',until:'Until current TOP 15 ends',price:'Color price',disabled:'Purchase not yet available',save:'Save',disable:'Disable sales',terms:'I have read and accept the color purchase terms',pending:'Awaiting bank confirmation',continue:'Continue payment',check:'Check payment',review:'Payment requires review',failed:'Payment not completed',refunded:'Payment refunded',error:'Color information could not be loaded or changed. Refresh.',retry:'Refresh',close:'Close',cabinet:'Open cabinet',login:'Sign in to check your payment',craft:'Craftsman color price',restaurant:'Restaurant and bakery color price',reviews:'Color payments requiring review',saved:'Saved',expiring:'TOP 15 is about to expire. Purchase unavailable'}
} as const;
const btn='min-h-11 rounded-lg border border-violet-500 px-3 py-2 font-semibold disabled:opacity-50';
const keyPattern=/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i;
function redirect(order:Order){
 if(!keyPattern.test(order.id)||!order.redirectUrl)throw new Error('COLOR_INVALID_CHECKOUT');
 const url=new URL(order.redirectUrl);
 if(url.protocol!=='https:'||url.port||url.username||url.password||!['payment.bog.ge','payment-sandbox.bog.ge'].includes(url.hostname))throw new Error('COLOR_INVALID_CHECKOUT');
 window.location.assign(url.href);
}
const gel=(n:number)=> (n/100).toFixed(2)+' GEL';
export function CardColorOwner({lang,kind,id}:{lang:Language;kind:Kind;id:string}){
 const t=copy[lang],refresh=usePageRefresh(),path='/card-colors/'+kind+'/'+encodeURIComponent(id);
 const [quote,setQuote]=useState<Quote|null>(null),[accepted,setAccepted]=useState(false),[error,setError]=useState(''),[busy,setBusy]=useState(false),[reload,setReload]=useState(0);
 const lock=useRef(false),request=useRef<{amount:number;key:string}|null>(null);
 useEffect(()=>{const abort=new AbortController();setQuote(null);setAccepted(false);setError('');
  api.request<Quote>(path,{signal:abort.signal}).then(q=>{if(!abort.signal.aborted)setQuote(q);}).catch(()=>{if(!abort.signal.aborted)setError(t.error);});
  return()=>abort.abort();
 },[path,reload,refresh,t.error]);
 const purchase=quote?.purchase;
 async function run(action:()=>Promise<void>){if(lock.current)return;lock.current=true;setBusy(true);setError('');try{await action();}catch{setError(t.error);}finally{lock.current=false;setBusy(false);}}
 async function buy(){
  if(!quote||!accepted&&!purchase||quote.amountMinor===null&&!purchase)return;
  const amount=purchase?.state==='PENDING'?purchase.amount_minor:quote.amountMinor!;
  if(purchase?.state==='PENDING'&&purchase.redirect_url){redirect({id:purchase.id,state:'PENDING',amountMinor:amount,requestKey:purchase.request_key,redirectUrl:purchase.redirect_url});return;}
  if(!request.current||request.current.amount!==amount)request.current={amount,key:crypto.randomUUID()};
  await run(async()=>{
   const result=await api.request<Order>(path+'/purchase',{method:'POST',body:JSON.stringify({requestKey:purchase?.state==='PENDING'?purchase.request_key:request.current!.key,expectedAmountMinor:amount,termsVersion:COLOR_TERMS_VERSION})});
   if(result.redirectUrl&&result.state==='PENDING'){redirect(result);return;}
   request.current=null;setReload(n=>n+1);if(kind==='craftsman')window.dispatchEvent(new Event('mb-card-color-changed'));
  });
 }
 async function check(){if(!purchase)return;await run(async()=>{await api.request('/card-color-orders/'+purchase.id+'/status',{method:'POST',body:'{}'});setReload(n=>n+1);if(kind==='craftsman')window.dispatchEvent(new Event('mb-card-color-changed'));});}
 if(!quote)return error?<div className="mt-2 text-sm"><p role="alert">{error}</p><button type="button" className={btn} onClick={()=>setReload(n=>n+1)}>{t.retry}</button></div>:null;
 const pending=purchase?.state==='PENDING',review=purchase?.state==='REVIEW';
 const expiring=Date.parse(quote.endsAt)-Date.now()<300000;
 const offer=quote.amountMinor!==null&&quote.paidCheckoutAvailable&&!expiring;
 return <section className="mt-2 min-w-0 space-y-2 rounded-xl border border-violet-500/70 p-3 text-sm break-words" aria-label={t.title}>
  <h4 className="font-bold">{t.title}</h4><p>{t.until}: <time dateTime={quote.endsAt}>{new Date(quote.endsAt).toLocaleString(lang==='ka'?'ka-GE':lang==='ru'?'ru-RU':'en-GB',{timeZone:'Asia/Tbilisi'})}</time></p>
  {quote.highlighted?<p className="font-bold text-violet-300">{quote.paid?t.paid:t.enabled}</p>:pending?<><p>{t.pending} · {gel(purchase!.amount_minor)}</p><button type="button" className={btn} disabled={busy} onClick={()=>void buy()}>{t.continue}</button> <button type="button" className={btn} disabled={busy} onClick={()=>void check()}>{t.check}</button></>:review?<p role="status">{t.review} · {purchase!.id}</p>:<>
   {purchase?.state==='FAILED'&&<p>{t.failed}</p>}{purchase?.state==='REFUNDED'&&<p>{t.refunded}</p>}
   {quote.amountMinor!==null&&<p>{t.price}: {gel(quote.amountMinor)}</p>}
   {offer?<><ServicePolicyLinks lang={lang} topics={[kind === 'craftsman' ? 'craftsmen' : 'restaurants']} /><label className="flex items-start gap-2"><input type="checkbox" className="mt-1 size-5 shrink-0" checked={accepted} onChange={e=>setAccepted(e.target.checked)}/><span>{t.terms}<br/>{colorTerms[lang]}</span></label>
   <button type="button" className={btn} disabled={!accepted||busy} onClick={()=>void buy()}>{t.buy} · {gel(quote.amountMinor!)}</button></>:<p>{expiring?t.expiring:t.disabled}</p>}
  </>}
  {error&&<p role="alert">{error}</p>}<button type="button" className="underline text-xs" disabled={busy} onClick={()=>{request.current=null;setReload(n=>n+1);}}>{t.retry}</button>
 </section>;
}
export function CardColorAdmin({lang,kind,id}:{lang:Language;kind:Kind;id:string}){
 const t=copy[lang],refresh=usePageRefresh(),path='/admin/card-colors/'+kind+'/'+encodeURIComponent(id);
 const [quote,setQuote]=useState<Quote|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState(false);
 useEffect(()=>{const a=new AbortController();setQuote(null);setError(false);
  api.request<Quote>(path,{signal:a.signal}).then(q=>{if(!a.signal.aborted)setQuote(q);}).catch(()=>{if(!a.signal.aborted)setError(true);});return()=>a.abort();
 },[path,refresh]);
 async function toggle(){if(!quote||busy)return;setBusy(true);setError(false);try{setQuote(await api.request<Quote>(path,{method:'PUT',body:JSON.stringify({enabled:!quote.granted})}));if(kind==='craftsman')window.dispatchEvent(new Event('mb-card-color-changed'));}catch{setError(true);}finally{setBusy(false);}}
 if(!quote)return error?<p className="text-xs" role="status">{t.error}</p>:null;
 const pending=['PENDING','REVIEW'].includes(quote.purchase?.state??'');
 return <div className="mt-2 space-y-1 min-w-0 break-words" data-card-color-admin={kind}>
  <p className={quote.highlighted?'font-bold text-violet-300':'text-xs'}>{quote.paid?t.paid:quote.highlighted?t.enabled:t.off}</p>
  {pending?<p>{t.pending}</p>:(!quote.paid||quote.granted)&&<button type="button" className={btn} aria-pressed={quote.granted} disabled={busy} onClick={()=>void toggle()}>{quote.granted?t.ungrant:t.grant}</button>}
  {error&&<p role="alert">{t.error}</p>}
 </div>;
}
type Price={kind:Kind;amountMinor:number|null};
type Review={id:string;membershipId:string;amountMinor:number;reason:string};
export function CardColorPrice({lang,kind,locked=false,cities}:{lang:Language;kind:Kind;locked?:boolean;cities?:CatalogCity[]}){
 if(kind==='restaurant'&&cities)return <RestaurantColorCityPrice lang={lang} cities={cities} locked={locked}/>;
 return <GlobalCardColorPrice lang={lang} kind={kind} locked={locked}/>;
}
function GlobalCardColorPrice({lang,kind,locked}:{lang:Language;kind:Kind;locked:boolean}){
 const t=copy[lang],refresh=usePageRefresh();
 const [value,setValue]=useState(''),[stored,setStored]=useState<number|null>(null),[editing,setEditing]=useState(true),[ready,setReady]=useState(false),[busy,setBusy]=useState(false),[notice,setNotice]=useState(''),[reviews,setReviews]=useState<Review[]>([]);
 const path='/admin/card-colors/prices/'+kind;
 useEffect(()=>{const a=new AbortController();setReady(false);setNotice('');
  Promise.all([api.request<Price[]>('/admin/card-colors/prices',{signal:a.signal}),api.request<Review[]>('/admin/card-colors/reviews/'+kind,{signal:a.signal})]).then(([prices,r])=>{if(a.signal.aborted)return;const p=prices.find(x=>x.kind===kind)?.amountMinor;setValue(p==null?'':(p/100).toFixed(2));setStored(p??null);setReady(true);setReviews(r);}).catch(()=>{});
  return()=>a.abort();
 },[kind,refresh]);
 async function save(disable=false){if(busy||locked)return;
  const amount=disable?null:Math.round(Number(value)*100);
  if(!disable&&(!/^\d+(?:\.\d{1,2})?$/.test(value)||amount!<1||amount!>10000000)){setNotice(t.error);return;}
  setBusy(true);try{await api.request(path,{method:'PUT',body:JSON.stringify({amountMinor:amount})});setStored(amount);if(disable)setValue('');setEditing(false);setNotice(t.saved);}catch{setNotice(t.error);}finally{setBusy(false);}
 }
 if(!ready)return null;
 return <section className="min-w-0 space-y-2 rounded-xl border border-violet-500/70 p-3" aria-label={t[kind==='craftsman'?'craft':'restaurant']}>
  <h4 className="font-bold">{kind==='craftsman'?t.craft:t.restaurant}</h4>
  <p>{lang==='ka'?'მოქმედი ფასი':lang==='ru'?'Текущая цена':'Current price'}: {stored===null?t.disabled:gel(stored)}</p>
  {!editing&&<button type="button" disabled={locked||busy} className={btn} onClick={()=>setEditing(true)}>{lang==='ka'?'ფასის შეცვლა':lang==='ru'?'Изменить цену':'Edit price'}</button>}
  {editing&&<><label className="block">{t.price} (GEL)<input type="number" min="0.01" max="100000" step="0.01" value={value} onChange={e=>setValue(e.target.value)} disabled={locked||busy} className="block w-full min-w-0 rounded-lg border border-slate-600 bg-slate-950 p-2"/></label>
  <div className="flex flex-wrap gap-2"><button type="button" disabled={locked||busy} className={btn} onClick={()=>void save()}>{t.save}</button><button type="button" disabled={locked||busy} className={btn} onClick={()=>void save(true)}>{t.disable}</button></div></>}
  {notice&&<p role="status">{notice}</p>}
  {reviews.length>0&&<div className="space-y-1 break-all"><strong>{t.reviews}: {reviews.length}</strong>{reviews.map(r=><p key={r.id} className="text-xs">{r.id} · {gel(r.amountMinor)} · {r.reason}</p>)}</div>}
 </section>;
}
const cityColorCopy={
 ka:{city:'ქალაქი',all:'ყველა ქალაქი',current:'მოქმედი ფასი',inherit:'საერთო ფასის გამოყენება',confirm:'ვადასტურებ ცვლილებას',replaced:'გაუქმდება ქალაქების ფერის ცალკე ფასები',changed:'ფასები ამ შუალედში შეიცვალა. გადაამოწმეთ ახალი მონაცემები.',cancel:'გაუქმება',varies:'ქალაქების მიხედვით განსხვავდება'},
 en:{city:'City',all:'All cities',current:'Current price',inherit:'Use default price',confirm:'Confirm change',replaced:'These city-specific highlight prices will be removed',changed:'Prices changed in the meantime. Review the updated values.',cancel:'Cancel',varies:'Varies by city'},
 ru:{city:'Город',all:'Все города',current:'Текущая цена',inherit:'Использовать общий тариф',confirm:'Подтвердить изменение',replaced:'Эти отдельные городские тарифы выделения будут отменены',changed:'Тарифы успели измениться. Проверьте обновлённые значения.',cancel:'Отмена',varies:'Зависит от города'},
} as const;
type CityColorPrices={defaultAmountMinor:number|null;cities:{cityId:string;amountMinor:number|null;overridden:boolean}[]};
function RestaurantColorCityPrice({lang,cities,locked}:{lang:Language;cities:CatalogCity[];locked:boolean}){
 const t=copy[lang],u=cityColorCopy[lang],refresh=usePageRefresh(),path='/admin/card-colors/prices/restaurant/cities';
 const [scope,setScope]=useState('all'),[prices,setPrices]=useState<CityColorPrices|null>(null),[value,setValue]=useState(''),
 [notice,setNotice]=useState(''),[busy,setBusy]=useState(false),[confirm,setConfirm]=useState<'set'|'disable'|null>(null),
 [reviews,setReviews]=useState<Review[]>([]),[editing,setEditing]=useState(true);
 const row=prices?.cities.find(c=>c.cityId===scope),amount=scope==='all'?prices?.defaultAmountMinor:row?.amountMinor;
 const display=(v:number|null|undefined)=>v==null?t.disabled:gel(v);
 const different=scope==='all'&&!!prices?.cities.some(c=>c.amountMinor!==amount);
 useEffect(()=>{const a=new AbortController();
  setNotice('');setPrices(null);
  void api.request<CityColorPrices>(path,{signal:a.signal}).then(p=>{if(!a.signal.aborted)setPrices(p);}).catch(()=>{if(!a.signal.aborted)setNotice(t.error);});
  void api.request<Review[]>('/admin/card-colors/reviews/restaurant',{signal:a.signal}).then(r=>{if(!a.signal.aborted)setReviews(r);}).catch(()=>{});
  return()=>a.abort();
 },[refresh,t.error]);
 useEffect(()=>{setValue(amount==null?'':(amount/100).toFixed(2));},[scope,amount]);
 async function save(mode:'set'|'disable'|'inherit',confirmed=false){
  if(locked||busy||!prices)return;
  const minor=mode==='set'?Math.round(Number(value)*100):null;
  if(mode==='set'&&(!/^\d+(?:\.\d{1,2})?$/.test(value)||minor===null||minor<1||minor>10000000)){setNotice(t.error);return;}
  if(scope==='all'&&!confirmed){if(mode!=='inherit')setConfirm(mode);return;}
  setBusy(true);setNotice('');setConfirm(null);
  const expected=scope==='all'?{defaultAmountMinor:prices.defaultAmountMinor,overrides:prices.cities.filter(c=>c.overridden).map(({cityId,amountMinor})=>({cityId,amountMinor}))}:undefined;
  try{setPrices(await api.request<CityColorPrices>(path,{method:'PUT',body:JSON.stringify({scope,amountMinor:minor,inherit:mode==='inherit',expected})}));setNotice(t.saved);setEditing(false);}
  catch(error){
   if((error as {code?:string})?.code==='COLOR_TARIFF_CONFLICT'){
    try{setPrices(await api.request<CityColorPrices>(path));setNotice(u.changed);}catch{setNotice(t.error);}
   }else setNotice(t.error);
  }finally{setBusy(false);}
 }
 return <section className="min-w-0 space-y-2 rounded-xl border border-violet-500/70 p-3" aria-label={t.restaurant}>
  <h4 className="font-bold">{t.restaurant}</h4>
  <label className="block">{u.city}<select className="block w-full min-w-0 rounded-lg border border-slate-600 bg-slate-950 p-2" value={scope}
   disabled={busy||!prices} onChange={e=>{setScope(e.target.value);setEditing(true);setConfirm(null);setNotice('');}}>
   <option value="all">{u.all}</option>{cities.filter(c=>c.isActive&&prices?.cities.some(p=>p.cityId===c.id)).map(c=><option key={c.id} value={c.id}>{cityLabel(c,lang)}</option>)}
  </select></label>
  {prices&&<p>{u.current}: {different?u.varies:display(amount)}{row&&!row.overridden&&<> · {u.inherit}</>}</p>}
  {!editing&&<button type="button" disabled={locked||busy||!prices} className={btn} onClick={()=>setEditing(true)}>{lang==='ka'?'ფასის შეცვლა':lang==='ru'?'Изменить цену':'Edit price'}</button>}
  {editing&&<><label className="block">{t.price} (GEL)<input type="number" min="0.01" max="100000" step="0.01" value={value} disabled={locked||busy||!prices}
    onChange={e=>{setValue(e.target.value);setConfirm(null);}} className="block w-full min-w-0 rounded-lg border border-slate-600 bg-slate-950 p-2"/></label>
  <div className="flex flex-wrap gap-2">
   <button type="button" disabled={locked||busy||!prices} className={btn} onClick={()=>void save('set')}>{t.save}</button>
   <button type="button" disabled={locked||busy||!prices} className={btn} onClick={()=>void save('disable')}>{t.disable}</button>
   {row?.overridden&&<button type="button" disabled={locked||busy} className={btn} onClick={()=>void save('inherit')}>{u.inherit}</button>}
  </div>
  </>}{confirm&&<div role="group" className="space-y-2 break-words">
   <p>{u.all}: {display(prices?.defaultAmountMinor)} → {confirm==='disable'?t.disabled:gel(Math.round(Number(value)*100))}</p>
   {prices?.cities.some(c=>c.overridden)&&<><p>{u.replaced}:</p><ul className="list-disc pl-5">{prices.cities.filter(c=>c.overridden).map(c=>{
    const city=cities.find(item=>item.id===c.cityId);
    return <li key={c.cityId}>{city?cityLabel(city,lang):c.cityId}: {display(c.amountMinor)}</li>;
   })}</ul></>}
   <div className="flex flex-wrap gap-2"><button type="button" className={btn} disabled={locked||busy} onClick={()=>void save(confirm,true)}>{u.confirm}</button>
   <button type="button" className={btn} onClick={()=>setConfirm(null)}>{u.cancel}</button></div>
  </div>}
  {notice&&<p role="status">{notice}</p>}
  {reviews.length>0&&<div className="space-y-1 break-all"><strong>{t.reviews}: {reviews.length}</strong>{reviews.map(r=><p key={r.id} className="text-xs">{r.id} · {gel(r.amountMinor)} · {r.reason}</p>)}</div>}
 </section>;
}
export function getColorReturn(){
 const params=new URLSearchParams(window.location.search),id=params.get('color_order'),kind=params.get('color_kind');
 return id&&keyPattern.test(id)&&(kind==='craftsman'||kind==='restaurant')?{id,kind:kind as Kind}:null;
}
export function ColorPaymentReturn({id,lang,authenticated,onClose,onCabinet}:{id:string;lang:Language;authenticated:boolean;onClose:()=>void;onCabinet:()=>void}){
 const t=copy[lang];usePhoneDismiss(true,onClose);
 const [result,setResult]=useState<Order|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState(false);
 async function check(){if(!authenticated)return;setBusy(true);setError(false);try{setResult(await api.request<Order>('/card-color-orders/'+id+'/status',{method:'POST',body:'{}'}));}catch{setError(true);}finally{setBusy(false);}}
 useEffect(()=>{void check();},[id,authenticated]);
 return <div role="dialog" aria-modal="true" aria-label={t.title} className="fixed inset-0 z-[110] flex items-center justify-center bg-slate-950/90 p-4">
  <section className="w-full max-w-md min-w-0 rounded-2xl border border-violet-500 bg-slate-900 p-5 text-slate-100 space-y-3 break-words">
   <h2 className="font-bold">{t.title}</h2><p role="status">{!authenticated?t.login:busy?t.check:error?t.error:result?.state==='PAID'?t.paid:result?.state==='FAILED'?t.failed:result?.state==='REFUNDED'?t.refunded:result?.state==='REVIEW'?t.review:t.pending}</p>
   <p className="break-all text-xs">{id}</p><div className="flex flex-wrap gap-2">
   <button type="button" className={btn} onClick={onClose}>{t.close}</button>
   <button type="button" className={btn} onClick={onCabinet}>{t.cabinet}</button>
   {authenticated&&<button type="button" className={btn} disabled={busy} onClick={()=>void check()}>{t.check}</button>}
   {authenticated&&result?.state==='PENDING'&&result.redirectUrl&&<button type="button" className={btn} onClick={()=>redirect(result)}>{t.continue}</button>}
   </div>
  </section>
 </div>;
}
