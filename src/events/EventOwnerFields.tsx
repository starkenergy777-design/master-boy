import {EventGalleryPicker,isEventGalleryUpload} from './EventGalleryPicker.js';
import {useId,useRef} from 'react';
import type {City, Language} from '../types.js';
import type {EventListingKind, EventListing} from './EventDirectory.js';
import {OrganizerLogoPicker} from './EventOrganizerLogo.js';
import {organizerLogoUrl} from './organizerLogo.js';

export const input = 'w-full min-h-11 rounded-lg border border-slate-600 bg-slate-950 px-3 py-2 text-base text-slate-100';
export const button = 'min-h-11 rounded-lg border border-slate-600 bg-slate-900 px-3 py-2 font-semibold text-slate-100 disabled:opacity-50';
export const primary = 'min-h-11 rounded-lg border border-emerald-600 bg-emerald-900 px-3 py-2 font-semibold text-slate-100 disabled:opacity-50';
export const surface = 'grid min-w-0 gap-3 rounded-xl border border-slate-600 bg-slate-900 p-3 text-slate-100 [overflow-wrap:anywhere]';

export const ownerCopy = {
  ka: {
    back:'უკან', login:'შესვლა', logout:'გასვლა', registration:'ღონისძიებების ბიზნესის რეგისტრაცია', cabinet:'ღონისძიებების ბიზნესის კაბინეტი',
    introduction:'ერთი ანგარიში გამოიყენე დარბაზებისთვის, ორგანიზებისთვის ან ორივესთვის.',
    hall:'დარბაზი', organizer:'ორგანიზატორი', both:'ორივე', category:'ბიზნესის მომსახურება', chooseKind:'აირჩიე მინიმუმ ერთი მომსახურება.',
    business:'ბიზნესის სახელი', accountPhone:'ანგარიშის ტელეფონი', contactPhone:'საჯარო საკონტაქტო ტელეფონი',
    password:'პაროლი', confirmPassword:'გაიმეორე პაროლი', passwordHint:'მინიმუმ 12 სიმბოლო.', passwordMismatch:'პაროლები ერთმანეთს არ ემთხვევა.',
    publicConsent:'ვეთანხმები, რომ დამტკიცების შემდეგ ბარათზე მითითებული ტელეფონი, მისამართი და ფოტოები საჯაროდ გამოჩნდეს.',
    title:'ბარათის სათაური', address:'მისამართი', capacity:'ტევადობა (სტუმრები)', description:'აღწერა', cities:'მომსახურების ქალაქები',
    city:'ქალაქი', chooseCity:'აირჩიე ქალაქი', eventTypes:'ღონისძიებების ტიპები (მძიმით გამოყავი)', services:'მომსახურებები (მძიმით გამოყავი)',
    price:'ფასი (არასავალდებულო)', photos:'ფოტოების HTTPS ბმულები (თითო ხაზზე)', photoHint:'გამოიყენე მხოლოდ ფოტოები, რომელთა გამოქვეყნების უფლებაც გაქვს.',
    catering:'კვება ხელმისაწვდომია', save:'შეინახე', saving:'ინახება…', submit:'რეგისტრაცია', cancel:'გაუქმება', edit:'შეცვლა', retry:'ხელახლა ცდა',
    waiting:'განხილვის მოლოდინში', approved:'გამოქვეყნებული', blocked:'დაბლოკილი', draft:'მონახაზი', loading:'იტვირთება…',
    failed:'მოქმედება ვერ შესრულდა. სცადე თავიდან.', invalid:'შეამოწმე სავალდებულო ველები.', forbidden:'ანგარიშში ხელახლა შესვლა გჭირდება.',
    conflict:'ბარათი განახლდა. შენი ტექსტი აქვეა. განაგრძე უახლესი ვერსიიდან, რომ სხვისი ცვლილება არ წაიშალოს.',
    duplicate:'ორგანიზატორის ბარათი უკვე გაქვს. შეგიძლია შეცვალო არსებული.', unavailable:'არჩეული ქალაქი აღარ არის ხელმისაწვდომი.',
    accountExists:'ამ ნომერზე შესაძლოა ანგარიში უკვე არსებობს. გამოიყენე შესვლა ან მონაცემების აღდგენა.',
    wrongPhone:'გამოიყენე საქართველოს მოქმედი ტელეფონის ნომერი.', smsRequired:'გასაგრძელებლად დაადასტურე ნომერი SMS-ით.',
    payment:'გადახდა', free:'უფასო რეგისტრაცია', checkout:'გადახდაზე გადასვლა', quoteFailed:'რეგისტრაციის პირობები ვერ ჩაიტვირთა.',
    quoteChanged:'რეგისტრაციის პირობები შეიცვალა. გადაამოწმე და დაადასტურე ხელახლა.', pendingPayment:'გადახდა ჯერ არ დადასტურებულა.',
    paymentPendingNotice:'ანგარიში გააქტიურდება გადახდის დადასტურების შემდეგ.', paymentUnknown:'გადახდის მდგომარეობა ვერ დადასტურდა. თანხა ხელახლა არ გადაიხადო, სანამ სტატუსს არ გადაამოწმებ.',
    paymentFailed:'გადახდა არ დასრულებულა.', addHall:'დარბაზის დამატება', addOrganizer:'ორგანიზატორის ბარათის დამატება', noListings:'ბარათები ჯერ არ არის.',
    saved:'შენახულია.', pendingNote:'ბარათი საჯაროდ გამოჩნდება ადმინისტრატორის დამტკიცების შემდეგ.',
    paymentConsent:'ვეთანხმები მითითებული თანხის გადახდას ამ მომსახურებისთვის.', confirmPayment:'გადახდის შემოწმება',
    companyId:'ბიზნესის საიდენტიფიკაციო ნომერი', accountStatus:'ანგარიშის სტატუსი', previous:'წინა გვერდი', next:'შემდეგი გვერდი',
    refresh:'უახლესი ვერსიის ჩატვირთვა', details:'ბარათის მონაცემები', photoError:'მიუთითე მაქსიმუმ რვა მოქმედი HTTPS ბმული.',
  },
  ru: {
    back:'Назад', login:'Войти', logout:'Выйти', registration:'Регистрация бизнеса для мероприятий', cabinet:'Кабинет бизнеса для мероприятий',
    introduction:'Одна учётная запись для залов, организации мероприятий или обеих услуг.',
    hall:'Зал', organizer:'Организатор', both:'Обе услуги', category:'Услуги бизнеса', chooseKind:'Выберите хотя бы одну услугу.',
    business:'Название бизнеса', accountPhone:'Телефон для входа', contactPhone:'Публичный контактный телефон',
    password:'Пароль', confirmPassword:'Повторите пароль', passwordHint:'Минимум 12 символов.', passwordMismatch:'Пароли не совпадают.',
    publicConsent:'Разрешаю публикацию указанного телефона, адреса и фотографий после одобрения карточки.',
    title:'Название карточки', address:'Адрес', capacity:'Вместимость (гостей)', description:'Описание', cities:'Города обслуживания',
    city:'Город', chooseCity:'Выберите город', eventTypes:'Типы мероприятий (через запятую)', services:'Услуги (через запятую)',
    price:'Цена (необязательно)', photos:'HTTPS-ссылки на фото (по одной на строку)', photoHint:'Используйте только фотографии, которые вы имеете право публиковать.',
    catering:'Питание доступно', save:'Сохранить', saving:'Сохранение…', submit:'Зарегистрироваться', cancel:'Отмена', edit:'Изменить', retry:'Повторить',
    waiting:'На рассмотрении', approved:'Опубликовано', blocked:'Заблокировано', draft:'Черновик', loading:'Загрузка…',
    failed:'Не удалось выполнить действие. Попробуйте ещё раз.', invalid:'Проверьте обязательные поля.', forbidden:'Войдите в учётную запись ещё раз.',
    conflict:'Карточка обновилась. Ваш текст сохранён на экране. Продолжите с последней версии, чтобы не потерять изменения.',
    duplicate:'Карточка организатора уже существует. Измените существующую.', unavailable:'Выбранный город больше не доступен.',
    accountExists:'Возможно, этот номер уже используется. Войдите или восстановите доступ.',
    wrongPhone:'Укажите действующий грузинский номер телефона.', smsRequired:'Для продолжения подтвердите номер по SMS.',
    payment:'Оплата', free:'Бесплатная регистрация', checkout:'Перейти к оплате', quoteFailed:'Не удалось загрузить условия регистрации.',
    quoteChanged:'Условия регистрации изменились. Проверьте и подтвердите их заново.', pendingPayment:'Платёж ещё не подтверждён.',
    paymentPendingNotice:'Учётная запись активируется после подтверждения оплаты.', paymentUnknown:'Не удалось проверить статус платежа. Не платите повторно, пока не узнаете статус.',
    paymentFailed:'Оплата не завершена.', addHall:'Добавить зал', addOrganizer:'Добавить карточку организатора', noListings:'Пока нет карточек.',
    saved:'Сохранено.', pendingNote:'Карточка появится в каталоге после одобрения администратором.',
    paymentConsent:'Согласен оплатить указанную сумму за эту услугу.', confirmPayment:'Проверить оплату',
    companyId:'Идентификационный номер бизнеса', accountStatus:'Статус учётной записи', previous:'Предыдущая страница', next:'Следующая страница',
    refresh:'Загрузить последнюю версию', details:'Данные карточки', photoError:'Введите не более восьми действительных HTTPS-ссылок.',
  },
  en: {
    back:'Back', login:'Sign in', logout:'Sign out', registration:'Register an events business', cabinet:'Events business dashboard',
    introduction:'Use one account to list venues, offer event planning, or both.',
    hall:'Venue', organizer:'Organizer', both:'Both', category:'Business services', chooseKind:'Choose at least one service.',
    business:'Business name', accountPhone:'Account phone number', contactPhone:'Public contact phone number',
    password:'Password', confirmPassword:'Repeat password', passwordHint:'At least 12 characters.', passwordMismatch:'Passwords do not match.',
    publicConsent:'I agree to publish the listed phone number, address, and photos once the listing is approved.',
    title:'Listing title', address:'Address', capacity:'Capacity (guests)', description:'Description', cities:'Service cities',
    city:'City', chooseCity:'Choose a city', eventTypes:'Event types (comma-separated)', services:'Services (comma-separated)',
    price:'Price (optional)', photos:'HTTPS photo links (one per line)', photoHint:'Use only photos that you have permission to publish.',
    catering:'Catering available', save:'Save', saving:'Saving…', submit:'Register', cancel:'Cancel', edit:'Edit', retry:'Retry',
    waiting:'Pending review', approved:'Published', blocked:'Blocked', draft:'Draft', loading:'Loading…',
    failed:'Could not complete this action. Try again.', invalid:'Check the required fields.', forbidden:'Please sign in again.',
    conflict:'The listing changed. Your text remains here. Review the latest version to avoid overwriting changes.',
    duplicate:'You already have an organizer listing. Edit the existing listing.', unavailable:'The selected city is no longer available.',
    accountExists:'This number may already be used. Sign in or recover your account.',
    wrongPhone:'Use a valid Georgian phone number.', smsRequired:'Verify your number by SMS to continue.',
    payment:'Payment', free:'Free registration', checkout:'Continue to payment', quoteFailed:'Could not load registration terms.',
    quoteChanged:'The registration terms changed. Please review and confirm them again.', pendingPayment:'Payment has not yet been confirmed.',
    paymentPendingNotice:'Your account will activate after payment is confirmed.', paymentUnknown:'Could not check payment status. Do not pay again until you can verify the status.',
    paymentFailed:'Payment was not completed.', addHall:'Add a venue', addOrganizer:'Add an organizer listing', noListings:'No listings yet.',
    saved:'Saved.', pendingNote:'The listing will appear in the directory after an administrator approves it.',
    paymentConsent:'I agree to pay the stated amount for this service.', confirmPayment:'Check payment',
    companyId:'Business identification number', accountStatus:'Account status', previous:'Previous page', next:'Next page',
    refresh:'Load the latest version', details:'Listing details', photoError:'Enter up to eight valid HTTPS links.',
  }
} as const;

export type OwnerDraft = {
  id?:string; revision?:number; kind:EventListingKind; title:string; cityIds:string[]; address:string; capacity:string;
  description:string; eventTypes:string; services:string; priceText:string; photos:string; catering:boolean;
  logo?:string|null; logoPending?:boolean; logoDirty?:boolean; galleryPending?:boolean;
};
export const freshOwnerDraft = (kind:EventListingKind):OwnerDraft=>({
  kind,title:'',cityIds:[],address:'',capacity:'',description:'',eventTypes:'',services:'',priceText:'',photos:'',catering:false,
});
export function draftFromListing(row:EventListing & {revision:number}):OwnerDraft {
  return {
    id:row.id,revision:row.revision,kind:row.kind,title:row.title,cityIds:[...row.cityIds],address:row.address??'',
    capacity:row.capacity==null?'':String(row.capacity),description:row.description,eventTypes:row.eventTypes.join(', '),
    services:row.services.join(', '),priceText:row.priceText??'',photos:row.photos.join('\n'),catering:row.catering===true,
    ...(row.kind==='organizer'&&organizerLogoUrl(row.logo)?{logo:row.logo}:{}),
  };
}
export function canonicalOwnerPhone(value:string) {
  if(!/^\+?[0-9 ()-]+$/.test(value.trim()))return null;
  const digits=value.replace(/\D/g,'');
  const local=digits.length===12&&digits.startsWith('995')?digits.slice(3):digits;
  return /^[345]\d{8}$/.test(local)?'+995'+local:null;
}

const split=(value:string,separator:RegExp)=>[...new Set(value.split(separator).map(x=>x.trim()).filter(Boolean))];
export function prepareOwnerDraft(form:OwnerDraft,cities:ReadonlyArray<City>) {
  const cityIds=[...new Set(form.cityIds)];
  if(!cityIds.length||cityIds.some(id=>!cities.some(city=>city.id===id&&city.isActive)))return {error:'unavailable'} as const;
  if(form.logoPending||form.galleryPending)return {error:'invalid'} as const;
  if(!form.title.trim()||!form.description.trim())return {error:'invalid'} as const;
  const capacity=Number(form.capacity);
  if(form.kind==='hall'&&(!form.address.trim()||!Number.isInteger(capacity)||capacity<1||capacity>100000||cityIds.length!==1))
    return {error:'invalid'} as const;
  const photos=split(form.photos,/\r?\n/);
  if(photos.length>8||photos.some(photo=>{
    if(form.kind==='organizer'&&isEventGalleryUpload(photo))return false;
    try{const url=new URL(photo);return url.protocol!=='https:'||!!url.username||!!url.password||url.href.length>2048;}
    catch{return true;}
  }))return {error:'photoError'} as const;
  const eventTypes=split(form.eventTypes,/,/),services=split(form.services,/,/);
  if([eventTypes,services].some(list=>list.length>12||list.some(item=>item.length>120)))return {error:'invalid'} as const;
  return {value:{
    id:form.id,revision:form.revision,kind:form.kind,title:form.title.trim(),cityIds,description:form.description.trim(),
    eventTypes,services,priceText:form.priceText.trim()||undefined,photos,
    ...(form.kind==='hall'?{address:form.address.trim(),capacity,catering:form.catering}:form.logoDirty?{logo:form.logo??null}:{}),
  }} as const;
}

export function EventOwnerFields({lang,draft,cities,onChange,titleLabel,uploadButtonLabel,showLogo=false}:{
  lang:Language;draft:OwnerDraft;cities:ReadonlyArray<City>;onChange:(draft:OwnerDraft)=>void;showLogo?:boolean;titleLabel?:string;uploadButtonLabel?:string;
}) {
  const t=ownerCopy[lang], hint=useId();
  const current=useRef(draft);current.current=draft;
  const patch=(value:Partial<OwnerDraft>)=>{const next={...current.current,...value};current.current=next;onChange(next);};
  const update=<K extends keyof OwnerDraft,>(key:K,value:OwnerDraft[K])=>patch({[key]:value});
  const list=cities.filter(city=>city.isActive);
  return <fieldset className={surface} data-event-kind={draft.kind}>
    <legend className="px-1 font-bold">{t[draft.kind]}</legend>
    <label>{titleLabel??t.title}<input name={draft.kind+'-title'} className={input} required maxLength={120} value={draft.title} onChange={e=>update('title',e.target.value)}/></label>
    {draft.kind==='hall'?<>
      <label>{t.city}<select name="hall-city" className={input} required value={draft.cityIds[0]??''} onChange={e=>update('cityIds',e.target.value?[e.target.value]:[])}>
        <option value="">{t.chooseCity}</option>{list.map(city=><option key={city.id} value={city.id}>{city.name}</option>)}
      </select></label>
      <label>{t.address}<input name="hall-address" className={input} required maxLength={240} value={draft.address} onChange={e=>update('address',e.target.value)}/></label>
      <label>{t.capacity}<input name="hall-capacity" className={input} type="number" inputMode="numeric" min={1} max={100000} step={1} required
        value={draft.capacity} onChange={e=>update('capacity',e.target.value)}/></label>
      <label className="inline-flex min-h-11 items-center gap-2"><input type="checkbox" checked={draft.catering} onChange={e=>update('catering',e.target.checked)}/>{t.catering}</label>
    </>:<fieldset className="max-h-52 overflow-y-auto rounded-lg border border-slate-600 p-2">
      <legend className="px-1">{t.cities}</legend>
      <div className="grid grid-cols-1 gap-x-3 sm:grid-cols-2">
        {list.map(city=><label key={city.id} className="inline-flex min-h-11 items-center gap-2">
          <input type="checkbox" name="organizer-cities" value={city.id} checked={draft.cityIds.includes(city.id)}
            onChange={e=>update('cityIds',e.target.checked?[...draft.cityIds,city.id]:draft.cityIds.filter(id=>id!==city.id))}/>{city.name} {draft.cityIds[0]===city.id&&<span className="text-xs">({lang==='ka'?'რეგისტრაციის ტარიფის ქალაქი':lang==='ru'?'город для тарифа регистрации':'city for registration pricing'})</span>}
        </label>)}
      </div>
    </fieldset>}
    {showLogo&&draft.kind==='organizer'&&<OrganizerLogoPicker lang={lang} logo={draft.logo}
      onChange={logo=>patch({logo,logoDirty:true})} onPending={pending=>update('logoPending',pending)}/>}
    <label>{t.description}<textarea name={draft.kind+'-description'} className={input} rows={3} required maxLength={2500}
      value={draft.description} onChange={e=>update('description',e.target.value)}/></label>
    <label>{t.eventTypes}<input className={input} maxLength={1451} value={draft.eventTypes} onChange={e=>update('eventTypes',e.target.value)}/></label>
    <label>{t.services}<input className={input} maxLength={1451} value={draft.services} onChange={e=>update('services',e.target.value)}/></label>
    <label>{t.price}<input className={input} maxLength={120} value={draft.priceText} onChange={e=>update('priceText',e.target.value)}/></label>
    {draft.kind==='organizer'?<EventGalleryPicker lang={lang} value={draft.photos} uploadButtonLabel={uploadButtonLabel} onChange={photos=>update('photos',photos)}
      onPending={pending=>update('galleryPending',pending)}/>:<>
    <label>{t.photos}<textarea className={input} rows={3} maxLength={16400} aria-describedby={hint} value={draft.photos}
      onChange={e=>update('photos',e.target.value)}/></label>
    <p id={hint} className="text-sm text-slate-300">{t.photoHint}</p></>}
  </fieldset>;
}
