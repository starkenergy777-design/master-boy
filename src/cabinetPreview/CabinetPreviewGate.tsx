import React from 'react';
import {usePhoneView} from '../mobileBack.js';
import type {Language,User} from '../types.js';
type View='menu'|'admin'|'craftsman'|'restaurant';
const copy={
 ka:{open:'კაბინეტების დემონსტრაცია',admin:'ადმინისტრატორის კაბინეტი',craftsman:'ხელოსნის კაბინეტი',restaurant:'რესტორნებისა და საცხობების კაბინეტი',back:'კაბინეტების არჩევა',close:'ჩემს კაბინეტში დაბრუნება',notice:'სადემონსტრაციო რეჟიმი — მხოლოდ გამოგონილი მონაცემები. რეალურ ანგარიშებზე წვდომა და ცვლილებები შეუძლებელია.'},
 ru:{open:'Демонстрация кабинетов',admin:'Кабинет администратора',craftsman:'Кабинет мастера',restaurant:'Кабинет ресторанов и пекарен',back:'Выбор кабинета',close:'Вернуться в свой кабинет',notice:'Демонстрационный режим — только вымышленные данные. Доступ к реальным аккаунтам и изменения невозможны.'},
 en:{open:'Cabinet previews',admin:'Administrator cabinet',craftsman:'Craftsman cabinet',restaurant:'Restaurant and bakery cabinet',back:'Choose cabinet',close:'Return to my cabinet',notice:'Preview mode — fictional data only. Real accounts cannot be accessed or modified.'},
} as const;
const button='min-h-12 rounded-xl border border-emerald-500 bg-slate-900 px-4 py-3 text-base font-bold text-slate-100';
function frameHtml(role:Exclude<View,'menu'>,lang:Language){
 const origin=window.location.origin;
 const version=encodeURIComponent(document.querySelector<HTMLScriptElement>('script[type=module][src]')?.src||'preview');
 const asset=(name:string)=>origin+'/cabinet-preview/'+name+'?v='+version;
 // Sandboxed opaque origin; a second, restrictive CSP additionally forbids network APIs,
 // forms, other scripts, frames, and external media. The frame receives only role and language.
 return `<!doctype html><html lang="${lang}" data-role="${role}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src ${origin}; style-src ${origin} 'unsafe-inline'; img-src ${origin} data:; font-src ${origin} data:; connect-src 'none'; form-action 'none'; object-src 'none'; base-uri 'none'; frame-src 'none'"><link rel="stylesheet" href="${asset('cabinet-preview.css')}"><link rel="stylesheet" href="${origin}/desktop-business.css"></head><body style="margin:0;overflow-x:hidden;overflow-y:auto"><div id="root"></div><script defer src="${asset('cabinet-preview.js')}"></script></body></html>`;
}
export function CabinetPreviewGate({user,lang,children,placeTriggerInside=false}:{user:User;lang:Language;children:React.ReactNode|((previewAction?:React.ReactNode)=>React.ReactNode);placeTriggerInside?:boolean}){
 const superAdmin=user.roles.includes('SUPER_ADMIN'),staff=superAdmin||user.roles.includes('ADMIN');
 const [view,setView]=usePhoneView<View|null>('staff-cabinet-preview',null,{closeAtInitial:true,dismissValue:'menu'});
 const t=copy[lang];
 const content=(trigger?:React.ReactNode)=>typeof children==='function'?children(trigger):children;
 if(!staff)return <>{content()}</>;
 const choices:Exclude<View,'menu'>[]=superAdmin?['admin','craftsman','restaurant']:['craftsman','restaurant'];
 if(!view||view!=='menu'&&!choices.includes(view)){
  const inside=superAdmin&&placeTriggerInside&&typeof children==='function';
  const trigger=<button type="button" className={inside?button:button+' mx-4 mt-3'} data-cabinet-preview-trigger data-sa-home-action={inside?'preview':undefined} onClick={()=>setView('menu')}>{t.open}</button>;
  return <>{inside?null:trigger}{content(inside?trigger:undefined)}</>;
 }
 return <section className="min-w-0 space-y-3 py-3" data-cabinet-preview={view==='menu'?'menu':'viewer'}>
  <p role="status" className="rounded-xl border border-amber-500 bg-amber-950 p-3 text-sm text-amber-100">{t.notice}</p>
  <button type="button" className={button+' w-full'} onClick={()=>setView(null)}>{t.close}</button>
  {view==='menu'?<div className="grid gap-3">{choices.map(choice=><button type="button" className={button} data-preview-role={choice} key={choice} onClick={()=>setView(choice)}>{t[choice]}</button>)}</div>
    :<><button type="button" className={button+' w-full'} onClick={()=>setView('menu')}>{t.back}</button><h2 className="text-lg font-bold">{t[view]}</h2><iframe key={view+lang} sandbox="allow-scripts" allow="camera 'none'; microphone 'none'; geolocation 'none'; clipboard-read 'none'; clipboard-write 'none'" referrerPolicy="no-referrer" className="mb-cabinet-preview-frame block w-full min-w-0 rounded-xl ring-1 ring-slate-700" title={t[view]} srcDoc={frameHtml(view,lang)}/></>}
 </section>;
}
