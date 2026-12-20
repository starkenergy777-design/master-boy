import {useEffect,useRef,useState,type FormEvent} from 'react';
import {api} from '../api.js';
import {usePhoneView} from '../mobileBack.js';
import {RegistrationSmsControl,registrationSmsError,useRegistrationSms} from '../components/RegistrationSms.js';
import type {City,Language,User} from '../types.js';
import type {EventListingKind} from './EventDirectory.js';
import {button,canonicalOwnerPhone,EventOwnerFields,freshOwnerDraft,input,ownerCopy,prepareOwnerDraft,primary,surface} from './EventOwnerFields.js';

const continueCopy={ka:'გაგრძელება',ru:'Продолжить',en:'Continue'} as const;
const afterCopy={
  ka:'ანგარიში შეიქმნება; ბარათი გადამოწმებამდე და რეგისტრაციის აქტივაციამდე კატალოგში არ გამოჩნდება.',
  ru:'Учётная запись будет создана. Карточка появится после проверки и активации регистрации.',
  en:'Your account will be created. The listing will appear only after review and registration activation.',
} as const;
type ServiceChoice=EventListingKind|'both';
const picks={hall:['hall'],organizer:['organizer'],both:['hall','organizer']} as const;
const purposeFor={hall:'event-hall',organizer:'event-organizer',both:'event-both'} as const;
type RegistrationReply={sessionEstablished:boolean;user:User;listings:unknown[]};
const invalid='invalid' as const;

export function EventOwnerRegistration({lang,onBack,onRegistered,onLogin}:{
  lang:Language;onBack:()=>void;onRegistered:(user:User)=>void;onLogin:()=>void;
}) {
  const t=ownerCopy[lang];
  const [choice,setChoice]=useState<ServiceChoice>('hall');
  const [businessName,setBusinessName]=useState(''),[phone,setPhone]=useState('');
  const [drafts,setDrafts]=useState(()=>({hall:freshOwnerDraft('hall'),organizer:freshOwnerDraft('organizer')}));
  const [cities,setCities]=useState<City[]>([]);
  const [citiesLoading,setCitiesLoading]=useState(true),[citiesError,setCitiesError]=useState(false),[again,setAgain]=useState(0);
  const [step,setStep,phoneBack]=usePhoneView<number>('event-owner-registration-step',0,{closeAtInitial:true});
  const [quote,setQuote]=useState<Partial<Record<EventListingKind,number>>>({});
  const [quoteError,setQuoteError]=useState(false),[quoteRev,setQuoteRev]=useState(0);
  const [accountPhone,setAccountPhone]=useState('');
  const [password,setPassword]=useState(''),[confirmation,setConfirmation]=useState('');
  const [consent,setConsent]=useState(false);
  const [message,setMessage]=useState('');
  const busyRef=useRef(false),[busy,setBusy]=useState(false);
  const heading=useRef<HTMLHeadingElement>(null);
  const services=picks[choice],finalStep=services.length+1;
  const purpose=purposeFor[choice],rawCanonical=canonicalOwnerPhone(accountPhone);
  const canonical=rawCanonical?.startsWith('+9955')?rawCanonical:null;
  const hallCity=drafts.hall.cityIds[0], organizerCity=drafts.organizer.cityIds[0];
  const cityFor=(kind:EventListingKind)=>kind==='hall'?hallCity:organizerCity;
  const [quotedCities,setQuotedCities]=useState('');
  const quoteScope=services.map(kind=>kind+':'+(cityFor(kind)??'')).join('|');
  const quoteReady=quoteScope===quotedCities&&services.every(kind=>Number.isSafeInteger(quote[kind]));
  const currency=new Intl.NumberFormat(lang==='ka'?'ka-GE':lang==='ru'?'ru-RU':'en-GE',{style:'currency',currency:'GEL'});
  useEffect(()=>{
    const request=new AbortController();
    setQuote({});setQuotedCities('');setQuoteError(false);
    if(step!==finalStep||services.some(kind=>!cityFor(kind)))return;
    void Promise.all(services.map(async kind=>{
      const data=await api.request<{settings:{kind:EventListingKind;registrationFeeTetri:number}}>(
        '/events/settings?kind='+encodeURIComponent(kind)+'&cityId='+encodeURIComponent(cityFor(kind)),{signal:request.signal,cache:'no-store'});
      if(data?.settings?.kind!==kind||!Number.isSafeInteger(data.settings.registrationFeeTetri)||data.settings.registrationFeeTetri<0)
        throw new Error('Invalid fee quote');
      return [kind,data.settings.registrationFeeTetri] as const;
    })).then(entries=>{if(!request.signal.aborted){setQuote(Object.fromEntries(entries));setQuotedCities(quoteScope);}})
      .catch(()=>{if(!request.signal.aborted)setQuoteError(true);});
    return ()=>request.abort();
  },[services,quoteRev,step,finalStep,hallCity,organizerCity,quoteScope]);
  const sms=useRegistrationSms(accountPhone,purpose);
  useEffect(()=>{
    const request=new AbortController();
    setCitiesLoading(true);setCitiesError(false);
    void api.request<City[]>('/cities',{signal:request.signal}).then(rows=>{
      if(!request.signal.aborted){
        if(!Array.isArray(rows))throw new Error('Invalid cities');
        setCities(rows.filter(city=>city?.isActive===true&&typeof city.name==='string'&&typeof city.id==='string'));
      }
    }).catch(()=>{if(!request.signal.aborted)setCitiesError(true);}).finally(()=>{if(!request.signal.aborted)setCitiesLoading(false);});
    return ()=>request.abort();
  },[lang,again]);
  useEffect(()=>{
    const viewport=heading.current?.closest<HTMLElement>('.mb-screen-viewport');
    if(viewport)viewport.scrollTop=0;
    heading.current?.focus({preventScroll:true});
  },[step]);
  function goBack(){
    if(busy)return;
    setMessage('');
    if(step===0||phoneBack)onBack();else setStep(step-1);
  }

  async function next(event:FormEvent<HTMLFormElement>){
    event.preventDefault();
    if(busyRef.current)return;
    setMessage('');
    if(step===0){
      if(!businessName.trim()){setMessage(t.invalid);return;}
      if(!canonicalOwnerPhone(phone)){setMessage(t.wrongPhone);return;}
      setStep(1);return;
    }
    if(step<finalStep){
      const listing=prepareOwnerDraft(drafts[services[step-1]],cities);
      if('error'in listing){setMessage(t[listing.error??invalid]);return;}
      setStep(value=>value+1);return;
    }
    // Read native field values at final submit so browser autofill cannot
    // silently substitute a different account number or password.
    const values=new FormData(event.currentTarget);
    const submittedPhone=String(values.get('accountPhone')??'');
    const submittedPassword=String(values.get('password')??'');
    const repeated=String(values.get('confirmation')??'');
    const canonicalAccount=canonicalOwnerPhone(submittedPhone);
    const contact=canonicalOwnerPhone(phone);
    if(!canonicalAccount?.startsWith('+9955')||!contact||submittedPassword.length<12||submittedPassword.length>128){setMessage(t.invalid);return;}
    if(submittedPassword!==repeated){setMessage(t.passwordMismatch);return;}
    if(!quoteReady||!consent||sms.loading||sms.error){setMessage(t.invalid);return;}
    if(sms.enabled&&(canonicalAccount!==canonical||!sms.proof)){
      setAccountPhone(submittedPhone);setMessage(t.smsRequired);return;
    }
    const listings=[];
    for(const kind of services){
      const draft=prepareOwnerDraft(drafts[kind],cities);
      if('error'in draft){setMessage(t[draft.error??invalid]);return;}
      listings.push({...draft.value,businessName:businessName.trim(),phone:contact});
    }
    busyRef.current=true;setBusy(true);
    try{
      const result=await api.request<RegistrationReply>('/auth/event-owner/register',{method:'POST',body:JSON.stringify({
        accountPhone:canonicalAccount,password:submittedPassword,listings,publicationConsent:consent,
        ...(sms.enabled&&sms.proof?{registrationSmsProof:sms.proof}:{}),
      })});
      if(result?.sessionEstablished!==true||!result.user||!Array.isArray(result.user.roles)||!result.user.roles.some(role=>role==='EVENT_OWNER'))
        throw new Error('Invalid registration response');
      setPassword('');setConfirmation('');
      api.setBrowserSession(true);
      onRegistered(result.user);
    }catch(error){
      const {status,code}=error as {status?:number;code?:string};
      const smsMessage=registrationSmsError(lang,error);
      if(smsMessage){setMessage(smsMessage);sms.handleError(error);sms.setProof('');}
      else if(status===409)setMessage(t.accountExists);
      else if(code==='EVENT_CITY_UNAVAILABLE')setMessage(t.unavailable);
      else setMessage(t.failed);
    }finally{busyRef.current=false;setBusy(false);}
  }
  return <section className="grid min-w-0 gap-3 p-3 text-slate-100 [overflow-wrap:anywhere]" data-testid="event-owner-registration">
    <div className="flex flex-wrap gap-2">
      <button className={button} type="button" onClick={goBack} disabled={busy}>{t.back}</button>
      <button className={button} type="button" onClick={onLogin} disabled={busy}>{t.login}</button>
    </div>
    <h1 className="text-2xl font-bold" ref={heading} tabIndex={-1}>{t.registration}</h1>
    <p>{t.introduction}</p>
    <p aria-live="polite">{step+1} / {finalStep+1}</p>
    {message&&<p role="alert" className="rounded-lg border border-rose-600 p-2">{message}</p>}
    <form className={surface} onSubmit={next}>
      {step===0&&<>
        <fieldset className="grid gap-1">
          <legend className="font-semibold">{t.category}</legend>
          {(['hall','organizer','both'] as const).map(value=><label key={value} className="inline-flex min-h-11 items-center gap-2">
            <input name="event-service" type="radio" value={value} checked={choice===value} onChange={()=>{setChoice(value);setMessage('');}}/>{t[value]}
          </label>)}
        </fieldset>
        <label>{t.business}<input name="businessName" className={input} required maxLength={120} autoComplete="organization" value={businessName} onChange={e=>setBusinessName(e.target.value)}/></label>
        <label>{t.contactPhone}<input name="contactPhone" className={input} required type="tel" inputMode="tel" maxLength={32} value={phone} onChange={e=>setPhone(e.target.value)}/></label>
      </>}
      {step>0&&step<finalStep&&<>
        {citiesLoading&&<p role="status">{t.loading}</p>}
        {citiesError&&<p role="alert">{t.failed} <button type="button" className={button} onClick={()=>setAgain(n=>n+1)}>{t.retry}</button></p>}
        {!citiesError&&!citiesLoading&&<EventOwnerFields key={services[step-1]} lang={lang} cities={cities} draft={drafts[services[step-1]]}
          onChange={draft=>setDrafts(previous=>({...previous,[draft.kind]:draft}))}/>}
      </>}
      {step===finalStep&&<>
        {quoteReady?<ul aria-label={t.payment}>{services.map(kind=><li key={kind}>{t[kind]} · {cities.find(city=>city.id===cityFor(kind))?.name??cityFor(kind)} · {quote[kind]===0?t.free:currency.format(quote[kind]!/100)}</li>)}</ul>:
          quoteError?<p role="alert">{t.quoteFailed} <button type="button" className={button} onClick={()=>setQuoteRev(v=>v+1)}>{t.retry}</button></p>:
          <p role="status">{t.loading}</p>}
        <label>{t.accountPhone}<input name="accountPhone" className={input} required maxLength={32} type="tel" inputMode="tel" autoComplete="username"
          value={accountPhone} disabled={busy} onChange={e=>setAccountPhone(e.target.value)}/></label>
        <label>{t.password}<input name="password" className={input} required minLength={12} maxLength={128} type="password" autoComplete="new-password"
          value={password} disabled={busy} onChange={e=>setPassword(e.target.value)}/></label>
        <label>{t.confirmPassword}<input name="confirmation" className={input} required minLength={12} maxLength={128} type="password" autoComplete="new-password"
          value={confirmation} disabled={busy} onChange={e=>setConfirmation(e.target.value)}/></label>
        {sms.loading&&<p role="status">{t.loading}</p>}
        {sms.error&&<p role="alert">{t.failed} <button className={button} type="button" onClick={()=>void sms.refresh().catch(()=>{})}>{t.retry}</button></p>}
        {sms.enabled&&<RegistrationSmsControl lang={lang} key={purpose+':'+canonical} phone={accountPhone} purpose={purpose}
          proof={sms.proof} onProof={sms.setProof} disabled={!canonical||busy}/>}
        <label className="inline-flex min-h-11 items-center gap-2">
          <input type="checkbox" checked={consent} required disabled={busy} onChange={e=>setConsent(e.target.checked)}/>{t.publicConsent}
        </label>
        <p>{afterCopy[lang]}</p>
      </>}
      <button type="submit" className={primary} disabled={busy||(step>0&&step<finalStep&&(citiesLoading||citiesError||drafts[services[step-1]].galleryPending))||
        (step===finalStep&&(!quoteReady||sms.loading||sms.error||!!(sms.enabled&&!sms.proof)))}>
        {busy?t.saving:step===finalStep?t.submit:continueCopy[lang]}
      </button>
    </form>
  </section>;
}
