import {EventOrganizerLogo} from './EventOrganizerLogo.js';
import {useEffect,useRef,useState,type FormEvent} from 'react';
import {api} from '../api.js';
import {RegistrationSmsControl,registrationSmsError,useRegistrationSms} from '../components/RegistrationSms.js';
import type {City,Language} from '../types.js';
import type {EventListing,EventListingKind} from './EventDirectory.js';
import {button,draftFromListing,EventOwnerFields,freshOwnerDraft,input,ownerCopy,prepareOwnerDraft,primary,surface,type OwnerDraft} from './EventOwnerFields.js';
import {clearSavedEventOrder,EventOwnerCommerce,savedEventOrder} from './EventOwnerCommerce.js';

type ListingStatus='DRAFT'|'APPROVED'|'BLOCKED';
type OwnerListing=EventListing & {revision:number;status:ListingStatus};
const statusCopy={DRAFT:'waiting',APPROVED:'approved',BLOCKED:'blocked'} as const;
const commercialCopy={ka:'რეგისტრაცია და ფასიანი განთავსება',ru:'Регистрация и платное размещение',en:'Registration and paid placement'} as const;
const hideCopy={ka:'დახურვა',ru:'Закрыть',en:'Close'} as const;
const accountMobile=/^\+?9955\d{8}$|^5\d{8}$/;
const versionCopy={
  ka:'უახლესი ვერსიის ჩატვირთვა ამ ფორმის ცვლილებებს გააუქმებს.',
  ru:'Загрузка последней версии отбросит изменения в этой форме.',
  en:'Loading the latest version discards the changes in this form.',
} as const;
function wellFormed(row:OwnerListing):boolean {
  return !!row&&typeof row.id==='string'&&typeof row.title==='string'&&typeof row.phone==='string'&&
    typeof row.businessName==='string'&&typeof row.description==='string'&&Number.isInteger(row.revision)&&
    (row.kind==='hall'||row.kind==='organizer')&&Object.hasOwn(statusCopy,row.status)&&
    Array.isArray(row.cityIds)&&Array.isArray(row.photos)&&Array.isArray(row.services)&&Array.isArray(row.eventTypes);
}

export function EventOwnerCabinet({lang,onBack,onLogout,accountPhone=''}:{
  lang:Language;onBack:()=>void;onLogout:()=>void;accountPhone?:string;
}) {
  const t=ownerCopy[lang];
  const [list,setList]=useState<OwnerListing[]>([]);
  const [cities,setCities]=useState<City[]>([]);
  const [draft,setDraft]=useState<OwnerDraft|null>(null),[loading,setLoading]=useState(true),[failed,setFailed]=useState(false);
  const [revision,setRevision]=useState(0),[busy,setBusy]=useState(false);
  const [message,setMessage]=useState<{text:string;error:boolean}|null>(null);
  const [commerce,setCommerce]=useState<string|null>(()=>savedEventOrder()?.listingId??null);
  const [checkPhone,setCheckPhone]=useState(accountPhone);
  const [conflict,setConflict]=useState(false);
  const pending=useRef(false),heading=useRef<HTMLHeadingElement>(null);
  const firstKind=!!draft&&!draft.id&&!list.some(item=>item.kind===draft.kind);
  const purpose=draft?.kind==='organizer'?'event-organizer':'event-hall';
  const sms=useRegistrationSms(checkPhone,purpose);
  useEffect(()=>{
    const request=new AbortController();
    setLoading(true);setFailed(false);
    void Promise.all([
      api.request<{listings:OwnerListing[]}>('/events/me',{signal:request.signal,cache:'no-store'}),
      api.request<City[]>('/cities',{signal:request.signal}),
    ]).then(([result,catalog])=>{
      if(request.signal.aborted)return;
      if(!Array.isArray(result?.listings)||result.listings.some(item=>!wellFormed(item))||!Array.isArray(catalog))
        throw new Error('Invalid owner data');
      setList(result.listings);
      setCities(catalog.filter(city=>city?.isActive===true&&typeof city.name==='string'&&typeof city.id==='string'));
      setCommerce(current=>current&&result.listings.some(item=>item.id===current&&item.status!=='BLOCKED')?current:null);
    }).catch(()=>{if(!request.signal.aborted)setFailed(true);})
      .finally(()=>{if(!request.signal.aborted)setLoading(false);});
    return ()=>request.abort();
  },[lang,revision]);

  const business=list[0];
  const hasOrganizer=list.some(row=>row.kind==='organizer');
  const blockedHall=list.some(row=>row.kind==='hall'&&row.status==='BLOCKED');
  function begin(next:OwnerDraft|null){
    setMessage(null);setConflict(false);setDraft(next);setCommerce(null);sms.submitted();
    requestAnimationFrame(()=>heading.current?.focus({preventScroll:true}));
  }
  function fail(error:unknown){
    const {status,code}=error as {status?:number;code?:string};
    const smsMessage=registrationSmsError(lang,error);
    if(smsMessage){sms.handleError(error);setMessage({text:smsMessage,error:true});}
    else if(code==='EVENT_REVISION_CONFLICT'){setMessage({text:t.conflict,error:true});setConflict(true);setRevision(value=>value+1);}
    else if(code==='EVENT_LISTING_LIMIT')setMessage({text:draft?.kind==='organizer'?t.duplicate:t.failed,error:true});
    else if(code==='EVENT_CITY_UNAVAILABLE'||code==='EVENT_INVALID_CITY')setMessage({text:t.unavailable,error:true});
    else setMessage({text:status===401||status===403?t.forbidden:t.failed,error:true});
  }
  async function save(event:FormEvent){
    event.preventDefault();
    if(!draft||!business||pending.current||conflict)return;
    setMessage(null);
    const prepared=prepareOwnerDraft(draft,cities);
    if('error' in prepared){setMessage({text:t[prepared.error??'invalid'],error:true});return;}
    if(firstKind&&(sms.loading||sms.error||(sms.enabled&&!sms.proof))){setMessage({text:t.smsRequired,error:true});return;}
    pending.current=true;setBusy(true);
    try {
      const route='/events/me/listings'+(draft.id?'/'+encodeURIComponent(draft.id):'');
      const result=await api.request<{listing:OwnerListing}>(route,{method:draft.id?'PATCH':'POST',body:JSON.stringify({
        ...prepared.value,businessName:business.businessName,phone:business.phone,
        ...(firstKind&&sms.enabled&&sms.proof?{registrationSmsProof:sms.proof}:{}),
      })});
      if(!wellFormed(result?.listing)||result.listing.status!=='DRAFT')throw new Error('Invalid save response');
      setList(previous=>previous.some(item=>item.id===result.listing.id)?
        previous.map(item=>item.id===result.listing.id?result.listing:item):[...previous,result.listing]);
      setDraft(null);sms.submitted();setMessage({text:t.saved+' '+t.pendingNote,error:false});
      requestAnimationFrame(()=>heading.current?.focus({preventScroll:true}));
    }catch(error){fail(error);}
    finally{pending.current=false;setBusy(false);}
  }
  const activeCommerce=list.find(item=>item.id===commerce&&item.status!=='BLOCKED');
  async function showLatest(){
    if(!draft?.id||pending.current)return;
    pending.current=true;setBusy(true);
    try{
      const response=await api.request<{listings:OwnerListing[]}>('/events/me',{cache:'no-store'});
      const current=response?.listings?.find(item=>item.id===draft.id);
      if(!current||!wellFormed(current)||current.status==='BLOCKED'){setMessage({text:t.blocked,error:true});return;}
      begin(draftFromListing(current));
    }catch(error){fail(error);}
    finally{pending.current=false;setBusy(false);}
  }
  return <section className="grid min-w-0 gap-3 p-3 text-slate-100 [overflow-wrap:anywhere]" data-testid="event-owner-cabinet">
    <div className="flex flex-wrap gap-2">
      <button type="button" className={button} disabled={busy} onClick={()=>{
        if(draft)begin(null);else if(activeCommerce)setCommerce(null);else onBack();
      }}>{t.back}</button>
      <button type="button" className={button} disabled={busy} onClick={()=>{clearSavedEventOrder();onLogout();}}>{t.logout}</button>
    </div>
    <h1 ref={heading} tabIndex={-1} className="text-2xl font-bold">{t.cabinet}</h1>
    {business&&<p>{business.businessName}</p>}
    {message&&<p role={message.error?'alert':'status'} className="rounded-lg border border-slate-500 p-2">{message.text}</p>}
    {loading&&<p role="status">{t.loading}</p>}
    {failed&&<div className={surface} role="alert"><p>{t.failed}</p><button type="button" className={button} onClick={()=>setRevision(v=>v+1)}>{t.retry}</button></div>}
    {!loading&&!failed&&!draft&&<>
      <div className="flex flex-wrap gap-2">
        {business&&!blockedHall&&list.length<50&&<button type="button" className={primary} onClick={()=>begin(freshOwnerDraft('hall'))}>{t.addHall}</button>}
        {business&&!hasOrganizer&&list.length<50&&<button type="button" className={button} onClick={()=>begin(freshOwnerDraft('organizer'))}>{t.addOrganizer}</button>}
      </div>
      {!list.length&&<p>{t.noListings}</p>}
      {list.map(item=><article key={item.id} className={surface} data-event-status={item.status}>
        <h2 className="text-lg font-semibold">{item.title}</h2>
        <p>{t[item.kind]} · {t[statusCopy[item.status]]}</p>
        {item.status!=='BLOCKED'&&<div className="flex flex-wrap gap-2">
          <button type="button" className={button} onClick={()=>begin(draftFromListing(item))}>{t.edit}</button>
          <button type="button" className={button} aria-expanded={commerce===item.id}
            onClick={()=>setCommerce(current=>current===item.id?null:item.id)}>
            {commerce===item.id?hideCopy[lang]:commercialCopy[lang]}
          </button>
        </div>}
        {item.kind==='organizer'&&<EventOrganizerLogo logo={item.logo} preview/>}
        {activeCommerce?.id===item.id&&<EventOwnerCommerce key={item.id} lang={lang} listingId={item.id} cities={cities} status={item.status}/>}
      </article>)}
    </>}
    {draft&&<form onSubmit={save} className={surface}>
      <h2 className="font-bold">{t.details}</h2>
      <fieldset disabled={busy} className="grid min-w-0 gap-3">
        <EventOwnerFields key={draft.kind+':'+(draft.id??'new')+':'+(draft.revision??0)} lang={lang} draft={draft} onChange={setDraft} cities={cities} showLogo/>
        {firstKind&&sms.loading&&<p role="status">{t.loading}</p>}
        {firstKind&&sms.error&&<p role="alert">{t.failed} <button type="button" className={button}
          onClick={()=>void sms.refresh().catch(()=>{})}>{t.retry}</button></p>}
        {firstKind&&sms.enabled&&<>
          {!accountPhone&&<label>{t.accountPhone}<input value={checkPhone} type="tel" className={input}
            autoComplete="username" onChange={e=>setCheckPhone(e.target.value)} /></label>}
          <RegistrationSmsControl key={purpose+':'+checkPhone} phone={checkPhone} lang={lang} purpose={purpose}
            proof={sms.proof} onProof={sms.setProof} disabled={!accountMobile.test(checkPhone.replace(/[ ()-]/g,''))||busy}/>
        </>}
        <p>{t.pendingNote}</p>
        {conflict&&<div className="grid gap-2"><p>{versionCopy[lang]}</p>
          <button type="button" className={button} onClick={()=>void showLatest()} disabled={loading}>{t.refresh}</button>
        </div>}
        <button type="submit" className={primary} disabled={conflict||loading||draft.logoPending||draft.galleryPending||(firstKind&&(sms.loading||sms.error||(sms.enabled&&!sms.proof)))}>
          {busy?t.saving:t.save}
        </button>
        <button type="button" className={button} onClick={()=>begin(null)}>{t.cancel}</button>
      </fieldset>
    </form>}
  </section>;
}
