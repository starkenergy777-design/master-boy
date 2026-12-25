import {useTariffDialog,replaceZero} from '../components/TariffDialog.js';
import {saveRestaurantPrices,tariffCopy} from './tariffConflict.js';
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
import {registrationTariffCopy} from './registrationTariffCopy.js';
import {RestaurantBulkTariffs} from './RestaurantBulkTariffs.js';
import {gelAmount,tbilisiInputValue,tbilisiDate} from './portalMoney.js';

type Campaign={id:string;limit:number;startsAt:string;endsAt:string};
type CityStats={cityId:string;amountMinor:number;occupied:number;freeSlots:number;campaign:Campaign|null;netMinor:string;reviewCount?:number;campaignUsed?:number};
const priceConflicts={
 ka:{registration:'მოიხსნება ქალაქის ცალკე რეგისტრაციის ტარიფები:',top:'ჩანაცვლდება TOP 15-ის მოქმედი ფასები:',changed:'ტარიფები შეიცვალა. გადაამოწმეთ და კვლავ დაადასტურეთ.'},
 ru:{registration:'Будут сняты отдельные тарифы регистрации:',top:'Будут заменены действующие цены TOP 15:',changed:'Тарифы изменились. Проверьте и повторите подтверждение.'},
 en:{registration:'These city registration overrides will be removed:',top:'These current TOP 15 prices will be replaced:',changed:'Tariffs changed. Review and confirm again.'},
} as const;
const campaignConflicts={
  ka:{replace:'არსებული აქციის ჩანაცვლება',stop:'არსებული აქციის გამორთვა',old:'გამოირთვება TOP 15-ის უფასო აქცია',base:'ჩვეულებრივი ტარიფი და უკვე მინიჭებული ადგილები უცვლელი დარჩება.',changed:'აქციის პირობები შეიცვალა. გადაამოწმეთ მიმდინარე პირობები.'},
  ru:{replace:'Заменить текущую акцию',stop:'Отключить текущую акцию',old:'Будет отключена бесплатная акция TOP 15',base:'Базовый тариф и уже выданные места не изменятся.',changed:'Акция изменилась. Проверьте действующие условия.'},
  en:{replace:'Replace current promotion',stop:'Disable current promotion',old:'This free TOP 15 promotion will be disabled',base:'The regular tariff and already granted places stay unchanged.',changed:'The promotion changed. Review the current terms.'},
} as const;
type ManagedVenue=Venue & {createdAt:string;top15:{id?:string;startsAt:string;endsAt:string}|null};
type VenuesPage={restaurants:ManagedVenue[];hasMore:boolean;total:number;statusCounts?:{active:number;draft:number;blocked:number}};
const crmCopy={
  ka:{search:'ძიება სახელით, მისამართით ან ნომრით',allCities:'ყველა ქალაქი',allStatuses:'ყველა სტატუსი',allPlaces:'ყველა განთავსება',inTop:'TOP 15-ში',outside:'TOP 15-ის გარეშე',created:'რეგისტრაცია',started:'გააქტიურება',ends:'დასრულება',left:'დარჩენილი დრო',days:'დღე',found:'ნაპოვნი ბიზნესები',confirm:(name:string,action:string)=>`${name} — დავადასტუროთ მოქმედება „${action}“?`},
  ru:{search:'Поиск по названию, адресу или телефону',allCities:'Все города',allStatuses:'Все статусы',allPlaces:'Все размещения',inTop:'В TOP 15',outside:'Вне TOP 15',created:'Регистрация',started:'Активация',ends:'Окончание',left:'Осталось',days:'дн.',found:'Найдено бизнесов',confirm:(name:string,action:string)=>`«${name}» — подтвердить действие «${action}»?`},
  en:{search:'Search by name, address or phone',allCities:'All cities',allStatuses:'All statuses',allPlaces:'All placements',inTop:'In TOP 15',outside:'Outside TOP 15',created:'Registered',started:'Activated',ends:'Ends',left:'Time left',days:'d',found:'Businesses found',confirm:(name:string,action:string)=>`Confirm “${action}” for “${name}”?`},
};
type AdminSection='venues'|'stats'|'tariffs'|'registration'|'prices'|'campaigns'|'color'|'sms';
const sectionCopy:Record<Language,Record<AdminSection,string>>={
  ka:{venues:'ბიზნესების სია და მართვა',stats:'TOP 15 სტატისტიკა და შემოსავლები',tariffs:'ფასები და ტარიფები',registration:'რეგისტრაციის ტარიფები',prices:'TOP 15 ტარიფები',campaigns:'TOP 15 უფასო აქციები',color:'ბარათის ფერის ტარიფი',sms:'რესტორნებისა და საცხობების SMS ვერიფიკაცია'},
  ru:{venues:'Список и управление бизнесами',stats:'TOP 15: статистика и доходы',tariffs:'Цены и тарифы',registration:'Тарифы регистрации',prices:'TOP 15: тарифы',campaigns:'TOP 15: бесплатные акции',color:'Цена выделения карточки',sms:'SMS-проверка ресторанов и пекарен'},
  en:{venues:'Business list and management',stats:'TOP 15 statistics and revenue',tariffs:'Prices and tariffs',registration:'Registration tariffs',prices:'TOP 15 tariffs',campaigns:'TOP 15 free promotions',color:'Card highlight price',sms:'Restaurant and bakery SMS verification'},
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
  const pricing=registrationTariffCopy[lang];
  const [registrationScope,setRegistrationScope]=useState('*');
  const [registrationRates,setRegistrationRates]=useState<{cityId:string;amountMinor:number}[]|null>(null);
  const [registrationFailed,setRegistrationFailed]=useState(false),[registrationVersion,setRegistrationVersion]=useState(0);
  useEffect(()=>{
    if(activeSection!=='registration')return;
    const controller=new AbortController();
    setRegistrationFailed(false);setRegistrationRates(null);
    void api.request<{cityId:string;amountMinor:number}[]>('/admin/restaurants/registration-tariffs',{signal:controller.signal})
      .then(rows=>{if(!controller.signal.aborted)setRegistrationRates(rows);})
      .catch(()=>{if(!controller.signal.aborted)setRegistrationFailed(true);});
    return ()=>controller.abort();
  },[activeSection,registrationVersion]);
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
  useEffect(()=>{if(activeSection==='campaigns'&&city==='*')setCity('');},[activeSection,city]);
  const [busy,setBusy]=useState(false),[error,setError]=useState(''),[success,setSuccess]=useState(''),[registrationEditing,setRegistrationEditing]=useState(true),[cityEditing,setCityEditing]=useState(true);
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
  },[retry,refreshVersion,canManageFinances,activeSection]);
  async function action(callback:()=>Promise<void>,notice=true){
    if(pending.current)return;
    pending.current=true;setBusy(true);setError('');setSuccess('');
    try{await callback();if(notice)setSuccess(t.saved);}
    catch(error){setError((error as {status?:number})?.status===423?info.locked:apiError(error,t));}
    finally{pending.current=false;setBusy(false);}
  }
  const config=stats.find(item=>item.cityId===city);
  const defaultRate=registrationRates?.find(x=>x.cityId==='*')?.amountMinor??0;
  const registrationOverride=registrationRates?.find(x=>x.cityId===registrationScope)?.amountMinor;
  const effectiveRegistration=registrationOverride??defaultRate;
  const activeCities=cities.filter(item=>item.isActive);
  const allCityTopValues=new Set(activeCities.map(item=>stats.find(row=>row.cityId===item.id)?.amountMinor));
  const commonTop=allCityTopValues.size===1?[...allCityTopValues][0]:undefined;
  const {ask,dialog}=useTariffDialog(lang);
  const info=tariffCopy[lang];
  const tariffConflict=priceConflicts[lang];
  const tariffRows=(rows:{cityId:string;amountMinor:number|null}[])=>rows.map(r=>{
    const name=activeCities.find(c=>c.id===r.cityId);
    return `${name?cityLabel(name,lang):r.cityId} — ${r.amountMinor===null?pricing.noTariff:gelAmount(r.amountMinor)+' GEL'}`;
  }).join('\n');
  function saveRegistration(amountMinor:number|null,replaceAll=false){
    const expected=(registrationRates??[]).filter(r=>activeCities.some(c=>c.id===r.cityId));
    if(replaceAll&&!window.confirm([pricing.confirmRegistration,...(expected.length?[tariffConflict.registration,tariffRows(expected)]:[])].join('\n')))return;
    void action(async()=>{
      try{await api.request('/admin/restaurants/registration-tariffs',{method:'PUT',body:JSON.stringify({scope:registrationScope,amountMinor,replaceAll,expected:replaceAll?expected:undefined})});}
      catch(e){if((e as {code?:string})?.code==='RESTAURANT_TARIFFS_CHANGED'){setRegistrationVersion(n=>n+1);setError(tariffConflict.changed);return;}throw e;}
      setRegistrationVersion(n=>n+1);setSuccess(t.saved);setRegistrationEditing(false);
    },false);
  }
  const occupied=stats.reduce((total,item)=>total+item.occupied,0);
  const free=stats.reduce((total,item)=>total+item.freeSlots,0) + 15*cities.filter(item=>item.isActive&&!stats.some(row=>row.cityId===item.id)).length;
  const net=stats.reduce((total,item)=>total+(/^-?\d+$/.test(item.netMinor)?BigInt(item.netMinor):0n),0n);
  const conflict=campaignConflicts[lang];
  const campaignDescription=(existing:Campaign)=>`${cityLabel(activeCities.find(c=>c.id===city)??{id:city,name:city,isActive:true},lang)} · ${tbilisiInputValue(existing.startsAt)} – ${tbilisiInputValue(existing.endsAt)} · ${t.campaignLimit}: ${existing.limit}`;
  function saveCity(event:React.FormEvent<HTMLFormElement>){
    event.preventDefault();
    const editingCampaign=activeSection==='campaigns';
    const form=new FormData(event.currentTarget),amountMinor=parseTetri(String(form.get('amount')??''));
    if(!editingCampaign&&(amountMinor===null||amountMinor<0||amountMinor>10_000_000)){setError(t.invalidTariff);return;}
    if(!editingCampaign){
      const expected=city==='*'?activeCities.map(c=>({cityId:c.id,amountMinor:stats.find(row=>row.cityId===c.id)?.amountMinor??null})):undefined;
      const impacted=expected?.filter(r=>r.amountMinor!==null&&r.amountMinor!==amountMinor)??[];
      if(expected&&!window.confirm([pricing.confirmTop,...(impacted.length?[tariffConflict.top,tariffRows(impacted)]:[])].join('\n')))return;
      void action(async()=>{
        try{
          const prices=expected??[{cityId:city,amountMinor:config?.amountMinor??null}];
          if(!await saveRestaurantPrices('/admin/restaurants/top15-tariffs',{cityId:city,amountMinor,expected:prices},lang,cities,ask))return;
        }
        catch(e){if((e as {code?:string})?.code==='RESTAURANT_TARIFFS_CHANGED'){setStats(await api.request<CityStats[]>('/admin/restaurants/top15'));setVersion(n=>n+1);setError(tariffConflict.changed);return;}throw e;}
        setStats(await api.request<CityStats[]>('/admin/restaurants/top15'));setVersion(x=>x+1);setSuccess(t.saved);setCityEditing(false);
      },false);
      return;
    }
    const limitText=String(form.get('limit')??'').trim(),rawStart=String(form.get('startsAt')??''),rawEnd=String(form.get('endsAt')??'');
    let campaign:Campaign|null=null;
    const submitter=(event.nativeEvent as SubmitEvent).submitter;
    const operation=submitter instanceof HTMLButtonElement ? submitter.value : '';
    const old=config?.campaign??null;
    if(operation!=='stop'){
      const startsAt=tbilisiDate(rawStart),endsAt=tbilisiDate(rawEnd),limit=Number(limitText);
      if(!/^\d+$/.test(limitText)||!Number.isSafeInteger(limit)||limit<1||limit>100000||!startsAt||!endsAt||startsAt>=endsAt){setError(t.invalidCampaign);return;}
      campaign={id:operation==='replace'?crypto.randomUUID():old?.id??crypto.randomUUID(),limit,startsAt,endsAt};
    }
    if(operation!=='stop'&&operation!=='replace'&&old&&campaign&&campaign.limit<(config?.campaignUsed??0)){
      setError(info.used+' ('+config?.campaignUsed+')');return;
    }
    const replaces=!!old&&campaign?.id!==old.id;
    if(old&&replaces&&!window.confirm(`${conflict.old}: ${campaignDescription(old)}. ${conflict.base}`))return;
    void action(async()=>{
      const body={amountMinor:config?.amountMinor??0,campaign,expectedCampaign:old,confirmReplacement:replaces,expectedPrice:config?.amountMinor??null,replacementPrice:undefined as number|undefined};
      if(campaign && !body.amountMinor){
        const target=activeCities.find(c=>c.id===city);
        const replacement=await ask({reason:config?info.zero:info.missing,details:[(target?cityLabel(target,lang):city)+' · TOP 15 · '+(config?'0 ₾':pricing.noTariff),campaignDescription(campaign)],confirm:config?replaceZero(lang):t.save,maxTetri:10000000});
        if(replacement===null)return;
        body.replacementPrice=replacement;
      }
      try{await api.request('/admin/restaurants/top15/'+encodeURIComponent(city),{method:'PUT',body:JSON.stringify(body)});}
      catch(error){
        const detail=error as {code?:string;data?:{used:number}};
        if(detail.code==='RESTAURANT_TOP15_CAMPAIGN_LIMIT_BELOW_USED'){setError(info.used+' ('+detail.data?.used+')');return;}
        if(detail.code==='RESTAURANT_CAMPAIGN_CHANGED'||detail.code==='RESTAURANT_TARIFFS_CHANGED'){
          setStats(await api.request<CityStats[]>('/admin/restaurants/top15'));setVersion(x=>x+1);
          setError(conflict.changed);return;
        }
        throw error;
      }
      setStats(await api.request<CityStats[]>('/admin/restaurants/top15'));setVersion(x=>x+1);setSuccess(t.saved);setCityEditing(false);
    },false);

  }
  return <section data-sa-restaurant-management={canManageFinances?'true':undefined} className="w-full min-w-0 space-y-4 p-3 text-base text-slate-100" aria-labelledby="restaurant-admin-heading">
    {dialog}
    <h2 id="restaurant-admin-heading" className="text-xl font-bold">{t.admin}</h2>
    {error&&<p role="alert" className="text-rose-300">{error}</p>}
    {success&&<p role="status" className="text-emerald-300">{success}</p>}
    {canManageFinances&&<nav aria-label={t.admin} className="grid grid-cols-1 gap-2 min-[480px]:grid-cols-2">
      {(Object.keys(sections) as AdminSection[]).map(key=><button key={key} type="button" aria-pressed={activeSection===key} data-cabinet-section={activeSection===key ? 'open' : undefined}
        className={activeSection===key?primaryClass:buttonClass} disabled={busy} onClick={()=>{setError('');setSuccess('');setSection(activeSection===key?null:key);setCityEditing(true);setRegistrationEditing(true);}}>{sections[key]}</button>)}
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
            <p data-business-kind={venue.businessKind??"UNCLASSIFIED"}>{venue.businessKind==='RESTAURANT'?t.restaurantKind:venue.businessKind==='BAKERY'?t.bakeryKind:t.unclassifiedKind}</p>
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
      {canManageFinances&&activeSection==='tariffs'&&<section className={panelClass} data-restaurant-admin-section="tariffs">
        <RestaurantBulkTariffs lang={lang} cities={cities}/>
      </section>}
      {canManageFinances&&activeSection==='registration'&&<section className={panelClass} data-restaurant-admin-section="registration">
        <h3 className="text-lg font-bold">{sections.registration}</h3>
        {registrationFailed?<div><p role="alert">{pricing.unable}</p><button type="button" className={buttonClass} onClick={()=>setRegistrationVersion(n=>n+1)}>{t.reload}</button></div>:
          !registrationRates?<p role="status">{t.loading}</p>:<>
            <label className="block">{t.cityPrices}<select className={inputClass} value={registrationScope} disabled={busy} onChange={e=>{setRegistrationScope(e.target.value);setRegistrationEditing(true);}}>
              <option value="*">{pricing.all} ({pricing.default})</option>
              {activeCities.map(item=><option key={item.id} value={item.id}>{cityLabel(item,lang)}</option>)}
            </select></label>
            <p>{registrationScope==='*'?pricing.default:pricing.effective}: {gelAmount(effectiveRegistration)} ₾</p>
            {!registrationEditing&&<button type="button" className={buttonClass} disabled={busy} onClick={()=>setRegistrationEditing(true)}>{lang==='ka'?'ფასის შეცვლა':lang==='ru'?'Изменить цену':'Edit price'}</button>}{registrationEditing&&<form key={registrationScope+':'+registrationVersion} className="space-y-3" onSubmit={event=>{
              event.preventDefault();
              const form=new FormData(event.currentTarget),value=parseTetri(String(form.get('amount')??''));
              if(value===null||value<0||value>10000000){setError(t.invalidTariff);return;}
              saveRegistration(value,form.has('replaceAll'));
            }}>
              <label className="block">{t.price}<input name="amount" defaultValue={gelAmount(effectiveRegistration)} inputMode="decimal" className={inputClass} required disabled={busy}/></label>
              {registrationScope==='*'&&<><p>{pricing.defaultHelp}</p><label className="flex items-start gap-2"><input type="checkbox" name="replaceAll" disabled={busy}/>{pricing.overwrite}</label></>}
              <div className="flex flex-wrap gap-2"><button type="submit" className={primaryClass} disabled={busy}>{t.save}</button>
                {registrationScope!=='*'&&registrationOverride!==undefined&&<button type="button" className={buttonClass} disabled={busy} onClick={()=>saveRegistration(null)}>{pricing.inherit}</button>}
              </div>
            </form>}
          </>}
      </section>}
      {canManageFinances&&activeSection==='color'&&<section className={panelClass} data-restaurant-admin-section="color">
        <CardColorPrice lang={lang} kind="restaurant" cities={cities}/>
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
        <label className="block">{t.cityPrices}<select className={inputClass} value={city} onChange={event=>{setCity(event.target.value);setCityEditing(true);setSuccess('');setError('');}} disabled={busy}>
          <option value="">{t.selectCity}</option>
          {activeSection==='prices'&&<option value="*">{pricing.all}</option>}
          {activeCities.map(c=><option key={c.id} value={c.id}>{cityLabel(c,lang)}</option>)}
        </select></label>
        {city&&activeSection==='campaigns'&&!config&&<p>{info.missing}</p>}
        {city&&!cityEditing&&<div className="space-y-2"><p>{activeSection==='prices'?pricing.effective:t.campaignLimit}: {activeSection==='prices'?(city==='*'?(commonTop===undefined?pricing.mixed:gelAmount(commonTop)+' ₾'):(config?gelAmount(config.amountMinor)+' ₾':pricing.noTariff)):(config?.campaign?String(config.campaign.limit):'—')}</p>{activeSection==='campaigns'&&config?.campaign&&<p>{tbilisiInputValue(config.campaign.startsAt)} – {tbilisiInputValue(config.campaign.endsAt)}</p>}<button type="button" className={buttonClass} disabled={busy} onClick={()=>setCityEditing(true)}>{lang==='ka'?'შეცვლა':lang==='ru'?'Изменить':'Edit'}</button></div>}
        {city&&cityEditing&&<form key={activeSection+':'+city+':'+version} className="space-y-3" onSubmit={saveCity}>
          {city==='*'?<p>{pricing.effective}: {commonTop!==undefined?gelAmount(commonTop)+' ₾':allCityTopValues.size>1?pricing.mixed:pricing.noTariff}</p>:
            <p>{t.occupied}: {config?.occupied??0} · {t.vacant}: {config?.freeSlots??15} · {t.revenue}: {gelAmount(config?.netMinor??'0')} GEL</p>}
          <fieldset className="space-y-3 min-w-0" disabled={busy}>
            {activeSection==='prices'&&<><label className="block">{t.price}<input name="amount" inputMode="decimal" required className={inputClass} defaultValue={config?gelAmount(config.amountMinor):city==='*'&&commonTop!==undefined?gelAmount(commonTop):''} aria-describedby="restaurant-tariff-help"/></label><p id="restaurant-tariff-help" className="text-slate-300">{t.tariffHelp}</p></>}
            {activeSection==='campaigns'&&<><label className="block">{t.campaignLimit}<input name="limit" type="number" min={1} step={1} className={inputClass} defaultValue={config?.campaign?.limit}/></label>
            <p className="text-slate-300">{t.campaignHelp}</p>
            <label className="block">{t.campaignStarts}<input name="startsAt" type="datetime-local" className={inputClass} defaultValue={tbilisiInputValue(config?.campaign?.startsAt)}/></label>
            <label className="block">{t.campaignEnds}<input name="endsAt" type="datetime-local" className={inputClass} defaultValue={tbilisiInputValue(config?.campaign?.endsAt)}/></label></>}
          </fieldset>
          <button type="submit" className={primaryClass} disabled={busy}>{t.save}</button>
          {activeSection==='campaigns'&&config?.campaign&&<div className="flex flex-wrap gap-2">
            <button type="submit" value="replace" className={buttonClass} disabled={busy}>{conflict.replace}</button>
            <button type="submit" value="stop" formNoValidate className={buttonClass} disabled={busy}>{conflict.stop}</button>
          </div>}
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
