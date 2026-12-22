import React, { useEffect, useRef, useState } from 'react';
import { api } from '../api.js';
import { useOnPageRefresh } from '../pageRefresh.js';
import type { Language } from '../types.js';

export const registrationSmsTitle = { ka:'SMS ვერიფიკაცია', ru:'Проверка по SMS', en:'SMS verification' };
const copy = {
  ka:{send:'SMS კოდის გაგზავნა',resend:'კოდის ხელახლა გაგზავნა',code:'SMS-ის 6-ციფრიანი კოდი',verify:'კოდის შემოწმება',verified:'ტელეფონის ნომერი დადასტურებულია',required:'რეგისტრაციამდე დაადასტურე ნომერი SMS კოდით.',unavailable:'SMS ვერიფიკაცია დროებით მიუწვდომელია. სცადე მოგვიანებით.',invalidPhone:'მიუთითე ქართული მობილურის ნომერი.',invalidCode:'კოდი არასწორია.',expired:'ვადა ამოიწურა ან მცდელობები ამოიწურა. მოითხოვე ახალი კოდი.',rate:'ზედმეტად ბევრი მოთხოვნა. ცოტა ხანში სცადე.',key:'GoSMS-ის API გასაღები',keySet:'გასაღები შენახულია',noKey:'გასაღები არ არის შენახული',save:'გასაღების შენახვა',enabled:'ჩართულია',disabled:'გამორთულია',toggleOn:'ჩართვა',toggleOff:'გამორთვა',saved:'შენახულია.',badKey:'GoSMS-მა გასაღები არ მიიღო. შეამოწმე გასაღები.',needKey:'ჯერ შეინახე GoSMS-ის გასაღები.',description:'ვრცელდება მხოლოდ ხელოსნის რეგისტრაციაზე, მათ შორის ჯარვისით. პაროლის აღდგენა ცალკე იმართება.'},
  ru:{send:'Отправить SMS-код',resend:'Отправить код ещё раз',code:'6-значный код из SMS',verify:'Проверить код',verified:'Номер подтверждён',required:'Подтвердите номер по SMS перед регистрацией.',unavailable:'Проверка по SMS временно недоступна. Попробуйте позже.',invalidPhone:'Укажите грузинский мобильный номер.',invalidCode:'Неверный код.',expired:'Код истёк или попытки закончились. Запросите новый код.',rate:'Слишком много запросов. Попробуйте чуть позже.',key:'API-ключ GoSMS',keySet:'Ключ сохранён',noKey:'Ключ не сохранён',save:'Сохранить ключ',enabled:'Включено',disabled:'Выключено',toggleOn:'Включить',toggleOff:'Выключить',saved:'Сохранено.',badKey:'GoSMS отклонил ключ. Проверьте ключ.',needKey:'Сначала сохраните ключ GoSMS.',description:'Только для регистрации мастеров, в том числе через Джарвиса. Восстановление пароля управляется отдельно.'},
  en:{send:'Send SMS code',resend:'Send code again',code:'6-digit SMS code',verify:'Verify code',verified:'Phone number verified',required:'Verify your phone by SMS before registering.',unavailable:'SMS verification is temporarily unavailable. Try again later.',invalidPhone:'Enter a Georgian mobile number.',invalidCode:'The code is incorrect.',expired:'The code expired or you ran out of attempts. Request a new code.',rate:'Too many requests. Try again shortly.',key:'GoSMS API key',keySet:'Key saved',noKey:'No key saved',save:'Save key',enabled:'On',disabled:'Off',toggleOn:'Enable',toggleOff:'Disable',saved:'Saved.',badKey:'GoSMS rejected the key. Check the key.',needKey:'Save the GoSMS key first.',description:'Only for craftsman registration, including via Jarvis. Password recovery is managed separately.'},
};
export function registrationSmsError(lang: Language, error: unknown): string | undefined {
  const c = copy[lang], code = (error as {code?:string})?.code;
  switch (code) {
    case 'REGISTRATION_SMS_REQUIRED': return c.required;
    case 'REGISTRATION_SMS_INVALID_PHONE': return c.invalidPhone;
    case 'REGISTRATION_SMS_INVALID_CODE': return c.invalidCode;
    case 'REGISTRATION_SMS_EXPIRED': return c.expired;
    case 'REGISTRATION_SMS_RATE_LIMIT': return c.rate;
    case 'REGISTRATION_SMS_DISABLED':
    case 'REGISTRATION_SMS_CANNOT_SEND':
    case 'REGISTRATION_SMS_LOW_BALANCE':
    case 'REGISTRATION_SMS_UNAVAILABLE': return c.unavailable;
    case 'REGISTRATION_SMS_INVALID_KEY':
    case 'REGISTRATION_SMS_INVALID_SETTINGS': return c.badKey;
    case 'REGISTRATION_SMS_KEY_REQUIRED': return c.needKey;
    case 'REGISTRATION_SMS_SETTINGS_CHANGED': return {ka:'პარამეტრები უკვე შეიცვალა. კიდევ სცადე.',ru:'Настройки изменились. Попробуйте ещё раз.',en:'Settings changed. Try again.'}[lang];
  }
}
const sendJson = <T,>(path: string, body: Record<string, unknown>, method = 'POST') =>
  api.request<T>(path,{method,body:JSON.stringify(body)});

function canonical(raw: string) {
  const digits = raw.replace(/\D/g,'');
  return /^5\d{8}$/.test(digits) ? '995' + digits : digits;
}
export type RegistrationSmsPurpose='craftsman'|'restaurant'|'event-hall'|'event-organizer'|'event-both';
const registrationSmsPath=(purpose:RegistrationSmsPurpose)=>'/auth/registration-sms'+(purpose==='craftsman'?'':'?purpose='+encodeURIComponent(purpose));
export function useRegistrationSms(phone: string,purpose:RegistrationSmsPurpose='craftsman') {
  type Config={purpose:RegistrationSmsPurpose;enabled:boolean;loading:boolean;error:boolean};
  const [config,setConfig]=useState<Config>({purpose,enabled:false,loading:true,error:false});
  const [verification,setVerification]=useState<{purpose:RegistrationSmsPurpose;phone:string;proof:string}>();
  const currentPurpose=useRef(purpose);
  currentPurpose.current=purpose;
  const configGeneration=useRef(0);
  useEffect(() => {
    const controller=new AbortController();
    const generation=++configGeneration.current;
    setConfig({purpose,enabled:false,loading:true,error:false});
    void api.request<{enabled:boolean}>(registrationSmsPath(purpose),{signal:controller.signal,cache:'no-store'})
      .then(r=>{
        if(typeof r?.enabled!=='boolean')throw new Error('Invalid SMS configuration');
        if(!controller.signal.aborted&&generation===configGeneration.current)
          setConfig({purpose,enabled:r.enabled,loading:false,error:false});
      }).catch(()=>{
        if(!controller.signal.aborted&&generation===configGeneration.current)
          setConfig({purpose,enabled:false,loading:false,error:true});
      });
    return ()=>controller.abort();
  },[purpose]);
  const number=canonical(phone);
  async function refresh() {
    const generation=++configGeneration.current;
    if(currentPurpose.current===purpose)setConfig(previous=>({...previous,purpose,loading:true,error:false}));
    try{
      const r=await api.request<{enabled:boolean}>(registrationSmsPath(purpose),{cache:'no-store'});
      if(typeof r?.enabled!=='boolean')throw new Error('Invalid SMS configuration');
      if(currentPurpose.current===purpose&&generation===configGeneration.current)
        setConfig({purpose,enabled:r.enabled,loading:false,error:false});
      return r.enabled;
    }catch(error){
      if(currentPurpose.current===purpose&&generation===configGeneration.current)
        setConfig({purpose,enabled:false,loading:false,error:true});
      throw error;
    }
  }
  return {
    refresh,enabled:config.purpose===purpose&&config.enabled,loading:config.purpose!==purpose||config.loading,
    error:config.purpose===purpose&&config.error,
    proof: verification?.purpose===purpose&&verification.phone===number?verification.proof:undefined,
    setProof: (proof:string)=>setVerification(proof?{purpose,phone:number,proof}:undefined),
    handleError: (error:unknown)=>{
      if((error as {code?:string})?.code==='REGISTRATION_SMS_REQUIRED'&&currentPurpose.current===purpose){
        ++configGeneration.current;
        setConfig({purpose,enabled:true,loading:false,error:false});setVerification(undefined);
      }
    },
    submitted: ()=>setVerification(undefined),
  };
}

const button = 'rounded-xl border border-slate-600 px-3 py-2 font-semibold text-slate-100 disabled:opacity-50';
const input = 'min-w-0 w-full rounded-xl border border-slate-600 bg-slate-950 px-3 py-2 text-slate-100';
export function useSmsResendTimer(){
  const [until,setUntil]=useState(0),[clock,setClock]=useState(Date.now);
  useEffect(()=>{
    if(!until)return;
    const tick=()=>setClock(Date.now());
    const timer=setInterval(tick,1000);tick();
    return ()=>clearInterval(timer);
  },[until]);
  const seconds=Math.max(0,Math.ceil((until-clock)/1000));
  const label=Math.floor(seconds/60)+':'+String(seconds%60).padStart(2,'0');
  return {seconds,label,start:(value=600)=>{const now=Date.now();setClock(now);setUntil(now+value*1000);}};
}
export function RegistrationSmsControl({lang,phone,purpose,proof,onProof,disabled}: {
  lang:Language;phone:string;purpose:RegistrationSmsPurpose;proof?:string;onProof:(proof:string)=>void;disabled?:boolean;
}) {
  const c=copy[lang], [challenge,setChallenge]=useState(''), [code,setCode]=useState('');
  const [error,setError]=useState(''), [busy,setBusy]=useState(false);
  const lock=useRef(false);
  const resend=useSmsResendTimer();
  async function act(verify: boolean) {
    if (lock.current || disabled || (!verify&&resend.seconds>0)) return;
    lock.current=true;setBusy(true);setError('');
    try {
      if (verify) {
        const r=await sendJson<{proof:string}>('/auth/registration-sms/verify',{challengeId:challenge,code});
        setChallenge('');setCode('');onProof(r.proof);
      } else {
        const r=await sendJson<{challengeId:string}>('/auth/registration-sms/send',{phone,purpose});
        setChallenge(r.challengeId);setCode('');resend.start();
      }
    } catch (err) {
      if ((err as {code?:string})?.code==='REGISTRATION_SMS_EXPIRED') {setChallenge('');setCode('');}
      const seconds=(err as {data?:{retryAfterSeconds?:number}})?.data?.retryAfterSeconds;
      if(!verify&&typeof seconds==='number'&&Number.isFinite(seconds)&&seconds>0)resend.start(seconds);
      setError(registrationSmsError(lang,err) ?? c.unavailable);
    } finally { lock.current=false;setBusy(false); }
  }
  return <section aria-label={registrationSmsTitle[lang]} className="min-w-0 space-y-2 rounded-xl border border-slate-700 p-3">
    {proof ? <p className="text-emerald-300" role="status">{c.verified}</p> : <>
      <p>{c.required}</p>
      <button type="button" className={button} disabled={busy||disabled||resend.seconds>0} onClick={()=>void act(false)}>{challenge?c.resend:c.send}</button>
      {resend.seconds>0&&<p>{{ka:'ხელახლა გაგზავნამდე',ru:'Повторная отправка через',en:'Resend in'}[lang]} {resend.label}</p>}
      {challenge&&<div className="space-y-2">
        <label className="block">{c.code}<input className={input} inputMode="numeric" autoComplete="one-time-code" value={code}
          onChange={e=>setCode(e.target.value.replace(/\D/g,'').slice(0,6))} maxLength={6} disabled={busy||disabled} /></label>
        <button type="button" className={button} disabled={busy||disabled||code.length!==6} onClick={()=>void act(true)}>{c.verify}</button>
      </div>}
    </>}
    {error&&<p role="alert" className="text-rose-300">{error}</p>}
  </section>;
}

type AdminStatus={enabled:boolean;keyConfigured:boolean};
export function RegistrationSmsAdmin({lang,purpose='craftsman'}: {lang:Language;purpose?:'craftsman'|'restaurant'|'recovery'}) {
  const restaurant=purpose==='restaurant';
  const recovery=purpose==='recovery';
  const path=restaurant?'/admin/restaurants/registration-sms':recovery?'/admin/registration-sms/recovery':'/admin/registration-sms';
  const recoveryLabel={ka:'პაროლის აღდგენა SMS-ით',ru:'Восстановление пароля по SMS',en:'SMS password recovery'}[lang];
  const recoveryDescription={
    ka:'მოქმედებს დაშვებულ ანგარიშებზე, სუპერ ადმინისტრატორის გარდა. რეგისტრაციის SMS არ იცვლება.',
    ru:'Для подходящих аккаунтов, кроме суперадминистратора. Не влияет на SMS при регистрации.',
    en:'For eligible accounts except super admins. Does not change registration SMS.'
  }[lang];
  const restaurantDescription={
    ka:'მხოლოდ რესტორნებისა და საცხობების რეგისტრაციისთვის. გამოიყენება არსებული GoSMS გასაღები და საერთო ბალანსის დაცვა. ხელოსნების SMS და პაროლის აღდგენა უცვლელია.',
    ru:'Только для регистрации ресторанов и пекарен. Используются общий ключ GoSMS и защита баланса. SMS мастеров и восстановление пароля не меняются.',
    en:'Only for restaurant and bakery registration. Uses the existing GoSMS key and shared balance protection. Craftsman SMS and password recovery are unchanged.'
  }[lang];
  const c=copy[lang], [status,setStatus]=useState<AdminStatus>(), [key,setKey]=useState('');
  const [busy,setBusy]=useState(false), [saved,setSaved]=useState(false), [error,setError]=useState(''),[keyEditing,setKeyEditing]=useState(true);
  const lock=useRef(false);
  function load() {
    return api.request<AdminStatus>(path).then(setStatus).catch(e=>setError(registrationSmsError(lang,e)??c.unavailable));
  }
  useEffect(()=>{void load();},[path]);
  useOnPageRefresh(()=>{if(!lock.current)void load();});
  async function update(enabled?: boolean, apiKey?: string) {
    if(lock.current)return;
    lock.current=true;setBusy(true);setError('');setSaved(false);
    try {
      const r=await sendJson<AdminStatus>(path,{enabled,...(apiKey?{apiKey}:{})},'PUT');
      setStatus(r);if(apiKey){setKey('');setKeyEditing(false);}setSaved(true);
    } catch (e) {
      if ((e as {code?:string})?.code==='REGISTRATION_SMS_SETTINGS_CHANGED') void load();
      setError(registrationSmsError(lang,e)??(e as Error)?.message??c.unavailable);}
    finally{lock.current=false;setBusy(false);}
  }
  return <div className="min-w-0 space-y-3">
    <p>{recovery?recoveryDescription:restaurant?restaurantDescription:c.description}</p>
    {status&&<>
      {!recovery&&<p>{status.keyConfigured?c.keySet:c.noKey}</p>}
      {!restaurant&&!recovery&&!keyEditing&&<button type="button" className={button} disabled={busy} onClick={()=>setKeyEditing(true)}>{lang==='ka'?'გასაღების შეცვლა':lang==='ru'?'Изменить ключ':'Change key'}</button>}{!restaurant&&!recovery&&keyEditing&&<><label className="block">{c.key}<input className={input} type="password" value={key} autoComplete="new-password"
        maxLength={256} spellCheck={false} disabled={busy} onChange={e=>setKey(e.target.value)} /></label>
      <button type="button" className={button} disabled={busy||!key.trim()} onClick={()=>void update(undefined,key.trim())}>{c.save}</button></>}
      <button type="button" role="switch" aria-label={recovery?recoveryLabel:undefined} aria-checked={status.enabled} className={button+' block'} disabled={busy||(!recovery&&!status.enabled&&!status.keyConfigured)}
        onClick={()=>void update(!status.enabled)}>{status.enabled?c.toggleOff:c.toggleOn} · {status.enabled?c.enabled:c.disabled}</button>
    </>}
    {saved&&<p role="status" className="text-emerald-300">{c.saved}</p>}
    {error&&<p role="alert" className="text-rose-300">{error}</p>}
  </div>;
}
