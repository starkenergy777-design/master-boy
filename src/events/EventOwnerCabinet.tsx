import {AdministratorAssistant} from '../components/AdministratorAssistant.js';
import {rentalHasFutureNight} from '../../server/shared/holiday-rental.js';
import {EventOrganizerLogo} from './EventOrganizerLogo.js';
import {useEffect,useRef,useState,type FormEvent} from 'react';
import {api} from '../api.js';
import {RegistrationSmsControl,registrationSmsError,useRegistrationSms} from '../components/RegistrationSms.js';
import type {City,Language} from '../types.js';
import type {EventListing,EventListingKind} from './EventDirectory.js';
import {button,draftFromListing,EventOwnerFields,freshOwnerDraft,input,ownerCopy,prepareOwnerDraft,primary,surface,type OwnerDraft} from './EventOwnerFields.js';
import {RentalPricingFields,rentalDraft,prepareRental,rentalCopy,type RentalDraft} from './RentalFields.js';
import {clearSavedEventOrder,EventOwnerCommerce,savedEventOrder} from './EventOwnerCommerce.js';

type ListingStatus='DRAFT'|'APPROVED'|'BLOCKED';
type OwnerListing=EventListing & {revision:number;status:ListingStatus;ownerHidden?:boolean;photoCount?:number;publiclyVisible?:boolean};
type HostBusiness={businessName:string;phone:string};
type OwnerPage={listings:OwnerListing[];business:HostBusiness;total:number;kinds:EventListingKind[];blockedKinds:EventListingKind[];hasMore:boolean;nextCursor:string|null};
const statusCopy={DRAFT:'draft',APPROVED:'approved',BLOCKED:'blocked'} as const;
const commercialCopy={ka:'რეგისტრაცია და ფასიანი განთავსება',ru:'Регистрация и платное размещение',en:'Registration and paid placement'} as const;
const hideCopy={ka:'დახურვა',ru:'Закрыть',en:'Close'} as const;
const accountMobile=/^\+?9955\d{8}$|^5\d{8}$/;
const versionCopy={
  ka:'უახლესი ვერსიის ჩატვირთვა ამ ფორმის ცვლილებებს გააუქმებს.',
  ru:'Загрузка последней версии отбросит изменения в этой форме.',
  en:'Loading the latest version discards the changes in this form.',
} as const;
const rentalCabinetCopy={
 ka:{calendar:'კალენდარი და ფასი',contact:'საკონტაქტო მონაცემების შეცვლა',contactNote:'ცვლილება აისახება შენს ყველა საცხოვრებელზე; ანგარიშში შესვლის ნომერი უცვლელია.',hide:'განცხადების დამალვა',restore:'განცხადების გამოჩენა',hidden:'საჯაროდ დამალულია',approvedNotVisible:'დამტკიცებულია, საჯაროდ არ ჩანს',availabilityNote:'გადაამოწმე რეგისტრაციის მოქმედების ვადა, ქალაქის ხელმისაწვდომობა და კალენდარი.',visibilityNotice:'დამალვისას განცხადება ძებნაში არ გამოჩნდება. უკვე შეძენილი TOP 15-ის ვადა არ ჩერდება.',confirm:'ვეთანხმები',limit:'მაქსიმუმ 50 საცხოვრებელი ანგარიშზე.',cityLocked:'ქალაქის შეცვლა შეუძლებელია, სანამ მოქმედებს ფასიანი განთავსება ან შეკვეთა განხილვაშია.',duplicate:'მოთხოვნა უკვე გამოყენებულია. გადაამოწმე ბარათები.',items:'საცხოვრებლები'},
 ru:{calendar:'Календарь и цена',contact:'Изменить контакты',contactNote:'Изменение применяется ко всем вашим объявлениям; телефон входа не меняется.',hide:'Скрыть объявление',restore:'Показать объявление',hidden:'Скрыто из поиска',approvedNotVisible:'Одобрено, не видно в каталоге',availabilityNote:'Проверьте срок регистрации, доступность города и календарь.',visibilityNotice:'Скрытое объявление не появится в поиске. Срок уже купленного TOP 15 не приостанавливается.',confirm:'Подтверждаю',limit:'До 50 объектов на аккаунт.',cityLocked:'Город нельзя изменить при действующем размещении или незавершённом платеже.',duplicate:'Запрос уже использован. Проверьте объявления.',items:'Объекты'},
 en:{calendar:'Calendar and price',contact:'Edit contact details',contactNote:'Changes apply to all your properties; your sign-in phone remains unchanged.',hide:'Hide listing',restore:'Show listing',hidden:'Hidden from public search',approvedNotVisible:'Approved, not publicly visible',availabilityNote:'Check registration validity, city availability, and the calendar.',visibilityNotice:'Hidden listings do not appear in search. Existing TOP 15 time continues to run.',confirm:'I confirm',limit:'Up to 50 properties per account.',cityLocked:'Location cannot change during active placement or an unresolved order.',duplicate:'This request was already used. Check your listings.',items:'Properties'}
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
  const t=ownerCopy[lang],rc=rentalCabinetCopy[lang];
  const [list,setList]=useState<OwnerListing[]>([]);
  const [page,setPage]=useState<OwnerPage|null>(null),[trail,setTrail]=useState<(string|null)[]>([null]);
  const after=trail.at(-1);
  const [outsideCommerce,setOutsideCommerce]=useState<OwnerListing|null>(null);
  const [consent,setConsent]=useState(false),createKey=useRef<string|undefined>(undefined);
  const [quick,setQuick]=useState<{item:OwnerListing;value:RentalDraft}|null>(null),[contact,setContact]=useState(false),[visibility,setVisibility]=useState<OwnerListing|null>(null);
  const [cities,setCities]=useState<City[]>([]);
  const [draft,setDraft]=useState<OwnerDraft|null>(null),[loading,setLoading]=useState(true),[failed,setFailed]=useState(false);
  const [revision,setRevision]=useState(0),[busy,setBusy]=useState(false);
  const [message,setMessage]=useState<{text:string;error:boolean}|null>(null);
  const [commerce,setCommerce]=useState<string|null>(()=>savedEventOrder()?.listingId??null);
  const [checkPhone,setCheckPhone]=useState(accountPhone);
  const [conflict,setConflict]=useState(false);
  const pending=useRef(false),heading=useRef<HTMLHeadingElement>(null);
  const firstKind=!!draft&&!draft.id&&!(page?.kinds??[]).includes(draft.kind);
  const purpose=draft?.kind==='organizer'?'event-organizer':'event-hall';
  const sms=useRegistrationSms(checkPhone,purpose);
  useEffect(()=>{
    const request=new AbortController();
    setLoading(true);setFailed(false);
    void Promise.all([
      api.request<OwnerPage>('/events/me'+(after?'?after='+encodeURIComponent(after):''),{signal:request.signal,cache:'no-store'}),
      api.request<City[]>('/cities',{signal:request.signal}),
    ]).then(([result,catalog])=>{
      if(request.signal.aborted)return;
      if(!Array.isArray(result?.listings)||result.listings.some(item=>!wellFormed(item))||!Array.isArray(catalog)||!result.business||!Array.isArray(result.kinds)||!Array.isArray(result.blockedKinds)||!Number.isSafeInteger(result.total)||typeof result.hasMore!=='boolean'||result.hasMore&&typeof result.nextCursor!=='string')
        throw new Error('Invalid owner data');
      setList(result.listings);setPage(result);
      setCities(catalog.filter(city=>city?.isActive===true&&typeof city.name==='string'&&typeof city.id==='string'));

    }).catch(()=>{if(!request.signal.aborted)setFailed(true);})
      .finally(()=>{if(!request.signal.aborted)setLoading(false);});
    return ()=>request.abort();
  },[lang,revision,after]);
  useEffect(()=>{
    if(!commerce||loading||list.some(item=>item.id===commerce)){setOutsideCommerce(null);return;}
    const request=new AbortController();
    void api.request<{listing:OwnerListing}>('/events/me/listings/'+encodeURIComponent(commerce),{signal:request.signal,cache:'no-store'}).then(r=>{if(!request.signal.aborted){if(!wellFormed(r.listing)||r.listing.status==='BLOCKED')throw Error('Invalid listing');setOutsideCommerce({...r.listing,photos:[]});}}).catch(()=>{if(!request.signal.aborted){setCommerce(null);setMessage({text:t.failed,error:true});}});
    return()=>request.abort();
  },[commerce,list,loading,lang]);

  const business=page?.business;
  const blockedOrganizer=page?.blockedKinds.includes('organizer');
  const blockedHall=page?.blockedKinds.includes('hall');
  function begin(next:OwnerDraft|null){
    setMessage(null);setConflict(false);setDraft(next);setCommerce(null);setQuick(null);setContact(false);setVisibility(null);setConsent(false);createKey.current=next&&!next.id?crypto.randomUUID():undefined;sms.submitted();
    requestAnimationFrame(()=>heading.current?.focus({preventScroll:true}));
  }
  function fail(error:unknown){
    const {status,code}=error as {status?:number;code?:string};
    const smsMessage=registrationSmsError(lang,error);
    if(smsMessage){sms.handleError(error);setMessage({text:smsMessage,error:true});}
    else if(code==='EVENT_REVISION_CONFLICT'){setMessage({text:t.conflict,error:true});if(draft)setConflict(true);else{setQuick(null);setContact(false);setVisibility(null);}setRevision(value=>value+1);}
    else if(code==='EVENT_LISTING_LIMIT')setMessage({text:rc.limit,error:true});
    else if(code==='RENTAL_CITY_CHANGE_BLOCKED')setMessage({text:rc.cityLocked,error:true});
    else if(code==='RENTAL_EDIT_PAYMENT_PENDING')setMessage({text:lang==='ka'?'ბარათის შინაარსის შეცვლამდე დაასრულე მიმდინარე TOP 15-ის ან ფერის შესყიდვის შემოწმება. კალენდრის განახლება შეგიძლია.':lang==='ru'?'Сначала завершите проверку текущего платежа за размещение. Календарь можно обновлять.':'Resolve the pending placement payment before changing listing content. The calendar can still be updated.',error:true});
    else if(code==='EVENT_CREATE_INTENT_CONFLICT')setMessage({text:rc.duplicate,error:true});
    else if(code==='EVENT_CITY_UNAVAILABLE'||code==='EVENT_INVALID_CITY')setMessage({text:t.unavailable,error:true});
    else setMessage({text:status===401||status===403?t.forbidden:t.failed,error:true});
  }
  async function save(event:FormEvent){
    event.preventDefault();
    if(!draft||!business||pending.current||conflict||!consent)return;
    setMessage(null);
    const prepared=prepareOwnerDraft(draft,cities);
    if('error' in prepared){setMessage({text:t[prepared.error??'invalid'],error:true});return;}
    if(firstKind&&(sms.loading||sms.error||(sms.enabled&&!sms.proof))){setMessage({text:t.smsRequired,error:true});return;}
    pending.current=true;setBusy(true);
    try {
      const route='/events/me/listings'+(draft.id?'/'+encodeURIComponent(draft.id):'');
      const result=await api.request<{listing:OwnerListing}>(route,{method:draft.id?'PATCH':'POST',body:JSON.stringify({
        ...prepared.value,businessName:business.businessName,phone:business.phone,publicationConsent:consent,...(!draft.id?{idempotencyKey:createKey.current}:{}),
        ...(firstKind&&sms.enabled&&sms.proof?{registrationSmsProof:sms.proof}:{}),
      })});
      if(!wellFormed(result?.listing)||result.listing.status==='BLOCKED')throw new Error('Invalid save response');
      setList(previous=>previous.some(item=>item.id===result.listing.id)?
        previous.map(item=>item.id===result.listing.id?{...result.listing,photos:[]}:item):previous);
      const created=!draft.id;setDraft(null);sms.submitted();if(created)setTrail([null]);setRevision(v=>v+1);setMessage({text:t.saved+(result.listing.status==='DRAFT'?' '+t.pendingNote:''),error:false});
      requestAnimationFrame(()=>heading.current?.focus({preventScroll:true}));
    }catch(error){fail(error);}
    finally{pending.current=false;setBusy(false);}
  }
  const activeCommerce=list.find(item=>item.id===commerce&&item.status!=='BLOCKED')??(outsideCommerce?.id===commerce?outsideCommerce:undefined);
  async function showLatest(){
    if(!draft?.id||pending.current)return;
    pending.current=true;setBusy(true);
    try{
      const response=await api.request<{listing:OwnerListing}>('/events/me/listings/'+encodeURIComponent(draft.id),{cache:'no-store'});
      const current=response?.listing;
      if(!current||!wellFormed(current)||current.status==='BLOCKED'){setMessage({text:t.blocked,error:true});return;}
      begin(draftFromListing(current));
    }catch(error){fail(error);}
    finally{pending.current=false;setBusy(false);}
  }
  async function openEditor(item:OwnerListing){
    if(pending.current)return;pending.current=true;setBusy(true);
    try{const r=await api.request<{listing:OwnerListing}>('/events/me/listings/'+encodeURIComponent(item.id),{cache:'no-store'});
      if(!wellFormed(r.listing)||r.listing.status==='BLOCKED')throw Error('Invalid rental');
      begin(draftFromListing(r.listing));
    }catch(e){fail(e);}finally{pending.current=false;setBusy(false);}
  }
  async function saveCalendar(event:FormEvent){
    event.preventDefault();if(!quick||pending.current)return;
    const rental=prepareRental(quick.value);
    if(!rental){setMessage({text:rentalCopy[lang].invalid,error:true});return;}
    pending.current=true;setBusy(true);
    try{await api.request('/events/me/listings/'+encodeURIComponent(quick.item.id)+'/availability',{method:'PATCH',body:JSON.stringify({revision:quick.item.revision,openFrom:rental.openFrom,openUntil:rental.openUntil,blockedDates:rental.blockedDates,nightlyMinor:rental.nightlyMinor,oneTimeFeeMinor:rental.oneTimeFeeMinor??0,depositMinor:rental.depositMinor??0})});
      setQuick(null);setRevision(v=>v+1);setMessage({text:t.saved,error:false});
    }catch(e){fail(e);}finally{pending.current=false;setBusy(false);}
  }
  async function saveContact(event:FormEvent<HTMLFormElement>){
    event.preventDefault();if(!business||pending.current)return;
    const form=new FormData(event.currentTarget);pending.current=true;setBusy(true);
    try{await api.request('/events/me/business',{method:'PATCH',body:JSON.stringify({businessName:form.get('businessName'),phone:form.get('phone'),expectedName:business.businessName,expectedPhone:business.phone,publicationConsent:form.has('consent')})});
      setContact(false);setRevision(v=>v+1);setMessage({text:t.saved,error:false});
    }catch(e){fail(e);}finally{pending.current=false;setBusy(false);}
  }
  async function saveVisibility(event:FormEvent<HTMLFormElement>){
    event.preventDefault();if(!visibility||pending.current)return;
    const form=new FormData(event.currentTarget);pending.current=true;setBusy(true);
    try{await api.request('/events/me/listings/'+encodeURIComponent(visibility.id)+'/visibility',{method:'PATCH',body:JSON.stringify({revision:visibility.revision,hidden:!visibility.ownerHidden,confirmed:form.has('confirmed')})});
      setVisibility(null);setRevision(v=>v+1);setMessage({text:t.saved,error:false});
    }catch(e){fail(e);}finally{pending.current=false;setBusy(false);}
  }
  return <section className="grid min-w-0 gap-3 p-3 text-slate-100 [overflow-wrap:anywhere]" data-testid="event-owner-cabinet">
    <div className="flex flex-wrap gap-2">
      <button type="button" className={button} disabled={busy} onClick={()=>{
        if(draft||quick||contact||visibility)begin(null);else if(activeCommerce)setCommerce(null);else onBack();
      }}>{t.back}</button>
      <button type="button" className={button} disabled={busy} onClick={()=>{clearSavedEventOrder();onLogout();}}>{t.logout}</button>
    </div>
    <h1 ref={heading} tabIndex={-1} className="text-2xl font-bold">{t.cabinet}</h1>
    {business&&<p>{business.businessName}</p>}
    {!loading&&!failed&&!draft&&!quick&&!contact&&!visibility&&business&&<AdministratorAssistant lang={lang} rentalOwner/>}
    {message&&<p role={message.error?'alert':'status'} className="rounded-lg border border-slate-500 p-2">{message.text}</p>}
    {loading&&<p role="status">{t.loading}</p>}
    {failed&&<div className={surface} role="alert"><p>{t.failed}</p><button type="button" className={button} onClick={()=>setRevision(v=>v+1)}>{t.retry}</button></div>}
    {!loading&&!failed&&!draft&&!quick&&!contact&&!visibility&&<>
      <div className="flex flex-wrap gap-2">
        {business&&!blockedHall&&(page?.total??50)<50&&<button type="button" className={primary} onClick={()=>begin(freshOwnerDraft('hall'))}>{t.addHall}</button>}
        {business&&!blockedOrganizer&&(page?.total??50)<50&&<button type="button" className={button} onClick={()=>begin(freshOwnerDraft('organizer'))}>{t.addOrganizer}</button>}
      </div>
      {business&&<button type="button" className={button} onClick={()=>{begin(null);setContact(true);}}>{rc.contact}</button>}
      <p>{rc.items}: {page?.total??0}</p>
      {!list.length&&<p>{t.noListings}</p>}
      {activeCommerce&&!list.some(item=>item.id===activeCommerce.id)&&<article className={surface}><h2>{activeCommerce.title}</h2><EventOwnerCommerce key={activeCommerce.id} lang={lang} listingId={activeCommerce.id} cities={cities} status={activeCommerce.status}/></article>}
      {list.map(item=><article key={item.id} className={surface} data-event-status={item.status}>
        <h2 className="text-lg font-semibold">{item.title}</h2>
        <p>{t[item.kind]} · {item.status==='BLOCKED'?t.blocked:item.ownerHidden?rc.hidden:item.status==='APPROVED'&&item.publiclyVisible!==true?rc.approvedNotVisible:t[statusCopy[item.status]]}</p>
        {item.status==='DRAFT'&&<p className="text-sm">{t.pendingNote}</p>}
        {item.status==='APPROVED'&&!item.ownerHidden&&item.publiclyVisible!==true&&<p className="text-sm">{rc.availabilityNote}</p>}
        {item.status==='APPROVED'&&!item.ownerHidden&&!rentalHasFutureNight(item.rentalDetails)&&<p>{lang==='ka'?'თავისუფალი ღამე აღარ არის; განცხადება საჯაროდ არ ჩანს.':lang==='ru'?'Нет свободных ночей; объявление не показывается.':'No available nights; the listing is not displayed.'}</p>}
        {item.status!=='BLOCKED'&&<div className="flex flex-wrap gap-2">
          <button type="button" className={button} disabled={busy} onClick={()=>void openEditor(item)}>{t.edit}</button>
          <button type="button" className={button} disabled={busy} onClick={()=>{begin(null);setQuick({item,value:rentalDraft(item.rentalDetails)});}}>{rc.calendar}</button>
          {item.status==='APPROVED'&&<button type="button" className={button} disabled={busy} onClick={()=>{begin(null);setVisibility(item);}}>{item.ownerHidden?rc.restore:rc.hide}</button>}
          <button type="button" className={button} aria-expanded={commerce===item.id}
            onClick={()=>setCommerce(current=>current===item.id?null:item.id)}>
            {commerce===item.id?hideCopy[lang]:commercialCopy[lang]}
          </button>
        </div>}
        {item.logo&&<EventOrganizerLogo logo={item.logo} preview/>}
        {activeCommerce?.id===item.id&&<EventOwnerCommerce key={item.id} lang={lang} listingId={item.id} cities={cities} status={item.status}/>}
      </article>)}
      {(trail.length>1||page?.hasMore)&&<div className="flex gap-2">
        <button type="button" className={button} disabled={trail.length<=1} onClick={()=>{setCommerce(null);setTrail(v=>v.slice(0,-1));}}>{t.previous}</button>
        <button type="button" className={button} disabled={!page?.hasMore||!page.nextCursor} onClick={()=>{if(page?.nextCursor){setCommerce(null);setTrail(v=>[...v,page.nextCursor]);}}}>{t.next}</button>
      </div>}
    </>}
    {quick&&<form className={surface} onSubmit={saveCalendar}>
      <h2>{rc.calendar} · {quick.item.title}</h2><p>{rc.visibilityNotice}</p><fieldset disabled={busy}><RentalPricingFields lang={lang} value={quick.value} className={input} onChange={value=>setQuick(q=>q?{...q,value}:null)}/></fieldset>
      <button type="submit" className={primary} disabled={busy}>{t.save}</button><button type="button" className={button} onClick={()=>begin(null)}>{t.cancel}</button>
    </form>}
    {contact&&business&&<form className={surface} onSubmit={saveContact}>
      <h2>{rc.contact}</h2><p>{rc.contactNote}</p>
      <label>{t.business}<input name="businessName" defaultValue={business.businessName} required maxLength={120} className={input}/></label>
      <label>{t.contactPhone}<input name="phone" defaultValue={business.phone} required type="tel" maxLength={32} className={input}/></label>
      <label className="flex items-center gap-2"><input type="checkbox" name="consent" required/>{t.publicConsent}</label>
      <button type="submit" className={primary} disabled={busy}>{t.save}</button><button type="button" className={button} onClick={()=>begin(null)}>{t.cancel}</button>
    </form>}
    {visibility&&<form className={surface} onSubmit={saveVisibility}><h2>{visibility.ownerHidden?rc.restore:rc.hide}</h2><p>{rc.visibilityNotice}</p>
      <label className="flex items-center gap-2"><input type="checkbox" name="confirmed" required/>{rc.confirm}</label>
      <button type="submit" className={primary} disabled={busy}>{t.save}</button><button type="button" className={button} onClick={()=>begin(null)}>{t.cancel}</button>
    </form>}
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
        <label className="flex items-center gap-2"><input type="checkbox" name="publicationConsent" required checked={consent} onChange={e=>setConsent(e.target.checked)}/>{t.publicConsent}</label>
        <p>{t.pendingNote}</p>{draft.id&&<p>{lang==='ka'?'ფოტოების ან აღწერის ცვლილებას შეიძლება ხელახალი დამტკიცება დასჭირდეს. მოქმედი განთავსების ვადა არ შეჩერდება. კალენდრისა და ფასისთვის გამოიყენე ცალკე ღილაკი.':lang==='ru'?'Изменение фото или описания может потребовать повторного одобрения. Срок размещения не приостанавливается. Для календаря и цены используйте отдельную кнопку.':'Photo or description changes may require re-approval. Placement time continues. Use the separate calendar and price control.'}</p>}
        {conflict&&<div className="grid gap-2"><p>{versionCopy[lang]}</p>
          <button type="button" className={button} onClick={()=>void showLatest()} disabled={loading}>{t.refresh}</button>
        </div>}
        <button type="submit" className={primary} disabled={!consent||conflict||loading||draft.logoPending||draft.galleryPending||(firstKind&&(sms.loading||sms.error||(sms.enabled&&!sms.proof)))}>
          {busy?t.saving:t.save}
        </button>
        <button type="button" className={button} onClick={()=>begin(null)}>{t.cancel}</button>
      </fieldset>
    </form>}
  </section>;
}
