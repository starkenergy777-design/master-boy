import {EventGalleryPicker,EventGalleryPreviews,eventGalleryCopy,isEventGalleryUpload} from './EventGalleryPicker.js';
import {EventOrganizerLogo} from './EventOrganizerLogo.js';
import React, {useEffect, useRef, useState} from 'react';
import {api} from '../api.js';
import type {City, Language} from '../types.js';
import type {EventListing, EventListingKind} from './EventDirectory.js';

type Status = 'DRAFT' | 'APPROVED' | 'BLOCKED';
type Listing = EventListing & {businessId: string; status: Status; revision: number};
const copy = {
  ka: ['ახალი ბარათი','დარბაზი','ორგანიზატორი','ბიზნესის სახელი','ბარათის სათაური','ტელეფონი','ქალაქები','მისამართი','ტევადობა (სტუმრები)','აღწერა','ღონისძიებების ტიპები (მძიმით)','მომსახურებები (მძიმით)','ფასი (არასავალდებულო)','ფოტოების HTTPS ბმულები (თითო ხაზზე)','კვება ხელმისაწვდომია','შეინახე მონახაზად','შეცვლა','გამოქვეყნება','დამალვა','დაბლოკვა','მონახაზი','გამოქვეყნებული','დაბლოკილი','იტვირთება…','სიის ჩატვირთვა ვერ მოხერხდა','შენახვა ვერ მოხერხდა. გადაამოწმე ველები და ბიზნესის მონაცემები.','შენახულია','ბარათები ჯერ არ არის','აირჩიე მინიმუმ ერთი ქალაქი','გაუქმება','იმავე ბიზნესისთვის ახალი ბარათი','სცადე თავიდან','კატეგორია','წინა გვერდი','შემდეგი გვერდი','გამოქვეყნებული ბარათის შეცვლის შემდეგ ხელახლა გამოქვეყნება დაგჭირდება.',"სხვა ადმინისტრატორმა ბარათი განაახლა. შენი ტექსტი შენარჩუნებულია; გადაამოწმე უახლესი ვერსია.","ჩატვირთე უახლესი ვერსია და გააუქმე ეს მონახაზი","ვადასტურებ, რომ ბიზნესმა ტელეფონის, მისამართისა და ფოტოების საჯაროდ გამოქვეყნების უფლება მოგვცა.","დაადასტურე გამოქვეყნება","ამ ბიზნესს ორგანიზატორის ბარათი უკვე აქვს. შეცვალე არსებული ბარათი.","ბიზნესის სახელი ან ტელეფონი დაკავშირებულ ბარათებს არ ემთხვევა.","არჩეული ქალაქებიდან რომელიმე აღარ არის აქტიური. აირჩიე მოქმედი ქალაქი.","საჭიროა ადმინისტრატორის აქტიური სესია.","ვერ ჩაიტვირთა უახლესი ვერსია.","აირჩიე მოქმედი ქალაქი და შეავსე სავალდებულო ველები.","ფოტოებისთვის დაუშვებელია რვაზე მეტი ბმული; თითოეული უნდა იწყებოდეს https://.","ბარათის კონტაქტი","ფოტოს ბმულები","განბლოკვა და მონახაზად დაბრუნება","ატვირთვის ნაცვლად გამოიყენე სანდო საჯარო ფოტო-ბმული."],
  ru: ['Новая карточка','Зал','Организатор','Название компании','Название карточки','Телефон','Города','Адрес','Вместимость (гостей)','Описание','Типы мероприятий (через запятую)','Услуги (через запятую)','Цена (необязательно)','HTTPS-ссылки на фото (по одной на строку)','Доступно питание','Сохранить черновик','Изменить','Опубликовать','Скрыть','Заблокировать','Черновик','Опубликовано','Заблокировано','Загрузка…','Не удалось загрузить список','Не удалось сохранить. Проверьте поля и данные компании.','Сохранено','Карточек пока нет','Выберите хотя бы один город','Отмена','Новая карточка той же компании','Повторить','Категория','Предыдущая страница','Следующая страница','После изменения опубликованную карточку нужно опубликовать снова.',"Карточку обновил другой администратор. Ваш текст сохранён; проверьте новую версию.","Загрузить новую версию и отбросить этот черновик","Компания разрешила публично показать телефон, адрес и фотографии.","Подтвердить публикацию","У компании уже есть карточка организатора. Измените существующую.","Название или телефон не совпадает со связанными карточками.","Один из выбранных городов больше не активен.","Требуется активная сессия администратора.","Не удалось загрузить новую версию.","Выберите активный город и заполните обязательные поля.","Укажите до восьми ссылок на фото, каждая должна начинаться с https://.","Контакт карточки","Ссылки на фото","Разблокировать и вернуть в черновики","Укажите доверенную публичную ссылку на фото."],
  en: ['New listing','Venue','Organizer','Business name','Listing title','Phone','Cities','Address','Capacity (guests)','Description','Event types (comma-separated)','Services (comma-separated)','Price (optional)','HTTPS photo links (one per line)','Catering available','Save draft','Edit','Publish','Hide','Block','Draft','Published','Blocked','Loading…','Could not load listings','Could not save. Check the fields and business details.','Saved','No listings yet','Select at least one city','Cancel','New listing for this business','Retry','Category','Previous page','Next page','Editing a published listing requires publishing it again.',"Another administrator updated this listing. Your text is preserved; review the latest version.","Load the latest version and discard this draft","The business has authorized publication of its phone, address, and photos.","Confirm publication","This business already has an organizer listing. Edit its existing card.","The business name or phone does not match its linked listings.","One of the selected cities is no longer active.","An active administrator session is required.","Could not load the latest version.","Choose an active city and fill in required fields.","Use up to eight photo links, each beginning with https://.","Listing contact","Photo links","Unblock and return to draft","Use a trusted public photo link."],
} as const;

const createConflictCopy = {
  ka:'იმავე მონახაზის მოთხოვნა უკვე დამუშავდა. ახალი ბარათის დაწყებამდე გადაამოწმე სია.',
  ru:'Этот запрос уже обработан. Проверьте список перед созданием новой карточки.',
  en:'This draft request was already processed. Check the listings before creating another card.',
} as const;
const inputClass = 'w-full min-h-11 rounded-lg border border-slate-600 bg-slate-950 px-3 py-2 text-sm text-slate-100';
const buttonClass = 'min-h-11 rounded-lg border border-slate-600 bg-slate-900 px-3 py-2 text-sm font-semibold text-slate-100 disabled:opacity-50';
type Draft = {
  id?: string; businessId?: string; revision?: number; idempotencyKey?: string; kind: EventListingKind; businessName: string;
  title: string; phone: string; cityIds: string[]; address: string; capacity: string;
  description: string; eventTypes: string; services: string; priceText: string; photos: string; catering: boolean; galleryPending?: boolean;
};
const empty = ():Draft=>({idempotencyKey:crypto.randomUUID(),kind:'hall',businessName:'',title:'',phone:'',cityIds:[],address:'',capacity:'',description:'',eventTypes:'',services:'',priceText:'',photos:'',catering:false});
const editing = (item:Listing):Draft=>({...empty(),...item,idempotencyKey:undefined,address:item.address??'',capacity:item.capacity==null?'':String(item.capacity),eventTypes:item.eventTypes.join(', '),services:item.services.join(', '),photos:item.photos.join('\n'),priceText:item.priceText??'',catering:!!item.catering});

export function EventAdmin({lang,kind}: {lang: Language;kind?:EventListingKind}) {
  const t=copy[lang];
  const [list,setList]=useState<Listing[]>([]);
  const [cities,setCities]=useState<City[]>([]);
  const [form,setForm]=useState<Draft|null>(null);
  const [loading,setLoading]=useState(true);
  const [loadFailed,setLoadFailed]=useState(false);
  const [retry,setRetry]=useState(0);
  const [pageTrail,setPageTrail]=useState<string[]>([]);
  const [nextCursor,setNextCursor]=useState<string|null>(null);
  const cursor=pageTrail.at(-1);
  const [busy,setBusy]=useState(false);
  type Notice = 'saved'|'error'|'cities'|'stale'|'organizer'|'business'|'inactive'|'authorization'|'reload'|'invalid'|'photos'|'duplicate'|'registration';
  const [notice,setNotice]=useState<Notice|null>(null);
  const [publish,setPublish]=useState<{item:Listing;consent:boolean}|null>(null);
  const inFlight=useRef(false);
  const formStart=useRef<HTMLSelectElement>(null);
  const publicationCheck=useRef<HTMLInputElement>(null);
  const editingOpen=!!form, publicationOpen=!!publish;
  useEffect(()=>{if(editingOpen)formStart.current?.focus();},[editingOpen]);
  useEffect(()=>{if(publicationOpen)publicationCheck.current?.focus();},[publicationOpen]);
  useEffect(()=>{
    const ctl=new AbortController();
    setLoading(true);setLoadFailed(false);
    void Promise.all([
      api.request<{listings:Listing[];hasMore:boolean;nextCursor:string|null}>(
        '/events/admin/listings?'+new URLSearchParams({...kind?{kind}:{},...cursor?{after:cursor}:{}}).toString(),{signal:ctl.signal}),
      api.request<City[]>('/cities',{signal:ctl.signal}),
    ]).then(([listings,catalog])=>{
      if(ctl.signal.aborted)return;
      if(!Array.isArray(listings?.listings)||!Array.isArray(catalog)||typeof listings.hasMore!=='boolean'||
        (listings.hasMore&&(typeof listings.nextCursor!=='string'||!/^[-_A-Za-z0-9]{1,160}$/.test(listings.nextCursor)||listings.nextCursor===cursor))) {
        throw new Error('Invalid event directory response');
      }
      setList(listings.listings);setNextCursor(listings.hasMore?listings.nextCursor:null);setCities(catalog.filter(c=>c.isActive));
    }).catch(()=>{if(!ctl.signal.aborted)setLoadFailed(true);}).finally(()=>{if(!ctl.signal.aborted)setLoading(false);});
    return ()=>ctl.abort();
  },[retry,lang,cursor,kind]);

  const field=<K extends keyof Draft,>(key:K,v:Draft[K])=>setForm(prev=>prev?{...prev,[key]:v}:prev);
  const begin=(draft:Draft)=>{setNotice(null);setForm(draft);};
  const split=(value:string,separator:RegExp)=>value.split(separator).map(x=>x.trim()).filter(Boolean);
  function fail(error:unknown) {
    const {code,status}=error as {code?:string;status?:number};
    if(code==='EVENT_REVISION_CONFLICT'){setNotice('stale');setRetry(n=>n+1);}
    else if(code==='EVENT_CREATE_INTENT_CONFLICT'){setNotice('duplicate');setRetry(n=>n+1);}
    else if(code==='EVENT_REGISTRATION_REQUIRED')setNotice('registration');
    else if(code==='EVENT_ORGANIZER_ALREADY_EXISTS')setNotice('organizer');
    else if(code==='EVENT_BUSINESS_DETAILS_CONFLICT')setNotice('business');
    else if(code==='EVENT_CITY_UNAVAILABLE')setNotice('inactive');
    else if(status===401||status===403)setNotice('authorization');
    else setNotice('error');
  }
  async function save(e:React.FormEvent) {
    e.preventDefault();
    if(!form||inFlight.current||notice==='stale'||form.galleryPending)return;
    const {kind,businessName,title,phone,cityIds,description,address,capacity,catering,priceText,id,businessId,revision,idempotencyKey}=form;
    const photos=split(form.photos,/\r?\n/);
    if(!cityIds.length){setNotice('cities');return;}
    const known=new Set(cities.map(city=>city.id));
    if(cityIds.some(city=>!known.has(city))){setNotice('inactive');return;}
    if(!businessName.trim()||!title.trim()||!phone.trim()||!description.trim()||
      (kind==='hall'&&(!address.trim()||!Number.isInteger(Number(capacity))||Number(capacity)<1))){setNotice('invalid');return;}
    if(photos.length>8||photos.some(photo=>!photo.startsWith('https://')&&!(kind==='organizer'&&isEventGalleryUpload(photo)))){setNotice('photos');return;}
    inFlight.current=true;setBusy(true);setNotice(null);
    try {
      await api.request('/events/admin/listings',{method:'POST',body:JSON.stringify({
        id,businessId,revision,idempotencyKey:id?undefined:idempotencyKey,kind,businessName,title,phone,cityIds,description,priceText:priceText.trim()||undefined,
        ...(kind==='hall'?{address,capacity:Number(capacity),catering}:{}),
        eventTypes:split(form.eventTypes,/,/),services:split(form.services,/,/),photos,
      })});
      setNotice('saved');setForm(null);setPageTrail([]);setRetry(n=>n+1);
    } catch (error) {fail(error);}
    finally {inFlight.current=false;setBusy(false);}
  }
  async function status(item:Listing,next:Status) {
    if(inFlight.current||form)return;
    if(next==='APPROVED'&&(!publish?.consent||publish.item.id!==item.id))return;
    inFlight.current=true;setBusy(true);setNotice(null);
    try {
      await api.request('/events/admin/listings/'+encodeURIComponent(item.id)+'/status',{method:'PATCH',
        body:JSON.stringify({status:next,revision:item.revision,...(next==='APPROVED'?{publicationConfirmed:true}:{})})});
      setNotice('saved');setPublish(null);setRetry(n=>n+1);
    } catch (error) {setPublish(null);fail(error);}
    finally {inFlight.current=false;setBusy(false);}
  }
  async function openListing(item:Listing,review=false) {
    if(item.kind==='hall'){if(review){setNotice(null);setPublish({item,consent:false});}else begin(editing(item));return;}
    if(inFlight.current)return;
    inFlight.current=true;setBusy(true);setNotice(null);
    try {
      const {listing}=await api.request<{listing:Listing}>('/events/admin/listings/'+encodeURIComponent(item.id));
      if(listing?.id!==item.id||!Number.isInteger(listing.revision))throw new Error('Invalid event listing response');
      if(review){
        if(listing.status!=='DRAFT'){setNotice('stale');setRetry(n=>n+1);return;}
        setPublish({item:listing,consent:false});
      }else begin(editing(listing));
    } catch {setNotice('reload');}
    finally {inFlight.current=false;setBusy(false);}
  }
  async function reopenLatest() {
    if(!form?.id||inFlight.current)return;
    inFlight.current=true;setBusy(true);
    try {
      const {listing}=await api.request<{listing:Listing}>('/events/admin/listings/'+encodeURIComponent(form.id));
      if(listing?.id!==form.id||!Number.isInteger(listing.revision))throw new Error('Invalid event listing response');
      begin(editing(listing));
    } catch {setNotice('reload');}
    finally {inFlight.current=false;setBusy(false);}
  }
  const noticeText:Record<Notice,string>={
    saved:t[26],error:t[25],cities:t[28],stale:t[36],organizer:t[40],business:t[41],inactive:t[42],
    authorization:t[43],reload:t[44],invalid:t[45],photos:form?.kind==='organizer'?eventGalleryCopy[lang].limit:t[46],duplicate:createConflictCopy[lang],registration:lang==='ka'?'გამოქვეყნებამდე ბიზნესმა რეგისტრაცია უნდა გაააქტიუროს.':lang==='ru'?'Перед публикацией компания должна активировать регистрацию.':'The business must activate registration before publishing.',
  };
  const commandsLocked=busy||loading||loadFailed||editingOpen||publicationOpen;
  const statusLabel=(s:Status)=>s==='APPROVED'?t[21]:s==='BLOCKED'?t[22]:t[20];
  return <section className="min-w-0 space-y-3 py-3 text-slate-100" data-testid="events-admin">
    <button type="button" className={buttonClass} disabled={commandsLocked} onClick={()=>begin({...empty(),...(kind?{kind}:{})})}>{t[0]}</button>
    {loading&&<p role="status">{t[23]}</p>}
    {loadFailed&&<div role="alert" className="space-y-2"><p>{t[24]}</p><button className={buttonClass} type="button" onClick={()=>setRetry(n=>n+1)}>{t[31]}</button></div>}
    {notice&&<p role={notice==='saved'?'status':'alert'} className={notice==='saved'?'text-emerald-300':'text-rose-300'}>{noticeText[notice]}</p>}
    {publish&&<div className="space-y-3 rounded-xl border border-emerald-600 p-3" data-testid="event-publish-review">
      <h3 className="break-words font-bold">{publish.item.title}</h3>
      {publish.item.kind==='organizer'&&<EventOrganizerLogo logo={publish.item.logo} preview/>}
      <p className="break-words">{t[47]}: {publish.item.phone}{publish.item.address?' · '+publish.item.address:''}</p>
      {publish.item.kind==='organizer'?<EventGalleryPreviews lang={lang} photos={publish.item.photos}/>:publish.item.photos.length>0&&<div className="space-y-1"><p>{t[48]}</p><ul>{publish.item.photos.map(photo=><li className="break-all text-sm text-slate-300" key={photo}>{photo}</li>)}</ul></div>}
      <label className="flex min-h-11 items-center gap-2"><input ref={publicationCheck} type="checkbox" disabled={busy} checked={publish.consent} onChange={e=>{const consent=e.target.checked;setPublish(previous=>previous?{...previous,consent}:null);}}/>{t[38]}</label>
      <div className="flex flex-wrap gap-2"><button type="button" className={buttonClass+' border-emerald-500'} disabled={busy||!publish.consent} onClick={()=>void status(publish.item,'APPROVED')}>{t[39]}</button><button type="button" className={buttonClass} disabled={busy} onClick={()=>setPublish(null)}>{t[29]}</button></div>
    </div>}
    {form&&<form onSubmit={save} className="space-y-3 rounded-xl border border-slate-700 p-3">
      {form.id&&list.some(item=>item.id===form.id&&item.status==='APPROVED')&&<p className="text-amber-200">{t[35]}</p>}
      <fieldset disabled={busy} className="grid min-w-0 gap-3 md:grid-cols-2">
        <label className="grid gap-1">{t[32]}<select ref={formStart} className={inputClass} value={form.kind} disabled={!!form.id||!!kind||form.galleryPending} onChange={e=>{const kind=e.target.value as EventListingKind;setForm(previous=>previous?{...previous,kind,photos:'',galleryPending:false,cityIds:kind==='hall'?previous.cityIds.slice(0,1):previous.cityIds}:previous);}}><option value="hall">{t[1]}</option><option value="organizer">{t[2]}</option></select></label>
        <label className="grid gap-1">{t[3]}<input className={inputClass} required maxLength={120} readOnly={!!form.businessId&&!form.id} value={form.businessName} onChange={e=>field('businessName',e.target.value)}/></label>
        <label className="grid gap-1">{t[4]}<input className={inputClass} required maxLength={120} value={form.title} onChange={e=>field('title',e.target.value)}/></label>
        <label className="grid gap-1">{t[5]}<input className={inputClass} type="tel" required maxLength={32} readOnly={!!form.businessId&&!form.id} value={form.phone} onChange={e=>field('phone',e.target.value)}/></label>
        <fieldset className="min-w-0 rounded-lg border border-slate-700 p-2 md:col-span-2"><legend>{t[6]}</legend><div className="max-h-40 overflow-auto grid grid-cols-2 gap-x-3">
          {cities.map(city=><label key={city.id} className="flex min-h-10 items-center gap-2 break-words"><input type="checkbox" checked={form.cityIds.includes(city.id)} onChange={e=>field('cityIds',e.target.checked?(form.kind==='hall'?[city.id]:[...form.cityIds,city.id]):form.cityIds.filter(x=>x!==city.id))}/>{city.name}</label>)}
        </div></fieldset>
        {form.kind==='hall'&&<>
          <label className="grid gap-1">{t[7]}<input className={inputClass} required maxLength={240} value={form.address} onChange={e=>field('address',e.target.value)}/></label>
          <label className="grid gap-1">{t[8]}<input className={inputClass} type="number" required min={1} max={100000} value={form.capacity} onChange={e=>field('capacity',e.target.value)}/></label>
          <label className="flex min-h-11 items-center gap-2"><input type="checkbox" checked={form.catering} onChange={e=>field('catering',e.target.checked)}/>{t[14]}</label>
        </>}
        <label className="grid gap-1 md:col-span-2">{t[9]}<textarea className={inputClass} rows={3} maxLength={2500} required value={form.description} onChange={e=>field('description',e.target.value)}/></label>
        <label className="grid gap-1">{t[10]}<input className={inputClass} maxLength={500} value={form.eventTypes} onChange={e=>field('eventTypes',e.target.value)}/></label>
        <label className="grid gap-1">{t[11]}<input className={inputClass} maxLength={500} value={form.services} onChange={e=>field('services',e.target.value)}/></label>
        <label className="grid gap-1">{t[12]}<input className={inputClass} maxLength={100} value={form.priceText} onChange={e=>field('priceText',e.target.value)}/></label>
        {form.kind==='organizer'?<EventGalleryPicker lang={lang} value={form.photos} onChange={photos=>field('photos',photos)}
          onPending={pending=>field('galleryPending',pending)}/>:<label className="grid gap-1 md:col-span-2">{t[13]}<span className="text-xs text-slate-300">{t[50]}</span><textarea className={inputClass} rows={3} maxLength={16391} value={form.photos} onChange={e=>field('photos',e.target.value)}/></label>}
      </fieldset>
      {(notice==='stale'||notice==='reload')&&form.id&&<button type="button" className={buttonClass} disabled={busy||loading||loadFailed} onClick={()=>void reopenLatest()}>{t[37]}</button>}
      <div className="flex flex-wrap gap-2"><button className={buttonClass+' border-emerald-500'} disabled={busy||form.galleryPending||notice==='stale'||notice==='reload'} type="submit">{t[15]}</button><button className={buttonClass} disabled={busy} type="button" onClick={()=>{setForm(null);setNotice(null);}}>{t[29]}</button></div>
    </form>}
    {!loading&&!loadFailed&&list.length===0&&<p>{t[27]}</p>}
    {list.map(item=><article key={item.id} className="space-y-2 rounded-xl border border-slate-700 p-3">
      <h3 className="break-words font-bold">{item.title}</h3>
      {item.kind==='organizer'&&<EventOrganizerLogo logo={item.logo} preview/>}
      <p className="break-words text-sm text-slate-300">{item.businessName} · {item.kind==='hall'?t[1]:t[2]} · {statusLabel(item.status)}</p>
      <div className="flex flex-wrap gap-2">
        <button type="button" className={buttonClass} disabled={commandsLocked} onClick={()=>void openListing(item)}>{t[16]}</button>
        <button type="button" className={buttonClass} disabled={commandsLocked} onClick={()=>begin({...empty(),...(kind?{kind}:{}),businessId:item.businessId,businessName:item.businessName,phone:item.phone,cityIds:item.cityIds.slice(0,1)})}>{t[30]}</button>
        {item.status==='DRAFT'&&<button type="button" className={buttonClass+' border-emerald-500'} disabled={commandsLocked} onClick={()=>void openListing(item,true)}>{t[17]}</button>}
        {item.status!=='DRAFT'&&<button type="button" className={buttonClass} disabled={commandsLocked} onClick={()=>void status(item,'DRAFT')}>{item.status==='BLOCKED'?t[49]:t[18]}</button>}
        {item.status!=='BLOCKED'&&<button type="button" className={buttonClass+' border-rose-500'} disabled={commandsLocked} onClick={()=>void status(item,'BLOCKED')}>{t[19]}</button>}
      </div>
    </article>)}
    {!loading&&!loadFailed&&(pageTrail.length>0||nextCursor)&&<div data-sa-event-pagination className="flex flex-wrap gap-2">
      {pageTrail.length>0&&<button type="button" className={buttonClass} disabled={commandsLocked} onClick={()=>setPageTrail(pages=>pages.slice(0,-1))}>{t[33]}</button>}
      {nextCursor&&<button type="button" className={buttonClass} disabled={commandsLocked} onClick={()=>setPageTrail(pages=>pages.includes(nextCursor)?pages:[...pages,nextCursor])}>{t[34]}</button>}
    </div>}
  </section>;
}
