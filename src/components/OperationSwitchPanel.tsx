import {useEffect,useId,useRef,useState} from 'react';
import type {PointerEvent} from 'react';
import {api} from '../api.js';
import {usePageRefresh} from '../pageRefresh.js';
import type {Language} from '../types.js';
import type {Operation,OperationSwitches,SwitchEntry} from '../../server/operation-switches.js';

const copy={
 ka:{title:'რეგისტრაციისა და შესყიდვების მართვა',registration:['რეგისტრაციების გათიშვა','რეგისტრაციების აღდგენა'],purchase:['შესყიდვების გათიშვა','შესყიდვების აღდგენა'],position:'პოზიცია',on:'ჩართულია',off:{registration:'რეგისტრაციები გამორთულია',purchase:'გადახდები გამორთულია'},confirm:'ვადასტურებ',cancel:'გაუქმება',loading:'მდგომარეობა იტვირთება…',error:'მდგომარეობა ვერ გადამოწმდა. განაახლეთ და სცადეთ ხელახლა.',saveError:'ცვლილების შენახვა ვერ დადასტურდა. ნაჩვენებია გადამოწმებული მდგომარეობა, როცა ხელმისაწვდომია.',unknown:'მდგომარეობა დაუდასტურებელია',retry:'განახლება',saving:'ინახება…',note:'შეჩერდება ახალი მოთხოვნები. ბანკში უკვე დაწყებული გადახდების შემოწმება და თანხის დაბრუნება გაგრძელდება. მოქმედი ვადები არ შეჩერდება.'},
 ru:{title:'Управление регистрацией и покупками',registration:['Остановить регистрации','Возобновить регистрации'],purchase:['Остановить покупки','Возобновить покупки'],position:'Положение',on:'Включено',off:{registration:'Регистрации отключены',purchase:'Платежи отключены'},confirm:'Подтвердить',cancel:'Отмена',loading:'Проверяем состояние…',error:'Не удалось проверить состояние. Обновите и попробуйте снова.',saveError:'Не удалось подтвердить сохранение. Текущее состояние показано, если его удалось проверить.',unknown:'Состояние не подтверждено',retry:'Обновить',saving:'Сохранение…',note:'Новые запросы будут остановлены. Проверка уже начатых банковских платежей и возвраты продолжатся. Действующие сроки не приостанавливаются.'},
 en:{title:'Registration and purchase controls',registration:['Pause registrations','Resume registrations'],purchase:['Pause purchases','Resume purchases'],position:'Position',on:'Enabled',off:{registration:'Registrations disabled',purchase:'Payments disabled'},confirm:'Confirm',cancel:'Cancel',loading:'Checking status…',error:'Could not verify the status. Refresh and try again.',saveError:'The change could not be confirmed. Current status is shown when available.',unknown:'Status unconfirmed',retry:'Refresh',saving:'Saving…',note:'New requests will stop. Previously started bank payments can still settle, and refunds can still be processed. Existing service periods continue.'},
} as const;
const kinds=['registration','purchase'] as const;
const endpoint='/admin/operation-switches';
const button='min-h-11 rounded-xl border border-red-500 bg-red-800 px-3 py-2 text-left text-sm font-semibold text-white hover:bg-red-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-300 disabled:opacity-60';
type Choice={kind:Operation;paused:boolean;expectedRevision:string|null};

export function OperationSwitchPanel({lang}:{lang:Language}){
 const statusId=useId();
 const t=copy[lang], refresh=usePageRefresh(), inFlight=useRef(false);
 const drag=useRef<{kind:Operation;x:number;y:number;id:number}|null>(null);
 const swallowClick=useRef<Operation|null>(null);
 const [data,setData]=useState<OperationSwitches|null>(null);
 const [choice,setChoice]=useState<Choice|null>(null);
 const [failed,setFailed]=useState(false),[saveFailed,setSaveFailed]=useState(false),[busy,setBusy]=useState(false),[attempt,setAttempt]=useState(0);
 useEffect(()=>{
  const stop=new AbortController();
  setFailed(false);setData(null);setChoice(null);
  api.request<OperationSwitches>(endpoint,{signal:stop.signal}).then(value=>{
   if(!stop.signal.aborted){
    if(!kinds.every(k=>typeof value?.[k]?.paused==='boolean'&&(value[k].revision===null||typeof value[k].revision==='string'))) {
     setFailed(true); return;
    }
    setData(value);
   }
  }).catch(()=>{if(!stop.signal.aborted)setFailed(true);});
  return()=>stop.abort();
 },[attempt,refresh]);

 function choose(kind:Operation,paused:boolean){
  const current=data?.[kind];
  if(current&&paused!==current.paused&&!inFlight.current)setChoice({kind,paused,expectedRevision:current.revision});
 }
 function startDrag(e:PointerEvent<HTMLButtonElement>,kind:Operation){
  if(!e.isPrimary||e.button!==0)return;
  swallowClick.current=null;
  drag.current={kind,x:e.clientX,y:e.clientY,id:e.pointerId};
  e.currentTarget.setPointerCapture(e.pointerId);
 }
 function endDrag(e:PointerEvent<HTMLButtonElement>,kind:Operation){
  const initial=drag.current;drag.current=null;
  if(initial?.kind!==kind||initial.id!==e.pointerId)return;
  const dx=e.clientX-initial.x,dy=e.clientY-initial.y;
  if(Math.abs(dx)<22||Math.abs(dx)<=Math.abs(dy))return;
  swallowClick.current=kind;
  choose(kind,dx<0);
 }
 async function save(target:Choice){
  if(inFlight.current||!data)return;
  inFlight.current=true;setBusy(true);setSaveFailed(false);
  try{
   const value=await api.request<SwitchEntry>(endpoint+'/'+target.kind,{
    method:'PUT',body:JSON.stringify({paused:target.paused,expectedRevision:target.expectedRevision}),
   });
   if(value?.paused!==target.paused||typeof value.revision!=='string')throw Error('Unconfirmed toggle');
   setData(previous=>previous?{...previous,[target.kind]:value}:null);
  }catch{setData(null);setSaveFailed(true);setAttempt(n=>n+1);}
  finally{setChoice(null);inFlight.current=false;setBusy(false);}
 }
 return <section aria-label={t.title} data-operation-switches className="min-w-0 space-y-3 rounded-2xl border border-red-400/40 bg-slate-900 p-3">
  <h3 className="font-bold">{t.title}</h3>
  <p className="text-sm">{t.note}</p>
  {!data&&!failed&&<p role="status">{t.loading}</p>}
  {saveFailed&&<p role="alert">{t.saveError}</p>}
  {failed&&<div className="space-y-2"><p role="alert">{t.error}</p><button type="button" className="min-h-11 rounded-xl border px-3 py-2 text-sm" onClick={()=>setAttempt(n=>n+1)}>{t.retry}</button></div>}
  <div className="grid min-w-0 gap-2 sm:grid-cols-2">{kinds.map(kind=><div key={kind} className="min-w-0 space-y-1">
   <p role="status" id={statusId+'-'+kind} data-operation-status={kind} className="text-sm font-semibold">
    {data?<>{t.position} {data[kind].paused?'0':'1'}: <span data-operation-paused={data[kind].paused?kind:undefined}>{data[kind].paused?t.off[kind]:t.on}</span></>:t.unknown}
   </p>
   <button type="button" aria-describedby={statusId+'-'+kind} data-emergency-switch={kind} className={button+' flex w-full items-center justify-between gap-2 break-words'}
    role={data?'switch':undefined} aria-checked={data?!data[kind].paused:undefined}
    data-position={data?(data[kind].paused?'off':'on'):'unknown'} disabled={!data||busy||!!choice}
    onPointerDown={e=>startDrag(e,kind)} onPointerUp={e=>endDrag(e,kind)} onPointerCancel={()=>{drag.current=null;}}
    onClick={e=>{if(e.detail!==0&&swallowClick.current===kind){swallowClick.current=null;return;}if(data)choose(kind,!data[kind].paused);}}>
    <span>{t[kind][data?.[kind].paused?1:0]}</span>
    <span aria-hidden="true" data-emergency-track><span data-emergency-thumb /></span>
   </button>
  </div>)}</div>
  {choice&&<div role="group" aria-label={t[choice.kind][Number(!choice.paused)]} className="flex flex-wrap items-center gap-2">
   <strong className="basis-full">{t[choice.kind][Number(!choice.paused)]}?</strong>
   <button type="button" disabled={busy} className={button} onClick={()=>void save(choice)}>{busy?t.saving:t.confirm}</button>
   <button type="button" disabled={busy} className="min-h-11 rounded-xl border border-slate-500 px-3 py-2 text-sm" onClick={()=>setChoice(null)}>{t.cancel}</button>
  </div>}
 </section>;
}
