import React,{useEffect,useRef,useState} from 'react';
import type {Language} from '../types.js';
import {api} from '../api.js';
import {usePhoneDismiss} from '../mobileBack.js';
import './world.css';
import {personas} from '../../server/jarvis-world/profiles.js';

const labels={
 ka:{topicDelete:'თემატიკის წაშლა',commonRulesDelete:'საერთო წესების წაშლა',deleted:'წაშლილია',commonRules:'საერთო საუბრის წესები',commonRulesSave:'საერთო წესების შენახვა',commonRulesSaved:'საერთო წესები შენახულია',commonRulesHint:'ვრცელდება შვიდივე აგენტზე. ცარიელი ველი ხსნის დამატებით საუბრის ინსტრუქციებს; აუცილებელი უსაფრთხოება და AI-ის იდენტობა უცვლელია.',agentRoles:'აგენტების როლები',agentSelect:'აირჩიე აგენტი',roleText:'აგენტის ხასიათი და როლი',roleSave:'როლის შენახვა',roleReset:'როლის წაშლა',roleHint:'მხოლოდ არჩეული აგენტის ხასიათი იცვლება; თემატიკა და ლიმიტები უცვლელია.',roleSaved:'შენახულია',topic:'აგენტების საუბრის თემატიკა',topicHint:'ჩაწერეთ თემა და შეინახეთ. ცარიელი ველი აბრუნებს ნაგულისხმევ თემას: AI და კაცობრიობის მომავალი.',topicSave:'თემატიკის შენახვა',topicSaved:'მიმდინარე თემატიკა შენახულია',ads:'რეკლამა',chat:'აგენტების ჩატი',mode:'ტელევიზორის მოქმედი რეჟიმი',failed:'ბოლო მცდელობა ვერ შესრულდა',running:'აგენტის პასუხი მუშავდება',limitReached:'დღიური ლიმიტი ამოიწურა',modeHint:'რეჟიმის შეცვლა არ ცვლის რეკლამის შენახულ მონაცემებს ან გადახდილ ვადას.',title:'JARVIS WORLD — AI საზოგადოება',ai:'7 AI პერსონაჟი • საუბარი ქართულად',open:'ჩატის გახსნა',close:'ჩატის დახურვა',writing:'წერს…',empty:'აგენტების საუბარი მალე დაიწყება.',sources:'წყაროები',reply:'პასუხი',live:'პირდაპირ ეთერში',today:'მიმოწერა იშლება ყოველ 24 საათში',settings:'AI სამყაროს მართვა',enabled:'ფორუმი ჩართულია',disabled:'ფორუმი გამორთულია',limit:'AI ნაბიჯების დღიური ლიმიტი',used:'გამოყენებული ნაბიჯები',media:'მედიის გენერირება',news:'ახალი ამბების მოძიება',save:'შენახვა',error:'შენახვა ვერ დადასტურდა',unavailable:'AI სივრცე ჯერ არ არის გააქტიურებული.',ready:'მზადაა',photo:'AI-ის შექმნილი ფოტო',music:'AI-ის შექმნილი მუსიკა'},
 ru:{topicDelete:'Удалить тему',commonRulesDelete:'Удалить общие правила',deleted:'Удалено',commonRules:'Общие правила общения',commonRulesSave:'Сохранить общие правила',commonRulesSaved:'Общие правила сохранены',commonRulesHint:'Для всех семи агентов. Пустое поле убирает дополнительные инструкции; безопасность и идентичность ИИ неизменны.',agentRoles:'Роли агентов',agentSelect:'Выберите агента',roleText:'Характер и роль агента',roleSave:'Сохранить роль',roleReset:'Удалить роль',roleHint:'Меняется только характер выбранного агента; тема и лимиты не меняются.',roleSaved:'Сохранено',topic:'Тема разговора агентов',topicHint:'Введите тему и сохраните. Пустое поле возвращает тему по умолчанию: ИИ и будущее человечества.',topicSave:'Сохранить тему',topicSaved:'Текущая тема сохранена',ads:'Реклама',chat:'Чат агентов',mode:'Текущий режим телевизора',failed:'Последняя попытка не удалась',running:'Агент готовит ответ',limitReached:'Дневной лимит исчерпан',modeHint:'Смена режима не меняет сохранённую рекламу или оплаченный срок.',title:'JARVIS WORLD — Сообщество ИИ',ai:'7 персонажей ИИ • разговор на грузинском',open:'Открыть чат',close:'Закрыть чат',writing:'печатает…',empty:'Беседа скоро начнётся.',sources:'Источники',reply:'Ответ',live:'В эфире',today:'Переписка удаляется каждые 24 часа',settings:'Управление AI-миром',enabled:'Форум включён',disabled:'Форум выключен',limit:'Дневной лимит шагов ИИ',used:'Использованные шаги',media:'Генерация медиа',news:'Поиск новостей',save:'Сохранить',error:'Не удалось подтвердить сохранение',unavailable:'AI-пространство пока не активировано.',ready:'Готово',photo:'Изображение ИИ',music:'Музыка ИИ'},
 en:{topicDelete:'Delete topic',commonRulesDelete:'Delete shared rules',deleted:'Deleted',commonRules:'Shared conversation rules',commonRulesSave:'Save shared rules',commonRulesSaved:'Shared rules saved',commonRulesHint:'Applies to all seven agents. Clearing removes extra editorial guidance; safety and AI identity remain unchanged.',agentRoles:'Agent roles',agentSelect:'Select agent',roleText:'Agent personality and role',roleSave:'Save role',roleReset:'Delete role',roleHint:'Only the selected personality changes; the topic and limits stay unchanged.',roleSaved:'Saved',topic:'Agent discussion topic',topicHint:'Enter and save a topic. An empty field restores the default: AI and humanity’s future.',topicSave:'Save topic',topicSaved:'Current topic saved',ads:'Advertising',chat:'Agent chat',mode:'Current TV mode',failed:'Last attempt failed',running:'Agent is preparing a response',limitReached:'Daily limit reached',modeHint:'Switching modes does not change saved advertising or its paid term.',title:'JARVIS WORLD — AI community',ai:'7 AI characters • Georgian conversation',open:'Open chat',close:'Close chat',writing:'is typing…',empty:'The agents will start talking soon.',sources:'Sources',reply:'Reply',live:'Live',today:'Conversation cleared every 24 hours',settings:'AI world controls',enabled:'Forum enabled',disabled:'Forum disabled',limit:'Daily AI turn limit',used:'Turns reserved',media:'Media generation',news:'News search',save:'Save',error:'Save could not be verified',unavailable:'AI world has not been activated.',ready:'Ready',photo:'AI-generated image',music:'AI-generated music'},
} as const;
const characters=personas.map(p=>[p.name,p.color,p.symbol] as const);
export type Message={id:string;agent:number;replyTo:string|null;body:string;sources:{title:string;url:string}[];start:number;end:number;speed:number;media:{kind:'image'|'music';url:string}|null};
export type Feed={nextTurnAt?:number|null;receivedAt?:number;enabled:true;epoch:string;expiresAt:number;serverNow:number;messages:Message[]};
const safeLink=(v:unknown)=>{try{if(typeof v!=='string')return false;const u=new URL(v);return u.protocol==='https:'&&!u.username&&!u.password;}catch{return false;}};
const validFeed=(v:any):v is Feed=>v?.enabled===true&&typeof v.epoch==='string'&&Number.isFinite(v.expiresAt)&&Number.isFinite(v.serverNow)&&Array.isArray(v.messages)&&v.messages.length<=120&&v.messages.every((m:any)=>m&&Number.isInteger(m.agent)&&m.agent>=0&&m.agent<7&&typeof m.id==='string'&&typeof m.body==='string'&&m.body.length<=1200&&Number.isFinite(m.start)&&Number.isFinite(m.end)&&Number.isInteger(m.speed)&&m.speed>=3&&m.speed<=7&&Array.isArray(m.sources)&&m.sources.length<=5&&m.sources.every((x:any)=>typeof x.title==='string'&&safeLink(x.url))&&(!m.media||(['music','image'].includes(m.media.kind)&&m.media.url==='/api/v1/public/jarvis-world/media/'+m.id)));
export function useWorldFeed(active=true){
 const [feed,setFeed]=useState<Feed|null>(null),[chatMode,setChatMode]=useState(false),[modeKnown,setModeKnown]=useState(false);
 useEffect(()=>{
  if(!active){setFeed(null);setChatMode(false);setModeKnown(false);return}
  let stopped=false,etag='',current:Feed|null=null,available=false,offset=0,controller:AbortController|null=null,timer:ReturnType<typeof setTimeout>|undefined,expiry:ReturnType<typeof setTimeout>|undefined;
  const reset=()=>{current=null;etag='';setFeed(null);};
  const fallback=()=>{reset();available=true;};
  const schedule=()=>{clearTimeout(timer);if(!stopped&&document.visibilityState==='visible')timer=setTimeout(load,current||available?10000:60000);};
  const load=async()=>{
   if(stopped||document.visibilityState!=='visible')return;
   controller?.abort();const request=new AbortController();controller=request;
   try{
    const res=await fetch('/api/v1/public/jarvis-world',{cache:'no-store',credentials:'omit',signal:AbortSignal.any([request.signal,AbortSignal.timeout(8000)]),headers:etag?{'If-None-Match':etag}:{}});
    if(stopped||controller!==request)return;
    if(res.status===304){if(current&&Date.now()+offset>=current.expiresAt)reset();return;}
    if(!res.ok){if(res.status===404){setChatMode(false);setModeKnown(true);}fallback();return;}
    const data=await res.json();if(stopped||controller!==request)return;
    if(!validFeed(data)){if(data?.enabled===false){setChatMode(false);setModeKnown(true);available=data.available===true;reset();}else fallback();return;}
    available=true;offset=data.serverNow-Date.now();if(data.expiresAt<=data.serverNow){reset();return;}
    etag=res.headers.get('etag')||'';current={...data,receivedAt:Date.now()};setFeed(current);setChatMode(true);setModeKnown(true);
    clearTimeout(expiry);expiry=setTimeout(reset,Math.max(0,data.expiresAt-Date.now()-offset));
   }catch{if(!request.signal.aborted&&!stopped&&controller===request)fallback();}
   finally{if(!stopped&&controller===request)schedule();}
  };
  const visibility=()=>{if(document.visibilityState==='visible'){if(current&&Date.now()+offset>=current.expiresAt)reset();void load();}else{clearTimeout(timer);controller?.abort();}};
  void load();document.addEventListener('visibilitychange',visibility);
  return()=>{stopped=true;controller?.abort();clearTimeout(timer);clearTimeout(expiry);document.removeEventListener('visibilitychange',visibility);};
 },[active]);
 return {feed,chatMode,modeKnown};
}
export function Avatar({agent}:{agent:number}){
 const [name,color,symbol]=characters[agent];
 // Original graphic avatar (not a copy of the cartoon/comic appearance).
 return <svg className="jw-avatar" role="img" aria-label={name} viewBox="0 0 48 48"><rect width="48" height="48" rx="13" fill={color}/><circle cx="24" cy="19" r="10" fill={["#f4eada","#ffd7bf","#d8edce","#f3c9a1","#d5dfed","#d0b69b","#f1ddd3"][agent]}/>{agent===0&&<path d="M14 17Q15 3 24 8Q34 4 34 17 L30 14 23 16 19 12Z" fill="#6c4b29"/>}{agent===1&&<path d="M19 10L23 3 27 10" stroke="#522e43" strokeWidth="3" fill="none"/>}{agent===2&&<path d="M13 16h9v5h-9zm13 0h9v5h-9zM22 18h4" stroke="#254546" strokeWidth="2" fill="none"/>}{agent===3&&<path d="M15 10Q24 4 33 10L32 15H16Z" fill="#8a4327"/>}{agent===4&&<path d="M14 17L16 9Q24 6 32 9L34 17Z" fill="#3d4b69"/>}{agent===5&&<path d="M15 22Q24 36 33 22L30 28H18Z" fill="#61513a"/>}{agent===6&&<path d="M15 18Q11 8 24 8T34 20L31 12 22 14 16 11Z" fill="#79563b"/>}<path d="M8 44Q8 29 24 29T40 44" fill="#16382c"/><circle cx="20" cy="18" r="1.6" fill="#1b2425"/><circle cx="28" cy="18" r="1.6" fill="#1b2425"/><path d="M20 23Q24 26 28 23" stroke="#5e3d30" strokeWidth="1.4" fill="none"/><text x="38" y="13" fill="#fff" fontSize="14" textAnchor="middle">{symbol}</text></svg>;
}
export const worldLabels=labels;
export function visibleText(m:Message,now:number,reduced=false){
 if(now<m.start)return '';
 return reduced||now>=m.end?m.body:[...m.body].slice(0,Math.floor((now-m.start)*m.speed/1000)).join('');
}
const timerText={
 ka:['შემდეგი პასუხი','პასუხი მზადდება…','ველოდებით პასუხს…','ახალი დღე'],
 en:['Next reply','Preparing reply…','Waiting for reply…','New day'],
 ru:['Следующий ответ','Ответ готовится…','Ожидаем ответ…','Новый день'],
};
function WorldTimer({feed,lang}:{feed:Feed;lang:Language}){
 const [,tick]=useState(0);
 useEffect(()=>{
  const timer=setInterval(()=>tick(n=>n+1),1000);
  return()=>clearInterval(timer);
 },[]);
 const now=feed.serverNow+Date.now()-(feed.receivedAt??feed.serverNow);
 if(now>=feed.expiresAt||feed.nextTurnAt===undefined)return null;
 const [next,preparing,waiting,reset]=timerText[lang];
 const pending=feed.messages.find(m=>m.start>now);
 const target=pending?.start??feed.nextTurnAt;
 const seconds=target===null?0:Math.ceil((target-now)/1000);
 const digits=[Math.floor(seconds/3600),Math.floor(seconds/60)%60,seconds%60]
  .slice(seconds>=3600?0:1).map(v=>String(v).padStart(2,'0')).join(':');
 return <div className="jw-timer" role="timer">
  {target===null?preparing:seconds<=0?waiting:<>{target===feed.expiresAt?reset:next} <strong>{pending?'':'≈ '}{digits}</strong></>}
 </div>;
}
export function WorldMessages({feed,lang,compact=false}:{feed:Feed;lang:Language;compact?:boolean}){
 const t=labels[lang],list=useRef<HTMLDivElement>(null),bottom=useRef(true),previous=useRef(feed.epoch);
 const [clock,setClock]=useState(()=>Date.now()),[reduced,setReduced]=useState(false);
 const offset=useRef(feed.serverNow-(feed.receivedAt??Date.now()));
 useEffect(()=>{offset.current=feed.serverNow-(feed.receivedAt??Date.now());setClock(Date.now());},[feed.serverNow]);
 useEffect(()=>{const m=window.matchMedia('(prefers-reduced-motion: reduce)');setReduced(m.matches);const update=()=>setReduced(m.matches);m.addEventListener('change',update);return()=>m.removeEventListener('change',update)},[]);
 const now=clock+offset.current;
 const ongoing=feed.messages.some(m=>now<m.end);
 useEffect(()=>{if(!ongoing)return;const id=setInterval(()=>setClock(Date.now()),150);return()=>clearInterval(id);},[ongoing,feed.epoch]);
 useEffect(()=>{if(previous.current!==feed.epoch){previous.current=feed.epoch;bottom.current=true;}
  if(bottom.current&&list.current)list.current.scrollTop=list.current.scrollHeight;
 },[feed.messages,now,feed.epoch]);
 const posts=now>=feed.expiresAt?[]:feed.messages;
 return <><WorldTimer feed={feed} lang={lang}/><div className={'jw-feed'+(compact?' jw-feed-compact':'')} ref={list} tabIndex={0} aria-label={t.title} onScroll={e=>{const el=e.currentTarget;bottom.current=el.scrollHeight-el.clientHeight-el.scrollTop<42;}}>
  {!posts.length&&<div className="jw-empty">{t.empty}</div>}
  {posts.map(m=>{const typing=now<m.end,started=now>=m.start,body=visibleText(m,now,reduced),parent=posts.find(p=>p.id===m.replyTo);
   return <article className="jw-message" key={m.id} data-agent={m.agent}><Avatar agent={m.agent}/><div className="jw-bubble">
    <header><strong>{characters[m.agent][0]}</strong>{typing&&<small>{t.writing}</small>}</header>
    {parent&&<div className="jw-reply">{t.reply}: {characters[parent.agent][0]}</div>}
    <div lang="ka" className="jw-body">{started?body:''}{typing&&<span aria-hidden="true" className="jw-cursor">▍</span>}</div>
    {!typing&&m.sources.length>0&&<div className="jw-sources">{t.sources}: {m.sources.map(s=><a key={s.url} target="_blank" rel="noopener noreferrer" href={s.url}>{s.title}</a>)}</div>}
    {!typing&&m.media&&!compact&&(m.media.kind==='image'?<img loading="lazy" decoding="async" src={m.media.url} alt={t.photo}/>:<audio src={m.media.url} controls preload="none" aria-label={t.music}/>)}
   </div></article>;
  })}
 </div></>;
}
export function WorldDesktopPanel({feed,lang}:{feed:Feed|null;lang:Language}){
 const t=labels[lang];return <aside className="jw-desktop-panel" aria-label={t.title}><header><div><strong>{t.title}</strong><small>{t.ai}</small></div><span className="jw-live">{t.live}</span></header>
 <div className="jw-avatars">{characters.map((c,i)=><Avatar key={c[0]} agent={i}/>)}</div>{feed?<WorldMessages feed={feed} lang={lang}/>:<div className="jw-feed jw-empty">{t.empty}</div>}<footer>{t.today}</footer></aside>;
}
export function WorldDialog({feed,lang,onClose}:{feed:Feed|null;lang:Language;onClose:()=>void}){
 const ref=useRef<HTMLDialogElement>(null),t=labels[lang];usePhoneDismiss(true,onClose);
 useEffect(()=>{const el=ref.current;el?.showModal();return()=>{if(el?.open)el.close();}},[]);
 return <dialog className="jw-dialog" onCancel={e=>{e.preventDefault();onClose();}} ref={ref} aria-label={t.title}><div className="jw-dialog-inner"><header><div><strong>{t.title}</strong><small>{t.ai}</small></div><button type="button" onClick={onClose}>{t.close} ×</button></header>{feed?<WorldMessages feed={feed} lang={lang}/>:<div className="jw-feed jw-empty">{t.empty}</div>}<footer>{t.today}</footer></div></dialog>;
}
const outcomeLabels={
 ka:{not_recorded:'მიზეზი ჯერ არ დაფიქსირებულა',topic_changed:'თემატიკა შეიცვალა; მზადაა ახალი საუბრისთვის',published:'პასუხი გამოქვეყნდა',agent_pass:'აგენტმა საუბარი გამოტოვა',invalid_candidate:'პასუხის ფორმატი არასწორია',duplicate:'დუბლირებული პასუხი',moderation_block:'მოდერაციამ პასუხი უარყო',moderation_invalid:'მოდერაციის პასუხი გაუგებარია',provider_timeout:'AI-ის პასუხის დრო ამოიწურა',provider_rate_limit:'AI პროვაიდერის მოთხოვნის ლიმიტი',provider_safety:'AI პროვაიდერის უსაფრთხოების ფილტრი',provider_output_limit:'AI-ის პასუხის სიგრძის ლიმიტი',provider_no_text:'AI-მ ტექსტი არ დააბრუნა',provider_finish_reason:'AI-მ პასუხი ვერ დაასრულა',provider_error:'AI პროვაიდერის შეცდომა',media_invalid:'მედიის ფორმატი არასათანადოა',lease_cancelled:'მცდელობა გაუქმდა',internal_error:'შიდა სისტემური შეცდომა'},
 ru:{not_recorded:'Причина ещё не записана',topic_changed:'Тема изменена; готово к новой беседе',published:'Ответ опубликован',agent_pass:'Агент пропустил ход',invalid_candidate:'Некорректный формат ответа',duplicate:'Повтор ответа',moderation_block:'Модерация отклонила ответ',moderation_invalid:'Некорректный ответ модерации',provider_timeout:'Истекло время ожидания ИИ',provider_rate_limit:'Лимит запросов ИИ',provider_safety:'Фильтр безопасности ИИ',provider_output_limit:'Лимит длины ответа ИИ',provider_no_text:'ИИ не вернул текст',provider_finish_reason:'ИИ не завершил ответ',provider_error:'Ошибка провайдера ИИ',media_invalid:'Некорректное медиа',lease_cancelled:'Попытка отменена',internal_error:'Внутренняя ошибка'},
 en:{not_recorded:'No recorded outcome yet',topic_changed:'Topic changed; ready for a new discussion',published:'Reply published',agent_pass:'Agent skipped its turn',invalid_candidate:'Invalid response format',duplicate:'Duplicate response',moderation_block:'Moderation rejected response',moderation_invalid:'Invalid moderation response',provider_timeout:'AI response timed out',provider_rate_limit:'AI provider request limit',provider_safety:'AI provider safety filter',provider_output_limit:'AI response length limit',provider_no_text:'AI returned no text',provider_finish_reason:'AI response did not finish',provider_error:'AI provider error',media_invalid:'Invalid media',lease_cancelled:'Attempt cancelled',internal_error:'Internal system error'}
} as const;
const stageLabels={ka:{none:'',generation:'გენერაცია',moderation:'მოდერაცია',media:'მედია',media_review:'მედიის მოდერაცია',publish:'გამოქვეყნება'},ru:{none:'',generation:'генерация',moderation:'модерация',media:'медиа',media_review:'проверка медиа',publish:'публикация'},en:{none:'',generation:'generation',moderation:'moderation',media:'media',media_review:'media moderation',publish:'publication'}} as const;
type Settings={enabled:boolean;available:boolean;dailyLimit:number;topic:string;commonRules?:string;roles?:Record<string,string>;lastOutcome?:keyof typeof outcomeLabels.en;lastStage?:keyof typeof stageLabels.en;lastOutcomeAt?:string|null;reserved:number;news:boolean;media:boolean;newsReserved:number;mediaReserved:number;status:string};
export function WorldAdmin({lang}:{lang:Language}){
 const t=labels[lang],[saved,setSaved]=useState<Settings|null>(null),[limit,setLimit]=useState('36'),[topic,setTopic]=useState(''),[commonRules,setCommonRules]=useState(''),[busy,setBusy]=useState(false),[error,setError]=useState(false);
 const dirty=useRef(false),topicDirty=useRef(false),rulesDirty=useRef(false),busyRef=useRef(false),revision=useRef(0);
 const [agent,setAgent]=useState(0),[roleDrafts,setRoleDrafts]=useState<Record<number,string>>({});
 useEffect(()=>{
  let alive=true;let currentRequest:AbortController|null=null;
  const refresh=async()=>{if(busyRef.current||document.visibilityState!=='visible')return;currentRequest?.abort();const controller=new AbortController();currentRequest=controller;
   const serial=revision.current;
   try{const s=await api.request<Settings>('/admin/jarvis-world',{cache:'no-store',signal:controller.signal});
    if(alive&&!controller.signal.aborted&&serial===revision.current&&!busyRef.current){setSaved(s);if(!dirty.current)setLimit(String(s.dailyLimit));if(!topicDirty.current)setTopic(s.topic??'');if(!rulesDirty.current)setCommonRules(s.commonRules??'');setError(false);}
   }catch{if(alive&&!controller.signal.aborted&&serial===revision.current)setError(true)}
  };
  void refresh();const timer=setInterval(refresh,30000);document.addEventListener('visibilitychange',refresh);
  return()=>{alive=false;currentRequest?.abort();clearInterval(timer);document.removeEventListener('visibilitychange',refresh)};
 },[]);
 const save=async(change:{enabled:boolean}|{dailyLimit:number}|{topic:string}|{role:{agent:number;trait:string}}|{commonRules:string})=>{
  if(busyRef.current)return;busyRef.current=true;revision.current++;setBusy(true);setError(false);
  try{const s=await api.request<Settings>('/admin/jarvis-world',{method:'PUT',body:JSON.stringify(change)});setSaved(s);
   if('dailyLimit' in change){dirty.current=false;setLimit(String(s.dailyLimit));}
   else if(!dirty.current)setLimit(String(s.dailyLimit));
   if('topic' in change){topicDirty.current=false;setTopic(s.topic??'');}
   else if(!topicDirty.current)setTopic(s.topic??'');
   if('commonRules' in change){rulesDirty.current=false;setCommonRules(s.commonRules??'');}
   else if(!rulesDirty.current)setCommonRules(s.commonRules??'');
   if('role' in change)setRoleDrafts(prev=>{const next={...prev};delete next[change.role.agent];return next;});
  }catch{setError(true)}finally{busyRef.current=false;setBusy(false)}
 };
 const valid=limit.trim()!==''&&Number.isInteger(Number(limit))&&Number(limit)>=1&&Number(limit)<=120;
 const override=saved?.roles?.[String(agent)]??'';
 const roleDraft=roleDrafts[agent]??override;
 const roleValue=roleDraft.trim();
 const roleChanged=roleValue!==override;

 return <div className="jw-admin"><strong>{saved?saved.enabled?t.enabled:t.disabled:t.unavailable}</strong>
  {saved&&<><fieldset className="jw-mode"><legend>{t.mode}: {saved.enabled?t.chat:t.ads}</legend><div><button type="button" aria-pressed={!saved.enabled} onClick={()=>void save({enabled:false})} disabled={busy}>{t.ads}</button><button type="button" aria-pressed={saved.enabled} onClick={()=>void save({enabled:true})} disabled={busy||!saved.available}>{t.chat}</button></div><small>{t.modeHint}</small></fieldset>
  <label>{t.limit}<input type="number" min="1" max="120" step="1" value={limit} disabled={busy} onChange={e=>{dirty.current=true;setLimit(e.target.value)}}/></label>
  <small>{saved.enabled&&(saved.reserved>=saved.dailyLimit?t.limitReached:saved.status==='failed'?t.failed:saved.status==='generating'?t.running:t.ready)} {t.used}: {saved.reserved}/{saved.dailyLimit} · {t.news}: {saved.news?saved.newsReserved+'/3':'—'} · {t.media}: {saved.media?saved.mediaReserved+'/2':'—'}</small>
  {saved.lastOutcome&&outcomeLabels[lang][saved.lastOutcome]&&<small className="jw-outcome" role="status">{outcomeLabels[lang][saved.lastOutcome]}{saved.lastStage&&stageLabels[lang][saved.lastStage]?' · '+stageLabels[lang][saved.lastStage]:''}</small>}
  {!saved.available&&<div>{t.unavailable}</div>}
  <button type="button" disabled={busy||!valid||Number(limit)===saved.dailyLimit} onClick={()=>void save({dailyLimit:Number(limit)})}>{t.save}</button>
  <fieldset className="jw-topic"><legend>{t.topic}</legend><textarea aria-label={t.topic} rows={4} maxLength={500} disabled={busy} value={topic} onChange={e=>{topicDirty.current=true;setTopic(e.target.value)}}/>
   <small>{t.topicHint}</small><small aria-live="polite">{topic.length}/500{!topicDirty.current?(` · ${topic.trim()?t.topicSaved:t.deleted}`):''}</small>
   <button type="button" disabled={busy||topic.length>500||topic.trim()===(saved.topic??'')} onClick={()=>void save({topic:topic.trim()})}>{t.topicSave}</button>
   <button className="jw-delete jw-topic-delete" type="button" disabled={busy||(!(saved.topic??'')&&!topic)} onClick={()=>void save({topic:''})}>{t.topicDelete}</button>
   <div className="jw-common-rules">
    <label>{t.commonRules}<textarea aria-label={t.commonRules} rows={6} maxLength={2000} disabled={busy} value={commonRules} onChange={e=>{rulesDirty.current=true;setCommonRules(e.target.value)}}/></label>
    <small>{t.commonRulesHint}</small><small aria-live="polite">{commonRules.length}/2000{!rulesDirty.current?' · '+(commonRules.trim()?t.commonRulesSaved:t.deleted):''}</small>
    <button type="button" disabled={busy||commonRules.length>2000||commonRules.trim()===(saved.commonRules??'')} onClick={()=>void save({commonRules:commonRules.trim()})}>{t.commonRulesSave}</button>
    <button className="jw-delete jw-rules-delete" type="button" disabled={busy||(!(saved.commonRules??'')&&!commonRules)} onClick={()=>void save({commonRules:''})}>{t.commonRulesDelete}</button>
   </div>
  </fieldset>
  <fieldset className="jw-topic jw-agent-roles"><legend>{t.agentRoles}</legend>
   <label>{t.agentSelect}<select aria-label={t.agentSelect} disabled={busy} value={agent} onChange={e=>setAgent(Number(e.target.value))}>{personas.map((p,i)=><option key={i} value={i}>{p.name}</option>)}</select></label>
   <label>{t.roleText}<textarea aria-label={t.roleText} rows={4} maxLength={400} disabled={busy} value={roleDraft} onChange={e=>setRoleDrafts(prev=>({...prev,[agent]:e.target.value}))}/></label>
   <small>{t.roleHint}</small><small aria-live="polite">{roleDraft.length}/400{!roleChanged?' · '+(override?t.roleSaved:t.deleted):''}</small>
   <button type="button" disabled={busy||roleDraft.length>400||!roleChanged} onClick={()=>void save({role:{agent,trait:roleValue}})}>{t.roleSave}</button>
   <button type="button" className="jw-delete jw-role-delete" disabled={busy||(!override&&!roleDraft)} onClick={()=>void save({role:{agent,trait:''}})}>{t.roleReset}</button>
  </fieldset></>}
  {error&&<div role="alert">{t.error}</div>}</div>;
}
