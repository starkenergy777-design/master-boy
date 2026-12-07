import React, {useEffect,useRef,useState} from 'react';
import {api} from '../api.js';
import type {Language} from '../types.js';
import type {Venue} from './portalApi.js';
import {portalCopy} from './portalCopy.js';
import {apiError,buttonClass,cityLabel,inputClass,localizedStatus,panelClass,parseTetri,primaryClass,type CatalogCity} from './portalUtils.js';
import {gelAmount,tbilisiInputValue,tbilisiDate} from './portalMoney.js';

type Campaign={id:string;limit:number;startsAt:string;endsAt:string};
type CityStats={cityId:string;amountMinor:number;occupied:number;freeSlots:number;campaign:Campaign|null;netMinor:string};
type VenuesPage={restaurants:Venue[];hasMore:boolean;total:number};

export function RestaurantAdminPanel({cities,lang}:{cities:CatalogCity[];lang:Language}){
  const t=portalCopy[lang];
  const [rows,setRows]=useState<Venue[]>([]),[stats,setStats]=useState<CityStats[]>([]);
  const [total,setTotal]=useState(0),[more,setMore]=useState(false),[loading,setLoading]=useState(true);
  const [listFailed,setListFailed]=useState(false),[statsFailed,setStatsFailed]=useState(false),[retry,setRetry]=useState(0);
  const [city,setCity]=useState(''),[version,setVersion]=useState(0);
  const [busy,setBusy]=useState(false),[error,setError]=useState(''),[success,setSuccess]=useState('');
  const pending=useRef(false);
  useEffect(()=>{
    const controller=new AbortController();
    setLoading(true);setListFailed(false);setStatsFailed(false);
    const list=api.request<VenuesPage>('/admin/restaurants?offset=0',{signal:controller.signal}).then(result=>{
      if(!controller.signal.aborted){setRows(result.restaurants);setTotal(result.total);setMore(result.hasMore);}
    }).catch(()=>{if(!controller.signal.aborted)setListFailed(true);});
    const top=api.request<CityStats[]>('/admin/restaurants/top15',{signal:controller.signal}).then(result=>{
      if(!controller.signal.aborted){setStats(result);setVersion(x=>x+1);}
    }).catch(()=>{if(!controller.signal.aborted)setStatsFailed(true);});
    void Promise.all([list,top]).finally(()=>{if(!controller.signal.aborted)setLoading(false);});
    return ()=>controller.abort();
  },[retry]);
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
    const form=new FormData(event.currentTarget),amountMinor=parseTetri(String(form.get('amount')??''));
    if(amountMinor===null){setError(t.invalidPrice);return;}
    const limitText=String(form.get('limit')??'').trim(),rawStart=String(form.get('startsAt')??''),rawEnd=String(form.get('endsAt')??'');
    let campaign:Campaign|null=null;
    if(limitText||rawStart||rawEnd){
      const startsAt=tbilisiDate(rawStart),endsAt=tbilisiDate(rawEnd),limit=Number(limitText);
      if(!/^\d+$/.test(limitText)||!Number.isSafeInteger(limit)||limit<1||!startsAt||!endsAt||startsAt>=endsAt){setError(t.invalidCampaign);return;}
      campaign={id:config?.campaign?.id??crypto.randomUUID(),limit,startsAt,endsAt};
    }
    void action(async()=>{
      await api.request('/admin/restaurants/top15/'+encodeURIComponent(city),{method:'PUT',body:JSON.stringify({amountMinor,campaign})});
      setStats(await api.request<CityStats[]>('/admin/restaurants/top15'));setVersion(x=>x+1);
    });
  }
  return <section className="w-full min-w-0 space-y-4 p-3 text-base text-slate-100" aria-labelledby="restaurant-admin-heading">
    <h2 id="restaurant-admin-heading" className="text-xl font-bold">{t.admin}</h2>
    {error&&<p role="alert" className="text-rose-300">{error}</p>}
    {success&&<p role="status" className="text-emerald-300">{success}</p>}
    {loading?<p role="status">{t.loading}</p>:<>
      {(listFailed||statsFailed)&&<div className={panelClass}><p role="alert">{t.genericError}</p><button type="button" className={buttonClass} onClick={()=>setRetry(n=>n+1)}>{t.reload}</button></div>}
      {!listFailed&&<section className={panelClass}>
        <h3 className="text-lg font-bold">{t.venueCount}: {total}</h3>
        {!rows.length&&<p>{t.noVenues}</p>}
        {rows.map(venue=><article key={venue.id} className="min-w-0 space-y-2 rounded-lg border border-slate-700 p-3 break-words">
          <h4 className="text-lg font-semibold">{venue.name}</h4>
          <p>{venue.address} · {localizedStatus(venue.status,t)}</p>
          <div className="flex flex-wrap gap-2">
            {venue.status!=='ACTIVE'&&<button type="button" className={primaryClass} disabled={busy} onClick={()=>moderate(venue,'ACTIVE')}>{t.activate}</button>}
            {venue.status!=='BLOCKED'&&<button type="button" className={buttonClass} disabled={busy} onClick={()=>moderate(venue,'BLOCKED')}>{t.block}</button>}
          </div>
        </article>)}
        {more&&<button type="button" className={buttonClass} disabled={busy} onClick={()=>void action(async()=>{
          const next=await api.request<VenuesPage>('/admin/restaurants?offset='+rows.length);
          setRows(previous=>[...previous,...next.restaurants.filter(item=>!previous.some(p=>p.id===item.id))]);setTotal(next.total);setMore(next.hasMore);
        },false)}>{t.more}</button>}
      </section>}
      {!statsFailed&&<section className={panelClass}>
        <h3 className="text-lg font-bold">{t.top15}</h3>
        <dl className="grid grid-cols-1 gap-2 min-[400px]:grid-cols-2">
          <div><dt>{t.occupied}</dt><dd className="font-semibold">{occupied}</dd></div>
          <div><dt>{t.vacant}</dt><dd className="font-semibold">{free}</dd></div>
          <div><dt>{t.revenue}</dt><dd className="font-semibold">{gelAmount(net)} GEL</dd></div>
        </dl>
        <label className="block">{t.cityPrices}<select className={inputClass} value={city} onChange={event=>setCity(event.target.value)} disabled={busy}>
          <option value="">{t.selectCity}</option>
          {cities.filter(c=>c.isActive).map(c=><option key={c.id} value={c.id}>{cityLabel(c,lang)}</option>)}
        </select></label>
        {city&&<form key={city+':'+version} className="space-y-3" onSubmit={saveCity}>
          <p>{t.occupied}: {config?.occupied??0} · {t.vacant}: {config?.freeSlots??15} · {t.revenue}: {gelAmount(config?.netMinor??'0')} GEL</p>
          <fieldset className="space-y-3 min-w-0" disabled={busy}>
            <label className="block">{t.price}<input name="amount" inputMode="decimal" required className={inputClass} defaultValue={config?gelAmount(config.amountMinor):''}/></label>
            <label className="block">{t.campaignLimit}<input name="limit" type="number" min={1} step={1} className={inputClass} defaultValue={config?.campaign?.limit}/></label>
            <p className="text-slate-300">{t.campaignHelp}</p>
            <label className="block">{t.campaignStarts}<input name="startsAt" type="datetime-local" className={inputClass} defaultValue={tbilisiInputValue(config?.campaign?.startsAt)}/></label>
            <label className="block">{t.campaignEnds}<input name="endsAt" type="datetime-local" className={inputClass} defaultValue={tbilisiInputValue(config?.campaign?.endsAt)}/></label>
          </fieldset>
          <button type="submit" className={primaryClass} disabled={busy}>{t.save}</button>
        </form>}
      </section>}
    </>}
  </section>;
  function moderate(venue:Venue,status:'ACTIVE'|'BLOCKED'){
    if(!window.confirm(t.moderationConfirm))return;
    void action(async()=>{
      const next=await api.request<Venue>('/admin/restaurants/'+encodeURIComponent(venue.id)+'/status',{method:'PATCH',body:JSON.stringify({status})});
      setRows(list=>list.map(existing=>existing.id===venue.id?next:existing));
      if(!statsFailed)setStats(await api.request<CityStats[]>('/admin/restaurants/top15'));
    });
  }
}
