import React,{useEffect,useRef,useState} from 'react';
import {createPortal} from 'react-dom';
import {MessageCircle,Send,Trash2,X} from 'lucide-react';
import {api} from '../api.js';
import type {Language} from '../types.js';

const copy={
  ka:{title:'ჩატი ჯარვისთან',open:'ჩატის გახსნა',close:'ჩატის დახურვა',placeholder:'ჰკითხეთ ჯარვისს…',send:'გაგზავნა',clear:'მიმოწერის გასუფთავება',you:'თქვენ',intro:'გამარჯობა! ჰკითხეთ ჯარვისს Master Boy-ის, TOP 15-ის ან სხვა სასარგებლო საკითხის შესახებ.',pending:'ჯარვისი პასუხობს…',error:'პასუხი დროებით ვერ მივიღეთ. თქვენი ტექსტი შენარჩუნებულია — სცადეთ ხელახლა.',limit:'შეტყობინებების ლიმიტი ამოიწურა. სცადეთ მოგვიანებით.',busy:'წინა პასუხი ჯერ მზადდება. ცოტა ხანში სცადეთ.',note:'არ გამოგზავნოთ პაროლები ან საბანკო მონაცემები.'},
  ru:{title:'Чат с Джарвисом',open:'Открыть чат',close:'Закрыть чат',placeholder:'Спросите Джарвиса…',send:'Отправить',clear:'Очистить переписку',you:'Вы',intro:'Здравствуйте! Спросите Джарвиса о Master Boy, TOP 15 или другом полезном вопросе.',pending:'Джарвис отвечает…',error:'Временно не удалось получить ответ. Текст сохранён — попробуйте ещё раз.',limit:'Лимит сообщений исчерпан. Попробуйте позже.',busy:'Предыдущий ответ ещё готовится. Попробуйте немного позже.',note:'Не отправляйте пароли или банковские данные.'},
  en:{title:'Chat with Jarvis',open:'Open chat',close:'Close chat',placeholder:'Ask Jarvis…',send:'Send',clear:'Clear conversation',you:'You',intro:'Hello! Ask Jarvis about Master Boy, TOP 15 or another useful topic.',pending:'Jarvis is replying…',error:'We could not get a reply right now. Your text is preserved — please retry.',limit:'The message limit has been reached. Please try again later.',busy:'The previous reply is still being prepared. Please try again shortly.',note:'Do not send passwords or bank details.'},
};
const avatar='/images/jarvis-avatar.png';
export function JarvisChatLauncher({lang,onOpen,className=''}:{lang:Language;onOpen:()=>void;className?:string}){
  return <button type="button" onClick={onOpen} aria-haspopup="dialog" className={`mb-jarvis-launcher ${className}`}>
    <img src={avatar} alt="jarvis" width={32} height={32}/><span>{copy[lang].title}</span><MessageCircle aria-hidden="true" size={18}/>
  </button>;
}
type Turn={id:number;role:'user'|'assistant';content:string};
export function PublicJarvisChat({lang,open,onClose}:{lang:Language;open:boolean;onClose:()=>void}){
  const t=copy[lang],dialog=useRef<HTMLDialogElement>(null),end=useRef<HTMLDivElement>(null),request=useRef<AbortController|null>(null),sequence=useRef(0);
  const conversationId=useRef<string|null>(null);
  const [messages,setMessages]=useState<Turn[]>([]),[draft,setDraft]=useState(''),[busy,setBusy]=useState(false),[error,setError]=useState('');
  useEffect(()=>{if(open&&!dialog.current?.open)dialog.current?.showModal();else if(!open&&dialog.current?.open)dialog.current.close();},[open]);
  useEffect(()=>{
    const viewport=window.visualViewport;if(!open||!viewport)return;
    const update=()=>{dialog.current?.style.setProperty('--mb-chat-viewport',`${viewport.height}px`);dialog.current?.style.setProperty('--mb-chat-offset',`${viewport.offsetTop}px`);};
    update();viewport.addEventListener('resize',update);viewport.addEventListener('scroll',update);
    return()=>{viewport.removeEventListener('resize',update);viewport.removeEventListener('scroll',update);};
  },[open]);
  useEffect(()=>()=>request.current?.abort(),[]);
  useEffect(()=>{if(open)end.current?.scrollIntoView({block:'nearest'});},[messages,busy,open]);
  const send=async()=>{
    const message=draft.trim();if(!message||busy||request.current)return;
    const history:Array<{role:'user'|'assistant';content:string}>=[];let historySize=0;
    for(const item of messages.slice(-8).reverse()){if(historySize+item.content.length>16000)break;history.unshift({role:item.role,content:item.content});historySize+=item.content.length;}
    const controller=new AbortController();request.current=controller;setBusy(true);setError('');
    const turn={id:++sequence.current,role:'user' as const,content:message};setMessages(previous=>[...previous,turn]);setDraft('');
    const timeout=setTimeout(()=>controller.abort(),35000);
    try{
      const result=await api.sendPublicJarvisMessage(message,history,controller.signal,conversationId.current??(conversationId.current=crypto.randomUUID()));
      if(controller.signal.aborted)return;
      const answer:Turn={id:++sequence.current,role:'assistant',content:result.message};
      setMessages(previous=>[...previous,answer].slice(-40));
    }catch(err){
      const status=(err as {status?:number})?.status;
      setMessages(previous=>previous.filter(item=>item.id!==turn.id));setDraft(message);
      setError(status===429?t.limit:status===409?t.busy:t.error);
    }finally{clearTimeout(timeout);request.current=null;setBusy(false);}
  };
  return createPortal(<dialog ref={dialog} className="mb-public-jarvis-dialog" aria-labelledby="public-jarvis-title" onCancel={event=>{event.preventDefault();onClose();}} onClose={onClose}>
    <header className="mb-jarvis-header"><img src={avatar} alt="jarvis" width={40} height={40}/><div><h2 id="public-jarvis-title">{t.title}</h2><span>jarvis</span></div>
      <button type="button" aria-label={t.clear} title={t.clear} disabled={busy||messages.length===0} onClick={()=>{setMessages([]);setError('');}}><Trash2 aria-hidden="true" size={19}/></button>
      <button type="button" aria-label={t.close} title={t.close} onClick={onClose}><X aria-hidden="true" size={22}/></button>
    </header>
    <div role="log" aria-live="polite" aria-relevant="additions" aria-label={t.title} className="mb-jarvis-log">
      {messages.length===0&&!busy&&<p className="mb-jarvis-intro">{t.intro}</p>}
      {messages.map(item=><article key={item.id} className={`mb-jarvis-message mb-jarvis-${item.role}`}>
        {item.role==='assistant'&&<img src={avatar} alt="jarvis" width={30} height={30}/>}
        <div><strong>{item.role==='assistant'?'jarvis':t.you}</strong><p>{item.content}</p></div>
      </article>)}
      {busy&&<p role="status" className="mb-jarvis-pending">{t.pending}</p>}<div ref={end}/>
    </div>
    <form className="mb-jarvis-composer" onSubmit={event=>{event.preventDefault();void send();}}>
      {error&&<p role="alert" className="mb-jarvis-error">{error}</p>}
      <div><textarea aria-label={t.placeholder} placeholder={t.placeholder} value={draft} onChange={event=>setDraft(event.target.value)} maxLength={2000} rows={2} disabled={busy} onKeyDown={event=>{if(event.key==='Enter'&&!event.shiftKey&&!event.nativeEvent.isComposing){event.preventDefault();void send();}}}/>
        <button type="submit" aria-label={t.send} title={t.send} disabled={busy||!draft.trim()}><Send aria-hidden="true" size={20}/></button>
      </div><p className="mb-jarvis-note">{t.note}</p>
    </form>
  </dialog>,document.body);
}
