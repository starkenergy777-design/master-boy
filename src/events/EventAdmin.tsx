import React, {useEffect, useState} from 'react';
import {api} from '../api.js';
import type {City, Language} from '../types.js';
import type {EventListing, EventListingKind} from './EventDirectory.js';

type Status = 'DRAFT' | 'APPROVED' | 'BLOCKED';
type Listing = EventListing & {businessId: string; status: Status};
const copy = {
  ka: ['ახალი ბარათი','დარბაზი','ორგანიზატორი','ბიზნესის სახელი','ბარათის სათაური','ტელეფონი','ქალაქები','მისამართი','ტევადობა (სტუმრები)','აღწერა','ღონისძიებების ტიპები (მძიმით)','მომსახურებები (მძიმით)','ფასი (არასავალდებულო)','ფოტოების HTTPS ბმულები (თითო ხაზზე)','კვება ხელმისაწვდომია','შეინახე მონახაზად','შეცვლა','გამოქვეყნება','დამალვა','დაბლოკვა','მონახაზი','გამოქვეყნებული','დაბლოკილი','იტვირთება…','სიის ჩატვირთვა ვერ მოხერხდა','შენახვა ვერ მოხერხდა. გადაამოწმე ველები და ბიზნესის მონაცემები.','შენახულია','ბარათები ჯერ არ არის','აირჩიე მინიმუმ ერთი ქალაქი','გაუქმება','იმავე ბიზნესისთვის ახალი ბარათი','სცადე თავიდან','კატეგორია','წინა გვერდი','შემდეგი გვერდი','გამოქვეყნებული ბარათის შეცვლის შემდეგ ხელახლა გამოქვეყნება დაგჭირდება.'],
  ru: ['Новая карточка','Зал','Организатор','Название компании','Название карточки','Телефон','Города','Адрес','Вместимость (гостей)','Описание','Типы мероприятий (через запятую)','Услуги (через запятую)','Цена (необязательно)','HTTPS-ссылки на фото (по одной на строку)','Доступно питание','Сохранить черновик','Изменить','Опубликовать','Скрыть','Заблокировать','Черновик','Опубликовано','Заблокировано','Загрузка…','Не удалось загрузить список','Не удалось сохранить. Проверьте поля и данные компании.','Сохранено','Карточек пока нет','Выберите хотя бы один город','Отмена','Новая карточка той же компании','Повторить','Категория','Предыдущая страница','Следующая страница','После изменения опубликованную карточку нужно опубликовать снова.'],
  en: ['New listing','Venue','Organizer','Business name','Listing title','Phone','Cities','Address','Capacity (guests)','Description','Event types (comma-separated)','Services (comma-separated)','Price (optional)','HTTPS photo links (one per line)','Catering available','Save draft','Edit','Publish','Hide','Block','Draft','Published','Blocked','Loading…','Could not load listings','Could not save. Check the fields and business details.','Saved','No listings yet','Select at least one city','Cancel','New listing for this business','Retry','Category','Previous page','Next page','Editing a published listing requires publishing it again.'],
} as const;

const inputClass = 'w-full min-h-11 rounded-lg border border-slate-600 bg-slate-950 px-3 py-2 text-sm text-slate-100';
const buttonClass = 'min-h-11 rounded-lg border border-slate-600 bg-slate-900 px-3 py-2 text-sm font-semibold text-slate-100 disabled:opacity-50';
type Draft = {
  id?: string; businessId?: string; kind: EventListingKind; businessName: string;
  title: string; phone: string; cityIds: string[]; address: string; capacity: string;
  description: string; eventTypes: string; services: string; priceText: string; photos: string; catering: boolean;
};
const empty = ():Draft=>({kind:'hall',businessName:'',title:'',phone:'',cityIds:[],address:'',capacity:'',description:'',eventTypes:'',services:'',priceText:'',photos:'',catering:false});
const editing = (item:Listing):Draft=>({...empty(),...item,address:item.address??'',capacity:item.capacity==null?'':String(item.capacity),eventTypes:item.eventTypes.join(', '),services:item.services.join(', '),photos:item.photos.join('\n'),priceText:item.priceText??'',catering:!!item.catering});

export function EventAdmin({lang}: {lang: Language}) {
  const t=copy[lang];
  const [list,setList]=useState<Listing[]>([]);
  const [cities,setCities]=useState<City[]>([]);
  const [form,setForm]=useState<Draft|null>(null);
  const [loading,setLoading]=useState(true);
  const [loadFailed,setLoadFailed]=useState(false);
  const [retry,setRetry]=useState(0);
  const [page,setPage]=useState(0);
  const [hasMore,setHasMore]=useState(false);
  const [busy,setBusy]=useState(false);
  const [notice,setNotice]=useState<'saved'|'error'|'cities'|null>(null);
  useEffect(()=>{
    const ctl=new AbortController();
    setLoading(true);setLoadFailed(false);
    void Promise.all([
      api.request<{listings:Listing[];hasMore:boolean}>('/events/admin/listings?offset='+String(page*100),{signal:ctl.signal}),
      api.request<City[]>('/cities',{signal:ctl.signal}),
    ]).then(([listings,catalog])=>{
      if(ctl.signal.aborted)return;
      setList(listings.listings);setHasMore(listings.hasMore);setCities(catalog.filter(c=>c.isActive));
    }).catch(()=>{if(!ctl.signal.aborted)setLoadFailed(true);}).finally(()=>{if(!ctl.signal.aborted)setLoading(false);});
    return ()=>ctl.abort();
  },[retry,lang,page]);

  const field=<K extends keyof Draft,>(key:K,v:Draft[K])=>setForm(prev=>prev?{...prev,[key]:v}:prev);
  const begin=(draft:Draft)=>{setNotice(null);setForm(draft);};
  const split=(value:string,separator:RegExp)=>value.split(separator).map(x=>x.trim()).filter(Boolean);
  async function save(e:React.FormEvent) {
    e.preventDefault();
    if(!form||busy)return;
    if(!form.cityIds.length){setNotice('cities');return;}
    setBusy(true);setNotice(null);
    try {
      const {kind,businessName,title,phone,cityIds,description,address,capacity,catering,priceText,id,businessId}=form;
      await api.request('/events/admin/listings',{method:'POST',body:JSON.stringify({
        id,businessId,kind,businessName,title,phone,cityIds,description,priceText:priceText.trim()||undefined,
        ...kind==='hall'?{address,capacity:Number(capacity),catering}:{},
        eventTypes:split(form.eventTypes,/,/),services:split(form.services,/,/),photos:split(form.photos,/\r?\n/),
      })});
      setNotice('saved');setForm(null);setPage(0);setRetry(n=>n+1);
    } catch {setNotice('error');}
    finally {setBusy(false);}
  }
  async function status(item:Listing,next:Status) {
    if(busy)return;
    setBusy(true);setNotice(null);
    try {
      await api.request('/events/admin/listings/'+encodeURIComponent(item.id)+'/status',{method:'PATCH',body:JSON.stringify({status:next})});
      setNotice('saved');setRetry(n=>n+1);
    } catch {setNotice('error');}
    finally {setBusy(false);}
  }
  const statusLabel=(s:Status)=>s==='APPROVED'?t[21]:s==='BLOCKED'?t[22]:t[20];
  return <section className="min-w-0 space-y-3 py-3 text-slate-100" data-testid="events-admin">
    <button type="button" className={buttonClass} disabled={busy||loading||loadFailed} onClick={()=>begin(empty())}>{t[0]}</button>
    {loading&&<p role="status">{t[23]}</p>}
    {loadFailed&&<div role="alert" className="space-y-2"><p>{t[24]}</p><button className={buttonClass} type="button" onClick={()=>setRetry(n=>n+1)}>{t[31]}</button></div>}
    {notice&&<p role={notice==='saved'?'status':'alert'} className={notice==='saved'?'text-emerald-300':'text-rose-300'}>{notice==='saved'?t[26]:notice==='cities'?t[28]:t[25]}</p>}
    {form&&<form onSubmit={save} className="space-y-3 rounded-xl border border-slate-700 p-3">
      {form.id&&list.some(item=>item.id===form.id&&item.status==='APPROVED')&&<p className="text-amber-200">{t[35]}</p>}
      <fieldset disabled={busy} className="grid min-w-0 gap-3 md:grid-cols-2">
        <label className="grid gap-1">{t[32]}<select className={inputClass} value={form.kind} disabled={!!form.id} onChange={e=>{const kind=e.target.value as EventListingKind;setForm(previous=>previous?{...previous,kind,cityIds:kind==='hall'?previous.cityIds.slice(0,1):previous.cityIds}:previous);}}><option value="hall">{t[1]}</option><option value="organizer">{t[2]}</option></select></label>
        <label className="grid gap-1">{t[3]}<input className={inputClass} required maxLength={100} value={form.businessName} onChange={e=>field('businessName',e.target.value)}/></label>
        <label className="grid gap-1">{t[4]}<input className={inputClass} required maxLength={120} value={form.title} onChange={e=>field('title',e.target.value)}/></label>
        <label className="grid gap-1">{t[5]}<input className={inputClass} type="tel" required maxLength={32} value={form.phone} onChange={e=>field('phone',e.target.value)}/></label>
        <fieldset className="min-w-0 rounded-lg border border-slate-700 p-2 md:col-span-2"><legend>{t[6]}</legend><div className="max-h-40 overflow-auto grid grid-cols-2 gap-x-3">
          {cities.map(city=><label key={city.id} className="flex min-h-10 items-center gap-2 break-words"><input type="checkbox" checked={form.cityIds.includes(city.id)} onChange={e=>field('cityIds',e.target.checked?(form.kind==='hall'?[city.id]:[...form.cityIds,city.id]):form.cityIds.filter(x=>x!==city.id))}/>{city.name}</label>)}
        </div></fieldset>
        {form.kind==='hall'&&<>
          <label className="grid gap-1">{t[7]}<input className={inputClass} required maxLength={180} value={form.address} onChange={e=>field('address',e.target.value)}/></label>
          <label className="grid gap-1">{t[8]}<input className={inputClass} type="number" required min={1} max={10000} value={form.capacity} onChange={e=>field('capacity',e.target.value)}/></label>
          <label className="flex min-h-11 items-center gap-2"><input type="checkbox" checked={form.catering} onChange={e=>field('catering',e.target.checked)}/>{t[14]}</label>
        </>}
        <label className="grid gap-1 md:col-span-2">{t[9]}<textarea className={inputClass} rows={3} maxLength={2000} required value={form.description} onChange={e=>field('description',e.target.value)}/></label>
        <label className="grid gap-1">{t[10]}<input className={inputClass} maxLength={500} value={form.eventTypes} onChange={e=>field('eventTypes',e.target.value)}/></label>
        <label className="grid gap-1">{t[11]}<input className={inputClass} maxLength={500} value={form.services} onChange={e=>field('services',e.target.value)}/></label>
        <label className="grid gap-1">{t[12]}<input className={inputClass} maxLength={100} value={form.priceText} onChange={e=>field('priceText',e.target.value)}/></label>
        <label className="grid gap-1 md:col-span-2">{t[13]}<textarea className={inputClass} rows={3} maxLength={4000} value={form.photos} onChange={e=>field('photos',e.target.value)}/></label>
      </fieldset>
      <div className="flex flex-wrap gap-2"><button className={buttonClass+' border-emerald-500'} disabled={busy} type="submit">{t[15]}</button><button className={buttonClass} disabled={busy} type="button" onClick={()=>{setForm(null);setNotice(null);}}>{t[29]}</button></div>
    </form>}
    {!loading&&!loadFailed&&list.length===0&&<p>{t[27]}</p>}
    {list.map(item=><article key={item.id} className="space-y-2 rounded-xl border border-slate-700 p-3">
      <h3 className="break-words font-bold">{item.title}</h3>
      <p className="break-words text-sm text-slate-300">{item.businessName} · {item.kind==='hall'?t[1]:t[2]} · {statusLabel(item.status)}</p>
      <div className="flex flex-wrap gap-2">
        <button type="button" className={buttonClass} disabled={busy} onClick={()=>begin(editing(item))}>{t[16]}</button>
        <button type="button" className={buttonClass} disabled={busy} onClick={()=>begin({...empty(),businessId:item.businessId,businessName:item.businessName,phone:item.phone,cityIds:item.cityIds.slice(0,1)})}>{t[30]}</button>
        {item.status==='DRAFT'&&<button type="button" className={buttonClass+' border-emerald-500'} disabled={busy} onClick={()=>void status(item,'APPROVED')}>{t[17]}</button>}
        {item.status!=='DRAFT'&&<button type="button" className={buttonClass} disabled={busy} onClick={()=>void status(item,'DRAFT')}>{item.status==='BLOCKED'?t[20]:t[18]}</button>}
        {item.status!=='BLOCKED'&&<button type="button" className={buttonClass+' border-rose-500'} disabled={busy} onClick={()=>void status(item,'BLOCKED')}>{t[19]}</button>}
      </div>
    </article>)}
    {!loading&&!loadFailed&&(page>0||hasMore)&&<div className="flex flex-wrap gap-2">
      {page>0&&<button type="button" className={buttonClass} disabled={busy||!!form} onClick={()=>setPage(n=>n-1)}>{t[33]}</button>}
      {hasMore&&<button type="button" className={buttonClass} disabled={busy||!!form} onClick={()=>setPage(n=>n+1)}>{t[34]}</button>}
    </div>}
  </section>;
}
