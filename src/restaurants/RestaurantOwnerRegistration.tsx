import {RegistrationAvailabilityGate} from '../components/RegistrationAvailabilityGate.js';
import { ServicePolicyLinks } from '../components/ServicePolicyLinks.js';
import {GrowthStepMarker} from '../growthAnalytics.js';
import {RegistrationSmsControl,registrationSmsError,useRegistrationSms} from '../components/RegistrationSms.js';
import {usePhoneView} from '../mobileBack.js';
import React, {useEffect,useRef, useState} from 'react';
import { api } from '../api.js';
import type {Language, User} from '../types.js';
import { getRestaurantRegistrationPayment,getRestaurantRegistrationPrice,registerOwner,type RestaurantRegistrationPayment,type RestaurantRegistrationPrice,type Venue, type VenueInput } from './portalApi.js';
import { portalCopy, type PortalCopy } from './portalCopy.js';
import { apiError, buttonClass, cityLabel, inputClass, panelClass, primaryClass, type CatalogCity } from './portalUtils.js';
import {gelAmount} from './portalMoney.js';
import {registrationTariffCopy} from './registrationTariffCopy.js';
import {isRestaurantBusinessKind} from '../../server/restaurants/business-kind.js';
import {coordinatesFromMapsLink} from '../../server/restaurants/mapsLocation.js';

function shortMapLink(raw:string){
  try{
    const u=new URL(raw.trim());
    return u.protocol==='https:'&&!u.port&&!u.username&&!u.password&&
      (u.hostname==='maps.app.goo.gl'||u.hostname==='goo.gl'&&u.pathname.startsWith('/maps/'))?u.href:null;
  }catch{return null;}
}
function RestaurantDetails({initial,cities,lang,disabled,hidden,onCity}:{initial?:Venue;cities:CatalogCity[];lang:Language;disabled?:boolean;hidden?:boolean;onCity?:(city:string)=>void}){
  const t=portalCopy[lang],locked=initial?.status==='ACTIVE';
  return <fieldset disabled={disabled} hidden={hidden} data-restaurant-step="0" className="min-w-0 space-y-3">
    <label className="block">{t.businessKind}<select name="businessKind" defaultValue={initial?.businessKind??''} className={inputClass} required>
      <option value="">{t.chooseBusinessKind}</option>
      <option value="RESTAURANT">{t.restaurantKind}</option><option value="BAKERY">{t.bakeryKind}</option>
    </select></label>
    <label className="block">{t.name}<input name="name" defaultValue={initial?.name} maxLength={160} className={inputClass} required /></label>
    <label className="block">{t.city}{locked?<><input type="hidden" name="cityId" value={initial.cityId}/><input readOnly value={cities.find(c=>c.id===initial.cityId)?cityLabel(cities.find(c=>c.id===initial.cityId)!,lang):initial.cityId} className={inputClass}/></>:<select name="cityId" defaultValue={initial?.cityId ?? ''} onChange={event=>onCity?.(event.target.value)} className={inputClass} required>
      <option value="">{t.selectCity}</option>
      {cities.filter(c=>c.isActive || c.id===initial?.cityId).map(c=><option key={c.id} value={c.id} disabled={!c.isActive}>{cityLabel(c,lang)}</option>)}
    </select>}</label>
    {locked&&<p className="text-slate-300">{t.cityLocked}</p>}
    <label className="block">{t.address}<input name="address" defaultValue={initial?.address} maxLength={300} className={inputClass} required /></label>
    <label className="block">{t.phone}<input name="phone" type="tel" autoComplete="tel" defaultValue={initial?.phone} maxLength={32} className={inputClass} required /></label>
    <p className="text-slate-300">{t.policyNotice}</p>
    <label className="block">{t.description}<textarea name="description" defaultValue={initial?.description} maxLength={2000} rows={3} className={inputClass} /></label>
  </fieldset>;
}
function RestaurantLocation({initial,lang,disabled,hidden}:{initial?:Venue;lang:Language;disabled?:boolean;hidden?:boolean}){
  const t=portalCopy[lang];
  const [mode,setMode]=useState<'coords'|'map'>(initial?'coords':'map');
  const [lat,setLat]=useState(initial?String(initial.latitude):''),[lng,setLng]=useState(initial?String(initial.longitude):'');
  const [maps,setMaps]=useState(''),[error,setError]=useState(''),[locating,setLocating]=useState(false);
  const pair=mode==='map'?coordinatesFromMapsLink(maps):lat.trim()&&lng.trim()&&Number.isFinite(Number(lat))&&Number.isFinite(Number(lng))&&Math.abs(Number(lat))<=90&&Math.abs(Number(lng))<=180?[Number(lat),Number(lng)]:null;
  const short=mode==='map'?shortMapLink(maps):null;
  function gps(){
    if(!navigator.geolocation){setError(t.locationDenied);return;}
    setLocating(true);setError('');
    navigator.geolocation.getCurrentPosition(({coords})=>{setLat(String(coords.latitude));setLng(String(coords.longitude));setMode('coords');setLocating(false);},()=>{setError(t.locationDenied);setLocating(false);},{enableHighAccuracy:false,timeout:10000,maximumAge:0});
  }
  function changeMode(value:'coords'|'map'){
    if(value==='coords'&&pair){setLat(String(pair[0]));setLng(String(pair[1]));}
    setMode(value);setError('');
  }
  return <fieldset disabled={disabled} hidden={hidden} data-restaurant-step="1" className="min-w-0 space-y-3">
    <p className="text-slate-300">{t.locationHelp}</p>
    <button type="button" className={buttonClass} disabled={locating} onClick={gps}>{locating?t.loading:t.currentLocation}</button>
    <label className="block">{t.coordinates} / {t.mapsMethod}
      <select className={inputClass} value={mode} onChange={e=>changeMode(e.target.value==='map'?'map':'coords')}>
        <option value="map">{t.mapsMethod}</option><option value="coords">{t.manualLocation}</option>
      </select>
    </label>
    {mode==='coords'?<div className="grid grid-cols-1 gap-3 min-[390px]:grid-cols-2">
      <label className="min-w-0">{t.latitude}<input name="latitude" type="number" inputMode="decimal" value={lat} onChange={e=>setLat(e.target.value)} min={-90} max={90} step="any" className={inputClass} required /></label>
      <label className="min-w-0">{t.longitude}<input name="longitude" type="number" inputMode="decimal" value={lng} onChange={e=>setLng(e.target.value)} min={-180} max={180} step="any" className={inputClass} required /></label>
    </div>:<label className="block">{t.mapsMethod}<input name="mapsUrl" type="url" maxLength={2048} value={maps} onChange={e=>setMaps(e.target.value)} aria-describedby="restaurant-maps-help" className={inputClass} required />
      <span id="restaurant-maps-help" className="block pt-1 text-base text-slate-300">{t.mapsHelp}</span>
    </label>}
    {short&&<a href={short} target="_blank" rel="noopener noreferrer" className="block text-sky-300 underline">{t.shortMapHelp}</a>}
    {pair&&<a href={'https://www.google.com/maps/search/?api=1&query='+encodeURIComponent(pair.join(','))} target="_blank" rel="noopener noreferrer" className="block text-sky-300 underline">{t.previewMap}</a>}
    {error&&<p role="alert" className="text-rose-300">{error}</p>}
  </fieldset>;
}
export function RestaurantFields({initial,cities,lang,disabled}:{initial?:Venue;cities:CatalogCity[];lang:Language;disabled?:boolean}){
  return <div className="min-w-0 space-y-3"><RestaurantDetails {...{initial,cities,lang,disabled}}/><RestaurantLocation {...{initial,lang,disabled}}/></div>;
}
export function venueFromForm(form:FormData,t:PortalCopy): VenueInput {
  const read=(key:string)=>String(form.get(key)??'').trim();
  const businessKind=read('businessKind');
  if(!isRestaurantBusinessKind(businessKind))throw new Error(t.invalidBusinessKind);
  const data={businessKind,cityId:read('cityId'),name:read('name'),address:read('address'),phone:read('phone'),description:read('description')};
  if(form.has('mapsUrl')) {
    const mapsUrl=read('mapsUrl');
    if(!coordinatesFromMapsLink(mapsUrl))throw new Error(shortMapLink(mapsUrl)?t.shortMapHelp:t.invalidLocation);
    return {...data,mapsUrl};
  }
  const lat=read('latitude'),lng=read('longitude'),latitude=Number(lat),longitude=Number(lng);
  if(!lat||!lng||!Number.isFinite(latitude)||!Number.isFinite(longitude)||Math.abs(latitude)>90||Math.abs(longitude)>180)throw new Error(t.invalidLocation);
  return {...data,latitude,longitude};
}
const localPhone=(v:string)=>/^(?:995)?5\d{8}$/.test(v.replace(/\D/g,''))&&/^[0-9+ ()-]+$/.test(v);
export function RestaurantOwnerRegistration({cities,lang,onRegistered,onBack,onLogin}:{
  cities:CatalogCity[];lang:Language;onRegistered:(user:User)=>void;onBack:()=>void;onLogin?:()=>void;
}){
  const t=portalCopy[lang];
  const [step,setStep,phoneBack]=usePhoneView<number>('restaurant-registration-step',0,{closeAtInitial:true});
  const [pending,setPending]=useState(false),[error,setError]=useState(''),[show,setShow]=useState(false);
  const busy=useRef(false),formRef=useRef<HTMLFormElement>(null),accountPhoneRef=useRef<HTMLInputElement>(null);
  const pricing=registrationTariffCopy[lang];
  const [city,setCity]=useState(''),[quote,setQuote]=useState<RestaurantRegistrationPrice|null>(null),[quoteFailed,setQuoteFailed]=useState(false);
  const [accepted,setAccepted]=useState(false),[quoteVersion,bumpQuote]=useState(0);
  const [returnedId,setReturnedId]=useState(()=>restaurantRegistrationReturnOrder());
  const [paymentState,setPaymentState]=useState<RestaurantRegistrationPayment['state']>('PENDING');
  const [statusVersion,bumpStatus]=useState(0);
  useEffect(()=>{
    setQuote(null);setQuoteFailed(false);setAccepted(false);
    if(!city)return;
    const controller=new AbortController();
    void getRestaurantRegistrationPrice(city,controller.signal).then(q=>{if(!controller.signal.aborted)setQuote(q);})
      .catch(()=>{if(!controller.signal.aborted)setQuoteFailed(true);});
    return ()=>controller.abort();
  },[city,quoteVersion]);
  useEffect(()=>{
    if(!returnedId)return;
    const controller=new AbortController();let active=true;
    const check=async()=>{
      try{
        const payment=await getRestaurantRegistrationPayment(returnedId,controller.signal);
        if(active)setPaymentState(payment.state);
      }catch{/* allow manual retry after a temporary network error */}
    };
    void check();
    const interval=window.setInterval(()=>{if(paymentState==='PENDING')void check();},5000);
    return ()=>{active=false;controller.abort();window.clearInterval(interval);};
  },[returnedId,statusVersion,paymentState]);
  const [accountPhone,setAccountPhone]=useState('');
  const sms=useRegistrationSms(accountPhone,'restaurant');
  // Browser autofill need not dispatch a change event. Synchronize on any
  // interaction with the account step before the user requests verification.
  const syncAccountPhone=()=>{if(step===2&&!pending&&accountPhoneRef.current)setAccountPhone(accountPhoneRef.current.value);};
  const signedIn=Boolean(api.getToken());
  function exitPaymentReturn(){
    setReturnedId(null);
    const url=new URL(window.location.href);
    if(url.searchParams.has('restaurant_registration_order')){
      url.searchParams.delete('restaurant_registration_order');
      window.history.replaceState(window.history.state,'',url);
    }
  }
  function back(){
    if(pending)return;
    if(returnedId){exitPaymentReturn();onBack();return;}
    setError('');
    if(step===0||phoneBack)onBack();else setStep(step-1);
  }
  function check(n:number,form:HTMLFormElement){
    const fields=[...form.querySelectorAll<HTMLInputElement|HTMLTextAreaElement|HTMLSelectElement>('[data-restaurant-step="'+n+'"] input,[data-restaurant-step="'+n+'"] textarea,[data-restaurant-step="'+n+'"] select')];
    if(n===0&&!isRestaurantBusinessKind(new FormData(form).get('businessKind'))){setError(t.invalidBusinessKind);return false;}
    if(fields.some(field=>!field.checkValidity())){setError(n===0?t.invalidVenue:n===1?t.invalidLocation:t.invalidCredential);return false;}
    const data=new FormData(form);
    if(n===0&&(!String(data.get('name')).trim()||!String(data.get('address')).trim()||!/^\+?[0-9]{7,15}$/.test(String(data.get('phone')).trim().replace(/[ ().-]/g,'')))){setError(t.invalidVenue);return false;}
    if(n===1){try{venueFromForm(data,t);}catch(e){setError(e instanceof Error?e.message:t.invalidLocation);return false;}}
    if(n===2){
      if(!localPhone(String(data.get('accountPhone')??''))||String(data.get('password')??'').length<12||String(data.get('password')??'').length>128){setError(t.invalidCredential);return false;}
      if(data.get('password')!==data.get('confirmPassword')){setError(t.passwordMismatch);return false;}
    }
    return true;
  }
  async function submit(event:React.FormEvent<HTMLFormElement>){
    event.preventDefault();
    if(busy.current||api.getToken())return;
    const form=event.currentTarget;
    setError('');
    if(step<2){if(check(step,form)){
      if(step===0)setCity(String(new FormData(form).get('cityId')??''));
      setStep(step+1);if(step===1)void sms.refresh().catch(()=>{});
    }return;}
    const submittedPhone=String(new FormData(form).get('accountPhone')??'');
    if(submittedPhone!==accountPhone)setAccountPhone(submittedPhone);
    for(let n=0;n<=2;n++){if(!check(n,form)){if(n!==step)setStep(n,true);return;}}
    const values=new FormData(form);
    const venue=venueFromForm(values,t);
    if(!quote||venue.cityId!==city){setCity(venue.cityId);setError(pricing.unable);return;}
    if(quote.amountMinor>0&&(!accepted||!quote.paymentAvailable||!quote.termsVersion)){setError(quote.paymentAvailable?pricing.consent:pricing.payUnavailable);return;}
    busy.current=true;setPending(true);
    try{
      // A super admin may change the restaurant switch while this form is
      // open; the server is always authoritative and no stale proof is used.
      const enabled=await sms.refresh().catch(()=>sms.enabled);
      if(enabled&&(submittedPhone!==accountPhone||!sms.proof)){
        setError(registrationSmsError(lang,{code:'REGISTRATION_SMS_REQUIRED'})!);return;
      }
      const {user,sessionEstablished,payment}=await registerOwner({...venue,...(enabled&&sms.proof?{registrationSmsProof:sms.proof}:{}),accountPhone:submittedPhone,password:String(values.get('password')??''),expectedAmountMinor:quote.amountMinor,...(accepted?{acceptedTermsVersion:quote.termsVersion}:{})});
      if(payment){sms.submitted();if(payment.redirectUrl){redirectRegistrationPayment(payment);return;}setPaymentState(payment.state);setReturnedId(payment.id);return;}
      if(sessionEstablished!==true||!user)throw new Error('RESTAURANT_SIGN_IN_NOT_CONFIRMED');
      sms.submitted();api.setBrowserSession(true);onRegistered(user);
    }catch(error){
      sms.handleError(error);
      if((error as {code?:string})?.code==='RESTAURANT_REGISTRATION_PRICE_CHANGED'){bumpQuote(n=>n+1);setError(pricing.changed);}
      else setError(registrationSmsError(lang,error)??apiError(error,t));
    }
    finally{busy.current=false;setPending(false);}
  }
  return <section className="w-full min-w-0 space-y-4 px-3 py-4 text-base text-slate-100" aria-labelledby="restaurant-reg-heading">
    <button type="button" onClick={back} disabled={pending} className={buttonClass}>{step?t.prev:t.back}</button>
    <h1 className="text-2xl font-bold" id="restaurant-reg-heading">{t.ownerRegistration}</h1>
    <p className="text-slate-300">{pricing.review}</p>
    {returnedId?<div className={panelClass}>
      <p role="status">{paymentState==='ACTIVE'?pricing.paid:paymentState==='FAILED'?pricing.failed:paymentState==='PENDING'?pricing.pending:pricing.paymentReview}</p>
      {paymentState==='PENDING'&&<button type="button" className={buttonClass} onClick={()=>bumpStatus(n=>n+1)}>{pricing.check}</button>}
      {paymentState==='FAILED'&&<button type="button" className={buttonClass} onClick={()=>{exitPaymentReturn();setStep(0,true);}}>{t.register}</button>}
    </div>:signedIn?<p role="status">{t.signOutToRegister}</p>:<RegistrationAvailabilityGate lang={lang}><GrowthStepMarker event="restaurant_registration_step" step={step+1}/><form ref={formRef} className={panelClass} onSubmit={submit} onPointerDownCapture={syncAccountPhone} onFocusCapture={syncAccountPhone} noValidate>
      <p role="status" className="font-semibold text-emerald-300">{t.stepProgress} {step+1}/3</p>
      <h2 className="text-xl font-bold">{[t.stepInfo,t.stepLocation,t.stepAccount][step]}</h2>
      {step===0&&<ServicePolicyLinks lang={lang} />}
      <RestaurantDetails cities={cities} lang={lang} onCity={setCity} disabled={pending} hidden={step!==0}/>
      {city&&<div aria-live="polite"><p>{quote?pricing.quote+': '+(quote.amountMinor?gelAmount(quote.amountMinor)+' ₾':pricing.free):quoteFailed?pricing.unable:t.loading}</p>
        {quoteFailed&&<button type="button" className={buttonClass} onClick={()=>bumpQuote(n=>n+1)}>{t.reload}</button>}
      </div>}
      <RestaurantLocation lang={lang} disabled={pending} hidden={step!==1}/>
      <fieldset hidden={step!==2} disabled={pending} data-restaurant-step="2" className="min-w-0 space-y-3">
        <button type="button" className={buttonClass} onClick={()=>{const phone=String(new FormData(formRef.current!).get('phone')??'');if(accountPhoneRef.current)accountPhoneRef.current.value=phone;setAccountPhone(phone);}}>{t.samePhone}</button>
        <label className="block" htmlFor="restaurant-account-phone">{t.accountPhone}<input id="restaurant-account-phone" ref={accountPhoneRef} required name="accountPhone" type="tel" inputMode="tel" defaultValue={accountPhone} onChange={e=>setAccountPhone(e.target.value)} onBlur={syncAccountPhone} autoComplete="username" maxLength={32} className={inputClass}/></label>
        <label className="block" htmlFor="restaurant-account-password">{t.password}<input id="restaurant-account-password" required name="password" autoCapitalize="none" spellCheck={false} type={show?'text':'password'} autoComplete="new-password" minLength={12} maxLength={128} aria-describedby="restaurant-password-help" className={inputClass}/>
          <span id="restaurant-password-help" className="text-slate-300">{t.passwordHelp}</span></label>
        <label className="block" htmlFor="restaurant-confirm-password">{t.confirmPassword}<input id="restaurant-confirm-password" required name="confirmPassword" autoCapitalize="none" spellCheck={false} type={show?'text':'password'} autoComplete="new-password" minLength={12} maxLength={128} className={inputClass}/></label>
        <button type="button" aria-pressed={show} className={buttonClass} onClick={()=>setShow(!show)}>{show?t.hidePassword:t.showPassword}</button>
        {sms.enabled&&<RegistrationSmsControl key={accountPhone} lang={lang} phone={accountPhone} purpose="restaurant" proof={sms.proof} onProof={sms.setProof} disabled={pending||!localPhone(accountPhone)}/>}
        {!!quote?.amountMinor&&(quote.paymentAvailable?<label className="flex items-start gap-2">
          <input type="checkbox" checked={accepted} onChange={e=>setAccepted(e.target.checked)}/>{pricing.consent}
        </label>:<p role="status">{pricing.payUnavailable}</p>)}
        <ServicePolicyLinks lang={lang} topics={['restaurants']} />
      </fieldset>
      {error&&<p role="alert" className="text-rose-300">{error}</p>}
      <button type="submit" className={'w-full '+primaryClass} disabled={pending||step===2&&(!quote||quote.amountMinor>0&&(!accepted||!quote.paymentAvailable))}>{pending?t.loading:step<2?t.next:quote?.amountMinor?pricing.pay:t.register}</button>
    </form></RegistrationAvailabilityGate>}
    {onLogin&&!signedIn&&<button type="button" className={buttonClass} onClick={()=>{if(returnedId)exitPaymentReturn();onLogin();}}>{t.login}</button>}
  </section>;
}

const registrationPaymentId=/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i;
export function restaurantRegistrationReturnOrder(){
  const id=new URLSearchParams(window.location.search).get('restaurant_registration_order');
  return id&&registrationPaymentId.test(id)?id:null;
}
function redirectRegistrationPayment(order:RestaurantRegistrationPayment){
  if(!registrationPaymentId.test(order.id)||!order.redirectUrl)throw new Error('INVALID_RESTAURANT_CHECKOUT');
  const url=new URL(order.redirectUrl);
  if(url.protocol!=='https:'||url.port||url.username||url.password||
    !['payment.bog.ge','payment-sandbox.bog.ge'].includes(url.hostname))throw new Error('INVALID_RESTAURANT_CHECKOUT');
  window.location.assign(url.href);
}
