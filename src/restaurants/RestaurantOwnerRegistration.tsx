import {RegistrationSmsControl,registrationSmsError,useRegistrationSms} from '../components/RegistrationSms.js';
import React, {useRef, useState} from 'react';
import { api } from '../api.js';
import type {Language, User} from '../types.js';
import { registerOwner, type Venue, type VenueInput } from './portalApi.js';
import { portalCopy, type PortalCopy } from './portalCopy.js';
import { apiError, buttonClass, cityLabel, inputClass, panelClass, primaryClass, type CatalogCity } from './portalUtils.js';

export function RestaurantFields({initial, cities, lang, disabled}: {initial?:Venue; cities:CatalogCity[]; lang:Language; disabled?:boolean}) {
  const t=portalCopy[lang];
  const [mode,setMode]=useState<'coords'|'map'>('coords');
  return <fieldset disabled={disabled} className="min-w-0 space-y-3">
    <label className="block">{t.name}<input name="name" defaultValue={initial?.name} maxLength={160} className={inputClass} required /></label>
    <label className="block">{t.city}<select name="cityId" defaultValue={initial?.cityId ?? ''} className={inputClass} required>
      <option value="">{t.selectCity}</option>
      {cities.filter(c=>c.isActive || c.id===initial?.cityId).map(c=><option key={c.id} value={c.id} disabled={!c.isActive}>{cityLabel(c,lang)}</option>)}
    </select></label>
    <label className="block">{t.address}<input name="address" defaultValue={initial?.address} maxLength={300} className={inputClass} required /></label>
    <label className="block">{t.phone}<input name="phone" type="tel" defaultValue={initial?.phone} maxLength={32} className={inputClass} required /></label>
    <label className="block">{t.description}<textarea name="description" defaultValue={initial?.description} maxLength={2000} rows={3} className={inputClass} /></label>
    <label className="block">{t.coordinates} / {t.mapsMethod}
      <select className={inputClass} value={mode} onChange={e=>setMode(e.target.value==='map'?'map':'coords')}>
        <option value="coords">{t.coordinates}</option><option value="map">{t.mapsMethod}</option>
      </select>
    </label>
    {mode==='coords' ? <div className="grid grid-cols-1 gap-3 min-[390px]:grid-cols-2">
      <label className="min-w-0">{t.latitude}<input name="latitude" type="number" inputMode="decimal" defaultValue={initial?.latitude} min={-90} max={90} step="any" className={inputClass} required /></label>
      <label className="min-w-0">{t.longitude}<input name="longitude" type="number" inputMode="decimal" defaultValue={initial?.longitude} min={-180} max={180} step="any" className={inputClass} required /></label>
    </div> : <label className="block">{t.mapsMethod}<input name="mapsUrl" type="url" maxLength={2048} aria-describedby="restaurant-maps-help" className={inputClass} required />
      <span id="restaurant-maps-help" className="block pt-1 text-base text-slate-300">{t.mapsHelp}</span>
    </label>}
  </fieldset>;
}

export function venueFromForm(form:FormData,t:PortalCopy): VenueInput {
  const read=(key:string)=>String(form.get(key)??'').trim();
  const data={cityId:read('cityId'),name:read('name'),address:read('address'),phone:read('phone'),description:read('description')};
  if(form.has('mapsUrl')) {
    const mapsUrl=read('mapsUrl');
    let parsed:URL;try {parsed=new URL(mapsUrl);} catch {throw new Error(t.invalidLocation);}
    if(parsed.protocol!=='https:'||!['www.google.com','maps.google.com','google.com'].includes(parsed.hostname)||parsed.username||parsed.password||parsed.port)throw new Error(t.invalidLocation);
    return {...data,mapsUrl};
  }
  const lat=read('latitude'),lng=read('longitude');
  const latitude=Number(lat),longitude=Number(lng);
  if(!lat||!lng||!Number.isFinite(latitude)||!Number.isFinite(longitude)||Math.abs(latitude)>90||Math.abs(longitude)>180)throw new Error(t.invalidLocation);
  return {...data,latitude,longitude};
}

export function RestaurantOwnerRegistration({cities,lang,onRegistered,onBack,onLogin}:{
  cities:CatalogCity[]; lang:Language; onRegistered:(user:User)=>void; onBack:()=>void; onLogin?:()=>void;
}) {
  const t=portalCopy[lang];
  const [pending,setPending]=useState(false),[error,setError]=useState('');
  const busy=useRef(false);
  const [accountPhone,setAccountPhone]=useState('');
  const sms=useRegistrationSms(accountPhone);
  const signedIn=Boolean(api.getToken());
  async function submit(event:React.FormEvent<HTMLFormElement>){
    event.preventDefault();
    if(busy.current||api.getToken()||(sms.enabled&&!sms.proof))return;
    const form=new FormData(event.currentTarget);
    let venue:VenueInput;
    try {venue=venueFromForm(form,t);} catch {setError(t.invalidLocation);return;}
    busy.current=true;setPending(true);setError('');
    try {
      if(sms.proof)sms.submitted();
      const {user,sessionEstablished}=await registerOwner({...venue,...(sms.proof?{registrationSmsProof:sms.proof}:{}),accountPhone:String(form.get('accountPhone')??'').trim(),password:String(form.get('password')??'')});
      if(sessionEstablished!==true||!user)throw new Error('RESTAURANT_SIGN_IN_NOT_CONFIRMED');
      api.setBrowserSession(true);onRegistered(user);
    } catch(error) {sms.handleError(error);setError(registrationSmsError(lang,error)??apiError(error,t));}
    finally {busy.current=false;setPending(false);}
  }
  return <section className="w-full min-w-0 space-y-4 px-3 py-4 text-base text-slate-100" aria-labelledby="restaurant-reg-heading">
    <button type="button" onClick={onBack} className={buttonClass}>{t.back}</button>
    <h1 className="text-2xl font-bold" id="restaurant-reg-heading">{t.ownerRegistration}</h1>
    <p className="text-slate-300">{t.review}</p>
    {signedIn ? <p role="status">{t.signOutToRegister}</p> : <form className={panelClass} onSubmit={submit}>
      <label className="block">{t.accountPhone}<input required name="accountPhone" type="tel" value={accountPhone} onChange={e=>setAccountPhone(e.target.value)} autoComplete="username" maxLength={32} className={inputClass} disabled={pending} /></label>
      <label className="block">{t.password}<input required name="password" type="text" autoComplete="new-password" minLength={12} maxLength={128} aria-describedby="restaurant-password-help" className={inputClass} disabled={pending} />
        <span id="restaurant-password-help" className="text-slate-300">{t.passwordHelp}</span></label>
      <RestaurantFields cities={cities} lang={lang} disabled={pending} />
      {sms.enabled&&<RegistrationSmsControl key={accountPhone} lang={lang} phone={accountPhone} purpose="restaurant" proof={sms.proof} onProof={sms.setProof} disabled={pending}/>}
      {error&&<p role="alert" className="text-rose-300">{error}</p>}
      <button type="submit" className={primaryClass} disabled={pending||(sms.enabled&&!sms.proof)}>{pending?t.loading:t.register}</button>
    </form>}
    {onLogin&&!signedIn&&<button type="button" className={buttonClass} onClick={onLogin}>{t.login}</button>}
  </section>;
}
