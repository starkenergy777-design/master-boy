import {useWorldFeed,WorldMessages,WorldDialog,worldLabels} from '../jarvis-world/World.js';
import React,{useEffect,useRef,useState} from 'react';
import type {Language} from '../types.js';
import {api} from '../api.js';
import {usePageRefresh} from '../pageRefresh.js';
import {compressDishPhoto} from '../restaurants/compressDishPhoto.js';

const LIMIT=240;
type Mode='ADMIN'|'PARTNER';
type Partner={id:string;name:string;expiresAt:string;availability?:'ACTIVE'|'BLOCKED'|'MISSING_ACCOUNT'|'MISSING_COMPANY';paidStartsAt?:string|null;paidEligible?:boolean;freeEligible?:boolean;hasPaidPackage?:boolean;paymentOrders?:{id:string;state:string;amountMinor:number;durationDays:number}[];termsAccepted?:boolean;freeUntil?:string|null;graceEndsAt?:string|null;locked?:boolean;restored?:boolean;paidAfterGrant?:boolean};
type Entry={text:string;photo?:string;revision:string|null;mode?:Mode;partnerId?:string|null;partners?:Partner[];sourceRevision?:string|null;canEdit?:boolean;editReason?:string|null;activePreview?:PublicContent;manualUntil?:string|null;freeUntil?:string|null;graceEndsAt?:string|null;restored?:boolean;paidAfterGrant?:boolean};
type PublicContent={text:string;photo?:string;sponsor?:string;targetUrl?:string;validUntil?:string};
export const externalBannerTitle={ka:'გარე ბანერის ტექსტი',ru:'Текст внешнего баннера',en:'Public banner text'} as const;
const copy={
 ka:{title:'გარე ბანერის ტექსტი',hint:'შენახული ტექსტი საჯაროდ გამოჩნდება მობილურის მთავარ გვერდზე. მაქსიმუმ 240 სიმბოლო.',empty:'ტექსტი არ არის გამოქვეყნებული.',add:'ტექსტის დამატება',edit:'რედაქტირება',save:'შენახვა',remove:'წაშლა',confirm:'ტექსტი ყველასთვის წაიშალოს?',cancel:'გაუქმება',saved:'ტექსტი გამოქვეყნდა.',deleted:'ტექსტი წაიშალა.',loading:'იტვირთება…',failed:'მოთხოვნა ვერ დადასტურდა. გადაამოწმეთ შენახული ტექსტი.',conflict:'ტექსტი სხვა სესიაში შეიცვალა. გადაამოწმეთ შენახული ვერსია.',reload:'შენახული ტექსტის გადამოწმება',preview:'ტელევიზორის ეკრანი'},
 ru:{title:'Текст внешнего баннера',hint:'Сохранённый текст будет виден на главной странице мобильной версии. Максимум 240 символов.',empty:'Текст не опубликован.',add:'Добавить текст',edit:'Редактировать',save:'Сохранить',remove:'Удалить',confirm:'Удалить текст для всех?',cancel:'Отмена',saved:'Текст опубликован.',deleted:'Текст удалён.',loading:'Загрузка…',failed:'Не удалось подтвердить запрос. Проверьте сохранённый текст.',conflict:'Текст изменён в другом сеансе. Проверьте сохранённую версию.',reload:'Проверить сохранённый текст',preview:'Экран телевизора'},
 en:{title:'Public banner text',hint:'Saved text is publicly displayed on the mobile homepage. Maximum 240 characters.',empty:'No text published.',add:'Add text',edit:'Edit',save:'Save',remove:'Delete',confirm:'Delete the text for everyone?',cancel:'Cancel',saved:'Text published.',deleted:'Text deleted.',loading:'Loading…',failed:'The request could not be confirmed. Check the saved text.',conflict:'Text changed in another session. Check the saved version.',reload:'Check saved text',preview:'TV screen'}
} as const;
const tvCopy={
 ka:{source:'ეკრანის მართვის წყარო',refresh:'განახლება',admin:'სუპერ ადმინისტრატორი',partner:'სარეკლამო პარტნიორი',select:'აირჩიეთ მოქმედი პარტნიორი',placeholder:'აირჩიეთ პარტნიორი',noOptions:'პარტნიორი არ არის',switch:'გადართვა',unavailable:'გადახდილი და მოქმედი პარტნიორი არ არის.',disabled:'ეკრანს ამჟამად სხვა წყარო მართავს. ტექსტი და ფოტო შენახულია.',upload:'ფოტოს ატვირთვა',compress:'ფოტო იკუმშება…',photoRemove:'ფოტოს წაშლა',photoError:'ფოტო ვერ დამუშავდა. აირჩიეთ JPEG, PNG ან WebP.',partnerTitle:'ტელევიზორის ეკრანის მართვა',hint:'რეკომენდებული ფოტო: 800 × 800 პიქსელი (1:1). ეკრანს მთლიანად შეავსებს; სხვადასხვა ტელეფონზე კიდეები შეიძლება მოიჭრას. ლოგო და წარწერა ცენტრში მოათავსეთ. ფოტო შეკუმშდება 100 კბ-მდე. ტექსტი და ფოტო შეინახება ერთად.',loading:'წყარო იტვირთება…'},
 ru:{source:'Источник экрана',refresh:'Обновить',admin:'Суперадминистратор',partner:'Рекламный партнёр',select:'Выберите активного партнёра',placeholder:'Выберите партнёра',noOptions:'Нет партнёров',switch:'Переключить',unavailable:'Нет оплаченного активного партнёра.',disabled:'Экраном сейчас управляет другой источник. Текст и фото сохранены.',upload:'Загрузить фото',compress:'Сжатие фото…',photoRemove:'Удалить фото',photoError:'Не удалось обработать JPEG, PNG или WebP.',partnerTitle:'Управление экраном телевизора',hint:'Рекомендуемое фото: 800 × 800 пикселей (1:1). Экран заполняется полностью; края могут обрезаться на разных телефонах. Логотип и текст размещайте в центре. Фото сжимается до 100 КБ. Текст и фото сохраняются вместе.',loading:'Загрузка источника…'},
 en:{source:'Screen source',refresh:'Refresh',admin:'Super administrator',partner:'Advertising partner',select:'Choose an active partner',placeholder:'Select partner',noOptions:'No partners',switch:'Switch',unavailable:'No paid active partner.',disabled:'Another source currently controls the screen. Your text and photo are preserved.',upload:'Upload photo',compress:'Compressing photo…',photoRemove:'Remove photo',photoError:'Could not process the JPEG, PNG or WebP.',partnerTitle:'Manage television screen',hint:'Recommended photo: 800 × 800 pixels (1:1). It fills the screen; edges may be cropped on different phones. Keep logos and text centered. Photos are compressed to 100 KB. Text and photo are saved together.',loading:'Loading source…'}
} as const;
const leaseCopy={
 ka:{manual:'ეკრანის უფასოდ გამოყოფა',days:'უფასო ვადა (დღე)',until:'უფასო ვადის ბოლო',deadline:'გადახდის ბოლო ვადა',expired:'ვადა ამოწურულია',locked:'კაბინეტში წვდომა შეზღუდულია',restore:'წვდომის აღდგენა',restored:'წვდომა აღდგენილია; სარეკლამო ვადა უცვლელია',terms:'სარეკლამო წესებზე თანხმობა ჯერ არ არის',paid:'გადახდილი პაკეტი',grace:'უფასო ვადის შემდეგ გადახდისთვის 4 დღეა. შემდეგ კაბინეტში შესვლა შეიზღუდება.',noPartner:'შექმენით აქტიური პარტნიორი და მიუთითეთ კომპანიის სახელი.'},
 ru:{manual:'Предоставить экран бесплатно',days:'Бесплатный срок (дни)',until:'Бесплатно до',deadline:'Срок оплаты',expired:'Срок истёк',locked:'Доступ в кабинет ограничен',restore:'Восстановить доступ',restored:'Доступ восстановлен; рекламный срок не изменён',terms:'Условия рекламы ещё не приняты',paid:'Оплаченный пакет',grace:'После бесплатного срока даётся 4 дня на оплату, затем доступ в кабинет ограничивается.',noPartner:'Создайте активного партнёра с названием компании.'},
 en:{manual:'Grant screen access for free',days:'Free period (days)',until:'Free access until',deadline:'Payment deadline',expired:'Expired',locked:'Cabinet access restricted',restore:'Restore access',restored:'Access restored; advertising period unchanged',terms:'Advertising terms not yet accepted',paid:'Paid package',grace:'After the free period, payment is due in 4 days; then cabinet access is restricted.',noPartner:'Create an active partner with a company name.'}
} as const;
const reasons={
 ka:{create:'ახალი პარტნიორის შექმნა',none:'გადართვა შეუძლებელია: ჯერ შექმენით სარეკლამო პარტნიორი.',select:'გადართვისთვის აირჩიეთ პარტნიორი.',blocked:'გადართვა შეუძლებელია: პარტნიორის ანგარიში დაბლოკილია.',missing:'გადართვა შეუძლებელია: პარტნიორის ანგარიში ვერ მოიძებნა.',name:'გადართვა შეუძლებელია: კომპანიის იურიდიული სახელი არ არის მითითებული.',locked:'გადართვა შეუძლებელია: აღადგინეთ პარტნიორის კაბინეტში წვდომა.',terms:'პარტნიორმა ჯერ არ მიიღო წესები. უფასო ვადის გამოყოფა შეგიძლიათ, რეკლამა გამოჩნდება თანხმობის შემდეგ.',period:'გადართვა შეუძლებელია: გამოუყავით უფასო ვადა ან დაელოდეთ ფასიანი პაკეტის გააქტიურებას.',future:'ფასიანი პაკეტის ვადა ჯერ არ დაწყებულა.',current:'ეს პარტნიორი უკვე არჩეულია.',ready:'პარტნიორზე გადართვა შესაძლებელია.',editing:'ჯერ შეინახეთ ან გააუქმეთ ტექსტისა და ფოტოს რედაქტირება.',busy:'მოთხოვნა მუშავდება.',retry:'განაახლეთ მონაცემები და გადაამოწმეთ მდგომარეობა.',paid:'უფასო ვადის დამატება შეუძლებელია: პარტნიორს უკვე აქვს გადახდილი პაკეტი.',badDays:'უფასო ვადა უნდა იყოს მთელი რიცხვი 1-დან 3650 დღემდე.'},
 ru:{create:'Создать партнёра',none:'Переключение невозможно: сначала создайте рекламного партнёра.',select:'Выберите партнёра для переключения.',blocked:'Аккаунт партнёра заблокирован.',missing:'Аккаунт партнёра не найден.',name:'Не указано юридическое название компании.',locked:'Восстановите доступ в кабинет партнёра.',terms:'Партнёр ещё не принял правила. Бесплатный срок можно выделить, реклама появится после согласия.',period:'Выделите бесплатный срок или дождитесь активации оплаченного пакета.',future:'Оплаченный срок ещё не начался.',current:'Этот партнёр уже выбран.',ready:'Переключение доступно.',editing:'Сохраните или отмените редактирование.',busy:'Запрос обрабатывается.',retry:'Обновите данные.',paid:'У партнёра уже есть оплаченный пакет.',badDays:'Введите целое число от 1 до 3650 дней.'},
 en:{create:'Create partner',none:'Cannot switch: create an advertising partner first.',select:'Select a partner to switch.',blocked:'The partner account is blocked.',missing:'The partner account was not found.',name:'The legal company name is missing.',locked:'Restore access to the partner cabinet first.',terms:'The partner has not accepted the rules. A free grant is possible; advertising appears after acceptance.',period:'Grant a free period or wait for paid activation.',future:'The paid period has not started.',current:'This partner is already selected.',ready:'Switching is available.',editing:'Save or cancel your edits first.',busy:'Processing the request.',retry:'Refresh and verify the current state.',paid:'The partner already has a paid package.',badDays:'Enter a whole number from 1 to 3650 days.'}
} as const;
function dateLabel(lang:Language,date:string){if(!Number.isFinite(Date.parse(date)))return '—';return new Intl.DateTimeFormat(lang==='ka'?'ka-GE':lang==='ru'?'ru-RU':'en-GB',{dateStyle:'medium',timeStyle:'short',timeZone:'Asia/Tbilisi'}).format(new Date(date));}
const validPhoto=(v:unknown)=>v===''||typeof v==='string'&&v.length<=133359&&/^data:image\/webp;base64,[A-Za-z0-9+/]+={0,2}$/.test(v);
const validPublicPhoto=(v:unknown)=>typeof v==='string'&&/^\/api\/v1\/public\/external-banner\/photo\?v=[a-f0-9]{64}$/.test(v);
function validEntry(value:unknown):value is Entry{
 if(!value||typeof value!=='object')return false;const e=value as Entry;
 return typeof e.text==='string'&&e.text.length<=LIMIT&&(e.revision===null||typeof e.revision==='string')&&validPhoto(e.photo??'')&&(e.mode===undefined||e.mode==='ADMIN'||e.mode==='PARTNER')&&(e.partners===undefined||Array.isArray(e.partners)&&e.partners.every(p=>!!p&&typeof p.id==='string'&&typeof p.name==='string'&&typeof p.expiresAt==='string'&&(p.paymentOrders===undefined||Array.isArray(p.paymentOrders)&&p.paymentOrders.every(o=>!!o&&typeof o.id==='string'&&Number.isSafeInteger(o.amountMinor)))));
}
function safeTarget(value:unknown){
 if(typeof value!=='string')return undefined;
 try{const u=new URL(value);return u.protocol==='https:'&&!u.username&&!u.password?u.href:undefined;}catch{return undefined;}
}
function RetroTV({text,photo,sponsor,targetUrl,label,children,action}:{text:string;photo?:string;sponsor?:string;targetUrl?:string;label:string;children?:React.ReactNode;action?:React.ReactNode}){
 const target=safeTarget(targetUrl),image=photo&&(validPhoto(photo)||validPublicPhoto(photo))?photo:undefined;
 return <div className="mb-retro-tv" role="region" aria-label={label}>
    <div className={'mb-retro-tv-screen'+(image?' mb-tv-picture':'')+(children?' jw-tv-screen':'')}>
      {image&&<img className="mb-tv-image" src={image} alt="" />}
      {children||<p aria-live="polite">{text}</p>}
      {sponsor&&(target?<a className="mb-tv-sponsor" href={target} target="_blank" rel="sponsored noopener noreferrer">{sponsor}</a>:<span className="mb-tv-sponsor">{sponsor}</span>)}
    </div>
    <div className="mb-retro-tv-controls" aria-hidden={!action||undefined}><i/><i/><span/>{action}</div>
 </div>;
}
export function ExternalBanner({lang}:{lang:Language}){
 const [content,setContent]=useState<PublicContent>({text:''}),refresh=usePageRefresh();
 const [worldOpen,setWorldOpen]=useState(false);
 const {feed:world,chatMode,modeKnown}=useWorldFeed();
 useEffect(()=>{if(modeKnown&&!chatMode)setWorldOpen(false);},[modeKnown,chatMode]);
 useEffect(()=>{
   let alive=true,controller:AbortController|null=null,serial=0,currentExpiresAt=Infinity,expiry:ReturnType<typeof setTimeout>|undefined;
   const load=()=>{
     if(document.visibilityState!=='visible')return;
     if(Date.now()>=currentExpiresAt)setContent({text:''});
     controller?.abort();controller=new AbortController();
     const current=++serial;
     api.request<PublicContent>('/public/external-banner',{signal:controller.signal,cache:'no-store'}).then(data=>{
       if(alive&&current===serial&&typeof data?.text==='string'&&data.text.length<=LIMIT){
         clearTimeout(expiry);
         const until=typeof data.validUntil==='string'?Date.parse(data.validUntil):Infinity;currentExpiresAt=until;
         if(!(until>Date.now())){setContent({text:''});return;}
         setContent({text:data.text,photo:validPublicPhoto(data.photo)?data.photo:undefined,sponsor:typeof data.sponsor==='string'?data.sponsor:undefined,targetUrl:safeTarget(data.targetUrl)});
         if(Number.isFinite(until)&&until-Date.now()<2147483647)expiry=setTimeout(()=>{if(alive){setContent({text:''});load();}},Math.max(0,until-Date.now()));
       }else if(alive&&current===serial){setContent({text:''});}
     }).catch(()=>{if(alive&&current===serial){setContent({text:''});}});
   };
   load();const timer=setInterval(load,60000);
   document.addEventListener('visibilitychange',load);
   return()=>{alive=false;controller?.abort();clearInterval(timer);clearTimeout(expiry);document.removeEventListener('visibilitychange',load);};
 },[refresh]);
 const displayed=chatMode||!modeKnown?{text:''}:content;
 return <section data-testid="mobile-retro-banner" className="mb-mobile-retro-banner"><RetroTV {...displayed} label={chatMode?worldLabels[lang].title:copy[lang].preview} action={chatMode?<button className="jw-tv-open" type="button" aria-label={worldLabels[lang].open} title={worldLabels[lang].open} onClick={()=>setWorldOpen(true)}>{lang==='ka'?'ჩატი':lang==='ru'?'чат':'Chat'} ↗</button>:undefined}>{chatMode?(world?<WorldMessages feed={world} lang={lang} compact/>:<div className="jw-empty">{worldLabels[lang].empty}</div>):undefined}</RetroTV>{chatMode&&worldOpen&&<WorldDialog feed={world} lang={lang} onClose={()=>setWorldOpen(false)}/>}</section>;
}

function BannerCabinet({lang,partner,onCreatePartner,refreshKey,preferredPartner,onPreferredConsumed}:{lang:Language;partner:boolean;onCreatePartner?:()=>void;refreshKey?:number;preferredPartner?:string|null;onPreferredConsumed?:()=>void}){
 const t=copy[lang],v=tvCopy[lang],l=leaseCopy[lang],why=reasons[lang],path=partner?'/partner/external-banner':'/admin/external-banner';
 const [saved,setSaved]=useState<Entry|null>(null),[draft,setDraft]=useState(''),[photo,setPhoto]=useState(''),[selected,setSelected]=useState(''),[days,setDays]=useState('30'),[editing,setEditing]=useState(false),[deleting,setDeleting]=useState(false),[busy,setBusy]=useState(false),[compressing,setCompressing]=useState(false),[failed,setFailed]=useState(''),[notice,setNotice]=useState(''),[attempt,setAttempt]=useState(0);
 const locked=useRef(false),mounted=useRef(false),photoEpoch=useRef(0),appliedPreferred=useRef<string|null>(null);
 useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;photoEpoch.current++;};},[]);
 const hydrate=(e:Entry)=>{setSaved(e);setDraft(e.text);setPhoto(e.photo??'');const preferred=preferredPartner&&preferredPartner!==appliedPreferred.current&&e.partners?.some(p=>p.id===preferredPartner)?preferredPartner:null;if(preferred){appliedPreferred.current=preferred;onPreferredConsumed?.();}setSelected(previous=>preferred??(e.partners?.some(p=>p.id===previous)?previous:e.partnerId??''));setEditing(false);setDeleting(false);};
 useEffect(()=>{
   const c=new AbortController();setSaved(null);setFailed('');setNotice('');setEditing(false);setDeleting(false);photoEpoch.current++;
   api.request<Entry>(path,{signal:c.signal,cache:'no-store'}).then(e=>{if(!c.signal.aborted){if(!validEntry(e))throw Error('Invalid banner');hydrate(e);}}).catch(()=>{if(!c.signal.aborted)setFailed(t.failed);});
   return()=>c.abort();
 },[attempt,lang,path,refreshKey]);
 useEffect(()=>{
  if(!partner||editing||deleting||busy||compressing)return;
  const refresh=()=>{if(document.visibilityState==='visible')setAttempt(n=>n+1);};
  const timer=setInterval(refresh,30000);document.addEventListener('visibilitychange',refresh);
  return()=>{clearInterval(timer);document.removeEventListener('visibilitychange',refresh);};
 },[partner,editing,deleting,busy,compressing]);
 const mode=saved?.mode??'ADMIN',canEdit=!!saved&&(partner?saved.canEdit===true:mode==='ADMIN');
 const chosenPartner=saved?.partners?.find(p=>p.id===selected),available=!!chosenPartner&&(!chosenPartner.availability||chosenPartner.availability==='ACTIVE'),selectedEligible=available&&!chosenPartner!.locked&&(chosenPartner!.paidEligible===true||chosenPartner!.freeEligible===true);
 const duration=Number(days),validDuration=Number.isInteger(duration)&&duration>=1&&duration<=3650,manualEligible=available&&!chosenPartner!.locked&&!chosenPartner!.hasPaidPackage&&validDuration;
 const selectionReason=busy||compressing?why.busy:editing||deleting?why.editing:failed?why.retry:!saved?.partners?.length?why.none:!chosenPartner?why.select:chosenPartner.availability==='BLOCKED'?why.blocked:chosenPartner.availability==='MISSING_ACCOUNT'?why.missing:chosenPartner.availability==='MISSING_COMPANY'?why.name:chosenPartner.locked?why.locked:chosenPartner.termsAccepted===false?why.terms:!selectedEligible?(chosenPartner.hasPaidPackage?why.future:why.period):mode==='PARTNER'&&selected===saved.partnerId?why.current:why.ready;
 const sourceFailure=(code:string)=>code==='BANNER_CHANGED'?t.conflict:code==='AD_PARTNER_ACCESS_EXPIRED'?why.locked:code==='TV_PAID_PACKAGE_EXISTS'?why.paid:code==='TV_PARTNER_TERMS_REQUIRED'?why.terms:code==='TV_PARTNER_PERIOD_REQUIRED'?why.period:code==='BANNER_PARTNER_INACTIVE'?why.blocked:code==='INVALID_DURATION'?why.badDays:t.failed;
 async function save(text:string,picture:string){
   if(!saved||!canEdit||locked.current||compressing||text.length>LIMIT||!validPhoto(picture))return;
   if(text===saved.text&&picture===(saved.photo??'')&&!deleting){setEditing(false);return;}
   locked.current=true;setBusy(true);setFailed('');setNotice('');
   try{
    const body={text,photo:picture,expectedRevision:saved.revision,...(partner?{sourceRevision:saved.sourceRevision}: {})};
    const result=await api.request<Entry>(path,{method:'PUT',body:JSON.stringify(body)});
    if(!validEntry(result)||result.revision===null||result.text!==text.trim()||(result.photo??'')!==picture)throw Error('Unconfirmed edit');
    if(mounted.current){hydrate(result);setNotice(text.trim()||picture?t.saved:t.deleted);}
   }catch(error:any){if(mounted.current)setFailed(['BANNER_CHANGED','BANNER_SOURCE_DENIED','BANNER_PARTNER_INACTIVE'].includes(error?.code)?t.conflict:t.failed);}
   finally{locked.current=false;if(mounted.current)setBusy(false);}
 }
 async function switchSource(next:Mode,manual=false){
  if(partner||!saved||locked.current||compressing||(next==='PARTNER'&&!(manual?manualEligible:selectedEligible))||editing||deleting)return;
  locked.current=true;setBusy(true);setFailed('');setNotice('');
  try{
   const e=await api.request<Entry>(path+'/source',{method:'PUT',body:JSON.stringify({mode:next,partnerId:next==='PARTNER'?selected:null,expectedRevision:saved.revision,...(manual?{manualDays:duration}:{})})});
   if(!validEntry(e)||e.mode!==next||(next==='PARTNER'&&e.partnerId!==selected)||!e.revision)throw Error('Unconfirmed source');
   if(mounted.current)hydrate(e);
  }catch(error:any){if(mounted.current)setFailed(sourceFailure(error?.code));}
  finally{locked.current=false;if(mounted.current)setBusy(false);}
 }
 async function restoreAccess(){
  if(partner||!saved||!chosenPartner?.locked||locked.current||editing||deleting)return;
  locked.current=true;setBusy(true);setFailed('');
  try{
   const e=await api.request<Entry>(path+'/restore-access',{method:'PUT',body:JSON.stringify({partnerId:selected,expectedRevision:saved.revision})});
   if(!validEntry(e)||e.partners?.find(p=>p.id===selected)?.locked!==false)throw Error('Unconfirmed restore');
   if(mounted.current){hydrate(e);setSelected(selected);setNotice(l.restored);}
  }catch{if(mounted.current)setFailed(t.failed);}
  finally{locked.current=false;if(mounted.current)setBusy(false);}
 }
 async function choosePhoto(file:File|undefined){
  if(!file||busy||!editing||!canEdit)return;
  const epoch=++photoEpoch.current;setCompressing(true);setFailed('');
  try{
   const blob=await compressDishPhoto(file);
   const url=await new Promise<string>((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(String(reader.result));reader.onerror=reject;reader.readAsDataURL(blob);});
   if(!validPhoto(url))throw Error('Invalid compressed photo');
   if(mounted.current&&epoch===photoEpoch.current)setPhoto(url);
  }catch{if(mounted.current&&epoch===photoEpoch.current)setFailed(v.photoError);}
  finally{if(mounted.current&&epoch===photoEpoch.current)setCompressing(false);}
 }
 return <section data-external-banner-admin={!partner||undefined} data-tv-partner={partner||undefined} className="superadmin-panel mb-tv-cabinet rounded-2xl p-4 space-y-3">
  {partner&&<div className="mb-tv-source-header"><h3 className="mb-tv-source-status font-bold text-base">{v.partnerTitle}</h3><button type="button" data-tv-refresh disabled={busy||editing||deleting||compressing} onClick={()=>setAttempt(n=>n+1)} className="min-h-11 rounded-xl border px-3 py-2" aria-label={t.reload}>{v.refresh}</button></div>}
  <p className="text-sm">{t.hint} {v.hint}</p>
  {failed&&<div role="alert" className="space-y-2"><p>{failed}</p><button type="button" disabled={busy||compressing} onClick={()=>{setCompressing(false);setAttempt(n=>n+1);}} className="min-h-11 rounded-xl border px-3 py-2">{t.reload}</button></div>}
  {notice&&<p role="status" className="text-emerald-400 font-semibold">{notice}</p>}
  {!saved&&!failed&&<p role="status">{t.loading}</p>}
  {saved&&<>
    {!partner&&<div className="mb-tv-source-panel rounded-xl border border-slate-600">
      <div className="mb-tv-source-header"><p className="mb-tv-source-status" data-tv-current-source><span>{v.source}</span><strong>{mode==='ADMIN'?v.admin:v.partner}</strong></p><button type="button" data-tv-refresh disabled={busy||editing||deleting||compressing} onClick={()=>setAttempt(n=>n+1)} className="min-h-11 rounded-xl border px-3 py-2" aria-label={t.reload}>{v.refresh}</button></div>
      <div className="mb-tv-source-options">
       <button type="button" data-tv-source="ADMIN" data-cabinet-tab="true" aria-pressed={mode==='ADMIN'} disabled={busy||editing||deleting||mode==='ADMIN'||!!failed} onClick={()=>void switchSource('ADMIN')} className="min-h-11 rounded-xl border px-3 py-2">{v.admin}</button>
       <label className="mb-tv-partner-choice"><span className="block text-xs font-semibold">{v.select}</span><select aria-label={v.select} value={selected} onChange={e=>setSelected(e.target.value)} disabled={busy||editing||deleting||!saved.partners?.length} className="w-full min-h-11 rounded-xl border bg-slate-950 px-2"><option value="">{saved.partners?.length?v.placeholder:v.noOptions}</option>{saved.partners?.map(p=><option value={p.id} key={p.id}>{p.name||why.name}{p.locked?' · '+l.locked:p.availability==='BLOCKED'?' · '+why.blocked:''}</option>)}</select></label>
       <button type="button" data-tv-source="PARTNER" data-cabinet-tab="true" aria-pressed={mode==='PARTNER'} aria-describedby="mb-tv-source-reason" disabled={busy||editing||deleting||!selectedEligible||!!failed||(mode==='PARTNER'&&selected===saved.partnerId)} onClick={()=>void switchSource('PARTNER')} className="min-h-11 rounded-xl border px-3 py-2">{v.partner} · {v.switch}</button>
      </div>
      <p id="mb-tv-source-reason" role="status" className="rounded-xl border p-2 text-sm font-semibold">{selectionReason}</p>
      {onCreatePartner&&<button type="button" data-tv-create-partner disabled={busy||editing||deleting||compressing} onClick={onCreatePartner} className="min-h-11 rounded-xl border px-3 py-2">{why.create}</button>}
      {chosenPartner&&<div className="mb-tv-partner-details">
        {chosenPartner.termsAccepted===false&&<p>{l.terms}</p>}{chosenPartner.hasPaidPackage&&<p>{l.paid}: {dateLabel(lang,chosenPartner.expiresAt)}</p>}{chosenPartner.paymentOrders?.map(o=><p key={o.id} className="mb-tv-payment-status text-xs">{o.state==='REVIEW'?(lang==='ka'?'გადახდა შესამოწმებელია':lang==='ru'?'Оплата требует проверки':'Payment requires review'):(lang==='ka'?'გადახდა მოლოდინშია':lang==='ru'?'Ожидается оплата':'Payment pending')} · {(o.amountMinor/100).toFixed(2)} GEL</p>)}
        {chosenPartner.freeUntil&&<div className="mb-tv-dates"><p><span>{l.until}</span><strong>{dateLabel(lang,chosenPartner.freeUntil)}</strong></p>{chosenPartner.graceEndsAt&&<p><span>{l.deadline}</span><strong>{dateLabel(lang,chosenPartner.graceEndsAt)}</strong></p>}</div>}
        {chosenPartner.locked&&available?<button data-tv-restore-access type="button" disabled={busy||editing||deleting||!!failed} onClick={()=>void restoreAccess()} className="min-h-11 rounded-xl border bg-amber-700 px-3 py-2 text-white">{l.restore}</button>:
        <div className="mb-tv-grant-controls"><label><span className="block font-semibold text-xs">{l.days}</span><input data-tv-days type="number" min="1" max="3650" step="1" value={days} onChange={e=>setDays(e.target.value)} disabled={busy||editing||deleting} className="w-full min-h-11 rounded-xl border bg-slate-950 px-2"/></label><button data-tv-manual type="button" disabled={!manualEligible||busy||editing||deleting||!!failed} onClick={()=>void switchSource('PARTNER',true)} className="min-h-11 rounded-xl border bg-emerald-700 px-3 py-2 text-white">{l.manual}</button></div>}
        {available&&chosenPartner.hasPaidPackage&&<p>{why.paid}</p>}{available&&!validDuration&&<p role="status">{why.badDays}</p>}{chosenPartner.restored&&<p>{l.restored}</p>}
      </div>}
      {saved.manualUntil&&<p className="mb-tv-current-period"><span>{l.until}</span><strong>{dateLabel(lang,saved.manualUntil)} {Date.parse(saved.manualUntil)<=Date.now()?' · '+l.expired:''}</strong></p>}
    </div>}
    {partner&&saved.freeUntil&&<div className="rounded-xl border p-3 text-sm space-y-1"><p>{l.until}: {dateLabel(lang,saved.freeUntil)}</p>{saved.graceEndsAt&&!saved.paidAfterGrant&&!saved.restored&&<><p>{l.deadline}: {dateLabel(lang,saved.graceEndsAt)}</p><p>{l.grace}</p></>}{saved.restored&&<p>{l.restored}</p>}</div>}
    {!partner&&mode==='PARTNER'?<RetroTV {...(saved.activePreview??{text:''})} label={t.preview}/>:<RetroTV text={editing?draft:saved.text} photo={editing?photo:saved.photo} label={t.preview}/>}
    {!canEdit&&<p role="status" className="font-semibold">{partner&&saved.editReason==='TERMS_REQUIRED'?why.terms:partner&&saved.editReason==='PERIOD_REQUIRED'?why.period:v.disabled}</p>}
    {!saved.text&&!saved.photo&&!editing&&<p>{t.empty}</p>}
    {canEdit&&(editing?<div className="mb-tv-editor space-y-2">
      <label className="block font-semibold text-sm" htmlFor={partner?'tv-partner-message':'external-banner-message'}>{t.title}</label>
      <textarea id={partner?'tv-partner-message':'external-banner-message'} maxLength={LIMIT} rows={5} value={draft} disabled={busy} onChange={e=>setDraft(e.target.value)} className="w-full min-w-0 rounded-xl border border-slate-600 bg-slate-950 p-3 text-base text-white"/>
      <div className="text-xs text-right">{draft.length}/{LIMIT}</div>
      <label className="block rounded-xl border px-3 py-2 min-h-11 cursor-pointer"><span className="block font-semibold">{v.upload}</span><input type="file" data-tv-photo accept="image/jpeg,image/png,image/webp" disabled={busy||compressing} onChange={e=>{const f=e.target.files?.[0];e.target.value='';void choosePhoto(f);}}/></label>
      {compressing&&<p role="status">{v.compress}</p>}
      {photo&&<button type="button" data-tv-remove-photo disabled={busy||compressing} onClick={()=>setPhoto('')} className="min-h-11 rounded-xl border px-3 py-2">{v.photoRemove}</button>}
      <div className="mb-tv-actions"><button type="button" data-banner-save disabled={busy||compressing||(!draft.trim()&&!photo)||!!failed} onClick={()=>void save(draft,photo)} className="min-h-11 rounded-xl bg-emerald-700 px-4 py-2 font-bold text-white">{t.save}</button><button type="button" disabled={busy||compressing} onClick={()=>{setEditing(false);setDraft(saved.text);setPhoto(saved.photo??'');setFailed('');}} className="min-h-11 rounded-xl border px-3 py-2">{t.cancel}</button></div>
    </div>:!deleting?<div className="mb-tv-actions"><button type="button" data-banner-edit disabled={busy||!!failed} onClick={()=>{setDraft(saved.text);setPhoto(saved.photo??'');setEditing(true);setNotice('');}} className="min-h-11 rounded-xl bg-emerald-700 px-4 py-2 font-bold text-white">{saved.text||saved.photo?t.edit:t.add}</button>
      {!!(saved.text||saved.photo)&&<button type="button" data-banner-delete disabled={busy||!!failed} onClick={()=>{setDeleting(true);setNotice('');}} className="min-h-11 rounded-xl bg-rose-700 px-4 py-2 font-bold text-white">{t.remove}</button>}</div>:
      <div role="group" aria-label={t.confirm} className="space-y-2"><p>{t.confirm}</p><div className="mb-tv-actions"><button type="button" data-banner-confirm-delete disabled={busy||!!failed} onClick={()=>void save('','')} className="min-h-11 rounded-xl bg-rose-700 px-4 py-2">{t.remove}</button><button type="button" disabled={busy} onClick={()=>setDeleting(false)} className="min-h-11 rounded-xl border px-3 py-2">{t.cancel}</button></div></div>)}
  </>}
 </section>;
}
export function ExternalBannerAdminPanel({lang,onCreatePartner,refreshKey,preferredPartner,onPreferredConsumed}:{lang:Language;onCreatePartner?:()=>void;refreshKey?:number;preferredPartner?:string|null;onPreferredConsumed?:()=>void}){return <BannerCabinet lang={lang} partner={false} onCreatePartner={onCreatePartner} refreshKey={refreshKey} preferredPartner={preferredPartner} onPreferredConsumed={onPreferredConsumed}/>;}
export function ExternalBannerPartnerPanel({lang}:{lang:Language}){return <BannerCabinet lang={lang} partner/>;}
