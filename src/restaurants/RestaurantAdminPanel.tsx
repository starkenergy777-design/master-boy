import {CardColorAdmin,CardColorPrice} from '../components/CardColor.js';
import {RegistrationSmsAdmin} from '../components/RegistrationSms.js';
import {usePhoneView} from '../mobileBack.js';
import { usePageRefresh } from '../pageRefresh.js';
import React, {useEffect,useRef,useState} from 'react';
import {api} from '../api.js';
import type {Language} from '../types.js';
import type {Venue} from './portalApi.js';
import {portalCopy} from './portalCopy.js';
import {apiError,buttonClass,cityLabel,inputClass,localizedStatus,panelClass,parseTetri,primaryClass,type CatalogCity} from './portalUtils.js';
import {gelAmount,tbilisiInputValue,tbilisiDate} from './portalMoney.js';

type Campaign={id:string;limit:number;startsAt:string;endsAt:string};
type CityStats={cityId:string;amountMinor:number;occupied:number;freeSlots:number;campaign:Campaign|null;netMinor:string;reviewCount?:number;campaignUsed?:number};
type ManagedVenue=Venue & {createdAt:string;top15:{id?:string;startsAt:string;endsAt:string}|null};
type VenuesPage={restaurants:ManagedVenue[];hasMore:boolean;total:number;statusCounts?:{active:number;draft:number;blocked:number}};
const crmCopy={
  ka:{search:'ძიება სახელით, მისამართით ან ნომრით',allCities:'ყველა ქალაქი',allStatuses:'ყველა სტატუსი',allPlaces:'ყველა განთავსება',inTop:'TOP 15-ში',outside:'TOP 15-ის გარეშე',created:'რეგისტრაცია',started:'გააქტიურება',ends:'დასრულება',left:'დარჩენილი დრო',days:'დღე',found:'ნაპოვნი რესტორნები',confirm:(name:string,action:string)=>`${name} — დავადასტუროთ მოქმედება „${action}“?`},
  ru:{search:'Поиск по названию, адресу или телефону',allCities:'Все города',allStatuses:'Все статусы',allPlaces:'Все размещения',inTop:'В TOP 15',outside:'Вне TOP 15',created:'Регистрация',started:'Активация',ends:'Окончание',left:'Осталось',days:'дн.',found:'Найдено ресторанов',confirm:(name:string,action:string)=>`«${name}» — подтвердить действие «${action}»?`},
  en:{search:'Search by name, address or phone',allCities:'All cities',allStatuses:'All statuses',allPlaces:'All placements',inTop:'In TOP 15',outside:'Outside TOP 15',created:'Registered',started:'Activated',ends:'Ends',left:'Time left',days:'d',found:'Restaurants found',confirm:(name:string,action:string)=>`Confirm “${action}” for “${name}”?`},
};
type AdminSection='venues'|'stats'|'prices'|'campaigns'|'color'|'sms';
const sectionCopy:Record<Language,Record<AdminSection,string>>={
  ka:{venues:'რესტორნების სია და მართვა',stats:'TOP 15 სტატისტიკა და შემოსავლები',prices:'TOP 15 ტარიფები',campaigns:'TOP 15 უფასო აქციები',color:'ბარათის ფერის ტარიფი',sms:'რესტორნების SMS ვერიფიკაცია'},
  ru:{venues:'Список и управление ресторанами',stats:'TOP 15: статистика и доходы',prices:'TOP 15: тарифы',campaigns:'TOP 15: бесплатные акции',color:'Цена выделения карточки',sms:'SMS-проверка ресторанов'},
  en:{venues:'Restaurant list and management',stats:'TOP 15 statistics and revenue',prices:'TOP 15 tariffs',campaigns:'TOP 15 free promotions',color:'Card highlight price',sms:'Restaurant SMS verification'},
};
function countdown(ms:number,days:string){
  const seconds=Math.max(0,Math.floor(ms/1000));
  const time=[Math.floor(seconds/3600)%24,Math.floor(seconds/60)%60,seconds%60].map(value=>String(value).padStart(2,'0')).join(':');
  return `${Math.floor(seconds/86400)} ${days} ${time}`;
}

export function RestaurantAdminPanel({cities,lang,canManageFinances=true}:{cities:CatalogCity[];lang:Language;canManageFinances?:boolean}){
  const t=portalCopy[lang], c=crmCopy[lang],sections=sectionCopy[lang];
  const [section,setSection]=usePhoneView<AdminSection|null>('restaurant-management-section',null,{closeAtInitial:true});
  const activeSection=canManageFinances?section:'venues';
  const refreshVersion = usePageRefresh();
  const [search,setSearch]=useState(''),[query,setQuery]=useState('');
  const [filterCity,setFilterCity]=useState(''),[status,setStatus]=useState(''),[placement,setPlacement]=useState('');
  const [now,setNow]=useState(Date.now);
  const [loadingRows,setLoadingRows]=useState(true),[listVersion,setListVersion]=useState(0);
  useEffect(()=>{
    const timeout=window.setTimeout(()=>setQuery(search.trim()),250);
    return ()=>clearTimeout(timeout);
  },[search]);
  useEffect(()=>{
    const interval=window.setInterval(()=>setNow(Date.now()),1000);
    return ()=>clearInterval(interval);
  },[]);
  function listPath(offset=0){
    const p=new URLSearchParams({offset:String(offset)});
    if(query)p.set('q',query);
    if(filterCity)p.set('cityId',filterCity);
    if(status)p.set('status',status);
    if(placement)p.set('top15',placement);
    return '/admin/restaurants?'+p;
  }
  const firstPage=listPath();
  const date=(value:string)=>tbilisiInputValue(value).replace('T',' ');
  const [rows,setRows]=useState<ManagedVenue[]>([]),[stats,setStats]=useState<CityStats[]>([]);
  const [counts,setCounts]=useState<{active:number;draft:number;blocked:number}|null>(null);
  const [total,setTotal]=useState(0),[more,setMore]=useState(false),[loading,setLoading]=useState(true);
  const [listFailed,setListFailed]=useState(false),[statsFailed,setStatsFailed]=useState(false),[retry,setRetry]=useState(0);
  const [city,setCity]=useState(''),[version,setVersion]=useState(0);
  const [busy,setBusy]=useState(false),[error,setError]=useState(''),[success,setSuccess]=useState('');
  const pending=useRef(false);
  useEffect(()=>{
    const controller=new AbortController();
    setLoadingRows(true);setListFailed(false);setRows([]);setMore(false);
    void api.request<VenuesPage>(firstPage,{signal:controller.signal}).then(result=>{
      if(!controller.signal.aborted){setRows(result.restaurants);setTotal(result.total);setCounts(result.statusCounts??null);setMore(result.hasMore);}
    }).catch(()=>{if(!controller.signal.aborted)setListFailed(true);})
      .finally(()=>{if(!controller.signal.aborted)setLoadingRows(false);});
    return ()=>controller.abort();
  },[firstPage,retry,listVersion,refreshVersion]);
  useEffect(()=>{
    const controller=new AbortController();
    if(!canManageFinances){setLoading(false);setStats([]);return;}
    setLoading(true);setStatsFailed(false);
    void api.request<CityStats[]>('/admin/restaurants/top15',{signal:controller.signal}).then(result=>{
      if(!controller.signal.aborted){setStats(result);setVersion(x=>x+1);}
    }).catch(()=>{if(!controller.signal.aborted)setStatsFailed(true);})
      .finally(()=>{if(!controller.signal.aborted)setLoading(false);});
    return ()=>controller.abort();
  },[retry,refreshVersion,canManageFinances]);
  async function action(callback:()=>Promise<void>,notice=true){
    if(pending.current)return;
    pending.current=true;setBusy(true);setError('');setSuccess('');
    try{await callback();if(notice)setSuccess(t.saved);}
    catch(error){setError(apiError(error,t));}
    finally{pending.current=false;setBusy(false);}
  }
  const config=stats.find(item=>item.cityId===city);
  const occupied=stats.reduce((total,item)=>total+item.occupied,0);
  const free=stats.reduce((total,item)=>total+item.freeSlots,0) + 15*cities.filter(item=>item.isActive&&!stats.some(row=>row.cityId===item.id)).length;
  const net=stats.reduce((total,item)=>total+(/^-?\d+$/.test(item.netMinor)?BigInt(item.netMinor):0n),0n);
  function saveCity(event:React.FormEvent<HTMLFormElement>){
    event.preventDefault();
    const editingCampaign=activeSection==='campaigns';
    const form=new FormData(event.currentTarget),amountMinor=parseTetri(String(form.get('amount')??''));
    if(!editingCampaign&&(amountMinor===null||amountMinor<1||amountMinor>10_000_000)){setError(t.invalidTariff);return;}
    const limitText=String(form.get('limit')??'').trim(),rawStart=String(form.get('startsAt')??''),rawEnd=String(form.get('endsAt')??'');
    let campaign:Campaign|null=null;
    if(editingCampaign&&(limitText||rawStart||rawEnd)){
      const startsAt=tbilisiDate(rawStart),endsAt=tbilisiDate(rawEnd),limit=Number(limitText);
      if(!/^\d+$/.test(limitText)||!Number.isSafeInteger(limit)||limit<1||limit>100000||!startsAt||!endsAt||startsAt>=endsAt){setError(t.invalidCampaign);return;}
      campaign={id:config?.campaign?.id??crypto.randomUUID(),limit,startsAt,endsAt};
    }
    void action(async()=>{
      // The existing endpoint saves the city configuration atomically. Read
      // its latest value so editing a tariff cannot erase or change a campaign
      // and editing a campaign does not silently change a tariff.
      const latest=(await api.request<CityStats[]>('/admin/restaurants/top15')).find(item=>item.cityId===city);
      if(editingCampaign&&!latest)throw new Error('RESTAURANT_CONFIG_CHANGED');
      const differs=editingCampaign
        ? JSON.stringify(latest?.campaign??null)!==JSON.stringify(config?.campaign??null)
        : latest?.amountMinor!==config?.amountMinor;
      if(differs){setStats(await api.request<CityStats[]>('/admin/restaurants/top15'));setVersion(x=>x+1);throw new Error('RESTAURANT_CONFIG_CHANGED');}
      const body=editingCampaign?{amountMinor:latest!.amountMinor,campaign}:{amountMinor,campaign:latest?.campaign??null};
      await api.request('/admin/restaurants/top15/'+encodeURIComponent(city),{method:'PUT',body:JSON.stringify(body)});
      setStats(await api.request<CityStats[]>('/admin/restaurants/top15'));setVersion(x=>x+1);
    });
  }
  return <section className="w-full min-w-0 space-y-4 p-3 text-base text-slate-100" aria-labelledby="restaurant-admin-heading">
    <h2 id="restaurant-admin-heading" className="text-xl font-bold">{t.admin}</h2>
    {error&&<p role="alert" className="text-rose-300">{error}</p>}
    {success&&<p role="status" className="text-emerald-300">{success}</p>}
    {canManageFinances&&<nav aria-label={t.admin} className="grid grid-cols-1 gap-2 min-[480px]:grid-cols-2">
      {(Object.keys(sections) as AdminSection[]).map(key=><button key={key} type="button" aria-pressed={activeSection===key} data-cabinet-section={activeSection===key ? 'open' : undefined}
        className={activeSection===key?primaryClass:buttonClass} disabled={busy} onClick={()=>{setError('');setSuccess('');setSection(activeSection===key?null:key);}}>{sections[key]}</button>)}
    </nav>}
    {(activeSection==='stats'||activeSection==='prices'||activeSection==='campaigns')&&loading?<p role="status">{t.loading}</p>:<>
      {((activeSection==='venues'&&listFailed)||((activeSection==='stats'||activeSection==='prices'||activeSection==='campaigns')&&statsFailed))&&<div className={panelClass}><p role="alert">{t.genericError}</p><button type="button" className={buttonClass} onClick={()=>setRetry(n=>n+1)}>{t.reload}</button></div>}
      {activeSection==='venues'&&<section className={panelClass} data-restaurant-admin-section="venues">
        {counts&&<div className="grid grid-cols-1 gap-2 min-[480px]:grid-cols-3"><p className="text-emerald-300">{t.active}: {counts.active}</p><p>{t.draft}: {counts.draft}</p><p className="text-rose-300">{t.blocked}: {counts.blocked}</p></div>}
        <h3 className="text-lg font-bold">{query||filterCity||status||placement?c.found:t.venueCount}{!loadingRows&&!listFailed?': '+total:''}</h3>
        <fieldset disabled={busy} className="grid min-w-0 grid-cols-1 gap-2 min-[480px]:grid-cols-2">
          <input type="search" value={search} maxLength={160} aria-label={c.search} placeholder={c.search} className={inputClass}
            onChange={event=>setSearch(event.target.value)}/>
          <select value={filterCity} aria-label={c.allCities} className={inputClass} onChange={event=>setFilterCity(event.target.value)}>
            <option value="">{c.allCities}</option>
            {cities.map(item=><option key={item.id} value={item.id}>{cityLabel(item,lang)}</option>)}
          </select>
          <select value={status} aria-label={c.allStatuses} className={inputClass} onChange={event=>setStatus(event.target.value)}>
            <option value="">{c.allStatuses}</option>
            {(['ACTIVE','DRAFT','BLOCKED'] as const).map(value=><option key={value} value={value}>{localizedStatus(value,t)}</option>)}
          </select>
          <select value={placement} aria-label={c.allPlaces} className={inputClass} onChange={event=>setPlacement(event.target.value)}>
            <option value="">{c.allPlaces}</option><option value="IN">{c.inTop}</option><option value="OUT">{c.outside}</option>
          </select>
        </fieldset>
        {loadingRows&&<p role="status">{t.loading}</p>}
        {!loadingRows&&!listFailed&&!rows.length&&<p>{t.noVenues}</p>}
        {!listFailed&&rows.map(venue=>{
          const place=venue.top15;
          const remaining=place?Date.parse(place.endsAt)-now:0;
          const top=place&&remaining>0?place:null;
          const municipality=cities.find(item=>item.id===venue.cityId);
          return <article key={venue.id} className="min-w-0 space-y-2 rounded-lg border border-slate-700 p-3 break-words">
            <h4 className="text-lg font-semibold">{venue.name}</h4>
            <p>{municipality?cityLabel(municipality,lang)+' · ':''}{venue.address} · {localizedStatus(venue.status,t)}</p>
            <p>{c.created}: <time dateTime={venue.createdAt}>{date(venue.createdAt)}</time></p>
            {/^\+?[0-9]{7,15}$/.test(venue.phone)&&<p><a href={'tel:'+venue.phone} className="underline">{venue.phone}</a></p>}
            {venue.description&&<p>{venue.description}</p>}
            <p className={top?'font-semibold text-emerald-300':'text-slate-300'}>{top?c.inTop:c.outside}</p>
            {top&&<dl className="space-y-1 text-sm text-emerald-200">
              <div><dt className="inline">{c.started}: </dt><dd className="inline"><time dateTime={top.startsAt}>{date(top.startsAt)}</time></dd></div>
              <div><dt className="inline">{c.ends}: </dt><dd className="inline"><time dateTime={top.endsAt}>{date(top.endsAt)}</time></dd></div>
              <div><dt className="inline">{c.left}: </dt><dd className="inline font-mono">{countdown(remaining,c.days)}</dd></div>
            </dl>}
            {canManageFinances&&top?.id&&<CardColorAdmin lang={lang} kind="restaurant" id={top.id}/>}
            <div className="flex flex-wrap gap-2">
              {venue.status!=='ACTIVE'&&<button type="button" className={primaryClass} disabled={busy} onClick={()=>moderate(venue,'ACTIVE')}>{venue.status==='BLOCKED'?t.unblock:t.activate}</button>}
              {venue.status!=='BLOCKED'&&<button type="button" className={buttonClass} disabled={busy} onClick={()=>moderate(venue,'BLOCKED')}>{t.block}</button>}
            </div>
          </article>;
        })}
        {more&&!listFailed&&<button type="button" className={buttonClass} disabled={busy||search.trim()!==query} onClick={()=>void action(async()=>{
          const next=await api.request<VenuesPage>(listPath(rows.length));
          setRows(previous=>[...previous,...next.restaurants.filter(item=>!previous.some(p=>p.id===item.id))]);setTotal(next.total);setCounts(next.statusCounts??null);setMore(next.hasMore);
        },false)}>{t.more}</button>}
      </section>}
      {canManageFinances&&activeSection==='color'&&<section className={panelClass} data-restaurant-admin-section="color">
        <CardColorPrice lang={lang} kind="restaurant"/>
      </section>}
      {canManageFinances&&activeSection==='sms'&&<section className={panelClass} data-restaurant-admin-section="sms">
        <h3 className="text-lg font-bold">{sections.sms}</h3>
        <RegistrationSmsAdmin lang={lang} purpose="restaurant"/>
      </section>}
      {canManageFinances&&activeSection==='stats'&&!statsFailed&&<section className={panelClass} data-restaurant-admin-section="stats">
        <h3 className="text-lg font-bold">{t.top15}</h3>
        <dl className="grid grid-cols-1 gap-2 min-[400px]:grid-cols-2">
          <div><dt>{t.occupied}</dt><dd className="font-semibold">{occupied}</dd></div>
          <div><dt>{t.vacant}</dt><dd className="font-semibold">{free}</dd></div>
          <div><dt>{t.revenue}</dt><dd className="font-semibold">{gelAmount(net)} GEL</dd></div><div><dt>{t.paymentReview}</dt><dd>{stats.reduce((n,x)=>n+(x.reviewCount??0),0)}</dd></div>
        </dl>
      </section>}
      {canManageFinances&&(activeSection==='prices'||activeSection==='campaigns')&&!statsFailed&&<section className={panelClass} data-restaurant-admin-section={activeSection}>
        <h3 className="text-lg font-bold">{sections[activeSection]}</h3>
        <label className="block">{t.cityPrices}<select className={inputClass} value={city} onChange={event=>setCity(event.target.value)} disabled={busy}>
          <option value="">{t.selectCity}</option>
          {cities.filter(c=>c.isActive).map(c=><option key={c.id} value={c.id}>{cityLabel(c,lang)}</option>)}
        </select></label>
        {city&&activeSection==='campaigns'&&!config&&<p>{t.invalidTariff}</p>}
        {city&&(activeSection!=='campaigns'||config)&&<form key={activeSection+':'+city+':'+version} className="space-y-3" onSubmit={saveCity}>
          <p>{t.occupied}: {config?.occupied??0} · {t.vacant}: {config?.freeSlots??15} · {t.revenue}: {gelAmount(config?.netMinor??'0')} GEL</p>
          <fieldset className="space-y-3 min-w-0" disabled={busy}>
            {activeSection==='prices'&&<><label className="block">{t.price}<input name="amount" inputMode="decimal" required className={inputClass} defaultValue={config?gelAmount(config.amountMinor):''} aria-describedby="restaurant-tariff-help"/></label><p id="restaurant-tariff-help" className="text-slate-300">{t.tariffHelp}</p></>}
            {activeSection==='campaigns'&&<><label className="block">{t.campaignLimit}<input name="limit" type="number" min={1} step={1} className={inputClass} defaultValue={config?.campaign?.limit}/></label>
            <p className="text-slate-300">{t.campaignHelp}</p>
            <label className="block">{t.campaignStarts}<input name="startsAt" type="datetime-local" className={inputClass} defaultValue={tbilisiInputValue(config?.campaign?.startsAt)}/></label>
            <label className="block">{t.campaignEnds}<input name="endsAt" type="datetime-local" className={inputClass} defaultValue={tbilisiInputValue(config?.campaign?.endsAt)}/></label></>}
          </fieldset>
          <button type="submit" className={primaryClass} disabled={busy}>{t.save}</button>
        </form>}
      </section>}
    </>}
  </section>;
  function moderate(venue:Venue,status:'ACTIVE'|'BLOCKED'){
    if(!window.confirm(c.confirm(venue.name,status==='BLOCKED'?t.block:venue.status==='BLOCKED'?t.unblock:t.activate)))return;
    void action(async()=>{
      await api.request<Venue>('/admin/restaurants/'+encodeURIComponent(venue.id)+'/status',{method:'PATCH',body:JSON.stringify({status})});
      setListVersion(version=>version+1);
      if(canManageFinances&&!statsFailed)setStats(await api.request<CityStats[]>('/admin/restaurants/top15'));
    });
  }
}
