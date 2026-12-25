import {useEffect,useState} from 'react';
import {replaceZero,useTariffDialog} from '../components/TariffDialog.js';
import {api} from '../api.js';
import type {City,Language} from '../types.js';
import type {EventListingKind} from './EventDirectory.js';
import {button,primary,input} from './EventOwnerFields.js';

const windowNote={
 ka:'აქცია მოქმედებს, როცა ქალაქში ჩვეულებრივი TOP 15-ის ფასი 0 ლარზე მეტია. თარიღები განსაზღვრავს აქციით სარგებლობის პერიოდს და არა TOP 15-ის ვადას.',
 ru:'Акция действует, если обычный тариф TOP 15 в городе выше нуля. Даты определяют период получения акции, а не срок размещения в TOP 15.',
 en:'A promotion applies only if the regular TOP 15 tariff for the city is above zero. The dates limit when it can be claimed, not how long the placement lasts.',
} as const;
const copy={
 ka:{city:'ქალაქი',pick:'აირჩიე ქალაქი',enabled:'აქცია ჩართულია',limit:'უფასო აქტივაციების ლიმიტი',start:'დაწყება (თბილისის დრო)',end:'დასრულება (თბილისის დრო)',used:'გამოყენებულია',replace:'ახალი აქციის შექმნა (გამოყენებული რაოდენობა განულდება)',save:'შენახვა',saved:'აქცია შენახულია.',load:'იტვირთება…',error:'აქციის ჩატვირთვა ან შენახვა ვერ მოხერხდა.',invalid:'მიუთითე 1–100 000 აქტივაცია და სწორი ვადები (მაქსიმუმ 366 დღე). ლიმიტი გამოყენებულ რაოდენობაზე ნაკლები არ უნდა იყოს.',conflict:'აქციის მდგომარეობა შეიცვალა. ჩატვირთე მიმდინარე ვერსია. ',retry:'მიმდინარე მონაცემების ჩატვირთვა',cancel:'ცვლილებების გაუქმება'},
 ru:{city:'Город',pick:'Выберите город',enabled:'Акция включена',limit:'Лимит бесплатных активаций',start:'Начало (время Тбилиси)',end:'Окончание (время Тбилиси)',used:'Использовано',replace:'Создать новую акцию (счётчик использований обнулится)',save:'Сохранить',saved:'Акция сохранена.',load:'Загрузка…',error:'Не удалось загрузить или сохранить акцию.',invalid:'Укажите от 1 до 100 000 активаций и корректные даты (не более 366 дней). Лимит не может быть меньше использованного.',conflict:'Состояние акции изменилось. Загрузите текущую версию.',retry:'Загрузить текущие данные',cancel:'Отменить изменения'},
 en:{city:'City',pick:'Choose a city',enabled:'Promotion enabled',limit:'Free activation limit',start:'Starts (Tbilisi time)',end:'Ends (Tbilisi time)',used:'Used',replace:'Create a new promotion (resets the number used)',save:'Save',saved:'Promotion saved.',load:'Loading…',error:'Could not load or save this promotion.',invalid:'Enter 1–100,000 activations and valid dates (at most 366 days). The limit cannot be below the number already used.',conflict:'The promotion state changed. Load the latest data.',retry:'Load current data',cancel:'Discard changes'},
} as const;
const conflictCopy={
 ka:{zero:'ამ ქალაქში TOP 15 უკვე უფასოა. შეზღუდული აქციის ჩასართავად მიუთითეთ დადებითი საბაზო ფასი მხოლოდ ამ ქალაქისთვის.',replace:'ეს აქცია გამოირთვება და შეიცვლება ახლით. ძველი აქტივაციები უცვლელი დარჩება:',approve:'ვეთანხმები ამ აქციის ჩანაცვლებას',replaced:'წინა აქცია გამორთულია.'},
 ru:{zero:'В этом городе TOP 15 уже бесплатен. Для ограниченной акции укажите положительную цену только для этого города.',replace:'Эта акция отключится и будет заменена новой. Старые активации сохранятся:',approve:'Подтверждаю замену этой акции',replaced:'Предыдущая акция отключена.'},
 en:{zero:'TOP 15 is already free in this city. To enable a limited promotion, set a positive regular price for this city only.',replace:'This promotion will be disabled and replaced. Existing activations will remain:',approve:'Confirm replacing this promotion',replaced:'The previous promotion was disabled.'},
} as const;
type Campaign={id:string;kind:EventListingKind;cityId:string;revision:number;enabled:boolean;limit:number;used:number;startsAt:string;endsAt:string};
type Draft={enabled:boolean;limit:string;startsAt:string;endsAt:string;replace:boolean};
const toTbilisi=(date:string)=>new Date(Date.parse(date)+4*3600_000).toISOString().slice(0,19);
const toIso=(date:string)=>new Date(date+'+04:00').toISOString();
const initial=(c?:Campaign):Draft=>({enabled:c?.enabled??false,limit:String(c?.limit??15),startsAt:c?toTbilisi(c.startsAt):'',endsAt:c?toTbilisi(c.endsAt):'',replace:false});
export function EventCampaigns({lang,kind}:{lang:Language;kind:EventListingKind}){
 const {ask,dialog}=useTariffDialog(lang);
 const t=copy[lang],w=conflictCopy[lang],path='/events/admin/campaigns/'+kind;
 const [catalog,setCatalog]=useState<{cities:City[];campaigns:Campaign[]}|null>(null);
 const [city,setCity]=useState(''),[draft,setDraft]=useState<Draft>(initial());
 const [approved,setApproved]=useState(false),[replaced,setReplaced]=useState(false);
 const [notice,setNotice]=useState<'error'|'conflict'|'invalid'|'saved'|'zero'|null>(null),[saving,setSaving]=useState(false),[reload,setReload]=useState(0),[editing,setEditing]=useState(true);
 useEffect(()=>{
  const ctl=new AbortController();
  setNotice(null);setCatalog(null);setApproved(false);setReplaced(false);
  void Promise.all([api.request<City[]>('/cities',{signal:ctl.signal}),api.request<{campaigns:Campaign[]}>(path,{signal:ctl.signal})])
   .then(([cities,result])=>{if(!ctl.signal.aborted){if(!Array.isArray(cities)||!Array.isArray(result?.campaigns))throw new Error('Invalid campaign response');setCatalog({cities:cities.filter(c=>c.isActive),campaigns:result.campaigns});setCity('');setDraft(initial());}})
   .catch(()=>{if(!ctl.signal.aborted)setNotice('error');});
  return()=>ctl.abort();
 },[path,reload]);
 const campaign=catalog?.campaigns.find(c=>c.cityId===city);
 const changed=JSON.stringify(draft)!==JSON.stringify(initial(campaign));
 const canReplace=!!campaign;
 async function save(e:React.FormEvent){
  e.preventDefault();
  if(!catalog||!city||saving||!changed||notice==='conflict'||draft.replace&&!approved)return;
  let startsAt:string,endsAt:string;
  const limit=Number(draft.limit);
  try{
    const baseline=initial(campaign);
    startsAt=campaign&&draft.startsAt===baseline.startsAt?campaign.startsAt:toIso(draft.startsAt);
    endsAt=campaign&&draft.endsAt===baseline.endsAt?campaign.endsAt:toIso(draft.endsAt);
    const period=Date.parse(endsAt)-Date.parse(startsAt);
    if(!Number.isSafeInteger(limit)||limit<1||limit>100000||!draft.replace&&limit<(campaign?.used??0)||period<=0||period>366*86400_000)throw new Error();
  }catch{setNotice('invalid');return;}
  setSaving(true);setNotice(null);setReplaced(false);
  try{
   const payload={revision:campaign?.revision??0,enabled:draft.enabled,limit,startsAt,endsAt,replace:draft.replace,confirmReplaceId:draft.replace&&approved?campaign?.id:undefined};
   const send=(replacementPrice?:number)=>api.request<{campaign:Campaign}>(path+'/'+encodeURIComponent(city),
     {method:'PUT',body:JSON.stringify({...payload,replacementPrice})});
   const result=await send().catch(async error=>{
     if(error.code!=='EVENT_CAMPAIGN_FREE_TARIFF_CONFLICT')throw error;
     const name=catalog.cities.find(c=>c.id===city)?.name??city;
     const price=await ask({reason:w.zero,details:[name+' · TOP 15 · 0 ₾',t.limit+' '+limit,
       draft.startsAt.replace('T',' ')+' – '+draft.endsAt.replace('T',' ')],maxTetri:50000,confirm:replaceZero(lang)});
     return price===null?null:send(price);
   });
   if(!result)return;
   const {campaign:updated}=result;
   if(!updated||updated.kind!==kind||updated.cityId!==city)throw new Error('Invalid campaign response');
   setCatalog({...catalog,campaigns:[...catalog.campaigns.filter(x=>x.cityId!==city),updated]});
   setDraft(initial(updated));setReplaced(draft.replace&&!!campaign);setApproved(false);setNotice('saved');setEditing(false);
  }catch(e){const detail=e as {status?:number;code?:string};setNotice(detail.code==='EVENT_CAMPAIGN_FREE_TARIFF_CONFLICT'?'zero':detail.status===409?'conflict':'error');}
  finally{setSaving(false);}
 }
 return <section className="space-y-3 rounded-xl border border-slate-700 p-3 text-slate-100" data-testid="event-campaigns">{dialog}
   <p className="text-sm text-slate-300">{windowNote[lang]}</p>
   {!catalog&&!notice&&<p role="status">{t.load}</p>}
   {notice&&<p role={notice==='saved'?'status':'alert'}>{notice==='zero'?w.zero:t[notice]} {notice==='saved'&&replaced&&w.replaced}</p>}
   {(notice==='conflict'||notice==='error'&&!catalog)&&<button type="button" className={button} onClick={()=>setReload(n=>n+1)}>{t.retry}</button>}
   {catalog&&<form className="space-y-3" onSubmit={e=>void save(e)}>
    <fieldset disabled={saving||notice==='conflict'} className="grid min-w-0 gap-3 sm:grid-cols-2">
     <label className="grid min-w-0 gap-1">{t.city}<select value={city} disabled={changed} className={input} onChange={e=>{const id=e.target.value;setCity(id);setEditing(true);setDraft(initial(catalog.campaigns.find(c=>c.cityId===id)));setApproved(false);setReplaced(false);setNotice(null);}}>
      <option value="">{t.pick}</option>{catalog.cities.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}
     </select></label>
     {city&&!editing&&campaign&&<div><p>{t.enabled}: {campaign.enabled?'✓':'—'} · {t.used}: {campaign.used}/{campaign.limit}</p><p>{toTbilisi(campaign.startsAt).replace('T',' ')} – {toTbilisi(campaign.endsAt).replace('T',' ')}</p></div>}
     {city&&editing&&<>
      <label className="flex min-h-11 items-center gap-2"><input type="checkbox" checked={draft.enabled} onChange={e=>setDraft({...draft,enabled:e.target.checked})}/>{t.enabled}</label>
      <label className="grid min-w-0 gap-1">{t.limit}<input className={input} type="number" step={1} min={1} max={100000} required value={draft.limit} onChange={e=>setDraft({...draft,limit:e.target.value})}/></label>
      {campaign&&<p className="self-end">{t.used}: {campaign.used} / {campaign.limit}</p>}
      <label className="grid min-w-0 gap-1">{t.start}<input className={input} type="datetime-local" step={1} required value={draft.startsAt} onChange={e=>setDraft({...draft,startsAt:e.target.value})}/></label>
      <label className="grid min-w-0 gap-1">{t.end}<input className={input} type="datetime-local" step={1} required value={draft.endsAt} onChange={e=>setDraft({...draft,endsAt:e.target.value})}/></label>
      {canReplace&&<label className="flex min-h-11 items-center gap-2"><input type="checkbox" checked={draft.replace} onChange={e=>{setApproved(false);setDraft({...draft,replace:e.target.checked});}}/>{t.replace}</label>}
      {campaign&&draft.replace&&<div className="space-y-2 rounded-md border border-amber-400 p-3 sm:col-span-2">
        <p>{w.replace} {catalog.cities.find(c=>c.id===city)?.name??city}, {toTbilisi(campaign.startsAt).replace('T',' ')} – {toTbilisi(campaign.endsAt).replace('T',' ')} ({campaign.used}/{campaign.limit})</p>
        <label className="flex min-h-11 items-center gap-2"><input type="checkbox" checked={approved} onChange={e=>setApproved(e.target.checked)}/>{w.approve}</label>
      </div>}
     </>}
    </fieldset>
    {city&&!editing&&<button className={button} type="button" disabled={saving} onClick={()=>setEditing(true)}>{lang==='ka'?'შეცვლა':lang==='ru'?'Изменить':'Edit'}</button>}{city&&editing&&<div className="flex flex-wrap gap-2">
     <button className={primary} type="submit" disabled={!changed||saving||notice==='conflict'||draft.replace&&!approved}>{saving?t.load:t.save}</button>
     {changed&&<button className={button} type="button" disabled={saving} onClick={()=>{setDraft(initial(campaign));setApproved(false);if(notice!=='conflict')setNotice(null);}}>{t.cancel}</button>}
    </div>}
   </form>}
 </section>;
}
