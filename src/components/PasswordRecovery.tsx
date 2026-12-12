import React,{useEffect,useRef,useState} from 'react';
import {api} from '../api.js';
import type {Language} from '../types.js';
import {registrationSmsError,useSmsResendTimer} from './RegistrationSms.js';

const words={
 ka:{title:'პაროლი დაგავიწყდა?',heading:'პაროლის აღდგენა',back:'შესვლაზე დაბრუნება',phone:'ანგარიშის ტელეფონის ნომერი',send:'SMS კოდის მოთხოვნა',retry:'კოდის ხელახლა მოთხოვნა',notice:'თუ ამ ნომერზე SMS-ით აღდგენა შესაძლებელია, კოდს მიიღებ. სუპერ ადმინისტრატორის ანგარიშზე SMS-ით აღდგენა არ მოქმედებს.',code:'SMS-ის 6-ციფრიანი კოდი',verify:'კოდის შემოწმება',password:'ახალი პაროლი (მინიმუმ 12 სიმბოლო)',confirm:'გაიმეორე ახალი პაროლი',save:'ახალი პაროლის შენახვა',mismatch:'პაროლები არ ემთხვევა.',invalidPassword:'პაროლი უნდა იყოს 12-დან 128 სიმბოლომდე.',saved:'პაროლი შეიცვალა. შედი ახალი პაროლით.',unavailable:'SMS-ით პაროლის აღდგენა ახლა მიუწვდომელია.',wait:'ხელახლა მოთხოვნამდე', expired:'კოდი ამოიწურა. ახალი კოდი მოითხოვე.'},
 ru:{title:'Забыли пароль?',heading:'Восстановление пароля',back:'Вернуться ко входу',phone:'Номер телефона аккаунта',send:'Запросить SMS-код',retry:'Запросить код снова',notice:'Если для этого номера доступно восстановление по SMS, вы получите код. Для суперадминистратора SMS-восстановление недоступно.',code:'6-значный код из SMS',verify:'Проверить код',password:'Новый пароль (не менее 12 символов)',confirm:'Повторите новый пароль',save:'Сохранить новый пароль',mismatch:'Пароли не совпадают.',invalidPassword:'Пароль должен содержать от 12 до 128 символов.',saved:'Пароль изменён. Войдите с новым паролем.',unavailable:'Восстановление по SMS сейчас недоступно.',wait:'Повторный запрос через',expired:'Код истёк. Запросите новый.'},
 en:{title:'Forgot password?',heading:'Reset password',back:'Back to sign-in',phone:'Account phone number',send:'Request SMS code',retry:'Request a new code',notice:'If this number is eligible for SMS recovery, you’ll receive a code. SMS recovery is unavailable for super administrator accounts.',code:'6-digit SMS code',verify:'Verify code',password:'New password (at least 12 characters)',confirm:'Repeat new password',save:'Save new password',mismatch:'The passwords do not match.',invalidPassword:'Use between 12 and 128 characters.',saved:'Password changed. Sign in with your new password.',unavailable:'SMS password recovery is currently unavailable.',wait:'Retry in',expired:'This code has expired. Request a new one.'},
};
export const forgotPasswordTitle=(lang:Language)=>words[lang].title;
export const passwordRecoveryDone=(lang:Language)=>words[lang].saved;
export function PasswordRecovery({lang,initialPhone,onBack,onDone}:{lang:Language;initialPhone:string;onBack:()=>void;onDone:()=>void}) {
  const c=words[lang], [phone,setPhone]=useState(initialPhone), [available,setAvailable]=useState<boolean|null>(null);
  const [challenge,setChallenge]=useState(''), [proof,setProof]=useState(''),[code,setCode]=useState('');
  const [password,setPassword]=useState(''),[confirmation,setConfirmation]=useState('');
  const [busy,setBusy]=useState(false),[error,setError]=useState('');
  const locked=useRef(false);
  const resend=useSmsResendTimer();
  useEffect(()=>{
    const controller=new AbortController();
    void api.request<{enabled:boolean}>('/auth/password/recovery',{signal:controller.signal})
      .then(r=>{if(!controller.signal.aborted)setAvailable(r.enabled);})
      .catch(()=>{if(!controller.signal.aborted)setAvailable(false);});
    return ()=>controller.abort();
  },[]);
  async function action(step:'send'|'verify'|'finish'){
    if(locked.current||!available||(step==='send'&&resend.seconds>0))return;
    if(step==='finish'&&password!==confirmation){setError(c.mismatch);return;}
    if(step==='finish'&&(password.length<12||password.length>128)){setError(c.invalidPassword);return;}
    locked.current=true;setBusy(true);setError('');
    try {
      const body=step==='send'?{phone}:step==='verify'?{challengeId:challenge,code}:{phone,proof,password};
      const r=await api.request<{challengeId?:string;proof?:string;success?:boolean}>('/auth/password/recovery/'+step,{method:'POST',body:JSON.stringify(body)});
      if(step==='send'&&r.challengeId){setCode('');setChallenge(r.challengeId);resend.start();}
      else if(step==='verify'&&r.proof){setProof(r.proof);setCode('');}
      else if(step==='finish'&&r.success){setPassword('');setConfirmation('');onDone();}
      else setError(c.unavailable);
    }catch(e){
      const err=e as {code?:string};
      if(err.code==='REGISTRATION_SMS_EXPIRED'||err.code==='REGISTRATION_SMS_REQUIRED'){
        setChallenge('');setProof('');setCode('');setPassword('');setConfirmation('');setError(c.expired);
      } else setError(registrationSmsError(lang,e)??c.unavailable);
    }finally{locked.current=false;setBusy(false);}
  }
  const button='rounded-xl border border-slate-600 py-3 px-4 text-slate-100 text-base disabled:opacity-50';
  const input='block w-full min-w-0 bg-slate-950 rounded-xl border border-slate-700 px-3 py-2 text-slate-100 text-base';
  return <section aria-label={c.heading} className="min-w-0 space-y-4">
    <h3 className="text-xl font-bold">{c.heading}</h3>
    {available===false&&<p role="status">{c.unavailable}</p>}
    <form onSubmit={e=>{e.preventDefault();void action(proof?'finish':challenge?'verify':'send');}} className="min-w-0 space-y-3">
      <label className="block">{c.phone}
        <input className={input} value={phone} maxLength={32} type="tel" autoComplete="username" readOnly={Boolean(challenge||proof)}
          onChange={e=>setPhone(e.target.value)} disabled={busy} required />
      </label>
      {challenge&&<p role="status">{c.notice}</p>}
      {challenge&&!proof&&<label className="block">{c.code}
        <input className={input} value={code} inputMode="numeric" autoComplete="one-time-code" maxLength={6} required
          onChange={e=>setCode(e.target.value.replace(/\D/g,'').slice(0,6))} disabled={busy}/>
      </label>}
      {proof&&<>
        <label className="block">{c.password}<input className={input} type="password" autoComplete="new-password" required maxLength={128}
          value={password} onChange={e=>setPassword(e.target.value)} disabled={busy}/></label>
        <label className="block">{c.confirm}<input className={input} type="password" autoComplete="new-password" required maxLength={128}
          value={confirmation} onChange={e=>setConfirmation(e.target.value)} disabled={busy}/></label>
      </>}
      <button type="submit" className={button} disabled={busy||!available||(!proof&&(challenge?code.length!==6:resend.seconds>0))}>
        {proof?c.save:challenge?c.verify:c.send}
      </button>
      {challenge&&!proof&&<button type="button" className={button} disabled={busy||!available||resend.seconds>0} onClick={()=>void action('send')}>{c.retry}</button>}
      {!proof&&resend.seconds>0&&<p>{c.wait} {resend.label}</p>}
      {error&&<p className="text-rose-300" role="alert">{error}</p>}
    </form>
    <button type="button" className={button} onClick={onBack} disabled={busy}>{c.back}</button>
  </section>;
}
