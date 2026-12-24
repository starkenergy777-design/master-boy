import {useEffect,useState} from 'react';
import {api} from '../api.js';
import type {Language} from '../types.js';
import {EventAdmin} from './EventAdmin.js';
import {EventServiceSettings, type EventSettingsSection} from './EventServiceSettings.js';
import type {EventListingKind} from './EventDirectory.js';
import {EventOversight} from './EventOversight.js';
import {EventCampaigns} from './EventCampaigns.js';
import {usePhoneView} from '../mobileBack.js';

const words={
  ka:{hall:'ბინები',organizer:'დასასვენებელი სახლები და კოტეჯები',list:'ბარათების მართვა',overview:'TOP 15: სტატისტიკა', revenue:'TOP 15: სტატისტიკა და შემოსავლები', registration:'რეგისტრაციის ფასი',tariffs:'ყველა ფასი და ტარიფი',top15:'TOP 15-ის ტარიფი',campaigns:'უფასო აქციები',color:'ბარათის ფერის ტარიფი',sms:'SMS ვერიფიკაცია',staff:'ადმინისტრატორების დაშვება',none:'დასასვენებელი საცხოვრებლების მართვის უფლება ჯერ არ გაქვს.',loading:'იტვირთება…',retry:'სცადე თავიდან'},
  ru:{hall:'Квартиры',organizer:'Дома и коттеджи для отдыха',list:'Управление карточками',overview:'TOP 15: статистика',revenue:'TOP 15: статистика и доходы',registration:'Стоимость регистрации',tariffs:'Все цены и тарифы',top15:'Тариф TOP 15',campaigns:'Бесплатные акции',color:'Тариф цветового выделения',sms:'SMS-верификация',staff:'Права администраторов',none:'Нет доступа к управлению этим разделом.',loading:'Загрузка…',retry:'Повторить'},
  en:{hall:'Apartments',organizer:'Holiday homes and cottages',list:'Manage listings',overview:'TOP 15 statistics',revenue:'TOP 15 statistics and revenue',registration:'Registration fee',tariffs:'All prices and tariffs',top15:'TOP 15 tariff',campaigns:'Free promotions',color:'Card highlight tariff',sms:'SMS verification',staff:'Administrator access',none:'You do not have access to manage this directory.',loading:'Loading…',retry:'Retry'},
} as const;
type Page = 'list'|'overview'|'campaigns'|EventSettingsSection;
const allowedPages:ReadonlyArray<Page>=['list','overview','tariffs','registration','top15','campaigns','color','sms','staff'];
export function EventManagementHome({lang,superAdmin,eligibleAdmins=[]}:{
  lang:Language;superAdmin:boolean;eligibleAdmins?:readonly {id:string;name:string}[];
}){
  const c=words[lang];
  const [available,setAvailable]=useState<EventListingKind[]|null>(superAdmin?['hall','organizer']:null);
  const [failure,setFailure]=useState(false);
  const [retry,reload]=useState(0);
  const [view,choose]=usePhoneView<{kind:EventListingKind;page:Page|null}|null>('event-management-view',null,{closeAtInitial:true});
  const selected=view?.kind, page=view?.page;
  useEffect(()=>{
    if(superAdmin){setAvailable(['hall','organizer']);return;}
    const ctl=new AbortController();
    void api.request<{kinds:EventListingKind[]}>('/events/admin/access',{signal:ctl.signal}).then(x=>{
      if(!Array.isArray(x?.kinds))throw new Error('Invalid event access response');
      if(!ctl.signal.aborted)setAvailable((['hall','organizer'] as const).filter(y=>x.kinds.includes(y)));
    }).catch(()=>{if(!ctl.signal.aborted)setFailure(true);});
    return ()=>ctl.abort();
  },[superAdmin,retry]);
  const selectedKind=selected&&available?.includes(selected)?selected:null;
  const panels=superAdmin?allowedPages:allowedPages.slice(0,2);
  const activePage=page&&panels.includes(page)?page:null;
  const style=(on:boolean)=>'min-h-12 rounded-xl px-4 py-2 text-left font-bold text-white '+(on?'bg-amber-950 border-amber-700':'bg-slate-900 border-slate-700')+' border';
  return <section data-sa-event-management={superAdmin?'true':undefined} className="space-y-3 min-w-0">
    {failure?<button type="button" className={style(false)} onClick={()=>{setFailure(false);reload(n=>n+1);}}>{c.retry}</button>:
     available===null?<p role="status">{c.loading}</p>:available.length===0?<p>{c.none}</p>:
     <div data-sa-event-kinds className="grid gap-2 sm:grid-cols-2">{available.map(kind=><button type="button" key={kind}
      className={style(selectedKind===kind)} aria-expanded={selectedKind===kind}
      onClick={()=>choose(selectedKind===kind?null:{kind,page:null})}>{c[kind]}</button>)}</div>}
    {selectedKind&&<div className="space-y-2 min-w-0">
      <div data-sa-event-pages className="grid gap-2 sm:grid-cols-2">
        {panels.map(panel=><button type="button" key={panel} className={style(activePage===panel)}
          aria-expanded={activePage===panel} onClick={()=>choose({kind:selectedKind,page:activePage===panel?null:panel})}>
          {panel==='overview'&&superAdmin?c.revenue:c[panel]}
        </button>)}
      </div>
      {activePage==='list'&&<EventAdmin key={selectedKind} lang={lang} kind={selectedKind}/>}
      {activePage==='overview'&&<EventOversight key={selectedKind} lang={lang} kind={selectedKind} superAdmin={superAdmin}/>}
      {superAdmin&&activePage==='campaigns'&&<EventCampaigns key={selectedKind} lang={lang} kind={selectedKind}/>}
      {superAdmin&&activePage&&activePage!=='list'&&activePage!=='overview'&&activePage!=='campaigns'&&
        <EventServiceSettings key={selectedKind+':'+activePage} lang={lang} kind={selectedKind} section={activePage} eligibleAdmins={eligibleAdmins}/>}
    </div>}
  </section>;
}
