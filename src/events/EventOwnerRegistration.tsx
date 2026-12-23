import {measure} from '../growthAnalytics.js';
import { ServicePolicyLinks } from '../components/ServicePolicyLinks.js';
import {RegistrationPasswordField} from '../components/RegistrationPasswordField.js';
import {useEffect,useRef,useState,type FormEvent} from 'react';
import {api} from '../api.js';
import {usePhoneView} from '../mobileBack.js';
import {RegistrationSmsControl,registrationSmsError,useRegistrationSms} from '../components/RegistrationSms.js';
import type {City,Language,User} from '../types.js';
import type {EventListingKind} from './EventDirectory.js';
import {button,canonicalOwnerPhone,EventOwnerFields,freshOwnerDraft,input,ownerCopy,prepareOwnerDraft,primary,surface} from './EventOwnerFields.js';

const organizerNameLabel={ka:'კომპანიის სახელი',ru:'Название компании',en:'Company name'} as const;
const organizerUploadLabel={ka:'ფოტოების ატვირთვა',ru:'Загрузить фотографии',en:'Upload photos'} as const;
const organizerProfileCopy={
  ka:{consent:'ვეთანხმები, რომ დამტკიცების შემდეგ ბიზნესის პროფილში მითითებული ტელეფონი, მისამართი და ფოტოები საჯაროდ გამოჩნდეს.',
    after:'ანგარიში შეიქმნება. ბიზნესის პროფილი კატალოგში მხოლოდ გადამოწმებისა და რეგისტრაციის აქტივაციის შემდეგ გამოჩნდება.',
    activate:'ანგარიშის შექმნის შემდეგ კაბინეტში, ორგანიზატორის პროფილზე, გახსენი „რეგისტრაცია და ფასიანი განთავსება“ და დაადასტურე აქტივაცია. ეს ნაბიჯი უფასო ტარიფზეც საჭიროა.'},
  ru:{consent:'Я согласен на публикацию телефона, адреса и фотографий из профиля компании после его одобрения.',
    after:'Учётная запись будет создана. Профиль компании появится в каталоге только после проверки и активации регистрации.',
    activate:'После создания учётной записи откройте в кабинете профиль организатора, выберите «Регистрация и платное размещение» и подтвердите активацию. Это необходимо и при бесплатном тарифе.'},
  en:{consent:'I agree to make the phone number, address, and photos in the business profile public after approval.',
    after:'Your account will be created. The business profile will appear in the directory only after review and registration activation.',
    activate:'After creating your account, open “Registration and paid placement” on the organizer profile in your dashboard and confirm activation. This step is required even on a free plan.'},
} as const;
const continueCopy={ka:'გაგრძელება',ru:'Продолжить',en:'Continue'} as const;
const guidance={
  ka:{size:'ფოტოების ზომა დასაშვებ ზღვარს აჭარბებს. შეამცირე ფოტოების რაოდენობა.',city:'აირჩიე მომსახურების მინიმუმ ერთი ქალაქი.',mobile:'ანგარიშისთვის მიუთითე მობილურის ნომერი ფორმატით 5XX XX XX XX.',lists:'თითოეულ ველში მძიმით გამოყავი მაქსიმუმ 12 ჩანაწერი, თითოეული 120 სიმბოლომდე.',limit:'მცდელობების ლიმიტი ამოიწურა. სცადე ერთ საათში.'},
  ru:{size:'Фотографии слишком большие. Уменьшите их количество.',city:'Выберите хотя бы один город обслуживания.',mobile:'Для аккаунта укажите мобильный номер в формате 5XX XX XX XX.',lists:'До 12 записей в каждом поле через запятую, не более 120 символов в каждой.',limit:'Слишком много попыток. Повторите через час.'},
  en:{size:'Upload fewer photos to reduce the request size.',city:'Select at least one service city.',mobile:'Use a mobile number such as 5XX XX XX XX for the account.',lists:'Use up to 12 comma-separated entries per field, up to 120 characters each.',limit:'Too many attempts. Try again in an hour.'},
} as const;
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
  const organizer=choice!=='hall',help=guidance[lang];
  const alert=useRef<HTMLParagraphElement>(null);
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
  useEffect(()=>{
    for(const kind of services){
      const observed=step===0?1:step===finalStep?3:services[step-1]===kind?2:null;
      if(observed)measure(kind==='hall'?'hall_registration_step':'organizer_registration_step',{detail:String(observed)});
    }
  },[choice,step,finalStep,services]);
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
  useEffect(()=>{
    if(organizer&&message)alert.current?.scrollIntoView({block:'center'});
  },[message,organizer]);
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
      const draft=drafts[services[step-1]];
      if(draft.kind==='organizer'){
        if(!draft.cityIds.length){setMessage(help.city);return;}
        if([draft.eventTypes,draft.services].some(value=>{
          const items=new Set(value.split(',').map(entry=>entry.trim()).filter(Boolean));
          return items.size>12||[...items].some(item=>item.length>120);
        })){setMessage(help.lists);return;}
      }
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
    if(organizer&&!canonicalAccount?.startsWith('+9955')){setMessage(help.mobile);return;}
    if(organizer&&submittedPassword.length<12){setMessage(t.passwordHint);return;}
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
    for(const kind of services)measure(kind==='hall'?'hall_registration_submit':'organizer_registration_submit');
    try{
      const result=await api.request<RegistrationReply>('/auth/event-owner/register',{method:'POST',body:JSON.stringify({
        accountPhone:canonicalAccount,password:submittedPassword,listings,publicationConsent:consent,
        ...(sms.enabled&&sms.proof?{registrationSmsProof:sms.proof}:{}),
      })});
      if(result?.sessionEstablished!==true||!result.user||!Array.isArray(result.user.roles)||!result.user.roles.some(role=>role==='EVENT_OWNER'))
        throw new Error('Invalid registration response');
      for(const kind of services)measure(kind==='hall'?'hall_registration_success':'organizer_registration_success');
      setPassword('');setConfirmation('');
      api.setBrowserSession(true);
      onRegistered(result.user);
    }catch(error){
      for(const kind of services)measure(kind==='hall'?'hall_registration_error':'organizer_registration_error');
      const {status,code}=error as {status?:number;code?:string};
      const smsMessage=registrationSmsError(lang,error);
      if(code==='GLOBAL_REGISTRATION_PAUSED'||code==='OPERATION_STATUS_UNAVAILABLE')setMessage((error as Error).message);
      else if(smsMessage){setMessage(smsMessage);sms.handleError(error);sms.setProof('');}
      else if(organizer&&status===429)setMessage(help.limit);
      else if(organizer&&status===413)setMessage(help.size);
      else if(organizer&&code==='EVENT_INVALID_CITY')setMessage(t.unavailable);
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
    {!organizer&&message&&<p role="alert" className="rounded-lg border border-rose-600 p-2">{message}</p>}
    <form className={surface} onSubmit={next}>
      {step===0&&<>
        <ServicePolicyLinks lang={lang} />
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
          titleLabel={services[step-1]==='organizer'?organizerNameLabel[lang]:undefined}
          uploadButtonLabel={services[step-1]==='organizer'?organizerUploadLabel[lang]:undefined}
          onChange={draft=>{if(organizer)setMessage('');setDrafts(previous=>({...previous,[draft.kind]:draft}));}}/>}
      </>}
      {step===finalStep&&<>
        {quoteReady?<ul aria-label={t.payment}>{services.map(kind=><li key={kind}>{t[kind]} · {cities.find(city=>city.id===cityFor(kind))?.name??cityFor(kind)} · {quote[kind]===0?t.free:currency.format(quote[kind]!/100)}</li>)}</ul>:
          quoteError?<p role="alert">{t.quoteFailed} <button type="button" className={button} onClick={()=>setQuoteRev(v=>v+1)}>{t.retry}</button></p>:
          <p role="status">{t.loading}</p>}
        <label>{t.accountPhone}<input name="accountPhone" className={input} required maxLength={32} type="tel" inputMode="tel" autoComplete="username"
          value={accountPhone} disabled={busy} onChange={e=>setAccountPhone(e.target.value)}/></label>
        {organizer&&<p className="text-sm">{help.mobile}</p>}
        <RegistrationPasswordField id="event-account-password" lang={lang} label={t.password} name="password" className={input} required minLength={12} maxLength={128}
          value={password} disabled={busy} onChange={e=>setPassword(e.target.value)}/>
        {organizer&&<p className="text-sm">{t.passwordHint}</p>}
        <RegistrationPasswordField id="event-confirm-password" lang={lang} label={t.confirmPassword} name="confirmation" className={input} required minLength={12} maxLength={128}
          value={confirmation} disabled={busy} onChange={e=>setConfirmation(e.target.value)}/>
        {sms.loading&&<p role="status">{t.loading}</p>}
        {sms.error&&<p role="alert">{t.failed} <button className={button} type="button" onClick={()=>void sms.refresh().catch(()=>{})}>{t.retry}</button></p>}
        {sms.enabled&&<RegistrationSmsControl lang={lang} key={purpose+':'+canonical} phone={accountPhone} purpose={purpose}
          proof={sms.proof} onProof={sms.setProof} disabled={!canonical||busy}/>}
        <ServicePolicyLinks lang={lang} topics={services.map(kind => kind === 'hall' ? 'event-halls' : 'event-organizers')} />
        <label className="inline-flex min-h-11 items-center gap-2">
          <input type="checkbox" checked={consent} required disabled={busy} onChange={e=>setConsent(e.target.checked)}/>{organizer?organizerProfileCopy[lang].consent:t.publicConsent}
        </label>
        <p>{organizer?organizerProfileCopy[lang].after:afterCopy[lang]}</p>
        {organizer&&<p>{organizerProfileCopy[lang].activate}</p>}
      </>}
      {organizer&&message&&<p ref={alert} role="alert" className="rounded-lg border border-rose-600 p-2">{message}</p>}
      <button type="submit" className={primary} disabled={busy||(step>0&&step<finalStep&&(citiesLoading||citiesError||drafts[services[step-1]].galleryPending))||
        (step===finalStep&&(!quoteReady||sms.loading||sms.error||!!(sms.enabled&&!sms.proof)))}>
        {busy?t.saving:step===finalStep?t.submit:continueCopy[lang]}
      </button>
    </form>
  </section>;
}
