import {SimpleReferralAdmin,SimpleReferralReviews} from './SimpleReferralAdmin.js';
import React,{useEffect,useRef,useState} from 'react';
import {api} from '../api.js';
import type {Language} from '../types.js';
import type {ReferralCampaign,ReferralScope} from '../../server/referral-types.js';
import {referralCopy,referralError,referralState,referralAdminLabels,referralSupportLabels} from './referralCopy.js';
import {referralButton,referralField} from './ReferralPanel.js';

type Review={id:string;name:string;phone:string;payment_id:string;net_minor:number};
type Group={id:string;campaign_id:string;code:string;status:string;name:string;phone:string;reserve_minor:number;current_reserve_minor:number;earned_at?:string};
type AdminData={simple?:{ready:boolean;enabled:boolean;pausedByFreeTariff?:boolean;participants:number;limit:number};migrationReady:boolean;identityReady:boolean;smsEnabled:boolean;campaigns:ReferralCampaign[];reviews:Review[];groups:Group[]};
const civil=(time:number)=>new Date(time+4*3600000).toISOString().slice(0,16);
const toInstant=(civil:string)=>new Date(civil+':00+04:00').toISOString();
const money=(v:string)=>{if(!/^\d+(?:\.\d{1,2})?$/.test(v))throw Error('INVALID');return Math.round(Number(v)*100);};
const button=referralButton;
export function ReferralAdminPanel({lang,cities,professions,locked,onOpenPrices}:{lang:Language;onOpenPrices?:()=>void;cities:{id:string;name:string}[];professions:{id:string;name:string}[];locked:boolean}){
  const t=referralCopy[lang],labels=referralAdminLabels[lang],support=referralSupportLabels[lang];const [open,setOpen]=useState(false),[data,setData]=useState<AdminData|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState('');
  const [start,setStart]=useState(()=>civil(Date.now()+10*60000)),[end,setEnd]=useState(()=>civil(Date.now()+30*86400000));
  const [budget,setBudget]=useState(''),[groupLimit,setGroupLimit]=useState('20'),[cost,setCost]=useState(''),[fixed,setFixed]=useState(''),[bonusCost,setBonusCost]=useState(''),[risk,setRisk]=useState('');
  const [confirmed,setConfirmed]=useState(false),[manual,setManual]=useState(true),[city,setCity]=useState(''),[profession,setProfession]=useState(''),[scopes,setScopes]=useState<ReferralScope[]>([]);
  const [notes,setNotes]=useState<Record<string,string>>({}),[verified,setVerified]=useState<Record<string,boolean>>({});
  const [budgets,setBudgets]=useState<Record<string,string>>({}),[days,setDays]=useState<Record<string,string>>({});
  const requestKeys=useRef<Record<string,string>>({});
  const load=async()=>{setData(await api.request<AdminData>('/admin/top15/referrals'));};
  useEffect(()=>{if(!open)return;let live=true;api.request<AdminData>('/admin/top15/referrals').then(v=>{if(live)setData(v);}).catch(()=>{if(live)setError(t.unavailable);});return()=>{live=false;};},[open,lang]);
  async function act(path:string,body:unknown,method='POST'){
    if(busy)return false;setBusy(true);setError('');try{await api.request(path,{method,body:JSON.stringify(body)});await load();return true;}catch(e:any){setError(referralError(lang,e.code));return false;}finally{setBusy(false);}
  }
  useEffect(()=>{const changed=()=>void load().catch(()=>{});window.addEventListener('mb-promotion-changed',changed);return()=>window.removeEventListener('mb-promotion-changed',changed);},[]);
  function add(){if(!city||!profession||scopes.some(s=>s.cityId===city&&s.professionId===profession))return;setScopes(s=>[...s,{cityId:city,professionId:profession}]);}
  function create(e:React.FormEvent){
    e.preventDefault();try{void act('/admin/top15/referrals',{startsAt:toInstant(start),endsAt:toInstant(end),budgetMinor:money(budget),groupLimit:Number(groupLimit),costBps:money(cost),fixedCostMinor:money(fixed),bonusCostMinor:money(bonusCost),riskBps:money(risk),costsConfirmed:confirmed,manualReview:manual,scopes});}catch{setError(t.unavailable);}
  }
  function topUp(c:ReferralCampaign){try{void act('/admin/top15/referrals/'+c.id+'/budget',{version:c.version,budgetMinor:money(budgets[c.id]||'')},'PATCH');}catch{setError(referralError(lang,'REFERRAL_CONFIG_INVALID'));}}
  async function compensate(g:Group){const key=requestKeys.current[g.id]||=crypto.randomUUID();if(await act('/admin/top15/referrals/groups/'+g.id+'/compensate',{days:Number(days[g.id]),reason:notes[g.id],requestKey:key})){delete requestKeys.current[g.id];setDays(values=>({...values,[g.id]:''}));}}
  const label=(text:string,child:React.ReactNode)=><label className="block min-w-0 space-y-1"><span className="block break-words font-medium">{text}</span>{child}</label>;
  if(open&&data?.simple?.ready)return <><SimpleReferralAdmin lang={lang} cities={cities} professions={professions} onOpenPrices={onOpenPrices} state={data.simple} locked={locked} onChanged={load}/><SimpleReferralReviews lang={lang} reviews={data.reviews} onChanged={load}/></>;
  return <details className="mb-referral-admin min-w-0 rounded-2xl border-2 border-slate-400 bg-slate-50 p-3 text-slate-950" onToggle={e=>setOpen(e.currentTarget.open)}>
    <summary className="cursor-pointer break-words text-base font-bold">{t.admin}</summary>
    {open&&!data?<p role="status">…</p>:open&&<div className="mt-3 min-w-0 space-y-4 text-sm leading-relaxed">
      <p>{t.terms}</p>
      <p>{labels.costNote}</p>
      {!!data&&(!data.migrationReady||!data.identityReady)&&<p role="status" className="break-words text-red-800">{t.missing}</p>}
      <button type="button" disabled={busy} className={button} onClick={()=>{setError('');void load().catch(()=>setError(t.unavailable));}}>{t.refresh}</button>
      {data?.campaigns.map(c=><article key={c.id} className="min-w-0 space-y-2 rounded-xl border-2 border-slate-400 bg-white p-3">
        <p className="font-bold">{t.status}: {referralState(lang,c.status)}</p>
        <p className="break-words">{t.reserved}: {(c.committedMinor/100).toFixed(2)} / {(c.budgetMinor/100).toFixed(2)} GEL · {t.groups}: {c.groups}/{c.groupLimit} · {t.rewards}: {c.rewards}</p>
        <p className="break-words">{labels.contribution}: {(c.contributionMinor/100).toFixed(2)} GEL · {labels.refunds}: {(c.refundedMinor/100).toFixed(2)} GEL</p>
        <p className="break-words">{support.funding}: {((data.groups||[]).filter(g=>g.campaign_id===c.id&&['RESERVED','AVAILABLE','FROZEN'].includes(g.status)).reduce((sum,g)=>sum+Math.max(0,(g.current_reserve_minor||g.reserve_minor)-g.reserve_minor),0)/100).toFixed(2)} GEL</p>
        <p className="break-words">{new Date(c.startsAt).toLocaleString(lang,{timeZone:'Asia/Tbilisi'})} — {new Date(c.endsAt).toLocaleString(lang,{timeZone:'Asia/Tbilisi'})}</p>
        <button type="button" disabled={busy||locked||!data.identityReady} className={button} onClick={()=>void act('/admin/top15/referrals/'+c.id+'/status',{version:c.version,status:c.status==='ACTIVE'?'PAUSED':'ACTIVE'},'PATCH')}>{c.status==='ACTIVE'?t.pause:t.activate}</button>
        <details><summary className="cursor-pointer font-semibold">{support.increase}</summary><div className="mt-2 space-y-2">{label(support.newBudget,<input type="number" step="0.01" min={(c.budgetMinor+1)/100} className={referralField} value={budgets[c.id]||''} onChange={e=>setBudgets(values=>({...values,[c.id]:e.target.value}))}/>)}<button type="button" className={button} disabled={busy||locked||Number(budgets[c.id]||0)<=c.budgetMinor/100} onClick={()=>topUp(c)}>{support.increase}</button></div></details>
      </article>)}
      <details className="min-w-0 rounded-xl border border-slate-400 p-3"><summary className="cursor-pointer font-bold">{t.create}</summary>
        <form onSubmit={create} className="mt-3 min-w-0 space-y-3">
          <div className="grid min-w-0 grid-cols-1 gap-3 sm:grid-cols-2">
            {label(t.start,<input type="datetime-local" required value={start} onChange={e=>setStart(e.target.value)} className={referralField}/>)}
            {label(t.end,<input type="datetime-local" required value={end} onChange={e=>setEnd(e.target.value)} className={referralField}/>)}
            {label(t.budget,<input type="number" required min="0.01" step="0.01" value={budget} onChange={e=>setBudget(e.target.value)} className={referralField}/>)}
            {label(t.limit,<input type="number" required min="1" max="20" step="1" value={groupLimit} onChange={e=>setGroupLimit(e.target.value)} className={referralField}/>)}
            {label(t.cost,<input type="number" required min="0" max="90" step="0.01" value={cost} onChange={e=>setCost(e.target.value)} className={referralField}/>)}
            {label(t.fixed,<input type="number" required min="0" step="0.01" value={fixed} onChange={e=>setFixed(e.target.value)} className={referralField}/>)}
            {label(t.bonusCost,<input type="number" required min="0" step="0.01" value={bonusCost} onChange={e=>setBonusCost(e.target.value)} className={referralField}/>)}
            {label(t.risk,<input type="number" required min="0" max="100" step="0.01" value={risk} onChange={e=>setRisk(e.target.value)} className={referralField}/>)}
          </div>
          <fieldset className="min-w-0 space-y-2 rounded-xl border border-slate-400 p-2"><legend>{t.scope}</legend>
            <select aria-label={t.scope+' 1'} className={referralField} value={city} onChange={e=>setCity(e.target.value)}><option value="">—</option>{cities.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select>
            <select aria-label={t.scope+' 2'} className={referralField} value={profession} onChange={e=>setProfession(e.target.value)}><option value="">—</option>{professions.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select>
            <button type="button" disabled={!city||!profession||busy||scopes.length>=250} className={button} onClick={add}>{t.add}</button>
            <ul className="space-y-2">{scopes.map(s=><li key={s.cityId+s.professionId} className="flex min-w-0 flex-wrap items-center gap-2"><span className="min-w-0 flex-1 break-words">{cities.find(c=>c.id===s.cityId)?.name} · {professions.find(p=>p.id===s.professionId)?.name}</span><button type="button" className="min-h-11 max-w-full whitespace-normal rounded-xl border-2 border-slate-500 bg-white px-3 py-2" onClick={()=>setScopes(rows=>rows.filter(x=>x!==s))}>{t.remove}</button></li>)}</ul>
          </fieldset>
          <label className="flex min-w-0 items-start gap-2"><input type="checkbox" className="mt-1 h-5 w-5 shrink-0" checked={confirmed} onChange={e=>setConfirmed(e.target.checked)}/><span className="break-words">{t.confirmed}</span></label>
          <label className="flex min-w-0 items-start gap-2"><input type="checkbox" className="mt-1 h-5 w-5 shrink-0" checked={manual} onChange={e=>setManual(e.target.checked)}/><span className="break-words">{t.manual}</span></label>
          <button type="submit" className={button} disabled={busy||locked||!data?.migrationReady||!confirmed||!scopes.length}>{busy?'…':t.save}</button>
        </form>
      </details>
      {!!data?.reviews.length&&<div className="min-w-0 space-y-3"><h4 className="font-bold">{t.reviews}</h4>{data.reviews.map(r=><article key={r.id} className="min-w-0 space-y-2 rounded-xl border-2 border-slate-400 bg-white p-3">
        <p className="break-words font-semibold">{r.name}</p><a className="inline-block min-h-11 break-all py-2 underline" href={'tel:'+r.phone}>{r.phone}</a>
        <p className="break-words">{r.payment_id} · {(r.net_minor/100).toFixed(2)} GEL</p>
        <textarea aria-label={t.note} placeholder={t.note} maxLength={300} className={referralField} value={notes[r.id]||''} onChange={e=>setNotes(n=>({...n,[r.id]:e.target.value}))}/>
        <label className="flex min-w-0 items-start gap-2"><input type="checkbox" className="mt-1 h-5 w-5 shrink-0" checked={verified[r.id]||false} onChange={e=>setVerified(v=>({...v,[r.id]:e.target.checked}))}/><span>{t.identityConfirm}</span></label>
        <button type="button" className={button} disabled={busy||!verified[r.id]||(notes[r.id]||'').trim().length<10} onClick={()=>void act('/admin/top15/referrals/identity/'+r.id,{confirmed:true,note:notes[r.id]})}>{t.verify}</button>
      </article>)}</div>}
      {!!data?.groups?.length&&<details className="min-w-0 rounded-xl border border-slate-400 p-3"><summary className="cursor-pointer font-bold">{labels.participants}</summary><div className="mt-3 min-w-0 space-y-3">{data.groups.map(g=><article key={g.id} className="min-w-0 space-y-2 rounded-xl border border-slate-400 bg-white p-3">
        <p className="break-words">{g.name||'—'} · <span className="break-all font-mono">{g.code}</span> · {referralState(lang,g.status)}</p>
        {g.phone&&<a className="inline-block min-h-11 break-all py-2 underline" href={'tel:'+g.phone}>{g.phone}</a>}
        {['RESERVED','AVAILABLE','FROZEN'].includes(g.status)&&<><textarea aria-label={labels.reason} placeholder={labels.reason} className={referralField} value={notes[g.id]||''} maxLength={300} onChange={e=>setNotes(n=>({...n,[g.id]:e.target.value}))}/><button type="button" disabled={busy||locked||(notes[g.id]||'').trim().length<10} className={button} onClick={()=>void act('/admin/top15/referrals/groups/'+g.id,{freeze:g.status!=='FROZEN',note:notes[g.id]})}>{g.status==='FROZEN'?labels.restore:labels.freeze}</button></>}
        {g.earned_at&&['AVAILABLE','FROZEN','EXPIRED'].includes(g.status)&&<details><summary className="cursor-pointer break-words font-semibold">{support.compensate}</summary><div className="mt-2 min-w-0 space-y-2"><p>{support.explain}</p>{label(support.days,<input type="number" min="1" max="30" step="1" value={days[g.id]||''} className={referralField} onChange={e=>setDays(values=>({...values,[g.id]:e.target.value}))}/>)}<textarea aria-label={labels.reason} placeholder={labels.reason} maxLength={300} className={referralField} value={notes[g.id]||''} onChange={e=>setNotes(values=>({...values,[g.id]:e.target.value}))}/><button type="button" className={button} disabled={busy||locked||(notes[g.id]||'').trim().length<10||!Number.isInteger(Number(days[g.id]))||Number(days[g.id])<1||Number(days[g.id])>30} onClick={()=>void compensate(g)}>{support.compensate}</button></div></details>}
      </article>)}</div></details>}
      {error&&<p role="alert" className="break-words text-red-800">{error}</p>}
    </div>}
  </details>;
}
