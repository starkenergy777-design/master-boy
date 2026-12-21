import {useEffect,useRef,useState} from 'react';
import {api} from '../api.js';
import {usePageRefresh} from '../pageRefresh.js';
import type {Language} from '../types.js';
import type {Operation,OperationSwitches,SwitchEntry} from '../../server/operation-switches.js';

const copy={
 ka:{title:'რეგისტრაციისა და შესყიდვების მართვა',registration:['რეგისტრაციების გათიშვა','რეგისტრაციების აღდგენა'],purchase:['შესყიდვების გათიშვა','შესყიდვების აღდგენა'],on:'ჩართულია',off:{registration:'რეგისტრაციები გამორთულია',purchase:'გადახდები გამორთულია'},confirm:'ვადასტურებ',cancel:'გაუქმება',loading:'მდგომარეობა იტვირთება…',error:'მდგომარეობა ვერ გადამოწმდა. განაახლეთ და სცადეთ ხელახლა.',saveError:'ცვლილების შენახვა ვერ დადასტურდა. ნაჩვენებია გადამოწმებული მდგომარეობა, როცა ხელმისაწვდომია.',unknown:'მდგომარეობა დაუდასტურებელია',retry:'განახლება',saving:'ინახება…',note:'შეჩერდება ახალი მოთხოვნები. ბანკში უკვე დაწყებული გადახდების შემოწმება და თანხის დაბრუნება გაგრძელდება. მოქმედი ვადები არ შეჩერდება.'},
 ru:{title:'Управление регистрацией и покупками',registration:['Остановить регистрации','Возобновить регистрации'],purchase:['Остановить покупки','Возобновить покупки'],on:'Включено',off:{registration:'Регистрации отключены',purchase:'Платежи отключены'},confirm:'Подтвердить',cancel:'Отмена',loading:'Проверяем состояние…',error:'Не удалось проверить состояние. Обновите и попробуйте снова.',saveError:'Не удалось подтвердить сохранение. Текущее состояние показано, если его удалось проверить.',unknown:'Состояние не подтверждено',retry:'Обновить',saving:'Сохранение…',note:'Новые запросы будут остановлены. Проверка уже начатых банковских платежей и возвраты продолжатся. Действующие сроки не приостанавливаются.'},
 en:{title:'Registration and purchase controls',registration:['Pause registrations','Resume registrations'],purchase:['Pause purchases','Resume purchases'],on:'Enabled',off:{registration:'Registrations disabled',purchase:'Payments disabled'},confirm:'Confirm',cancel:'Cancel',loading:'Checking status…',error:'Could not verify the status. Refresh and try again.',saveError:'The change could not be confirmed. Current status is shown when available.',unknown:'Status unconfirmed',retry:'Refresh',saving:'Saving…',note:'New requests will stop. Previously started bank payments can still settle, and refunds can still be processed. Existing service periods continue.'},
} as const;
const kinds=['registration','purchase'] as const;
const endpoint='/admin/operation-switches';
const button='min-h-11 rounded-xl border border-red-500 bg-red-800 px-3 py-2 text-left text-sm font-semibold text-white hover:bg-red-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-300 disabled:opacity-60';
type Choice={kind:Operation;paused:boolean;expectedRevision:string|null};

export function OperationSwitchPanel({lang}:{lang:Language}){
 const t=copy[lang], refresh=usePageRefresh(), inFlight=useRef(false);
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
   <button type="button" data-emergency-switch={kind} className={button+' w-full break-words'} disabled={!data||busy||!!choice} onClick={()=>data&&setChoice({kind,paused:!data[kind].paused,expectedRevision:data[kind].revision})}>
    {t[kind][data?.[kind].paused?1:0]}
   </button>
   <p role="status" data-operation-paused={data?.[kind].paused?kind:undefined} className="text-sm">{data?(data[kind].paused?t.off[kind]:t.on):t.unknown}</p>
  </div>)}</div>
  {choice&&<div role="group" aria-label={t[choice.kind][Number(!choice.paused)]} className="flex flex-wrap items-center gap-2">
   <strong className="basis-full">{t[choice.kind][Number(!choice.paused)]}?</strong>
   <button type="button" disabled={busy} className={button} onClick={()=>void save(choice)}>{busy?t.saving:t.confirm}</button>
   <button type="button" disabled={busy} className="min-h-11 rounded-xl border border-slate-500 px-3 py-2 text-sm" onClick={()=>setChoice(null)}>{t.cancel}</button>
  </div>}
 </section>;
}
