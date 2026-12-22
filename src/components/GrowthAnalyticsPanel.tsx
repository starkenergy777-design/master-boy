import React,{useEffect,useState} from 'react';
import type {Language} from '../types.js';
import {api} from '../api.js';
import {growthEvents,growthSources,growthDevices} from '../../server/growth-events.js';
type Count={event:string;detail:string;n:number};
type Orders={kind?:string;created:number;confirmed:number;pending:number;failed:number};
type Data={startedAt:string;days:number;counts:Count[];breakdown:{event:string;city:string;profession:string;n:number}[];
 trend:{day:string;event:string;n:number}[];sourceBreakdown:{source:string;event:string;n:number}[];supply:{craftsmen:number;craftNew:number;craftTop15:number;filled:number;total:number};craftOrders:Orders[];
 restaurant:{active:number;new:number;top15:number;orders:Orders}|null;cities:{id:string;name:string}[];professions:{id:string;name:string}[]};
// Missing/partial analytics responses must never take down the staff cabinet.
function validGrowthData(value:unknown):value is Data {
 if(!value||typeof value!=='object')return false;
 const d=value as Partial<Data>;
 const numeric=(v:unknown)=>typeof v==='number'&&Number.isFinite(v)&&v>=0;
 const orders=(v:unknown)=>!!v&&typeof v==='object'&&['created','confirmed','pending','failed'].every(k=>numeric((v as Record<string,unknown>)[k]));
 return typeof d.startedAt==='string'&&Number.isFinite(Date.parse(d.startedAt))&&[1,7,30].includes(d.days as number)
   &&Array.isArray(d.counts)&&d.counts.every(x=>x&&typeof x.event==='string'&&typeof x.detail==='string'&&numeric(x.n))
   &&Array.isArray(d.breakdown)&&d.breakdown.every(x=>x&&typeof x.event==='string'&&typeof x.city==='string'&&typeof x.profession==='string'&&numeric(x.n))
   &&Array.isArray(d.trend)&&d.trend.every(x=>x&&typeof x.day==='string'&&typeof x.event==='string'&&numeric(x.n))
   &&Array.isArray(d.sourceBreakdown)&&d.sourceBreakdown.every(x=>x&&typeof x.source==='string'&&typeof x.event==='string'&&numeric(x.n))
   &&!!d.supply&&['craftsmen','craftNew','craftTop15','filled','total'].every(k=>numeric((d.supply as Record<string,unknown>)[k]))
   &&Array.isArray(d.craftOrders)&&d.craftOrders.every(orders)
   &&(d.restaurant===null||!!d.restaurant&&[d.restaurant.active,d.restaurant.new,d.restaurant.top15].every(numeric)&&orders(d.restaurant.orders))
   &&Array.isArray(d.cities)&&d.cities.every(x=>x&&typeof x.id==='string'&&typeof x.name==='string')
   &&Array.isArray(d.professions)&&d.professions.every(x=>x&&typeof x.id==='string'&&typeof x.name==='string');
}
const labels:Record<string,[string,string,string]>={
 visit:['მონახულება','Посещения','Visits'],source:['წყარო','Источник','Source'],device:['მოწყობილობა','Устройство','Device'],
 craft_search:['ხელოსნების ძებნა','Поиск мастеров','Craftsman searches'],craft_empty:['ხელოსანი ვერ მოიძებნა','Нет мастеров','Empty craftsman results'],
 craft_search_error:['ძიების შეცდომა','Ошибка поиска','Craftsman search errors'],craft_profile:['ხელოსნის პროფილი','Профиль мастера','Craftsman profiles'],
 craft_call:['ხელოსანთან დარეკვის დაწკაპუნება','Нажатие звонка мастеру','Craftsman call clicks'],craft_message:['მესენჯერის გახსნა','Открытие мессенджера','Craftsman messenger clicks'],
 restaurant_search:['რესტორნების ძებნა','Поиск ресторанов','Restaurant searches'],restaurant_empty:['რესტორანი ვერ მოიძებნა','Нет ресторанов','Empty restaurant results'],
 restaurant_search_error:['ძიების შეცდომა','Ошибка поиска','Restaurant search errors'],restaurant_menu:['მენიუს გახსნა','Открытие меню','Menu opens'],
 restaurant_call:['რესტორანში დარეკვის დაწკაპუნება','Нажатие звонка в ресторан','Restaurant call clicks'],restaurant_directions:['მარშრუტის გახსნა','Открытие маршрута','Direction clicks'],
 craft_standard_step:['ხელოსნის ჩვეულებრივი რეგისტრაცია','Обычная регистрация мастера','Standard registration'],
 craft_guided_step:['ხელოსნის რეგისტრაცია ჯარვისით','Регистрация через Джарвиса','Jarvis registration'],
 restaurant_registration_step:['რესტორნის რეგისტრაცია','Регистрация ресторана','Restaurant registration'],
 craft_standard_submit:['ჩვეულებრივი რეგისტრაციის მოთხოვნა','Запрос обычной регистрации','Standard registration submitted'],
 craft_guided_submit:['ჯარვისით რეგისტრაციის მოთხოვნა','Запрос регистрации Джарвисом','Jarvis registration submitted'],
 craft_registration_submit:['ხელოსნის რეგისტრაციის მოთხოვნა','Запрос регистрации мастера','Craftsman registration submitted'],
 craft_registration_checkout:['რეგისტრაციის გადახდის გვერდი','Страница оплаты регистрации','Registration checkout'],
 craft_registration_error:['ხელოსნის რეგისტრაციის შეცდომა','Ошибка регистрации мастера','Craftsman registration errors'],
 craft_registration_success:['ხელოსნის რეგისტრაციის წარმატების პასუხი','Успешный ответ регистрации мастера','Craftsman registration success responses'],
 restaurant_registration_submit:['რესტორნის რეგისტრაციის მოთხოვნა','Запрос регистрации ресторана','Restaurant registration submitted'],
 restaurant_registration_error:['რესტორნის რეგისტრაციის შეცდომა','Ошибка регистрации ресторана','Restaurant registration errors'],
 restaurant_registration_success:['რესტორნის რეგისტრაციის წარმატების პასუხი','Успешный ответ регистрации ресторана','Restaurant registration success responses'],
 craft_top15_submit:['ხელოსნის TOP15 შესყიდვის მოთხოვნა','Запрос покупки TOP15 мастера','Craftsman TOP15 submitted'],
 restaurant_top15_submit:['რესტორნის TOP15 შესყიდვის მოთხოვნა','Запрос покупки TOP15 ресторана','Restaurant TOP15 submitted'],
 jarvis_open:['ჯარვისის გახსნა','Открытие Джарвиса','Jarvis opens'],
 direct:['პირდაპირი / უცნობი','Прямой / неизвестный','Direct / unknown'],referral:['მოწვევის ბმული','Пригласительная ссылка','Referral link'],other:['სხვა','Другие','Other'],
 mobile:['მობილური','Мобильный','Mobile'],desktop:['კომპიუტერი','Компьютер','Desktop'],
 GUIDED_REGISTRATION:['ჯარვისით ფასიანი რეგისტრაცია','Платная регистрация через Джарвиса','Paid Jarvis registration'],REGISTRATION:['ხელოსნის ჩვეულებრივი რეგისტრაცია','Обычная регистрация мастера','Standard craftsman registration'],LISTING:['განთავსება','Размещение','Listing'],
 TOP15:['ხელოსნის TOP15','TOP15 мастера','Craftsman TOP15'],ADDITIONAL_PROFESSION:['დამატებითი პროფესია','Дополнительная профессия','Additional profession'],
 RESTAURANT:['რესტორნის TOP15','TOP15 ресторана','Restaurant TOP15'],
};
export const growthTitle={ka:'ზრდისა და მომხმარებლების ანალიტიკა',ru:'Аналитика роста и пользователей',en:'Growth and user analytics'};
export function GrowthAnalyticsPanel({lang}:{lang:Language}){
 const [days,setDays]=useState(7),[data,setData]=useState<Data|null>(null),[error,setError]=useState(false),[reload,setReload]=useState(0);
 const t=(ka:string,ru:string,en:string)=>lang==='ka'?ka:lang==='ru'?ru:en;
 const label=(k:string)=>labels[k]?.[lang==='ka'?0:lang==='ru'?1:2]||k;
 useEffect(()=>{const ctrl=new AbortController();setData(null);setError(false);
  void api.request<Data>('/admin/growth-analytics?days='+days,{signal:ctrl.signal}).then(d=>{if(!ctrl.signal.aborted){if(validGrowthData(d))setData(d);else setError(true);}}).catch(()=>{if(!ctrl.signal.aborted)setError(true);});
  return()=>ctrl.abort();
 },[days,reload,lang]);
 const n=(event:string,detail='')=>data?.counts.find(x=>x.event===event&&x.detail===detail)?.n||0;
 const percent=(a:number,b:number)=>b ? (100*a/b).toFixed(1)+'%' : '—';
 const box='min-w-0 rounded-xl border border-slate-700 bg-slate-900/70 p-3';
 const metric=(title:string,value:number|string)=> <div key={title} data-sa-metric className={box}><p className="text-sm text-slate-300 break-words">{title}</p><p className="text-xl font-black text-cyan-200 tabular-nums">{value}</p></div>;
 return <section className="min-w-0 space-y-4 rounded-2xl border border-slate-700 p-3 text-slate-100" aria-label={growthTitle[lang]} data-growth-analytics onClick={event=>{
   const root=event.currentTarget;
   const summary=(event.target as Element).closest('summary');
   const details=summary?.parentElement;
   if(!details || details.parentElement!==root || !(details instanceof HTMLDetailsElement) || details.open ||
      !root.closest('.superadmin-dashboard, .admin-console[data-sa-tools]') ||
      !window.matchMedia('(min-width: 1024px) and (pointer: fine), (min-width: 1024px) and (pointer: none)').matches)return;
   for(const item of Array.from(root.querySelectorAll<HTMLDetailsElement>(':scope > details[open]')))if(item!==details)item.open=false;
  }}>
  <h3 className="text-lg font-bold">{growthTitle[lang]}</h3>
  <div className="flex flex-wrap gap-2">{[1,7,30].map(d=><button key={d} type="button" aria-pressed={days===d} onClick={()=>setDays(d)} className={'min-h-11 rounded-lg border px-3 py-2 '+(days===d?'border-emerald-400 bg-emerald-800':'border-slate-600')}>{d===1?t('დღეს','Сегодня','Today'):t(d+' დღე',d+' дней',d+' days')}</button>)}
  <button type="button" onClick={()=>setReload(x=>x+1)} className="min-h-11 rounded-lg border border-slate-600 px-3">{t('განახლება','Обновить','Refresh')}</button></div>
  {error?<p role="alert">{t('ანალიტიკის ჩატვირთვა ვერ მოხერხდა. სცადეთ ხელახლა.','Не удалось загрузить аналитику. Повторите.','Analytics unavailable. Retry.')}</p>:!data?<p role="status">{t('იტვირთება…','Загрузка…','Loading…')}</p>:<>
   <p className="text-sm text-slate-300">{t('გაზომვის დასაწყისი: ','Начало измерений: ','Measurement started: ')}{new Date(data.startedAt).toLocaleString(lang==='ka'?'ka-GE':lang,{timeZone:'Asia/Tbilisi'})}</p>
   <p className="text-sm text-slate-300">{t('თითო მოქმედება ითვლება ერთხელ თითო ბრაუზერზე დღეში (საქართველოს დროით). ეს შეფასებაა და არა უნიკალური ადამიანები; ზარის დაწკაპუნება არ ადასტურებს საუბარს. ადმინისტრატორის ავტორიზებული ვიზიტები, ცნობილი ბოტები და დემო რეჟიმი არ ითვლება.','Каждое действие учитывается один раз в день на браузер (время Грузии). Это оценка, не уникальные люди; нажатие звонка не подтверждает разговор. Авторизованные администраторы, известные боты и демо не учитываются.','Each action is counted once per browser per day (Georgia time), not unique people. Call clicks do not prove conversations. Signed-in staff, known bots and demos are excluded.')}</p>
   <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">{['visit','craft_search','craft_empty','craft_call','restaurant_search','restaurant_empty','restaurant_call','restaurant_menu'].map(k=>metric(label(k),n(k)))}</div>
   <details className={box}><summary data-cabinet-disclosure className="cursor-pointer font-bold">{t('ტრაფიკის წყაროები და მოწყობილობები','Источники и устройства','Traffic sources and devices')}</summary><div className="mt-2 grid grid-cols-2 gap-2">{growthSources.map(k=>metric(label(k),n('source',k)))}{growthDevices.map(k=>metric(label(k),n('device',k)))}</div><h4 className="mt-3 font-semibold">{t('მოქმედებები წყაროების მიხედვით','Действия по источникам','Actions by source')}</h4>{(data.sourceBreakdown||[]).map(r=><div key={r.source+r.event} className="grid grid-cols-[1fr_auto] gap-2 border-t border-slate-700 py-2"><span>{label(r.source)} · {label(r.event)}</span><b>{r.n}</b></div>)}</details>
   <details className={box} open><summary data-cabinet-disclosure className="cursor-pointer font-bold">{t('რეგისტრაციის ეტაპები და მოქმედებები','Этапы регистрации и действия','Registration steps and actions')}</summary>
    <div className="mt-2 space-y-3">{([['craft_standard_step',3],['craft_guided_step',9],['restaurant_registration_step',3]] as const).map(([k,max])=><div key={k}><h4 className="font-semibold">{label(k)}</h4><div data-sa-step-metrics className="grid grid-cols-3 gap-2 mt-1">{Array.from({length:max},(_,i)=>metric(t('ეტაპი ','Этап ','Step ')+(i+1),n(k,String(i+1))))}</div></div>)}
    <p className="text-xs text-slate-300">{t('ეტაპების წილები შეფასებაა, არა ზუსტი ინდივიდუალური რეგისტრაციის ისტორია.','Доли этапов — оценка, не индивидуальная история регистрации.','Step shares are estimates, not individual registration histories.')}</p>
    <div className="grid grid-cols-2 gap-2">{metric(t('ხელოსნის ძებნის ცარიელი შედეგების წილი','Доля пустых поисков мастеров','Craft search empty share'),percent(n('craft_empty'),n('craft_search')))}{metric(t('რესტორნის ძებნის ცარიელი შედეგების წილი','Доля пустых поисков ресторанов','Restaurant search empty share'),percent(n('restaurant_empty'),n('restaurant_search')))}</div>
    <div className="grid grid-cols-2 gap-2">{growthEvents.filter(k=>!['visit','source','device','craft_search','craft_empty','craft_call','restaurant_search','restaurant_empty','restaurant_call','restaurant_menu','craft_standard_step','craft_guided_step','restaurant_registration_step'].includes(k)).map(k=>metric(label(k),n(k)))}</div></div>
   </details>
   <details className={box}><summary data-cabinet-disclosure className="cursor-pointer font-bold">{t('ძებნის მოთხოვნა ქალაქითა და პროფესიით','Спрос по городам и профессиям','Search demand by city and profession')}</summary>
     <p className="text-xs my-2">{t('100 ყველაზე ხშირი კომბინაცია; ერთი ბრაუზერი დღეში თითო კომბინაციაზე.','100 наиболее частых комбинаций; один браузер в день на комбинацию.','Top 100 combinations; one browser per day per combination.')}</p>
     {data.breakdown.map((r,i)=><div key={i} className="grid grid-cols-[1fr_auto] gap-2 border-t border-slate-700 py-2"><span className="break-words">{label(r.event)} · {data.cities.find(c=>c.id===r.city)?.name||t('ყველა ქალაქი','Все города','All cities')}{r.profession?' · '+(data.professions.find(p=>p.id===r.profession)?.name||r.profession):''}</span><b>{r.n}</b></div>)}
   </details>
   <details className={box}><summary data-cabinet-disclosure className="cursor-pointer font-bold">{t('დღიური დინამიკა','Динамика по дням','Daily trend')}</summary>{data.trend.map(r=><div key={r.day+r.event} className="grid grid-cols-[1fr_auto] gap-2 border-t border-slate-700 py-2"><span>{r.day} · {label(r.event)}</span><b>{r.n}</b></div>)}</details>
   <details className={box}><summary data-cabinet-disclosure className="cursor-pointer font-bold">{t('აქტიური მიწოდება და გადახდების რეალური ჩანაწერები','Активное предложение и реальные записи платежей','Active supply and actual payment records')}</summary>
    <div className="mt-2 grid grid-cols-2 gap-2">{metric(t('აქტიური საჯარო ხელოსნები','Активные публичные мастера','Active public craftsmen'),data.supply.craftsmen)}{metric(t('ახალი ხილვადი ხელოსნები პერიოდში','Новые видимые мастера за период','New currently visible craftsmen'),data.supply.craftNew)}{metric(t('ხელოსნების TOP15 ადგილები','Места TOP15 мастеров','Craftsman TOP15 slots'),data.supply.craftTop15)}{metric(t('შევსებული ქალაქი / პროფესია','Заполнено город / профессия','Occupied city / profession'),data.supply.filled+' / '+data.supply.total)}
    {data.restaurant&&<>{metric(t('აქტიური რესტორნები','Активные рестораны','Active restaurants'),data.restaurant.active)}{metric(t('ახალი აქტიური რესტორნები','Новые активные рестораны','New active restaurants'),data.restaurant.new)}{metric(t('რესტორნების TOP15','TOP15 ресторанов','Restaurant TOP15'),data.restaurant.top15)}</>}</div>
    <p className="text-xs text-slate-300 my-2">{t('პერიოდში შექმნილი დადებითი თანხის LIVE შეკვეთების მიმდინარე მდგომარეობა. დადასტურებულში არ შედის დაბრუნებული ან შესამოწმებელი თანხა.','Текущее состояние LIVE-заказов с положительной суммой, созданных за период. Возвраты и проверка не включены в подтверждённые.','Current status of positive LIVE orders created in the period; confirmed excludes refunds and review.')}</p>
    {[...data.craftOrders,...(data.restaurant?[{...data.restaurant.orders,kind:'RESTAURANT'}]:[])].map(o=><div key={o.kind} className="border-t border-slate-700 py-2"><h4 className="font-bold">{label(o.kind||'')}</h4><div className="grid grid-cols-2 gap-2">{metric(t('შექმნილი','Создано','Created'),o.created)}{metric(t('დადასტურებული','Подтверждено','Confirmed'),o.confirmed)}{metric(t('მოლოდინში','Ожидают','Pending'),o.pending)}{metric(t('წარუმატებელი','Неудачные','Failed'),o.failed)}</div></div>)}
   </details>
  </>}
 </section>;
}
