import {catalogSeo} from '../catalogSeo.js';
import {measure} from '../growthAnalytics.js';
import {activeCardColor,useCardColorClock} from '../components/cardColorClock.js';
import { usePageRefresh } from '../pageRefresh.js';
import { usePhoneView } from '../mobileBack.js';
import React,{useEffect,useRef,useState} from 'react';
import type {City,Language} from '../types.js';
import {api} from '../api.js';
import {getRestaurants,getRestaurantDishes,restaurantDirections} from './catalog.js';
import type {Restaurant,RestaurantDish} from './catalog.js';

const labels={
  ka:{cityHeading:'აირჩიე ქალაქი და მოძებნე',city:'აირჩიეთ ქალაქი',menu:'ჩვენი მენიუ',restaurantMenu:'ჩვენი კერძები',bakeryMenu:'ჩვენი პროდუქცია',restaurantKind:'რესტორანი',bakeryKind:'საცხობი',unclassifiedKind:'ბიზნესი',back:'უკან',directions:'მისასვლელი მარშრუტი',more:'მეტის ნახვა',empty:'ჩანაწერები არ მოიძებნა',error:'მონაცემების ჩატვირთვა ვერ მოხერხდა',loading:'იტვირთება…',retry:'ხელახლა ცდა',paid:'TOP 15 · ფასიანი განთავსება',top:'TOP 15 · აქცია',owner:'კაბინეტი',register:'რეგისტრაცია'},
  ru:{cityHeading:'Выберите город и найдите',city:'Выберите город',menu:'Наше меню',restaurantMenu:'Наши блюда',bakeryMenu:'Наша продукция',restaurantKind:'Ресторан',bakeryKind:'Пекарня',unclassifiedKind:'Бизнес',back:'Назад',directions:'Маршрут',more:'Показать ещё',empty:'Нет результатов',error:'Не удалось загрузить данные',loading:'Загрузка…',retry:'Повторить',paid:'TOP 15 · Платное размещение',top:'TOP 15 · Акция',owner:'Кабинет',register:'Регистрация'},
  en:{cityHeading:'Choose a city and search',city:'Select city',menu:'Our menu',restaurantMenu:'Our dishes',bakeryMenu:'Our products',restaurantKind:'Restaurant',bakeryKind:'Bakery',unclassifiedKind:'Business',back:'Back',directions:'Directions',more:'Show more',empty:'No results',error:'Could not load data',loading:'Loading…',retry:'Retry',paid:'TOP 15 · Paid placement',top:'TOP 15 · Promotion',owner:'Dashboard',register:'Registration'},
} as const;

function managedDishPhoto(value:string|null):string|undefined {
  return value && /^\/api\/v1\/photos\/[0-9a-f-]{36}$/i.test(value) ? value : undefined;
}

export function RestaurantSearch({lang,onBack,onRegister,onCabinet}:{lang:Language;onBack:()=>void;onRegister?:()=>void;onCabinet?:()=>void}) {
  const t=labels[lang];
  const menuLabel=(kind:Restaurant['businessKind'])=>kind==='RESTAURANT'?t.restaurantMenu:kind==='BAKERY'?t.bakeryMenu:t.menu;
  const refreshVersion = usePageRefresh();
  const [cities,setCities]=useState<City[]>([]);
  const [city,setCity]=useState('');
  const [offset,setOffset]=useState(0);
  const [rows,setRows]=useState<Restaurant[]>([]);
  const [more,setMore]=useState(false);
  const loadedVersion=useRef(refreshVersion);
  const rankingWindow=useRef<number|undefined>(undefined);
  const [selected,setSelected]=usePhoneView<Restaurant|null>('restaurant-dishes',null,{closeAtInitial:true});
  const [dishes,setDishes]=useState<RestaurantDish[]>([]);
  const [state,setState]=useState<'ready'|'loading'|'error'>('ready');
  const [citiesLoading,setCitiesLoading]=useState(true);
  const [citiesError,setCitiesError]=useState(false);
  const [cityRetry,setCityRetry]=useState(0);
  const [retry,setRetry]=useState(0);

  useEffect(()=>{
    const abort=new AbortController();
    setCitiesLoading(true);setCitiesError(false);
    void api.request<City[]>('/cities',{signal:abort.signal}).then(data=>{
      if (!abort.signal.aborted) setCities(data.filter(item=>item.isActive));
    }).catch(()=>{if(!abort.signal.aborted)setCitiesError(true);})
      .finally(()=>{if(!abort.signal.aborted)setCitiesLoading(false);});
    return ()=>abort.abort();
    // City labels come from the existing catalog, localized on the server.
  },[lang,cityRetry,refreshVersion]);

  useEffect(()=>{
    if (!city || selected) return;
    const abort=new AbortController();
    setState('loading');
    const replace=offset===0 || loadedVersion.current!==refreshVersion;
    const reload=async()=>{
      let start=replace?0:offset;
      let page=await getRestaurants(city,start,abort.signal,replace?undefined:rankingWindow.current);
      const windowId=page.rankingWindow;
      const fresh=[...page.restaurants];
      while(!abort.signal.aborted && page.hasMore && start<offset){
        start+=50;
        page=await getRestaurants(city,start,abort.signal,windowId);
        fresh.push(...page.restaurants);
      }
      if(abort.signal.aborted)return;
      loadedVersion.current=refreshVersion;
      if(replace){rankingWindow.current=windowId;measure('restaurant_search',{city});if(!fresh.length)measure('restaurant_empty',{city});}
      setRows(previous=>Array.from(new Map([...(replace?[]:previous),...fresh].map(r=>[r.id,r])).values()));
      setMore(page.hasMore);setState('ready');
    };
    void reload().catch(error=>{
      if(abort.signal.aborted)return;
      if(offset>0&&error?.code==='RESTAURANT_RANKING_WINDOW_CHANGED'){
        rankingWindow.current=undefined;setRows([]);setMore(false);setOffset(0);
      }else {setState('error');measure('restaurant_search_error',{city});}
    });
    return ()=>abort.abort();
  },[city,offset,selected,retry,refreshVersion]);

  useEffect(()=>{
    if(!selected)return;
    const abort=new AbortController();setDishes([]);setState('loading');
    void getRestaurantDishes(selected.id,abort.signal).then(data=>{if(!abort.signal.aborted){setDishes(data);setState('ready');}})
      .catch(()=>{if(!abort.signal.aborted)setState('error');});
    return ()=>abort.abort();
  },[selected,retry,refreshVersion]);

  const colorNow=useCardColorClock(rows);
  return <section className="mb-restaurant-search w-full min-w-0 space-y-4 p-3 text-base text-slate-100 [overflow-wrap:anywhere]">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <button type="button" className="min-h-11 rounded-lg border border-slate-500 px-4 py-2" onClick={()=>selected?setSelected(null):onBack()}>{t.back}</button>
      {!selected&&<div className="flex flex-wrap gap-2">
        {onCabinet&&<button type="button" className="mb-restaurant-owner-entry min-h-11 rounded-lg border border-emerald-600 px-4 py-2" onClick={onCabinet}>{t.owner}</button>}
        {onRegister&&<button type="button" className="mb-restaurant-register-entry min-h-11 rounded-lg border border-amber-500 px-4 py-2" onClick={onRegister}>{t.register}</button>}
      </div>}
    </div>
    {selected?<h1 className="text-2xl font-black">{selected.name} — {menuLabel(selected.businessKind)}</h1>:<>
      <h1 className="text-xl font-bold">{catalogSeo.restaurants[lang].title}</h1>
      {!city && <p className="text-sm">{catalogSeo.restaurants[lang].desc}</p>}
      <label className="mb-restaurant-city-picker block font-semibold">
        <span className="mb-restaurant-city-heading block text-xl font-bold leading-tight">{t.cityHeading}</span>
        <select className="mt-2 block min-h-12 w-full rounded-lg border border-slate-500 bg-slate-900 p-3 text-lg"
          value={city} onChange={e=>{rankingWindow.current=undefined;setRows([]);setMore(false);setOffset(0);setCity(e.target.value);setState(e.target.value?'loading':'ready');}}>
          <option value="">{t.city}</option>
          {cities.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
      </label>
    </>}
    {selected?dishes.map(d=><article key={d.id} className="space-y-2 rounded-xl border border-slate-700 bg-slate-900 p-4">
      {managedDishPhoto(d.photoObjectKey)&&<img src={managedDishPhoto(d.photoObjectKey)} alt={d.name} loading="lazy" decoding="async" className="aspect-video max-h-60 w-full rounded-lg object-contain" />}
      <h2 className="text-xl font-bold">{d.name}</h2><p>{d.description}</p>
      <p className="font-bold">{new Intl.NumberFormat(lang==='ka'?'ka-GE':lang,{style:'currency',currency:'GEL'}).format(d.priceTetri/100)}</p>
    </article>):rows.map(r=>{
      const directions=restaurantDirections(r);
      const phone=r.phone.replace(/[^+0-9]/g,'');
      return <article key={r.id} data-top15-color={r.isTop15&&activeCardColor(r.highlightUntil,colorNow)?'on':undefined} className="space-y-2 rounded-xl border border-slate-700 bg-slate-900 p-4">
        {r.isTop15&&<p className="font-bold text-amber-300">{r.isPaidPlacement?t.paid:t.top}</p>}
        <p data-business-kind={r.businessKind??"UNCLASSIFIED"} className="text-sm font-semibold">{r.businessKind==='RESTAURANT'?t.restaurantKind:r.businessKind==='BAKERY'?t.bakeryKind:t.unclassifiedKind}</p>
        <h2 className="text-xl font-bold">{r.name}</h2><p>{r.address}</p><p>{r.description}</p>
        {/^(?:\+)?[0-9]{7,15}$/.test(phone)&&<a className="block py-2 underline" onClick={()=>measure('restaurant_call',{city:r.cityId})} href={'tel:'+phone}>{r.phone}</a>}
        {directions&&<a className="block rounded-lg border border-slate-500 px-4 py-3 text-center" onClick={()=>measure('restaurant_directions',{city:r.cityId})} href={directions} target="_blank" rel="noopener noreferrer">{t.directions}</a>}
        <button type="button" className="w-full rounded-lg bg-emerald-600 px-4 py-3 font-bold text-white" onClick={()=>{measure('restaurant_menu',{city:r.cityId});setSelected(r);}}>{menuLabel(r.businessKind)}</button>
      </article>;
    })}
    {(state==='loading'||(!selected&&!city&&citiesLoading))&&<p role="status">{t.loading}</p>}
    {(state==='error'||(!selected&&citiesError))&&<div role="alert" className="space-y-2"><p>{t.error}</p>
      <button type="button" className="rounded-lg border px-4 py-2" onClick={()=>!selected&&citiesError?setCityRetry(n=>n+1):setRetry(n=>n+1)}>{t.retry}</button></div>}
    {state==='ready'&&(selected||!citiesError)&&city&&(selected?dishes.length===0:rows.length===0)&&<p>{t.empty}</p>}
    {!selected&&more&&state==='ready'&&<button type="button" className="w-full rounded-lg border px-4 py-3" onClick={()=>setOffset(n=>n+50)}>{t.more}</button>}
  </section>;
}
