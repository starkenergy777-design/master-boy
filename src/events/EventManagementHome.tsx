import {useEffect,useState} from 'react';
import {api} from '../api.js';
import type {Language} from '../types.js';
import {EventAdmin} from './EventAdmin.js';
import {EventServiceSettings} from './EventServiceSettings.js';
import type {EventListingKind} from './EventDirectory.js';
import {usePhoneView} from '../mobileBack.js';

const words={
  ka:{hall:'დარბაზები',organizer:'ღონისძიებების ორგანიზატორები',list:'ბარათების მართვა',settings:'ტარიფები, SMS და ადმინისტრატორების დაშვება',none:'ღონისძიებების მართვის დაშვება ჯერ არ გაქვს.',loading:'იტვირთება…',retry:'სცადე თავიდან'},
  ru:{hall:'Залы',organizer:'Организаторы мероприятий',list:'Управление карточками',settings:'Тарифы, SMS и права администраторов',none:'Нет доступа к управлению этим разделом.',loading:'Загрузка…',retry:'Повторить'},
  en:{hall:'Venues',organizer:'Event organizers',list:'Manage listings',settings:'Rates, SMS and staff access',none:'You do not have access to manage this directory.',loading:'Loading…',retry:'Retry'},
} as const;
export function EventManagementHome({lang,superAdmin,eligibleAdmins=[]}:{
  lang:Language;superAdmin:boolean;eligibleAdmins?:readonly {id:string;name:string}[];
}){
  const c=words[lang];
  const [available,setAvailable]=useState<EventListingKind[]|null>(superAdmin?['hall','organizer']:null);
  const [failure,setFailure]=useState(false);
  const [retry,reload]=useState(0);
  const [view,choose]=usePhoneView<{kind:EventListingKind;page:'list'|'settings'|null}|null>('event-management-view',null,{closeAtInitial:true});
  const selected=view?.kind, page=view?.page;
  useEffect(()=>{
    if(superAdmin){setAvailable(['hall','organizer']);return;}
    const ctl=new AbortController();
    void api.request<{kinds:EventListingKind[]}>('/events/admin/access',{signal:ctl.signal}).then(x=>{
      if(!ctl.signal.aborted&&Array.isArray(x.kinds))setAvailable(x.kinds.filter(y=>y==='hall'||y==='organizer'));
    }).catch(()=>{if(!ctl.signal.aborted)setFailure(true);});
    return ()=>ctl.abort();
  },[superAdmin,retry]);
  const selectedKind=selected&&available?.includes(selected)?selected:null;
  const style=(on:boolean)=>'min-h-12 rounded-xl px-4 py-2 text-left font-bold text-white '+(on?'bg-amber-950 border-amber-700':'bg-slate-900 border-slate-700')+' border';
  return <section className="space-y-3 min-w-0">
    {failure?<button type="button" className={style(false)} onClick={()=>{setFailure(false);reload(n=>n+1);}}>{c.retry}</button>:
     available===null?<p role="status">{c.loading}</p>:available.length===0?<p>{c.none}</p>:
     <div className="grid gap-2 sm:grid-cols-2">{available.map(kind=><button type="button" key={kind}
      className={style(selectedKind===kind)} aria-expanded={selectedKind===kind}
      onClick={()=>choose(selectedKind===kind?null:{kind,page:null})}>{c[kind]}</button>)}</div>}
    {selectedKind&&<div className="space-y-2 min-w-0">
      {superAdmin&&<div className="grid gap-2 sm:grid-cols-2">
        <button type="button" className={style(page==='list')} aria-expanded={page==='list'} onClick={()=>choose({kind:selectedKind,page:page==='list'?null:'list'})}>{c.list}</button>
        <button type="button" className={style(page==='settings')} aria-expanded={page==='settings'} onClick={()=>choose({kind:selectedKind,page:page==='settings'?null:'settings'})}>{c.settings}</button>
      </div>}
      {(!superAdmin||page==='list')&&<EventAdmin key={selectedKind} lang={lang} kind={selectedKind}/>}
      {superAdmin&&page==='settings'&&<EventServiceSettings key={selectedKind} lang={lang} kind={selectedKind} eligibleAdmins={eligibleAdmins}/>}
    </div>}
  </section>;
}
