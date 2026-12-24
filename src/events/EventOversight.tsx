import {useEffect,useState} from 'react';
import {api} from '../api.js';
import type {City,Language} from '../types.js';
import type {EventListingKind} from './EventDirectory.js';
import {button} from './EventOwnerFields.js';

const scopeNote={
 ka:{current:'მაჩვენებლები ასახავს ახლანდელ მდგომარეობას.',finance:'არჩეული პერიოდი ეხება მხოლოდ ფინანსებსა და გადახდის სტატუსებს. სატესტო გადახდები შემოსავალში არ შედის.'},
 ru:{current:'Показатели отражают текущее состояние.',finance:'Период относится только к финансам и статусам платежей. Тестовые платежи не учитываются в доходах.'},
 en:{current:'Placement figures show the current state.',finance:'The period applies to revenue and payment statuses only. Test payments are excluded from revenue.'},
} as const;
const words={
 ka:['პერიოდი (დღე)','ქალაქი','ბარათები','აქტიური TOP 15','უფასო','ფასიანი','თავისუფალი ადგილები','მიღებული თანხა','დაბრუნებული თანხა','წმინდა თანხა','მოლოდინში','გადასამოწმებელი','იტვირთება…','მონაცემები ვერ ჩაიტვირთა','სცადე თავიდან','მონაცემები ჯერ არ არის'],
 ru:['Период (дни)','Город','Карточки','Активные TOP 15','Бесплатные','Платные','Свободные места','Поступления','Возвраты','Чистая сумма','В ожидании','На проверке','Загрузка…','Не удалось загрузить данные','Повторить','Пока нет данных'],
 en:['Period (days)','City','Listings','Active TOP 15','Free','Paid','Slots remaining','Gross','Refunded','Net','Pending','In review','Loading…','Could not load these figures','Retry','No figures yet'],
} as const;
type Row={cityId:string;profiles:number;top15Active:number;top15Free:number;top15Paid:number;slotsRemaining:number;nonVisibleReserved?:number;financial?:{grossMinor:number;refundedMinor:number;netMinor:number;pending:number;review:number}};
export function EventOversight({lang,kind,superAdmin}:{lang:Language;kind:EventListingKind;superAdmin:boolean}){
 const t=words[lang];
 const [days,setDays]=useState(30);
 const [retry,setRetry]=useState(0);
 const [result,setResult]=useState<{rows:Row[];names:Map<string,string>}|null>(null);
 const [error,setError]=useState(false);
 useEffect(()=>{
  const ctl=new AbortController();
  setResult(null);setError(false);
  void Promise.all([api.request<{cities:Row[]}>('/events/admin/overview/'+kind+'?days='+days,{signal:ctl.signal}),api.request<City[]>('/cities',{signal:ctl.signal})])
    .then(([overview,cities])=>{if(!ctl.signal.aborted){if(!Array.isArray(overview?.cities)||!Array.isArray(cities))throw new Error('Invalid overview');setResult({rows:overview.cities,names:new Map(cities.map(city=>[city.id,city.name]))});}})
    .catch(()=>{if(!ctl.signal.aborted)setError(true);});
  return ()=>ctl.abort();
 },[kind,days,retry]);
 const money=new Intl.NumberFormat(lang==='ka'?'ka-GE':lang==='ru'?'ru-RU':'en-GE',{style:'currency',currency:'GEL'});
 return <section className="space-y-3 rounded-xl border border-slate-700 p-3 text-slate-100" data-testid="event-oversight">
   <p className="text-sm text-slate-300">{scopeNote[lang].current}</p>
   {superAdmin&&<><label className="flex items-center gap-2">{t[0]} <select className={button} value={days} onChange={e=>setDays(Number(e.target.value))}>{[7,30,90].map(d=><option key={d}>{d}</option>)}</select></label>
    <p className="text-sm text-slate-300">{scopeNote[lang].finance}</p></>}
   {error?<><p role="alert">{t[13]}</p><button type="button" className={button} onClick={()=>setRetry(k=>k+1)}>{t[14]}</button></>:!result?<p role="status">{t[12]}</p>:!result.rows.length?<p>{t[15]}</p>:
    <ul className="grid gap-2 sm:grid-cols-2">{result.rows.map(r=><li key={r.cityId} className="min-w-0 rounded-lg border border-slate-700 p-3">
      <h3 className="break-words font-semibold">{result.names.get(r.cityId)??r.cityId}</h3>
      <dl className="grid grid-cols-[1fr_auto] gap-x-2 text-sm">
      {[r.profiles,r.top15Active,r.top15Free,r.top15Paid,r.slotsRemaining].map((v,i)=><Pair key={i} label={t[i+2]} value={v}/>)}
      {typeof r.nonVisibleReserved==='number'&&<Pair label={lang==='ka'?'დაკავებული, მაგრამ საჯაროდ უხილავი/მოლოდინში':lang==='ru'?'Занятые, но скрытые/ожидающие':'Reserved but hidden/pending'} value={r.nonVisibleReserved}/>}
      {superAdmin&&r.financial&&[money.format(r.financial.grossMinor/100),money.format(r.financial.refundedMinor/100),money.format(r.financial.netMinor/100),r.financial.pending,r.financial.review].map((v,i)=><Pair key={i} label={t[i+7]} value={v}/>)}
      </dl>
    </li>)}</ul>}
 </section>;
}
function Pair({label,value}:{label:string;value:number|string}){return <><dt>{label}</dt><dd className="text-right tabular-nums">{value}</dd></>;}
