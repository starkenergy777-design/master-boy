import {useEffect,useState} from 'react';
import {api} from '../api.js';
import type {Language} from '../types.js';
import {guidedCopy,guidedOutcomeReason} from '../guidedRegistration.js';
import {formatLocalizedDateTime} from '../i18n.js';
type Outcome={status:'ACTIVATED'|'NOT_ACTIVATED';reason?:string;expiresAt?:string};
export function GuidedRegistrationResult({lang,onHelp}:{lang:Language;onHelp:()=>void}){
  const [result,setResult]=useState<Outcome|null>(null);
  useEffect(()=>{let live=true;void api.request<Outcome|null>('/craftsmen/me/guided-result').then(value=>{if(live)setResult(value);}).catch(()=>{});return()=>{live=false;};},[]);
  if(!result)return null;
  const c=guidedCopy[lang];
  return <section aria-label={c.title} className="space-y-2 rounded-xl border border-cyan-600 bg-slate-950 p-3 text-sm text-slate-100">
    <p className="flex items-center gap-2 font-bold"><img src="/images/jarvis-avatar.png" alt="" width={28} height={28} className="h-7 w-7 rounded-full"/>jarvis</p>
    <p role="status">{result.status==='ACTIVATED'?c.activated:c.notActivated}</p>
    {result.status==='ACTIVATED'&&result.expiresAt?<p>{c.until}: {formatLocalizedDateTime(lang,result.expiresAt)}</p>:<p>{guidedOutcomeReason(lang,result.reason)}</p>}
    <button type="button" onClick={onHelp} className="min-h-12 rounded-xl border border-cyan-500 px-3 py-2 font-semibold text-cyan-100">{c.help}</button>
  </section>;
}
