import React,{useEffect,useState} from 'react';
import {api} from '../api.js';
import type {Language,City,Profession} from '../types.js';
import type {ReferralCampaign,ReferralCampaignInput} from '../../server/referral-types.js';
import {referralButton} from './ReferralPanel.js';
import {simpleReferralCopy} from './referralCopy.js';

const copy={
 ka:{title:'აქციის შეთავაზებები',hint:'ჯარვისს სთხოვეთ მოწვევის აქციის ახსნა, სცენარის დათვლა ან ზუსტი შეთავაზების მომზადება. ჩატი თავისით არ ცვლის აქციას.',empty:'შეთავაზება ჯერ არ არის.',refresh:'განახლება',private:'პირადი შეთავაზება',shared:'საერთო შეთავაზება',create:'გამორთული მონახაზის შექმნა',update:'მონახაზის განახლება',activate:'აქციის ჩართვა',pause:'ახალი მოწვევების შეჩერება',budget:'ბიუჯეტის გაზრდა',ack:'ზუსტი პირობები, ბიუჯეტი და ხარჯები გადავამოწმე და ამ შეთავაზებას ვეთანხმები.',approve:'მხარდაჭერა',direct:'დადასტურება და შესრულება',reject:'უარყოფა',room:'ხმის მიცემა შესაძლებელია მხოლოდ ადმინისტრატორების საერთო ჩატში.',votes:'მხარდაჭერა / საჭირო ხმები',members:'მოქმედი ადმინისტრატორები',changed:'პარამეტრები ან ადმინისტრატორების სია შეიცვალა. ჯარვისს სთხოვეთ ახალი შეთავაზება.',error:'მოქმედება ვერ დასრულდა. განაახლეთ სია; პირობები, დაშვება ან უსაფრთხოების შემოწმება არ დაკმაყოფილდა.',until:'შეთავაზება ძალაშია',version:'აქციის ვერსია',status:'მდგომარეობა',myVote:'თქვენი ხმა',yes:'დიახ',no:'არა',pending:'ელოდება თანხმობას',executed:'შესრულდა',rejected:'უარყოფილია',expired:'ვადა გასულია',stale:'განახლებაა საჭირო',fields:['დაწყება','დასრულება','ბიუჯეტი','მომწვევების ლიმიტი','პროცენტული ხარჯი','შეძენის ფიქსირებული ხარჯი','ბონუსის დამატებითი ხარჯი','რისკის რეზერვი','ხელით იდენტიფიკაციის შემოწმება','ქალაქი / პროფესია'],unknown:'დასახელება მიუწვდომელია'},
 ru:{title:'Предложения кампании',hint:'Попросите Jarvis объяснить реферальную кампанию, рассчитать сценарий или подготовить точное предложение. Сам чат не изменяет кампанию.',empty:'Предложений пока нет.',refresh:'Обновить',private:'Личное предложение',shared:'Общее предложение',create:'Создание выключенного черновика',update:'Обновление черновика',activate:'Включение кампании',pause:'Приостановка новых приглашений',budget:'Увеличение бюджета',ack:'Я проверил точные условия, бюджет и затраты и согласен с этим предложением.',approve:'Поддержать',direct:'Подтвердить и выполнить',reject:'Отклонить',room:'Голосование доступно только в общем чате администраторов.',votes:'Поддержали / требуется',members:'Действующие администраторы',changed:'Параметры или состав администраторов изменились. Попросите Jarvis подготовить новое предложение.',error:'Действие не завершено. Обновите список: условия, права или проверка безопасности не выполнены.',until:'Предложение действует до',version:'Версия кампании',status:'Состояние',myVote:'Ваш голос',yes:'Да',no:'Нет',pending:'Ожидает согласия',executed:'Выполнено',rejected:'Отклонено',expired:'Истекло',stale:'Требуется обновление',fields:['Начало','Окончание','Бюджет','Лимит пригласивших','Процентные затраты','Фиксированные затраты покупки','Дополнительные затраты бонуса','Резерв риска','Ручная проверка личности','Город / профессия'],unknown:'Название недоступно'},
 en:{title:'Campaign proposals',hint:'Ask Jarvis to explain the referral campaign, calculate a scenario or prepare an exact proposal. Chat alone does not change the campaign.',empty:'No proposals yet.',refresh:'Refresh',private:'Private proposal',shared:'Shared proposal',create:'Create a disabled draft',update:'Update draft',activate:'Activate campaign',pause:'Pause new invitations',budget:'Increase budget',ack:'I checked the exact terms, budget and costs and agree to this proposal.',approve:'Approve',direct:'Confirm and execute',reject:'Reject',room:'Administrators can vote only in the shared staff chat.',votes:'Approvals / required',members:'Active administrators',changed:'Parameters or the administrator roster changed. Ask Jarvis for a new proposal.',error:'Action did not complete. Refresh the list: conditions, permissions or a safety check were not satisfied.',until:'Proposal valid until',version:'Campaign version',status:'Status',myVote:'Your vote',yes:'Yes',no:'No',pending:'Awaiting consent',executed:'Executed',rejected:'Rejected',expired:'Expired',stale:'Needs refresh',fields:['Starts','Ends','Budget','Inviter limit','Percentage costs','Fixed cost per purchase','Additional bonus cost','Risk provision','Manual identity review','City / profession'],unknown:'Name unavailable'},
};
type Proposal={id:string;code:string;audience:string;status:string;expires_at:string;payload:{kind:string;enabled?:boolean;id?:string;version?:number;config?:ReferralCampaignInput;status?:string;budgetMinor?:number};campaign?:ReferralCampaign;approved:number;required:number;totalAdministrators:number;rosterChanged:boolean;versionChanged:boolean;canDirect:boolean;my_vote?:string};
export function ReferralAgentProposals({lang,shared=false}:{lang:Language;shared?:boolean}){
 const t=copy[lang],[rows,setRows]=useState<Proposal[]>([]),[ack,setAck]=useState<Record<string,boolean>>({}),[busy,setBusy]=useState(''),[error,setError]=useState(false),[open,setOpen]=useState(false),[reload,setReload]=useState(0);
 const [names,setNames]=useState<{cities:City[];professions:Profession[]}>({cities:[],professions:[]});
 useEffect(()=>{if(!open)return;let live=true,inFlight=false;
  const refresh=async()=>{if(inFlight||document.visibilityState==='hidden')return;inFlight=true;try{const data=await api.request<Proposal[]>('/staff/referral-agent/proposals?shared='+shared);if(live){setRows(data);setError(false);}}catch{if(live)setError(true);}finally{inFlight=false;}};
  void refresh();const timer=setInterval(()=>void refresh(),10000);
  void Promise.all([api.getCities(),api.getProfessions()]).then(([cities,professions])=>{if(live)setNames({cities,professions});}).catch(()=>{});
  return()=>{live=false;clearInterval(timer);};
 },[open,shared,reload,lang]);
 const stamp=(v:string)=>new Date(v).toLocaleString(lang==='ka'?'ka-GE':lang==='ru'?'ru-RU':'en-GB',{timeZone:'Asia/Tbilisi'});
 const gel=(v:number)=>(v/100).toFixed(2)+' GEL';
 const states:Record<string,string>={PENDING:t.pending,EXECUTED:t.executed,REJECTED:t.rejected,EXPIRED:t.expired,STALE:t.stale,DRAFT:t.create,ACTIVE:t.activate,PAUSED:t.pause};
 async function vote(p:Proposal,decision:string){if(busy)return;setBusy(p.id);setError(false);try{
  await api.request(`/staff/referral-agent/${shared?'shared/':''}proposals/${encodeURIComponent(p.id)}/vote`,{method:'POST',body:JSON.stringify({decision,acknowledged:ack[p.id]===true})});
  setAck(old=>({...old,[p.id]:false}));setReload(v=>v+1);
 }catch{setError(true);}finally{setBusy('');}}
 return <details data-referral-agent-proposals={shared?'shared':'private'} className="min-w-0 rounded-2xl border-2 border-slate-400 bg-slate-50 p-3 text-slate-950" onToggle={e=>setOpen(e.currentTarget.open)}>
  <summary className="cursor-pointer break-words text-sm font-bold">{t.title}</summary>
  {open&&<div className="mt-3 min-w-0 space-y-3 text-sm leading-relaxed [overflow-wrap:anywhere]">
   <p>{t.hint}</p><button type="button" className={referralButton} disabled={!!busy} onClick={()=>setReload(v=>v+1)}>{t.refresh}</button>
   {error&&<p role="alert" className="text-red-800">{t.error}</p>}
   {!rows.length&&!error&&<p>{t.empty}</p>}
   {rows.map(p=>{
    const a=p.payload,c=a.config??p.campaign,changed=p.status==='PENDING'&&(p.versionChanged||p.rosterChanged&&!p.canDirect);
    const expired=Date.parse(p.expires_at)<=Date.now(),pending=p.status==='PENDING'&&!changed&&!expired,canVote=p.canDirect||shared;
    const title=a.kind==='SIMPLE_STATUS'?(a.enabled?simpleReferralCopy[lang].on:simpleReferralCopy[lang].off):a.kind==='CREATE'?t.create:a.kind==='UPDATE_DRAFT'?t.update:a.kind==='BUDGET'?t.budget:a.status==='ACTIVE'?t.activate:t.pause;
    const fields=c?[stamp(c.startsAt),stamp(c.endsAt),gel(c.budgetMinor),String(c.groupLimit),`${c.costBps/100}%`,gel(c.fixedCostMinor),gel(c.bonusCostMinor),`${c.riskBps/100}%`,c.manualReview?t.yes:t.no,c.scopes.map(s=>(names.cities.find(v=>v.id===s.cityId)?.name??t.unknown)+' / '+(names.professions.find(v=>v.id===s.professionId)?.name??t.unknown)).join('; ')]:[];
    return <article key={p.id} className="min-w-0 space-y-2 rounded-xl border-2 border-slate-400 bg-white p-3">
     <h4 className="font-bold">{p.code} · {title}</h4>{a.kind==='SIMPLE_STATUS'&&<p>{simpleReferralCopy[lang].terms}</p>}<p>{p.audience==='PRIVATE'?t.private:t.shared}</p>
     {a.version&&<p>{t.version}: {a.version}</p>}
     <p>{t.status}: {expired&&p.status==='PENDING'?t.expired:states[p.status]??p.status}</p>
     <dl className="space-y-1">{fields.map((v,i)=><div key={i} className="min-w-0"><dt className="font-semibold">{t.fields[i]}</dt><dd className="m-0 whitespace-normal">{v}</dd></div>)}</dl>
     {a.kind==='BUDGET'&&<p className="font-bold">{t.budget}: {gel(a.budgetMinor!)}</p>}
     <p>{t.until}: {stamp(p.expires_at)} (UTC+04:00)</p>
     {p.audience==='SHARED'&&<p>{t.votes}: {p.approved} / {p.required}; {t.members}: {p.totalAdministrators}</p>}
     {p.my_vote&&<p>{t.myVote}: {p.my_vote==='APPROVE'?t.approve:t.reject}</p>}
     {changed&&<p role="status">{t.changed}</p>}
     {pending&&(!canVote?<p>{t.room}</p>:<>
      <label className="flex items-start gap-2"><input type="checkbox" className="mt-1 h-5 w-5 shrink-0" checked={!!ack[p.id]} onChange={e=>setAck(old=>({...old,[p.id]:e.target.checked}))}/><span className="min-w-0">{t.ack}</span></label>
      <div className="grid min-w-0 gap-2 sm:grid-cols-2"><button type="button" className={referralButton} disabled={!!busy||!ack[p.id]} onClick={()=>void vote(p,'APPROVE')}>{p.canDirect?t.direct:t.approve}</button><button type="button" className={referralButton} disabled={!!busy} onClick={()=>void vote(p,'REJECT')}>{t.reject}</button></div>
     </>)}
    </article>;
   })}
  </div>}
 </details>;
}
