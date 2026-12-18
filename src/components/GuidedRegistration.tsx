import {CraftsmanNameChoices,nameChoiceCopy} from './CraftsmanNameChoices.js';
import {initialReferralCode,ReferralRegistrationField} from './ReferralPanel.js';
import {referralError} from './referralCopy.js';
import React,{useEffect,useRef,useState} from 'react';
import {Eye,EyeOff} from 'lucide-react';
import type {City,Language,Profession} from '../types.js';
import type {Top15OfferSnapshot} from '../../server/types.js';
import {api} from '../api.js';
import {RegistrationSmsControl,registrationSmsError,useRegistrationSms} from './RegistrationSms.js';
import {FINANCIAL_TERMS_VERSION,termsFor} from '../financialTerms.js';
import {guidedCopy,registrationDefaults,transferableRegistrationFields,type RegistrationFields} from '../guidedRegistration.js';
import {usePhoneView} from '../mobileBack.js';
import {PublicJarvisChat} from './PublicJarvisChat.js';

type Preparation={price:{amountMinor:number;currency:string};token:string|null;offer:Top15OfferSnapshot|null;termsVersion:string;disclosureConfigured?:boolean};
const field='w-full min-w-0 rounded-xl border border-slate-600 bg-slate-950 px-3 py-3 text-base text-white';
const button='min-h-12 rounded-xl border border-slate-600 px-3 py-3 text-base font-semibold text-slate-100 disabled:opacity-50';
function GuidedPasswordField({lang,label,id,value,onChange,minLength}:{lang:Language;label:string;id:string;value:string;onChange:(value:string)=>void;minLength?:number}){
  const [visible,setVisible]=useState(false);
  const action=visible?{ka:'პაროლის დამალვა',ru:'Скрыть пароль',en:'Hide password'}[lang]:{ka:'პაროლის გამოჩენა',ru:'Показать пароль',en:'Show password'}[lang];
  return <label htmlFor={id} className="block">{label}<span className="relative block">
    <input id={id} name={id} className={`${field} pr-14`} type={visible?'text':'password'} autoComplete="new-password" autoCapitalize="none" spellCheck={false} defaultValue={value} minLength={minLength} maxLength={128} onChange={e=>onChange(e.target.value)}/>
    <button type="button" aria-label={`${action}: ${label}`} title={action} aria-controls={id} aria-pressed={visible} onClick={()=>setVisible(show=>!show)} className="absolute inset-y-0 right-0 flex w-12 items-center justify-center rounded-r-xl border-l border-slate-600 bg-slate-800 text-white">
      {visible?<EyeOff className="h-5 w-5" aria-hidden="true"/>:<Eye className="h-5 w-5" aria-hidden="true"/>}
    </button>
  </span></label>;
}
export function GuidedRegistration({lang,step,onStep,onStandard,onComplete,onLogin}: {
  lang:Language;step:number;onStep:(step:number)=>void;onStandard:(fields:Record<string,unknown>)=>void;onComplete:()=>void;onLogin:()=>void;
}){
  const c=guidedCopy[lang];
  const [data,setData]=useState<RegistrationFields>(()=>({...registrationDefaults(),referralCode:initialReferralCode()}));
  const [repeat,setRepeat]=useState('');
  const [cities,setCities]=useState<City[]>([]),[professions,setProfessions]=useState<Profession[]>([]);
  const [catalogError,setCatalogError]=useState(false),[catalogLoading,setCatalogLoading]=useState(true);
  const [preparation,setPreparation]=useState<Preparation|null>(null),[preparing,setPreparing]=useState(false);
  const [accepted,setAccepted]=useState(false),[topAccepted,setTopAccepted]=useState(false);
  const [nicknameError,setNicknameError]=useState('');
  const [busy,setBusy]=useState(false),[error,setError]=useState('');
  const [uncertain,setUncertain]=useState(false),[registered,setRegistered]=useState(false);
  const [help,setHelp]=usePhoneView('guided-registration-help',false,{closeAtInitial:true});
  const lock=useRef(false),container=useRef<HTMLElement>(null),mounted=useRef(true);
  const requestVersion=useRef(0);
  const sms=useRegistrationSms(data.phone);
  const [smsStatus,setSmsStatus]=useState<boolean|null>(null);
  async function loadSms(){
    setSmsStatus(null);
    try{const status=await api.request<{enabled:boolean}>('/auth/registration-sms');if(mounted.current)setSmsStatus(status.enabled);}
    catch{if(mounted.current)setSmsStatus(null);}
  }
  useEffect(()=>{mounted.current=true;void loadSms();return()=>{mounted.current=false;};},[]);
  async function loadCatalog(){
    setCatalogLoading(true);setCatalogError(false);
    try{const [cs,ps]=await Promise.all([api.getCities(),api.getProfessions()]) as [City[],Profession[]];if(mounted.current){setCities(cs.filter(x=>x.isActive));setProfessions(ps);}}
    catch{if(mounted.current)setCatalogError(true);}
    finally{if(mounted.current)setCatalogLoading(false);}
  }
  useEffect(()=>{void loadCatalog();},[lang]);
  useEffect(()=>{
    const reveal=()=>{const active=document.activeElement;if(active instanceof HTMLElement&&container.current?.contains(active))active.scrollIntoView({block:'center'});};
    window.visualViewport?.addEventListener('resize',reveal);
    return()=>window.visualViewport?.removeEventListener('resize',reveal);
  },[]);
  useEffect(()=>{
    setError('');
    container.current?.scrollIntoView({block:'start'});
    const timer=setTimeout(()=>container.current?.querySelector<HTMLInputElement>('input:not([type=checkbox]),textarea')?.focus({preventScroll:true}),100);
    return()=>clearTimeout(timer);
  },[step]);
  async function prepare(){
    const version=++requestVersion.current;
    setPreparing(true);setPreparation(null);setAccepted(false);setTopAccepted(false);setError('');
    try{
      const value=await api.request<Preparation>('/auth/craftsman/guided/prepare',{method:'POST',body:JSON.stringify({cityId:data.cityId,professionId:data.professionId})});
      if(mounted.current&&version===requestVersion.current){
        if(value.termsVersion!==FINANCIAL_TERMS_VERSION)throw Error('Terms changed');
        setPreparation(value);
      }
    }catch{if(mounted.current&&version===requestVersion.current)setError(c.unavailable);}
    finally{if(mounted.current&&version===requestVersion.current)setPreparing(false);}
  }
  useEffect(()=>{if(step===8&&!uncertain&&!registered)void prepare();return()=>{requestVersion.current++;};},[step,data.cityId,data.professionId]);
  const update=<K extends keyof RegistrationFields>(key:K,value:RegistrationFields[K])=>{if(key==='name')setNicknameError('');setData(prev=>({...prev,[key]:value}));};
  const valid=(s:number)=>s===0?!!data.name.trim()&&data.name.length<=150:s===1?/^\+[1-9]\d{7,14}$/.test(data.phone.trim()):s===2?data.password.length>=12&&data.password.length<=128&&data.password===repeat:s===3?cities.some(x=>x.id===data.cityId):s===4?professions.some(x=>x.id===data.professionId):s===5?data.description.length<=4000&&(!data.photoUrl||/^https:\/\//i.test(data.photoUrl)):s===7?smsStatus!==null&&(!(smsStatus||sms.enabled)||!!sms.proof):true;
  const next=()=>{
    if(step===1){
      const phone=container.current?.querySelector<HTMLInputElement>('#guided-account-phone')?.value??data.phone;
      update('phone',phone);
      if(!/^\+[1-9]\d{7,14}$/.test(phone.trim())){setError(c.required);return;}
      onStep(2);return;
    }
    if(step===2){
      const password=container.current?.querySelector<HTMLInputElement>('#guided-password')?.value??data.password;
      const confirmation=container.current?.querySelector<HTMLInputElement>('#guided-password-confirmation')?.value??repeat;
      update('password',password);setRepeat(confirmation);
      if(password!==confirmation||password.length<12||password.length>128){setError(password!==confirmation?c.mismatch:c.required);return;}
      onStep(3);return;
    }
    if(!valid(step)){setError(step===2&&data.password!==repeat?c.mismatch:c.required);return;}onStep(step+1);};
  const normal=()=>{if(lock.current||uncertain||registered)return;onStandard(transferableRegistrationFields(data));};
  async function checkResult(){
    if(!preparation?.token)return;
    setBusy(true);
    try{
      const result=await api.request<{registered:boolean}>('/auth/craftsman/guided/result',{method:'POST',body:JSON.stringify({token:preparation.token})});
      if(result.registered){
        setRegistered(true);
        try{await api.getMe();api.setBrowserSession(true);await onComplete();}catch{setError(c.saved);}
      }else setError(c.unknown);
    }catch{setError(c.unknown);}
    finally{if(mounted.current)setBusy(false);}
  }
  async function submit(){
    if(lock.current||uncertain||registered||!preparation?.token||preparation.price.amountMinor!==0||!accepted||preparation.termsVersion!==FINANCIAL_TERMS_VERSION)return;
    for(let s=0;s<8;s++)if(!valid(s)){onStep(s);setError(c.required);return;}
    lock.current=true;setBusy(true);setError('');
    const proof=sms.proof;
    try{
      const result=await api.request<{sessionEstablished?:boolean}>('/auth/craftsman/register',{method:'POST',headers:{'X-Master-Boy-Registration':preparation.token},body:JSON.stringify({...data,phone:data.phone.trim(),paid:false,photos:data.photoUrl.trim()?[{url:data.photoUrl.trim()}]:[],registrationSmsProof:proof,registrationTermsAccepted:accepted,top15TermsAccepted:topAccepted,financialTermsVersion:preparation.termsVersion})});
      setRegistered(true);sms.submitted();update('password','');setRepeat('');
      if(result.sessionEstablished!==true){setError(c.saved);return;}
      api.setBrowserSession(true);await onComplete();
    }catch(err:any){
      if(err.code?.startsWith('REFERRAL_')){setError(referralError(lang,err.code));return;}
      if(err.code==='NICKNAME_TAKEN'){setNicknameError(nameChoiceCopy[lang].taken);onStep(0);return;}
      sms.handleError(err);
      if(err.code==='GUIDED_REGISTRATION_PRICE_CHANGED'){setPreparation(null);setError(c.paid);}
      else if(err.code?.startsWith('REGISTRATION_SMS_')){void loadSms();setError(registrationSmsError(lang,err)||c.unavailable);onStep(7);}
      else if(err.status&&err.status<500&&err.code!=='GUIDED_COMPLETED'&&err.code!=='GUIDED_IN_PROGRESS')setError(c.unavailable);
      else{setUncertain(true);setError(c.unknown);await checkResult();}
    }finally{lock.current=false;if(mounted.current)setBusy(false);}
  }
  const terms=termsFor(lang);
  const edit=(index:number)=>{setAccepted(false);setTopAccepted(false);onStep(index);};
  return <section ref={container} className="mb-guided-registration min-w-0 space-y-4 rounded-2xl border border-cyan-700 bg-slate-900 p-3 text-base text-slate-100" aria-label={c.title}>
    <header className="flex items-center gap-3"><img src="/images/jarvis-avatar.png" alt="" width={40} height={40} className="h-10 w-10 rounded-full"/><div><h2 className="font-bold">{c.title}</h2><p className="text-sm text-cyan-200">jarvis · {step+1} / 9</p></div></header>
    {nicknameError&&<p role="alert">{nicknameError}</p>}
    {error&&<p role="alert" className="rounded-xl border border-rose-400 p-3 text-rose-200">{error}</p>}
    {/* Reuse the public chat's provider, quota, retention and privacy boundaries.
        Registration fields and proofs are never passed into the chat. */}
    {help?<PublicJarvisChat lang={lang} open={help} onClose={()=>setHelp(false)}/>:<>
      <h3 className="text-lg font-bold" tabIndex={-1}>{step===0?c.intro:c.steps[step]}</h3>
      {(step===1||step===2||step===7)&&<p className="text-sm text-cyan-200">{c.private}</p>}
      <fieldset disabled={busy||uncertain||registered} className="min-w-0 space-y-3">
        {step===0&&<><input aria-label={c.steps[0]} className={field} value={data.name} maxLength={150} autoComplete="name" onChange={e=>update('name',e.target.value)}/><CraftsmanNameChoices lang={lang} onSelect={name=>update('name',name)}/></>}
        {step===1&&<input id="guided-account-phone" name="username" aria-label={c.steps[1]} className={field} type="tel" inputMode="tel" autoComplete="username" defaultValue={data.phone} onChange={e=>update('phone',e.target.value)}/>}
        {step===2&&<><GuidedPasswordField lang={lang} label={c.password} id="guided-password" value={data.password} minLength={12} onChange={value=>update('password',value)}/><GuidedPasswordField lang={lang} label={c.repeat} id="guided-password-confirmation" value={repeat} onChange={setRepeat}/></>}
        {(step===3||step===4)&&<>
          {catalogLoading?<p role="status">{c.busy}</p>:catalogError?<button type="button" className={button} onClick={()=>void loadCatalog()}>{c.retry}</button>:<div role="group" aria-label={c.steps[step]} className="grid grid-cols-1 gap-2 sm:grid-cols-2">{(step===3?cities:professions).map(item=><button key={item.id} type="button" aria-pressed={(step===3?data.cityId:data.professionId)===item.id} className={`${button} text-left aria-pressed:border-cyan-300 aria-pressed:bg-cyan-950`} onClick={()=>update(step===3?'cityId':'professionId',item.id)}>{item.name}</button>)}</div>}
        </>}
        {step===5&&<><label className="block">{c.description}<textarea className={field} value={data.description} maxLength={4000} onChange={e=>update('description',e.target.value)}/></label><label className="block">{c.photo}<input className={field} type="url" value={data.photoUrl} onChange={e=>update('photoUrl',e.target.value)}/></label></>}
        {step===6&&<><label className="flex items-center gap-3"><input type="checkbox" checked={data.phoneVisible} onChange={e=>update('phoneVisible',e.target.checked)}/>{c.visible}</label>{Object.entries(data.workingHours).map(([day,hours],i)=><div key={day} className="space-y-2 rounded-xl border border-slate-700 p-2"><label className="flex items-center gap-2"><input type="checkbox" checked={hours!==null} onChange={e=>update('workingHours',{...data.workingHours,[day]:e.target.checked?'09:00-18:00':null})}/>{c.days[i]}{hours===null&&` · ${c.closed}`}</label>{hours!==null&&<div className="grid grid-cols-2 gap-2"><input aria-label={`${c.days[i]} ${c.hours} 1`} type="time" className={field} value={hours.slice(0,5)} onChange={e=>update('workingHours',{...data.workingHours,[day]:e.target.value+'-'+hours.slice(6)})}/><input aria-label={`${c.days[i]} ${c.hours} 2`} type="time" className={field} value={hours.slice(6)} onChange={e=>update('workingHours',{...data.workingHours,[day]:hours.slice(0,5)+'-'+e.target.value})}/></div>}</div>)}</>}
        {step===7&&(smsStatus===null?<><p>{c.unavailable}</p><button type="button" className={button} onClick={()=>void loadSms()}>{c.retry}</button></>:(smsStatus||sms.enabled)?<RegistrationSmsControl key={data.phone} lang={lang} phone={data.phone} purpose="craftsman" proof={sms.proof} onProof={sms.setProof} disabled={busy}/>:<p>{c.smsOff}</p>)}
        {step===8&&<>
          <ReferralRegistrationField lang={lang} value={data.referralCode} onChange={value=>update('referralCode',value)}/>
          <div className="space-y-2">{c.steps.slice(0,8).map((label,i)=><div key={label} className="flex min-w-0 items-start justify-between gap-2 border-b border-slate-700 pb-2"><div className="min-w-0"><p className="font-semibold">{label}</p><p className="break-words text-sm text-slate-300">{i===0?data.name:i===1?data.phone:i===2?'••••••••••••':i===3?cities.find(x=>x.id===data.cityId)?.name:i===4?professions.find(x=>x.id===data.professionId)?.name:i===5?`${data.description} ${data.photoUrl}`:i===6?Object.values(data.workingHours).map((v,j)=>`${c.days[j]}: ${v||c.closed}`).join(' · '):'✓'}</p></div><button type="button" className={button} onClick={()=>edit(i)}>{c.edit}</button></div>)}</div>
          {preparing?<p role="status">{c.busy}</p>:preparation?<>
            <p className="font-bold">{c.price}: {(preparation.price.amountMinor/100).toFixed(2)} {preparation.price.currency}</p>
            {preparation.price.amountMinor>0?<p>{c.paid}</p>:<>
              <p>{c.automatic}</p>
              <details><summary className={button}>{c.readTerms}</summary><div className="space-y-3 py-3"><h4>{terms.title}</h4><p>{terms.introduction}</p>{terms.sections.map(([heading,body])=><div key={heading}><h5 className="font-bold">{heading}</h5><p>{body}</p></div>)}</div></details>
              <label className="flex items-start gap-3"><input className="mt-1" type="checkbox" checked={accepted} onChange={e=>setAccepted(e.target.checked)}/>{c.accept}</label>
              {preparation.offer&&preparation.disclosureConfigured&&<label className="flex items-start gap-3"><input className="mt-1" type="checkbox" checked={topAccepted} onChange={e=>setTopAccepted(e.target.checked)}/>{c.topAccept}</label>}
            </>}
          </>:<button type="button" className={button} onClick={()=>void prepare()}>{c.retry}</button>}
        </>}
      </fieldset>
      {(uncertain||registered)?<div className="grid gap-2"><button type="button" className={button} disabled={busy} onClick={()=>void checkResult()}>{c.retry}</button><button type="button" className={button} onClick={onLogin}>{c.login}</button></div>:<div className="grid gap-2">
        {step<8?<button type="button" className={`${button} bg-emerald-700`} onClick={next}>{c.next}</button>:<button type="button" className={`${button} bg-emerald-700`} aria-busy={busy} disabled={busy||preparing||!preparation?.token||!accepted||preparation.price.amountMinor!==0||(sms.enabled&&!sms.proof)} onClick={()=>void submit()}>{busy?c.busy:c.finish}</button>}
        {step===5&&<button type="button" className={button} onClick={()=>{update('description','');update('photoUrl','');onStep(6);}}>{c.skip}</button>}
        <button type="button" className={button} disabled={busy} onClick={()=>step>0?onStep(step-1):normal()}>{c.back}</button>
      </div>}
    </>}
    <div className="grid gap-2 sm:grid-cols-2"><button type="button" className={button} disabled={busy} onClick={()=>setHelp(true)}>{c.help}</button><button type="button" className={button} disabled={busy||uncertain||registered} onClick={normal}>{c.normal}</button></div>
  </section>;
}
