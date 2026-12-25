import React,{useEffect,useState} from 'react';
import type {Language} from '../types.js';
import {api} from '../api.js';
import {growthEvents,growthSources,growthDevices} from '../../server/growth-events.js';
type Count={event:string;detail:string;n:number};
type Orders={kind?:string;created:number;confirmed:number;pending:number;failed:number;review?:number;refunded?:number;other?:number;free?:number};
type CategorySupply={active:number;new:number;top15:number};
type Data={searchCombinations?:{event:string;searches:number;empty:number}[];startedAt:string;resetAt?:string;observedThrough?:string;todayObserved?:number;days:number;counts:Count[];breakdown:{event:string;city:string;profession:string;n:number}[];
 trend:{day:string;event:string;n:number}[];sourceBreakdown:{source:string;event:string;n:number}[];supply:{craftsmen:number;craftNew:number;craftTop15:number;filled:number;total:number};craftOrders:Orders[];
 restaurant:(CategorySupply&{orders:Orders})|null;restaurantSupply?:CategorySupply|null;events?:Array<CategorySupply&{kind:string}>|null;extraOrders?:Orders[];unavailable?:string[];restaurantsEnabled?:boolean;eventsEnabled?:boolean;eventKinds?:string[];cities:{id:string;name:string}[];professions:{id:string;name:string}[]};
// Missing/partial analytics responses must never take down the staff cabinet.
function validGrowthData(value:unknown):value is Data {
 if(!value||typeof value!=='object')return false;
 const d=value as Partial<Data>;
 const numeric=(v:unknown)=>typeof v==='number'&&Number.isFinite(v)&&v>=0;
 const orders=(v:unknown)=>!!v&&typeof v==='object'&&['created','confirmed','pending','failed'].every(k=>numeric((v as Record<string,unknown>)[k]))
    &&['review','refunded','other','free'].every(k=>(v as Record<string,unknown>)[k]===undefined||numeric((v as Record<string,unknown>)[k]));
 const category=(v:unknown)=>!!v&&typeof v==='object'&&['active','new','top15'].every(k=>numeric((v as Record<string,unknown>)[k]));
 return typeof d.startedAt==='string'&&Number.isFinite(Date.parse(d.startedAt))&&[1,7,30].includes(d.days as number)
   &&Array.isArray(d.counts)&&d.counts.every(x=>x&&typeof x.event==='string'&&typeof x.detail==='string'&&numeric(x.n))
   &&Array.isArray(d.breakdown)&&d.breakdown.every(x=>x&&typeof x.event==='string'&&typeof x.city==='string'&&typeof x.profession==='string'&&numeric(x.n))
   &&Array.isArray(d.trend)&&d.trend.every(x=>x&&typeof x.day==='string'&&typeof x.event==='string'&&numeric(x.n))
   &&Array.isArray(d.sourceBreakdown)&&d.sourceBreakdown.every(x=>x&&typeof x.source==='string'&&typeof x.event==='string'&&numeric(x.n))
   &&!!d.supply&&['craftsmen','craftNew','craftTop15','filled','total'].every(k=>numeric((d.supply as Record<string,unknown>)[k]))
   &&Array.isArray(d.craftOrders)&&d.craftOrders.every(orders)
   &&(d.restaurant===null||!!d.restaurant&&[d.restaurant.active,d.restaurant.new,d.restaurant.top15].every(numeric)&&orders(d.restaurant.orders))
   &&(d.restaurantSupply==null||category(d.restaurantSupply))
   &&(d.events==null||Array.isArray(d.events)&&d.events.every(e=>e&&['hall','organizer'].includes(e.kind)&&category(e)))
   &&(d.extraOrders===undefined||Array.isArray(d.extraOrders)&&d.extraOrders.every(orders))
   &&(d.unavailable===undefined||Array.isArray(d.unavailable)&&d.unavailable.every(v=>typeof v==='string'))
   &&(d.todayObserved===undefined||numeric(d.todayObserved))
   &&Array.isArray(d.cities)&&d.cities.every(x=>x&&typeof x.id==='string'&&typeof x.name==='string')
   &&Array.isArray(d.professions)&&d.professions.every(x=>x&&typeof x.id==='string'&&typeof x.name==='string');
}
const labels:Record<string,[string,string,string]>={
 visit:['მონახულება','Посещения','Visits'],source:['წყარო','Источник','Source'],device:['მოწყობილობა','Устройство','Device'],
 craft_search:['ხელოსნების ძებნა','Поиск мастеров','Craftsman searches'],craft_empty:['ხელოსანი ვერ მოიძებნა','Нет мастеров','Empty craftsman results'],
 craft_search_error:['ძიების შეცდომა','Ошибка поиска','Craftsman search errors'],craft_profile:['ხელოსნის პროფილი','Профиль мастера','Craftsman profiles'],
 craft_call:['ხელოსანთან დარეკვის დაწკაპუნება','Нажатие звонка мастеру','Craftsman call clicks'],craft_message:['მესენჯერის გახსნა','Открытие мессенджера','Craftsman messenger clicks'],
 restaurant_search:['რესტორნების/საცხობების ძებნა','Поиск ресторанов и пекарен','Restaurant/bakery searches'],restaurant_empty:['რესტორანი/საცხობი ვერ მოიძებნა','Нет ресторанов/пекарен','Empty restaurant/bakery results'],
 restaurant_search_error:['ძიების შეცდომა','Ошибка поиска','Restaurant/bakery search errors'],restaurant_menu:['მენიუს გახსნა','Открытие меню','Menu opens'],
 restaurant_call:['რესტორანში/საცხობში დარეკვის დაწკაპუნება','Нажатие звонка в ресторан/пекарню','Restaurant/bakery call clicks'],restaurant_directions:['მარშრუტის გახსნა','Открытие маршрута','Direction clicks'],
 craft_standard_step:['ხელოსნის ჩვეულებრივი რეგისტრაცია','Обычная регистрация мастера','Standard registration'],
 craft_guided_step:['ხელოსნის რეგისტრაცია ჯარვისით','Регистрация через Джарвиса','Jarvis registration'],
 restaurant_registration_step:['ბიზნესის რეგისტრაცია','Регистрация бизнеса','Business registration'],
 craft_standard_submit:['ჩვეულებრივი რეგისტრაციის მოთხოვნა','Запрос обычной регистрации','Standard registration submitted'],
 craft_guided_submit:['ჯარვისით რეგისტრაციის მოთხოვნა','Запрос регистрации Джарвисом','Jarvis registration submitted'],
 craft_registration_submit:['ხელოსნის რეგისტრაციის მოთხოვნა','Запрос регистрации мастера','Craftsman registration submitted'],
 craft_registration_checkout:['რეგისტრაციის გადახდის გვერდი','Страница оплаты регистрации','Registration checkout'],
 craft_registration_error:['ხელოსნის რეგისტრაციის შეცდომა','Ошибка регистрации мастера','Craftsman registration errors'],
 craft_registration_success:['ხელოსნის რეგისტრაციის წარმატების პასუხი','Успешный ответ регистрации мастера','Craftsman registration success responses'],
 restaurant_registration_submit:['ბიზნესის რეგისტრაციის მოთხოვნა','Запрос регистрации бизнеса','Business registration submitted'],
 restaurant_registration_error:['ბიზნესის რეგისტრაციის შეცდომა','Ошибка регистрации бизнеса','Business registration errors'],
 restaurant_registration_success:['ბიზნესის რეგისტრაციის წარმატების პასუხი','Успешный ответ регистрации бизнеса','Business registration success responses'],
 craft_top15_submit:['ხელოსნის TOP15 შესყიდვის მოთხოვნა','Запрос покупки TOP15 мастера','Craftsman TOP15 submitted'],
 restaurant_top15_submit:['რესტორნების/საცხობების TOP15 შესყიდვის მოთხოვნა','Запрос покупки TOP15 ресторанов/пекарен','Restaurant/bakery TOP15 submitted'],
 jarvis_open:['ჯარვისის გახსნა','Открытие Джарвиса','Jarvis opens'],
 direct:['პირდაპირი / უცნობი','Прямой / неизвестный','Direct / unknown'],referral:['მოწვევის ბმული','Пригласительная ссылка','Referral link'],other:['სხვა','Другие','Other'],
 mobile:['მობილური','Мобильный','Mobile'],desktop:['კომპიუტერი','Компьютер','Desktop'],
 GUIDED_REGISTRATION:['ჯარვისით ფასიანი რეგისტრაცია','Платная регистрация через Джарвиса','Paid Jarvis registration'],REGISTRATION:['ხელოსნის ჩვეულებრივი რეგისტრაცია','Обычная регистрация мастера','Standard craftsman registration'],LISTING:['განთავსება','Размещение','Listing'],
 TOP15:['ხელოსნის TOP15','TOP15 мастера','Craftsman TOP15'],ADDITIONAL_PROFESSION:['დამატებითი პროფესია','Дополнительная профессия','Additional profession'],
 RESTAURANT:['რესტორნების/საცხობების TOP15','TOP15 ресторанов/пекарен','Restaurant/bakery TOP15'],
 RESTAURANT_REGISTRATION:['რესტორნების/საცხობების ფასიანი რეგისტრაცია','Платная регистрация ресторанов/пекарен','Restaurant/bakery paid registration'],
 CRAFT_COLOR:['ხელოსნის ბარათის ფერი','Цвет карточки мастера','Craftsman color'],RESTAURANT_COLOR:['ბიზნესის ბარათის ფერი','Цвет карточки бизнеса','Business color'],
 HALL_REGISTRATION:['ბინის რეგისტრაციის აქტივაცია','Активация регистрации квартиры','Apartment registration activation'],
 HALL_TOP15:['ბინის TOP15','TOP15 квартиры','Apartment TOP15'],HALL_COLOR:['ბინის ბარათის ფერი','Цвет карточки квартиры','Apartment color'],
 ORGANIZER_REGISTRATION:['დასასვენებელი სახლის რეგისტრაციის აქტივაცია','Активация регистрации дома для отдыха','Holiday home registration activation'],
 ORGANIZER_TOP15:['დასასვენებელი სახლის TOP15','TOP15 дома для отдыха','Holiday home TOP15'],ORGANIZER_COLOR:['დასასვენებელი სახლის ბარათის ფერი','Цвет карточки дома для отдыха','Holiday home color'],
 craft_color_submit:['ხელოსნის ფერის შესყიდვის მოთხოვნა','Запрос покупки цвета мастера','Craftsman color submitted'],
 restaurant_color_submit:['ბიზნესის ფერის შესყიდვის მოთხოვნა','Запрос покупки цвета бизнеса','Business color submitted'],
 restaurant_registration_checkout:['ბიზნესის რეგისტრაციის გადახდის გვერდი','Страница оплаты регистрации бизнеса','Business registration checkout'],
 apartment_search:['ბინების ძებნა','Поиск квартир','Apartment searches'],apartment_empty:['ბინა ვერ მოიძებნა','Нет квартир','Empty apartment results'],
 apartment_search_error:['ბინების ძებნის შეცდომა','Ошибка поиска квартир','Apartment search errors'],apartment_call:['ბინაზე დარეკვის დაწკაპუნება','Нажатие звонка хозяину квартиры','Apartment call clicks'],apartment_directions:['ბინის რუკა','Маршрут к квартире','Apartment directions'],
 apartment_registration_step:['ბინის რეგისტრაცია','Регистрация квартиры','Apartment registration'],apartment_registration_submit:['ბინის რეგისტრაციის მოთხოვნა','Запрос регистрации квартиры','Apartment registration submitted'],
 apartment_registration_success:['ბინის ანგარიშის წარმატებული შექმნა','Успешное создание аккаунта квартиры','Apartment host account created'],apartment_registration_error:['ბინის რეგისტრაციის შეცდომა','Ошибка регистрации квартиры','Apartment registration errors'],
 apartment_registration_purchase:['ბინის რეგისტრაციის აქტივაციის მოთხოვნა','Запрос активации регистрации квартиры','Apartment registration activation submitted'],
 apartment_top15_submit:['ბინის TOP15 მოთხოვნა','Запрос TOP15 квартиры','Apartment TOP15 submitted'],apartment_color_submit:['ბინის ფერის შესყიდვის მოთხოვნა','Запрос покупки цвета квартиры','Apartment color submitted'],
 holiday_home_search:['დასასვენებელი სახლების ძებნა','Поиск домов для отдыха','Holiday home searches'],holiday_home_empty:['დასასვენებელი სახლი ვერ მოიძებნა','Нет домов для отдыха','Empty holiday home results'],
 holiday_home_search_error:['დასასვენებელი სახლების ძებნის შეცდომა','Ошибка поиска домов для отдыха','Holiday home search errors'],holiday_home_call:['გამქირავებელთან დარეკვის დაწკაპუნება','Нажатие кнопки звонка владельцу дома','Holiday home call clicks'],
 holiday_home_directions:['დასასვენებელი სახლის რუკა','Маршрут к дому','Holiday home directions'],
 holiday_home_registration_step:['დასასვენებელი სახლის რეგისტრაცია','Регистрация дома для отдыха','Holiday home registration'],holiday_home_registration_submit:['დასასვენებელი სახლის რეგისტრაციის მოთხოვნა','Запрос регистрации дома для отдыха','Holiday home registration submitted'],
 holiday_home_registration_success:['დასასვენებელი სახლის ანგარიშის წარმატებული შექმნა','Успешное создание аккаунта дома для отдыха','Holiday home host account created'],holiday_home_registration_error:['დასასვენებელი სახლის რეგისტრაციის შეცდომა','Ошибка регистрации дома для отдыха','Holiday home registration errors'],
 holiday_home_registration_purchase:['დასასვენებელი სახლის რეგისტრაციის აქტივაციის მოთხოვნა','Запрос активации регистрации дома для отдыха','Holiday home registration activation submitted'],
 holiday_home_top15_submit:['დასასვენებელი სახლის TOP15 მოთხოვნა','Запрос TOP15 дома для отдыха','Holiday home TOP15 submitted'],holiday_home_color_submit:['დასასვენებელი სახლის ფერის შესყიდვის მოთხოვნა','Запрос покупки цвета дома для отдыха','Holiday home color submitted'],
 restaurant_supply:['რესტორნების/საცხობების მონაცემები','Данные ресторанов/пекарен','Restaurant/bakery supply'],restaurant_top15:['რესტორნების/საცხობების TOP15 გადახდები','Платежи TOP15 ресторанов/пекарен','Restaurant/bakery TOP15 payments'],
 restaurant_registration:['რესტორნების/საცხობების რეგისტრაციის გადახდები','Платежи регистрации ресторанов/пекарен','Business registration payments'],
 craft_free_top15:['ხელოსნების უფასო TOP 15','Бесплатные активации TOP 15 мастеров','Free craftsman TOP 15 activations'],
 color_orders:['ფერის შესყიდვები','Покупки цвета','Color purchases'],event_supply:['დასასვენებელი საცხოვრებლების მონაცემები','Данные жилья для отдыха','Holiday rental supply'],event_orders:['დასასვენებელი საცხოვრებლების გადახდები','Платежи жилья для отдыха','Holiday rental payments'],
};
export const growthTitle={ka:'ზრდისა და მომხმარებლების ანალიტიკა',ru:'Аналитика роста и пользователей',en:'Growth and user analytics'};
export function GrowthAnalyticsPanel({lang}:{lang:Language}){
 const [days,setDays]=useState(7),[data,setData]=useState<Data|null>(null),[error,setError]=useState(false),[reload,setReload]=useState(0),[updatedAt,setUpdatedAt]=useState<Date|null>(null);
 const t=(ka:string,ru:string,en:string)=>lang==='ka'?ka:lang==='ru'?ru:en;
 const label=(k:string)=>labels[k]?.[lang==='ka'?0:lang==='ru'?1:2]||k;
 useEffect(()=>{
  const ctrl=new AbortController();
  let pending=false,lastAttempt=0;
  setData(null);setError(false);setUpdatedAt(null);
  const refresh=()=>{
    if(ctrl.signal.aborted||pending||document.visibilityState!=='visible'||Date.now()-lastAttempt<5_000)return;
    pending=true;lastAttempt=Date.now();
    void api.request<Data>('/admin/growth-analytics?days='+days,{signal:ctrl.signal}).then(d=>{
      if(ctrl.signal.aborted)return;
      if(validGrowthData(d)){setData(d);setError(false);setUpdatedAt(new Date());}else setError(true);
    }).catch(()=>{if(!ctrl.signal.aborted)setError(true);}).finally(()=>{pending=false;});
  };
  refresh();
  // Update an open dashboard (including the 30-day reset) without closing its
  // currently open details or counting hidden/background tabs as activity.
  const timer=setInterval(refresh,60_000);
  document.addEventListener('visibilitychange',refresh);
  return()=>{ctrl.abort();clearInterval(timer);document.removeEventListener('visibilitychange',refresh);};
 },[days,reload,lang]);
 const n=(event:string,detail='')=>data?.counts.find(x=>x.event===event&&x.detail===detail)?.n||0;
 const percent=(a:number,b:number)=>b ? (100*a/b).toFixed(1)+'%' : '—';
 const emptyShare=(event:string)=>{
   const counts=data?.searchCombinations?.find(row=>row.event===event);
   return counts?percent(counts.empty,counts.searches):'—';
 };
 const allowed=(event:string)=>!data?.eventKinds||!event.startsWith('apartment_')&&!event.startsWith('holiday_home_')||data.eventKinds.some(kind=>event.startsWith((kind==='hall'?'apartment':'holiday_home')+'_'));
 const mainEvents=['visit','craft_search','craft_empty','craft_call','restaurant_search','restaurant_empty','restaurant_call','restaurant_menu','apartment_search','apartment_empty','holiday_home_search','holiday_home_empty'].filter(allowed);
 const stepEvents=[['craft_standard_step',3],['craft_guided_step',9],['restaurant_registration_step',3],['apartment_registration_step',3],['holiday_home_registration_step',3]] as const;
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
   <p className="text-sm text-slate-300">{t('მიმდინარე ციკლის დასაწყისი: ','Начало текущего цикла: ','Current cycle started: ')}{new Date(data.startedAt).toLocaleString(lang==='ka'?'ka-GE':lang,{timeZone:'Asia/Tbilisi'})}{data.resetAt&&Number.isFinite(Date.parse(data.resetAt))&&<><br/>{t('შემდეგი სრული განულება: ','Следующее полное обнуление: ','Next full reset: ')}{new Date(data.resetAt).toLocaleString(lang==='ka'?'ka-GE':lang,{timeZone:'Asia/Tbilisi'})}</>}{updatedAt&&<><br/>{t('ბოლო განახლება: ','Последнее обновление: ','Last refreshed: ')}{updatedAt.toLocaleString(lang==='ka'?'ka-GE':lang,{timeZone:'Asia/Tbilisi'})}</>}</p>
   <p className="text-sm text-slate-300">{t('თითო მოქმედება ითვლება ერთხელ თითო ბრაუზერზე დღეში (საქართველოს დროით). ეს შეფასებაა და არა უნიკალური ადამიანები; ზარის დაწკაპუნება არ ადასტურებს საუბარს. ადმინისტრატორის ავტორიზებული ვიზიტები, ცნობილი ბოტები და დემო რეჟიმი არ ითვლება.','Каждое действие учитывается один раз в день на браузер (время Грузии). Это оценка, не уникальные люди; нажатие звонка не подтверждает разговор. Авторизованные администраторы, известные боты и демо не учитываются.','Each action is counted once per browser per day (Georgia time), not unique people. Call clicks do not prove conversations. Signed-in staff, known bots and demos are excluded.')}</p>
   {data.todayObserved===0&&<p className="text-amber-300 text-sm" role="note">{t('დღეს გაზომილი ვიზიტების ჩანაწერი არ არის. ეს არ ნიშნავს, რომ საიტს სტუმარი არ ჰყოლია.','Сегодня нет записей об измеренных посещениях. Это не доказывает отсутствие посетителей.','No measured visits have been recorded today; this does not prove there were no visitors.')}</p>}
   {!!data.unavailable?.length&&<p className="text-amber-300 text-sm" role="alert">{t('ზოგი წყარო ვერ ჩაიტვირთა: ','Некоторые источники недоступны: ','Some sources could not be loaded: ')}{data.unavailable.map(label).join(', ')}</p>}
   <p className="text-xs text-slate-300">{t('ბინებისა და კოტეჯების გამოყენების აღრიცხვა ახალია; ძველი აქტივობა ვერ აღდგება.','Учёт действий квартир и домов для отдыха добавлен недавно; прошлую активность восстановить нельзя.','Holiday rental activity tracking is new. Earlier activity cannot be reconstructed.')}</p>
   <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">{mainEvents.map(k=>metric(label(k),n(k)))}</div>
   <details className={box}><summary data-cabinet-disclosure className="cursor-pointer font-bold">{t('ტრაფიკის წყაროები და მოწყობილობები','Источники и устройства','Traffic sources and devices')}</summary><div className="mt-2 grid grid-cols-2 gap-2">{growthSources.map(k=>metric(label(k),n('source',k)))}{growthDevices.map(k=>metric(label(k),n('device',k)))}</div><h4 className="mt-3 font-semibold">{t('მოქმედებები წყაროების მიხედვით','Действия по источникам','Actions by source')}</h4>{(data.sourceBreakdown||[]).map(r=><div key={r.source+r.event} className="grid grid-cols-[1fr_auto] gap-2 border-t border-slate-700 py-2"><span>{label(r.source)} · {label(r.event)}</span><b>{r.n}</b></div>)}</details>
   <details className={box} open><summary data-cabinet-disclosure className="cursor-pointer font-bold">{t('რეგისტრაციის ეტაპები და მოქმედებები','Этапы регистрации и действия','Registration steps and actions')}</summary>
    <div className="mt-2 space-y-3">{stepEvents.filter(([k])=>allowed(k)).map(([k,max])=><div key={k}><h4 className="font-semibold">{label(k)}</h4><div data-sa-step-metrics className="grid grid-cols-3 gap-2 mt-1">{Array.from({length:max},(_,i)=>metric(t('ეტაპი ','Этап ','Step ')+(i+1),n(k,String(i+1))))}</div></div>)}
    <p className="text-xs text-slate-300">{t('ეტაპების წილები შეფასებაა, არა ზუსტი ინდივიდუალური რეგისტრაციის ისტორია.','Доли этапов — оценка, не индивидуальная история регистрации.','Step shares are estimates, not individual registration histories.')}</p>
    <p className="text-xs text-slate-300">{t('უშედეგო ძიებების წილი ითვლება თითოეული ბრაუზერისთვის დღეში ერთხელ თითოეულ კატეგორიაში, ქალაქსა და პროფესიაში.', 'Для доли пустых результатов каждое сочетание категории, города и профессии учитывается один раз в день на браузер.', 'Empty results are measured once per browser, day, category, city and profession.')}</p>
    <div className="grid grid-cols-2 gap-2">{metric(t('ხელოსნის ძებნის ცარიელი შედეგების წილი','Доля пустых поисков мастеров','Craft search empty share'),emptyShare('craft_search'))}{metric(t('რესტორნების/საცხობების ძებნის ცარიელი შედეგების წილი','Доля пустых поисков ресторанов/пекарен','Restaurant/bakery search empty share'),emptyShare('restaurant_search'))}{allowed('apartment_search')&&metric(t('ბინების უშედეგო ძებნის წილი','Доля пустых поисков квартир','Apartment search empty share'),emptyShare('apartment_search'))}{allowed('holiday_home_search')&&metric(t('დასასვენებელი სახლების უშედეგო ძებნის წილი','Доля пустых поисков домов для отдыха','Holiday home search empty share'),emptyShare('holiday_home_search'))}</div>
    <div className="grid grid-cols-2 gap-2">{growthEvents.filter(k=>allowed(k)&&!mainEvents.includes(k)&&!['source','device',...stepEvents.map(([e])=>e)].includes(k)).map(k=>metric(label(k),n(k)))}</div></div>
   </details>
   <details className={box}><summary data-cabinet-disclosure className="cursor-pointer font-bold">{t('ძებნის მოთხოვნა ქალაქითა და პროფესიით','Спрос по городам и профессиям','Search demand by city and profession')}</summary>
     <p className="text-xs my-2">{t('100 ყველაზე ხშირი კომბინაცია; ერთი ბრაუზერი დღეში თითო კომბინაციაზე.','100 наиболее частых комбинаций; один браузер в день на комбинацию.','Top 100 combinations; one browser per day per combination.')}</p>
     {data.breakdown.map((r,i)=><div key={i} className="grid grid-cols-[1fr_auto] gap-2 border-t border-slate-700 py-2"><span className="break-words">{label(r.event)} · {data.cities.find(c=>c.id===r.city)?.name||t('ყველა ქალაქი','Все города','All cities')}{r.profession?' · '+(data.professions.find(p=>p.id===r.profession)?.name||r.profession):''}</span><b>{r.n}</b></div>)}
   </details>
   <details className={box}><summary data-cabinet-disclosure className="cursor-pointer font-bold">{t('დღიური დინამიკა','Динамика по дням','Daily trend')}</summary>{data.trend.map(r=><div key={r.day+r.event} className="grid grid-cols-[1fr_auto] gap-2 border-t border-slate-700 py-2"><span>{r.day} · {label(r.event)}</span><b>{r.n}</b></div>)}</details>
   <details className={box}><summary data-cabinet-disclosure className="cursor-pointer font-bold">{t('აქტიური მიწოდება და გადახდების რეალური ჩანაწერები','Активное предложение и реальные записи платежей','Active supply and actual payment records')}</summary>
    <div className="mt-2 grid grid-cols-2 gap-2">{metric(t('აქტიური საჯარო ხელოსნები','Активные публичные мастера','Active public craftsmen'),data.supply.craftsmen)}{metric(t('ახალი ხილვადი ხელოსნები პერიოდში','Новые видимые мастера за период','New currently visible craftsmen'),data.supply.craftNew)}{metric(t('ხელოსნების TOP15 ადგილები','Места TOP15 мастеров','Craftsman TOP15 slots'),data.supply.craftTop15)}{metric(t('ქალაქი / პროფესია მინიმუმ ერთი ხელოსნით','Город / профессия с хотя бы одним мастером','City / profession with at least one craftsman'),data.supply.filled+' / '+data.supply.total)}
    {(data.restaurantSupply||data.restaurant)&&<>{metric(t('აქტიური რესტორნები/საცხობები','Активные рестораны/пекарни','Active restaurants/bakeries'),(data.restaurantSupply||data.restaurant)!.active)}{metric(t('ახალი აქტიური რესტორნები/საცხობები','Новые активные рестораны/пекарни','New active restaurants/bakeries'),(data.restaurantSupply||data.restaurant)!.new)}{metric(t('რესტორნების/საცხობების TOP15','TOP15 ресторанов/пекарен','Restaurant/bakery TOP15'),(data.restaurantSupply||data.restaurant)!.top15)}</>}
    {data.events?.flatMap(e=>e.kind==='hall'?[metric(t('აქტიური ბინები','Активные квартиры','Active apartments'),e.active),metric(t('ახალი აქტიური ბინები','Новые активные квартиры','New active apartments'),e.new),metric(t('ბინების TOP15','TOP15 квартир','Apartment TOP15'),e.top15)]:[metric(t('აქტიური დასასვენებელი სახლები','Активные дома для отдыха','Active holiday homes'),e.active),metric(t('ახალი აქტიური დასასვენებელი სახლები','Новые активные дома для отдыха','New active holiday homes'),e.new),metric(t('დასასვენებელი სახლების TOP15','TOP15 домов для отдыха','Holiday home TOP15'),e.top15)])}</div>
    <p className="text-xs text-slate-300 my-2">{t('პერიოდში შექმნილი რეალური ფასიანი შეკვეთების მდგომარეობა; უფასო აქტივაციები ცალკეა. 30-დღიანი გამოყენების ანალიტიკის განულება რეალურ ფინანსურ ისტორიას არ ეხება.','Состояние реальных платных заказов за период; бесплатные активации отдельно. Обнуление аналитики не удаляет реальную финансовую историю.','Actual positive LIVE orders for the period; free activations are separate. The usage analytics reset does not delete actual financial history.')}</p>
    {[...data.craftOrders,...(data.restaurant?[{...data.restaurant.orders,kind:'RESTAURANT'}]:[]),...(data.extraOrders??[])].map(o=><div key={o.kind} className="border-t border-slate-700 py-2"><h4 className="font-bold">{label(o.kind||'')}</h4><div className="grid grid-cols-2 gap-2">{metric(t('შექმნილი','Создано','Created'),o.created)}{metric(t('დადასტურებული','Подтверждено','Confirmed'),o.confirmed)}{metric(t('მოლოდინში','Ожидают','Pending'),o.pending)}{metric(t('წარუმატებელი','Неудачные','Failed'),o.failed)}{o.review!==undefined&&metric(t('შესამოწმებელი','На проверке','Review'),o.review)}{o.refunded!==undefined&&metric(t('დაბრუნებული სრულად/ნაწილობრივ','Возврат полный/частичный','Refunded full/partial'),o.refunded)}{o.other!==undefined&&metric(t('სხვა სტატუსი','Другой статус','Other status'),o.other)}{o.free!==undefined&&!(o.kind==='TOP15'&&data.unavailable?.includes('craft_free_top15'))&&metric(t('უფასო აქტივაცია','Бесплатная активация','Free activation'),o.free)}</div></div>)}
   </details>
  </>}
 </section>;
}
