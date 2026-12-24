import { usePhoneView } from '../mobileBack.js';
import React,{useState} from 'react';
import {api} from '../api.js';
import type {Language} from '../types.js';
import {ReferralAgentProposals} from './ReferralAgentProposals.js';

const copy={
  ka:{title:'ჩატი AI ასისტენტთან',hint:'ასისტენტი პასუხობს თქვენი ადმინისტრატორის დაშვების ფარგლებში. ჩატის ტექსტი და შესაბამისი მონაცემები არჩეულ AI პროვაიდერს ეგზავნება.',send:'გაგზავნა',waiting:'ამუშავებს…',input:'დაწერეთ კითხვა',error:'პასუხი ვერ მომზადდა. გადაამოწმეთ ასისტენტის ჩართვა და AI-ის პარამეტრები სუპერ ადმინისტრატორთან.'},
  ru:{title:'Чат с ИИ-ассистентом',hint:'Ассистент отвечает в пределах прав администратора. Текст чата и доступные данные передаются выбранному провайдеру ИИ.',send:'Отправить',waiting:'Обработка…',input:'Задайте вопрос',error:'Не удалось получить ответ. Уточните у суперадминистратора, включён ли ассистент и настроен ли ИИ.'},
  en:{title:'Chat with AI assistant',hint:'The assistant answers within your administrator access. Chat text and permitted data are sent to the selected AI provider.',send:'Send',waiting:'Processing…',input:'Ask a question',error:'Could not prepare a reply. Ask the super administrator to check that the assistant and AI configuration are enabled.'},
};
export const AdministratorAssistant:React.FC<{lang:Language;restaurantOwner?:boolean;rentalOwner?:boolean}>=({lang,restaurantOwner=false,rentalOwner=false})=>{
  const businessOwner=restaurantOwner||rentalOwner;
  const t=businessOwner?{...copy[lang],
    title:{ka:'ჩატი ჯარვისთან',ru:'Чат с Джарвисом',en:'Chat with Jarvis'}[lang],
    hint:{ka:'ჯარვისი ხედავს მხოლოდ თქვენი ბიზნესის პირად მონაცემებს და საჯარო ინფორმაციას. ტექსტი და დაშვებული მონაცემები AI პროვაიდერს ეგზავნება. პაროლებს და საბარათე მონაცემებს ჩატში ნუ ჩაწერთ.',ru:'Джарвис видит только личные данные вашего бизнеса и публичную информацию. Текст и разрешённые данные передаются провайдеру ИИ. Не вводите пароли и данные карт.',en:'Jarvis sees only your business’s private records and public information. Text and permitted records are sent to the AI provider. Do not enter passwords or card details.'}[lang]}:copy[lang];
  const chatId=rentalOwner?'rental-assistant-chat':restaurantOwner?'restaurant-assistant-chat':'administrator-assistant-chat';
  const [open,setOpen]=usePhoneView(chatId,false,{closeAtInitial:true});
  const [text,setText]=useState('');
  const [messages,setMessages]=useState<Array<{role:'user'|'assistant';text:string}>>([]);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const send=async(event:React.FormEvent)=>{
    event.preventDefault();const message=text.trim();if(!message||busy)return;
    setBusy(true);setError('');
    try{const reply=await (businessOwner?api.request<{message:string}>(rentalOwner?'/events/me/assistant/chat':'/restaurants/me/assistant/chat',{method:'POST',body:JSON.stringify(rentalOwner?{message,history:messages.slice(-8).map(m=>({role:m.role,content:m.text.slice(0,2000)}))}:{message})}):api.sendAdministratorAssistantMessage(message,messages.slice(-8).map(m=>({role:m.role,content:m.text}))));setMessages(old=>[...old,{role:'user' as const,text:message},{role:'assistant' as const,text:reply.message}].slice(-50));setText('');}
    catch{setError(t.error);}finally{setBusy(false);}
  };
  return <section className="rounded-2xl border border-slate-800 bg-slate-900 p-4 space-y-3" data-administrator-assistant={businessOwner?undefined:"true"} data-restaurant-assistant={restaurantOwner?"true":undefined} data-rental-assistant={rentalOwner?"true":undefined}>
    <button type="button" aria-expanded={open} data-cabinet-section={open ? 'open' : undefined} aria-controls={chatId} onClick={()=>setOpen(value=>!value)} className="w-full text-left text-sm font-bold text-amber-300">{businessOwner&&<img src="/images/jarvis-avatar.png" alt="" className="mr-2 inline-block h-7 w-7 rounded-full"/>}{t.title}</button>
    <div id={chatId} hidden={!open} className="space-y-3">
      <p className="text-xs text-slate-400">{t.hint}</p>
      <div aria-live="polite" className="max-h-80 space-y-2 overflow-y-auto">{messages.map((message,index)=><p key={index} className={`whitespace-pre-wrap break-words rounded-xl p-3 text-xs ${message.role==='user'?'bg-indigo-600/20 text-indigo-100':'bg-slate-800 text-slate-200'}`}>{businessOwner&&message.role==='assistant'&&<strong className="mb-1 block">jarvis</strong>}{message.text}</p>)}</div>
      <form onSubmit={send} className="flex items-end gap-2">
        <textarea aria-label={t.input} placeholder={t.input} value={text} onChange={event=>setText(event.target.value)} maxLength={4000} rows={2} disabled={busy} className="min-w-0 flex-1 rounded-xl border border-slate-700 bg-slate-950 p-3 text-xs text-slate-100" />
        <button type="submit" disabled={busy||!text.trim()} className="rounded-xl bg-indigo-600 px-4 py-2 text-xs font-bold text-white disabled:opacity-50">{busy?t.waiting:t.send}</button>
      </form>
      {error&&<p role="alert" className="text-xs text-rose-300">{error}</p>}
      {open&&!businessOwner&&<ReferralAgentProposals lang={lang}/>}
    </div>
  </section>;
};
