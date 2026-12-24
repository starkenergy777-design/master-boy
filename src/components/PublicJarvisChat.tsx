import type {RentalJarvisSelection} from '../../server/shared/holiday-rental.js';
import {measure} from '../growthAnalytics.js';
import { useOnPageRefresh } from '../pageRefresh.js';
import {acceptPublicJarvisQuota,publicJarvisReplyDeadline,PUBLIC_JARVIS_MESSAGE_TTL_MS,type PublicJarvisQuota,type PublicJarvisQuotaWindow} from '../publicJarvisRetention.js';
import React,{useCallback,useEffect,useId,useRef,useState} from 'react';
import {createPortal} from 'react-dom';
import {MessageCircle,Send,Trash2,X} from 'lucide-react';
import {api} from '../api.js';
import type {Language} from '../types.js';

const copy={
  ka:{title:'ჩატი ჯარვისთან',open:'ჩატის გახსნა',close:'ჩატის დახურვა',placeholder:'ჰკითხეთ ჯარვისს…',send:'გაგზავნა',clear:'მიმოწერის გასუფთავება',you:'თქვენ',intro:'გამარჯობა! ჰკითხეთ ჯარვისს Master Boy-ის, TOP 15-ის ან სხვა სასარგებლო საკითხის შესახებ.',pending:'ჯარვისი პასუხობს…',error:'პასუხი დროებით ვერ მივიღეთ. თქვენი ტექსტი შენარჩუნებულია — სცადეთ ხელახლა.',limit:'შეტყობინებების ლიმიტი ამოიწურა. სცადეთ მოგვიანებით.',busy:'წინა პასუხი ჯერ მზადდება. ცოტა ხანში სცადეთ.',note:'არ გამოგზავნოთ პაროლები ან საბანკო მონაცემები.',checking:'ლიმიტი მოწმდება…',quotaError:'ლიმიტი ვერ გადავამოწმეთ. სცადეთ ჩატის ხელახლა გახსნა.',daily:'ამ ბრაუზერში 24-საათიანი ვადის 4 შეტყობინება გამოყენებულია. ლიმიტი ვადის გასვლისას აღდგება.',retention:'მიმოწერა 5 წუთში ავტომატურად იშლება.',quota:(n:number)=>`დარჩენილი შეტყობინებები: ${n}/4 (24 სთ)`},
  ru:{title:'Чат с Джарвисом',open:'Открыть чат',close:'Закрыть чат',placeholder:'Спросите Джарвиса…',send:'Отправить',clear:'Очистить переписку',you:'Вы',intro:'Здравствуйте! Спросите Джарвиса о Master Boy, TOP 15 или другом полезном вопросе.',pending:'Джарвис отвечает…',error:'Временно не удалось получить ответ. Текст сохранён — попробуйте ещё раз.',limit:'Лимит сообщений исчерпан. Попробуйте позже.',busy:'Предыдущий ответ ещё готовится. Попробуйте немного позже.',note:'Не отправляйте пароли или банковские данные.',checking:'Проверяем лимит…',quotaError:'Не удалось проверить лимит. Откройте чат ещё раз.',daily:'В этом браузере использованы все 4 сообщения за 24-часовой период. Лимит восстановится после его окончания.',retention:'Переписка автоматически удаляется через 5 минут.',quota:(n:number)=>`Осталось сообщений: ${n}/4 (24 ч)`},
  en:{title:'Chat with Jarvis',open:'Open chat',close:'Close chat',placeholder:'Ask Jarvis…',send:'Send',clear:'Clear conversation',you:'You',intro:'Hello! Ask Jarvis about Master Boy, TOP 15 or another useful topic.',pending:'Jarvis is replying…',error:'We could not get a reply right now. Your text is preserved — please retry.',limit:'The message limit has been reached. Please try again later.',busy:'The previous reply is still being prepared. Please try again shortly.',note:'Do not send passwords or bank details.',checking:'Checking the limit…',quotaError:'Could not check the limit. Please reopen the chat.',daily:'All 4 messages for this browser’s 24-hour period have been used. The limit resets when that period ends.',retention:'Messages are automatically deleted after 5 minutes.',quota:(n:number)=>`Messages remaining: ${n}/4 (24 hours)`},
};
const avatar='/images/jarvis-avatar.png?v=1cf919c6';
export function JarvisChatLauncher({lang,onOpen,className='',label}:{lang:Language;onOpen:()=>void;className?:string;label?:string}){
  return <button type="button" onClick={onOpen} aria-haspopup="dialog" className={`mb-jarvis-launcher ${className}`}>
    <img src={avatar} alt="jarvis" width={32} height={32}/><span>{label??copy[lang].title}</span><MessageCircle aria-hidden="true" size={18}/>
  </button>;
}
type Turn={id:number;role:'user'|'assistant';content:string;expiresAt:number};
const rentalIntro={ka:{title:'ჯარვისით მოძებნა',intro:'მითხარი, სად გინდა დასვენება. თუ გსურს, თარიღებიც და სხვა სურვილებიც მიუთითე.',placeholder:'სად გინდა დასვენება?'},ru:{title:'Поиск с Джарвисом',intro:'Расскажите, где хотите отдохнуть. При желании укажите даты и другие пожелания.',placeholder:'Где хотите отдохнуть?'},en:{title:'Find with Jarvis',intro:'Tell me where you would like to stay. Add dates or other preferences if you wish.',placeholder:'Where would you like to stay?'}};
export function PublicJarvisChat({lang,open,onClose,context,rentalSelection}:{lang:Language;open:boolean;onClose:()=>void;context?:'holiday_rentals';rentalSelection?:RentalJarvisSelection}){
  useEffect(()=>{if(open)measure('jarvis_open');},[open]);
  const titleId=useId();
  const t=context==='holiday_rentals'?{...copy[lang],...rentalIntro[lang]}:copy[lang],dialog=useRef<HTMLDialogElement>(null),end=useRef<HTMLDivElement>(null),request=useRef<AbortController|null>(null),sequence=useRef(0);
  const conversationId=useRef<string|null>(null),channel=useRef<BroadcastChannel|null>(null),pendingDeadline=useRef(0),draftExpiry=useRef<{text:string;deadline:number}|null>(null);
  const [quota,setQuota]=useState<PublicJarvisQuotaWindow|null>(null),[quotaLoading,setQuotaLoading]=useState(true),[quotaError,setQuotaError]=useState(false);
  const quotaRequest=useRef(0);
  const [messages,setMessages]=useState<Turn[]>([]),[draft,setDraft]=useState(''),[busy,setBusy]=useState(false),[error,setError]=useState('');
  const acceptQuota=useCallback((value:PublicJarvisQuota,announce=false)=>{
    setQuota(previous=>acceptPublicJarvisQuota(previous,value));setQuotaError(false);
    if(value?.remaining>0)setError(previous=>Object.values(copy).some(text=>text.daily===previous)?'':previous);
    if(announce)channel.current?.postMessage('usage-changed');
  },[]);
  const refreshQuota=useCallback(async()=>{
    const serial=++quotaRequest.current;setQuotaLoading(true);
    try{const result=await api.getPublicJarvisSession();if(serial===quotaRequest.current)acceptQuota(result.quota);}
    catch{if(serial===quotaRequest.current)setQuotaError(true);}
    finally{if(serial===quotaRequest.current)setQuotaLoading(false);}
  },[acceptQuota]);
  useOnPageRefresh(()=>{if(open&&!busy)void refreshQuota();});
  const expireMessages=useCallback(()=>{
    const now=Date.now();setMessages(previous=>previous.some(turn=>turn.expiresAt<=now)?previous.filter(turn=>turn.expiresAt>now):previous);
    if(pendingDeadline.current&&pendingDeadline.current<=now)request.current?.abort();
    if(draftExpiry.current&&draftExpiry.current.deadline<=now){const text=draftExpiry.current.text;draftExpiry.current=null;setDraft(previous=>previous===text?'':previous);setError('');}
  },[]);
  useEffect(()=>{
    const deadlines=[...messages.map(turn=>turn.expiresAt),...(draftExpiry.current?[draftExpiry.current.deadline]:[])];
    if(!deadlines.length)return;const timer=setTimeout(expireMessages,Math.max(0,Math.min(...deadlines)-Date.now()));return()=>clearTimeout(timer);
  },[messages,draft,expireMessages]);
  useEffect(()=>{
    const visible=()=>{if(document.visibilityState==='visible')expireMessages();};
    window.addEventListener('focus',expireMessages);window.addEventListener('pageshow',expireMessages);document.addEventListener('visibilitychange',visible);
    return()=>{window.removeEventListener('focus',expireMessages);window.removeEventListener('pageshow',expireMessages);document.removeEventListener('visibilitychange',visible);};
  },[expireMessages]);
  useEffect(()=>{
    if(!open)return;void refreshQuota();
    const visible=()=>{if(document.visibilityState==='visible')void refreshQuota();};
    window.addEventListener('focus',visible);window.addEventListener('online',visible);document.addEventListener('visibilitychange',visible);
    if(typeof BroadcastChannel!=='undefined'){const next=new BroadcastChannel('mb-public-jarvis-quota');channel.current=next;next.onmessage=()=>{void refreshQuota();};}
    return()=>{window.removeEventListener('focus',visible);window.removeEventListener('online',visible);document.removeEventListener('visibilitychange',visible);channel.current?.close();channel.current=null;};
  },[open,refreshQuota]);
  useEffect(()=>{
    if(!quota)return;const timer=setTimeout(()=>{setQuota(null);if(open)void refreshQuota();},Math.max(0,quota.deadline-Date.now()+5));return()=>clearTimeout(timer);
  },[quota,open,refreshQuota]);
  useEffect(()=>{if(open&&!dialog.current?.open)dialog.current?.showModal();else if(!open&&dialog.current?.open)dialog.current.close();},[open]);
  useEffect(()=>{
    const viewport=window.visualViewport;if(!open||!viewport)return;
    const update=()=>{dialog.current?.style.setProperty('--mb-chat-viewport',`${viewport.height}px`);dialog.current?.style.setProperty('--mb-chat-offset',`${viewport.offsetTop}px`);};
    update();viewport.addEventListener('resize',update);viewport.addEventListener('scroll',update);
    return()=>{viewport.removeEventListener('resize',update);viewport.removeEventListener('scroll',update);};
  },[open]);
  useEffect(()=>()=>request.current?.abort(),[]);
  useEffect(()=>{if(!messages.length&&!busy)conversationId.current=null;},[messages,busy]);
  useEffect(()=>{if(open)end.current?.scrollIntoView({block:'nearest'});},[messages,busy,open]);
  const send=async()=>{
    const message=draft.trim();if(!message||busy||request.current||quotaLoading||quotaError||!quota||quota.remaining<=0)return;
    if(quota.deadline<=Date.now()){void refreshQuota();return;}
    expireMessages();
    const history:Array<{role:'user'|'assistant';content:string}>=[];let historySize=0;
    for(const item of messages.filter(turn=>turn.expiresAt>Date.now()).slice(-8).reverse()){if(historySize+item.content.length>16000)break;history.unshift({role:item.role,content:item.content});historySize+=item.content.length;}
    const controller=new AbortController();request.current=controller;setBusy(true);setError('');
    const turn={id:++sequence.current,role:'user' as const,content:message,expiresAt:Date.now()+PUBLIC_JARVIS_MESSAGE_TTL_MS};pendingDeadline.current=turn.expiresAt;draftExpiry.current=null;setMessages(previous=>[...previous,turn]);setDraft('');
    const timeout=setTimeout(()=>controller.abort(),35000);
    try{
      const result=await api.sendPublicJarvisMessage(message,history,controller.signal,conversationId.current??(conversationId.current=crypto.randomUUID()),context,rentalSelection);
      acceptQuota(result.quota,true);
      if(controller.signal.aborted)return;
      const deadline=publicJarvisReplyDeadline(turn.expiresAt,result.expiresAt,result.quota.serverNow);
      if(deadline<=Date.now()){expireMessages();return;}
      const answer:Turn={id:++sequence.current,role:'assistant',content:result.message,expiresAt:deadline};
      setMessages(previous=>[...previous.filter(item=>item.expiresAt>Date.now()).map(item=>item.id===turn.id?{...item,expiresAt:deadline}:item),answer].slice(-40));
    }catch(err){
      const failure=err as {status?:number;code?:string;data?:{quota?:PublicJarvisQuota}};
      if(failure.data?.quota)acceptQuota(failure.data.quota,true);
      setMessages(previous=>previous.filter(item=>item.id!==turn.id&&item.expiresAt>Date.now()));
      if(turn.expiresAt>Date.now()){draftExpiry.current={text:message,deadline:turn.expiresAt};setDraft(message);}
      setError(failure.code==='PUBLIC_CHAT_DAILY_LIMIT'?t.daily:failure.status===429?t.limit:failure.status===409?t.busy:turn.expiresAt>Date.now()?t.error:'');
    }finally{clearTimeout(timeout);request.current=null;pendingDeadline.current=0;setBusy(false);}
  };
  const dailyBlocked=!!quota&&quota.remaining===0&&quota.deadline>Date.now();
  const sendingDisabled=busy||quotaLoading||quotaError||!quota||dailyBlocked;
  return createPortal(<dialog ref={dialog} className="mb-public-jarvis-dialog" aria-labelledby={titleId} onCancel={event=>{event.preventDefault();onClose();}} onClose={onClose}>
    <header className="mb-jarvis-header"><img src={avatar} alt="jarvis" width={40} height={40}/><div><h2 id={titleId}>{t.title}</h2><span>jarvis</span></div>
      <button data-destructive="true" type="button" aria-label={t.clear} title={t.clear} disabled={busy||messages.length===0} onClick={()=>{setMessages([]);setError('');conversationId.current=crypto.randomUUID();}}><Trash2 aria-hidden="true" size={19}/></button>
      <button type="button" aria-label={t.close} title={t.close} onClick={onClose}><X aria-hidden="true" size={22}/></button>
    </header>
    <div role="log" aria-live="polite" aria-relevant="additions" aria-label={t.title} className="mb-jarvis-log">
      {messages.length===0&&!busy&&<p className="mb-jarvis-intro">{t.intro}</p>}
      {messages.filter(item=>item.expiresAt>Date.now()).map(item=><article key={item.id} className={`mb-jarvis-message mb-jarvis-${item.role}`}>
        {item.role==='assistant'&&<img src={avatar} alt="jarvis" width={30} height={30}/>}
        <div><strong>{item.role==='assistant'?'jarvis':t.you}</strong><p>{item.content}</p></div>
      </article>)}
      {busy&&<p role="status" className="mb-jarvis-pending">{t.pending}</p>}<div ref={end}/>
    </div>
    <form className="mb-jarvis-composer" onSubmit={event=>{event.preventDefault();void send();}}>
      {(error||dailyBlocked)&&<p role="alert" className="mb-jarvis-error">{dailyBlocked?t.daily:error}</p>}
      <div><textarea aria-label={t.placeholder} placeholder={t.placeholder} value={draft} onChange={event=>{draftExpiry.current=null;setDraft(event.target.value);}} maxLength={2000} rows={2} disabled={sendingDisabled} onKeyDown={event=>{if(event.key==='Enter'&&!event.shiftKey&&!event.nativeEvent.isComposing){event.preventDefault();void send();}}}/>
        <button type="submit" aria-label={t.send} title={t.send} disabled={sendingDisabled||!draft.trim()}><Send aria-hidden="true" size={20}/></button>
      </div><p role="status" aria-live="polite" className="mb-jarvis-note">{quotaError?t.quotaError:quotaLoading||!quota?t.checking:t.quota(quota.remaining)} · {t.retention}</p><p className="mb-jarvis-note">{t.note}</p>
    </form>
  </dialog>,document.body);
}
