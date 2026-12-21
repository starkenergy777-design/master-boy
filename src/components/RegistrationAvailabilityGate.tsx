import {useEffect,useState} from 'react';
import type {ReactNode} from 'react';
import {api} from '../api.js';
import type {Language} from '../types.js';

const copy={
 ka:{loading:'რეგისტრაციის სტატუსი მოწმდება…',paused:'ახალი რეგისტრაციები დროებით გამორთულია.',unavailable:'რეგისტრაციის სტატუსი ვერ გადამოწმდა.',retry:'ხელახლა შემოწმება',back:'უკან'},
 ru:{loading:'Проверяем статус регистрации…',paused:'Новая регистрация временно отключена.',unavailable:'Не удалось проверить статус регистрации.',retry:'Проверить снова',back:'Назад'},
 en:{loading:'Checking registration status…',paused:'New registrations are temporarily disabled.',unavailable:'Registration status could not be verified.',retry:'Check again',back:'Back'},
} as const;

export function RegistrationAvailabilityGate({lang,onBack,children}:{lang:Language;onBack?:()=>void;children:ReactNode}){
 const [state,setState]=useState<'loading'|'open'|'paused'|'unavailable'>('loading');
 const [attempt,setAttempt]=useState(0);
 const t=copy[lang];
 useEffect(()=>{
  const request=new AbortController();
  api.request<{paused:boolean}>('/public/registration-status',{signal:request.signal,cache:'no-store'})
   .then(value=>{if(!request.signal.aborted)setState(typeof value?.paused==='boolean'?(value.paused?'paused':'open'):'unavailable');})
   .catch(()=>{if(!request.signal.aborted)setState('unavailable');});
  return()=>request.abort();
 },[attempt]);
 if(state==='open')return <>{children}</>;
 return <section className="space-y-3 p-4" data-registration-availability={state}>
  <p role={state==='loading'?'status':'alert'}>{t[state]}</p>
  {state!=='loading'&&<button type="button" className="min-h-11 rounded-lg border px-4" onClick={()=>{setState('loading');setAttempt(n=>n+1);}}>{t.retry}</button>}
  {onBack&&<button type="button" className="min-h-11 rounded-lg border px-4" onClick={onBack}>{t.back}</button>}
 </section>;
}
