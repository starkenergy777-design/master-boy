import { usePageRefresh } from '../pageRefresh.js';
import { usePhoneDismiss, usePhoneView } from '../mobileBack.js';
import React, { useEffect, useRef, useState } from 'react';
import { ChevronDown, MessageCircle, Send } from 'lucide-react';
import { api } from '../api.js';
import { Language } from '../types.js';
import { acceptStaffChatWindow, StaffChatDeadline, StaffChatWindow } from '../staffChatRetention.js';
import { clearStaffChatLink, currentStaffPush, disableStaffPush, enableStaffPush, readStaffPushThrough, reflectStaffBadge, staffChatOpenedFromPush, staffPushStatus, supportsStaffPush } from '../staffChatPush.js';
import { useStaffCabinetPresence } from '../staffCabinetPresence.js';
import {ReferralAgentProposals} from './ReferralAgentProposals.js';
import { StaffChatAdministrator, StaffChatAdministratorContact, StaffChatAdministrators } from './StaffChatAdministrators.js';

interface Message { id: string; senderName: string; body: string; createdAt: string }
interface Page extends StaffChatWindow { selfName: string; messages: Message[]; hasMore: boolean; administrators?: StaffChatAdministrator[] }
const superAdminPrivacy = {
  ka: 'ნომრები და კაბინეტში აქტიურობა მხოლოდ სუპერ ადმინისტრატორს უჩანს.',
  ru: 'Номера и активность в кабинете видны только суперадминистратору.',
  en: 'Phone numbers and cabinet activity are visible only to the superadministrator.',
} as const;
const jarvisCopy={
  ka:'ჯარვისის გამოძახება ორივე როლს შეუძლია: ჯარვის, jarvis, ჯარვი, ჯარ ან jar. ადმინისტრატორის მოთხოვნაზე იგზავნება მხოლოდ მისი კითხვა და დაშვებული მონაცემები; სუპერ ადმინისტრატორის მოთხოვნაზე შეიძლება გაიგზავნოს მიმდინარე მიმოწერაც. პასუხს მთელი ჯგუფი ხედავს.',
  ru:'Обе роли могут вызвать jarvis: ჯარვის, jarvis, ჯარვი, ჯარ или jar. Для администратора ИИ получает только его вопрос и разрешённые данные; при запросе суперадминистратора может передаваться и текущая переписка. Ответ видит вся группа.',
  en:'Either role can invoke jarvis: ჯარვის, jarvis, ჯარვი, ჯარ or jar. For administrators the AI provider gets only their question and allowed data; superadministrator requests may also include the current discussion. The whole group can see the reply.',
};
const copy = {
  ka: { title: 'ადმინისტრატორების საერთო ჩატი', identity: 'ჩატში შენი სახელი:', privacy: 'ადმინისტრატორები ჩანან მხოლოდ ციფრული კოდებით. პირადი მონაცემები მიმოწერაში არ გააზიაროთ.', empty: 'შეტყობინებები ჯერ არ არის.', placeholder: 'დაწერე შეტყობინება', send: 'გაგზავნა', older: 'წინა შეტყობინებები', error: 'ჩატი ვერ განახლდა. სცადე ხელახლა.', sendError: 'გაგზავნა ვერ დადასტურდა. სცადე ხელახლა.', retry: 'ხელახლა ცდა', loading: 'იტვირთება…', denied: 'ჩატზე წვდომა აღარ არის ხელმისაწვდომი.' },
  ru: { title: 'Общий чат администраторов', identity: 'Ваше имя в чате:', privacy: 'Администраторы видны только по цифровым кодам. Не публикуйте личные данные в переписке.', empty: 'Сообщений пока нет.', placeholder: 'Напишите сообщение', send: 'Отправить', older: 'Предыдущие сообщения', error: 'Не удалось обновить чат. Повторите попытку.', sendError: 'Отправка не подтверждена. Повторите попытку.', retry: 'Повторить', loading: 'Загрузка…', denied: 'Доступ к чату больше недоступен.' },
  en: { title: 'Administrator group chat', identity: 'Your chat name:', privacy: 'Administrators appear only by numeric codes. Do not share personal information in the conversation.', empty: 'No messages yet.', placeholder: 'Write a message', send: 'Send', older: 'Older messages', error: 'Could not refresh chat. Please retry.', sendError: 'Sending was not confirmed. Please retry.', retry: 'Retry', loading: 'Loading…', denied: 'Chat access is no longer available.' },
} as const;
const mergeMessages = (previous: Message[], incoming: Message[]) => {
  const byId = new Map(previous.map(item => [item.id, item]));
  incoming.forEach(item => byId.set(item.id, item));
  return [...byId.values()].sort((a, b) => BigInt(a.id) < BigInt(b.id) ? -1 : 1);
};

function StaffChatRoom({ lang, onRead }: { lang: Language; onRead: (id:string) => void }) {
  const t = copy[lang];
  const [messages, setMessages] = useState<Message[]>([]);
  const [selfName, setSelfName] = useState('');
  const [administrators, setAdministrators] = useState<StaffChatAdministrator[] | null>(null);
  const [body, setBody] = useState('');
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [olderLoading, setOlderLoading] = useState(false);
  const [hasOlder, setHasOlder] = useState(false);
  const [error, setError] = useState(false);
  const [sendError, setSendError] = useState(false);
  const [denied, setDenied] = useState(false);
  const [reload, setReload] = useState(0);
  const alive = useRef(true);
  const sendingRef = useRef(false);
  const refreshVersion = usePageRefresh();
  const cursor = useRef('');
  const scroll = useRef<HTMLDivElement>(null);
  const pending = useRef<{ body: string; requestId: string } | null>(null);
  const stickToBottom = useRef(true);
  const chatWindow = useRef<StaffChatDeadline | null>(null);
  const expiryTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const applyWindow = (incoming: StaffChatWindow) => {
    const next = acceptStaffChatWindow(chatWindow.current, incoming, performance.now());
    if (!next) return false;
    if (chatWindow.current?.cycle !== next.cycle) {
      setMessages([]); setHasOlder(false); cursor.current = '';
    }
    chatWindow.current = next;
    clearTimeout(expiryTimer.current);
    expiryTimer.current = setTimeout(() => {
      if (!alive.current) return;
      setMessages([]); setHasOlder(false); setBody(''); setSendError(false);
      cursor.current = ''; pending.current = null;
      setReload(value => value + 1);
    }, Math.max(0, next.deadline - performance.now()));
    return true;
  };
  useEffect(() => { alive.current = true; return () => { alive.current = false; clearTimeout(expiryTimer.current); }; }, []);
  useEffect(() => {
    let stopped = false;
    let timer: ReturnType<typeof setTimeout>;
    const controller = new AbortController();
    const refresh = async () => {
      if (stopped) return;
      if (document.visibilityState === 'hidden') { timer = setTimeout(refresh, 5000); return; }
      try {
        const after = cursor.current;
        const page = await api.request<Page>('/admin/staff-chat' + (after ? `?after=${after}` : ''), { signal: AbortSignal.any([controller.signal, AbortSignal.timeout(15000)]) });
        if (stopped) return;
        if (!applyWindow(page)) { timer = setTimeout(refresh, 1000); return; }
        setSelfName(page.selfName);
        setAdministrators(page.administrators || null);
        if (!after) setHasOlder(page.hasMore);
        if (page.messages.length) {
          cursor.current = page.messages[page.messages.length - 1].id;
          if(document.visibilityState==='visible')onRead(cursor.current);
          setMessages(previous => mergeMessages(previous, page.messages));
        }
        setError(false); setLoading(false);
        timer = setTimeout(refresh, after && page.hasMore ? 0 : 5000);
      } catch (err: any) {
        if (stopped) return;
        setLoading(false); setError(true);
        setAdministrators(previous => previous?.map(administrator => ({ ...administrator, online: false })) || null);
        if (err.status === 401 || err.status === 403) { setDenied(true); setMessages([]); setSelfName(''); setAdministrators(null); return; }
        timer = setTimeout(refresh, 15000);
      }
    };
    void refresh();
    return () => { stopped = true; clearTimeout(timer); controller.abort(); };
  }, [reload, refreshVersion]);
  useEffect(() => {
    if (stickToBottom.current && scroll.current) scroll.current.scrollTop = scroll.current.scrollHeight;
  }, [messages]);

  const loadOlder = async () => {
    if (olderLoading || !messages.length) return;
    setOlderLoading(true);
    const viewport = scroll.current;
    const oldHeight = viewport?.scrollHeight || 0;
    try {
      const page = await api.request<Page>(`/admin/staff-chat?before=${messages[0].id}`, { signal: AbortSignal.timeout(15000) });
      if (!alive.current) return;
      const changedCycle = chatWindow.current?.cycle !== page.cycle;
      if (!applyWindow(page)) return;
      if (changedCycle) { setReload(value => value + 1); return; }
      stickToBottom.current = false;
      setMessages(previous => mergeMessages(previous, page.messages));
      setHasOlder(page.hasMore); setError(false);
      requestAnimationFrame(() => { if (alive.current && viewport) viewport.scrollTop += viewport.scrollHeight - oldHeight; });
    } catch (err: any) {
      if (alive.current) {
        if (err.status === 401 || err.status === 403) { setDenied(true); setMessages([]); setSelfName(''); setAdministrators(null); }
        else setError(true);
      }
    } finally { if (alive.current) setOlderLoading(false); }
  };
  const send = async (event: React.FormEvent) => {
    event.preventDefault();
    const text = body.trim();
    if (!text || sendingRef.current || denied) return;
    sendingRef.current = true; setSending(true); setSendError(false);
    // A retry after a lost response reuses its key instead of posting twice.
    if (pending.current?.body !== text) pending.current = { body: text, requestId: crypto.randomUUID() };
    try {
      const saved = await api.request<Message & StaffChatWindow>('/admin/staff-chat', { method: 'POST', body: JSON.stringify(pending.current), signal: AbortSignal.timeout(15000) });
      if (!alive.current) return;
      if (!applyWindow(saved)) return;
      stickToBottom.current = true;
      setMessages(previous => mergeMessages(previous, [saved]));
      // Only GET advances the polling cursor, so concurrent messages cannot be skipped.
      setBody(''); pending.current = null;
    } catch (err: any) {
      if (alive.current) {
        if (err.status === 401 || err.status === 403) { setDenied(true); setMessages([]); setSelfName(''); setAdministrators(null); }
        else setSendError(true);
      }
    } finally { sendingRef.current = false; if (alive.current) setSending(false); }
  };
  const administratorsByCode = new Map((administrators || []).map(administrator => [administrator.code, administrator] as const));
  return <div className="min-w-0 space-y-3 border-t border-slate-700 p-4">
    <p className="text-xs text-slate-300">{administrators ? superAdminPrivacy[lang] : t.privacy}</p>
    <p className="text-xs text-slate-400">{jarvisCopy[lang]}</p>
    {selfName && <p className="text-sm text-emerald-200">{t.identity} <strong>{selfName}</strong></p>}
    {denied ? <p role="alert" className="text-sm text-rose-200">{t.denied}</p> : <>
      <ReferralAgentProposals lang={lang} shared/>
      {error && <p role="alert" className="text-sm text-rose-200">{t.error} <button type="button" onClick={() => setReload(value => value + 1)} className="underline">{t.retry}</button></p>}
      <div ref={scroll} onScroll={() => { const el = scroll.current; if (el) stickToBottom.current = el.scrollHeight - el.scrollTop - el.clientHeight < 60; }}
        className="h-72 min-w-0 space-y-3 overflow-y-auto rounded-xl bg-slate-950 p-3" aria-label={t.title}>
        {hasOlder && <button type="button" disabled={olderLoading} onClick={loadOlder} className="min-h-10 w-full rounded-lg border border-slate-600 px-3 py-2 text-xs text-slate-200 disabled:opacity-50">{olderLoading ? t.loading : t.older}</button>}
        {loading ? <p role="status" className="text-sm text-slate-400">{t.loading}</p> : messages.length === 0 && <p className="text-sm text-slate-400">{t.empty}</p>}
        {messages.map(item => {
          const administrator = administratorsByCode.get(item.senderName);
          return <article key={item.id} data-chat-author={item.senderName==='jarvis'?'jarvis':undefined} className={`min-w-0 rounded-xl border p-3 ${item.senderName === 'Master boy' ? 'border-amber-400/40 bg-amber-400/10' : item.senderName==='jarvis'?'border-cyan-400/40 bg-cyan-950/30':'border-slate-700 bg-slate-900'}`}>
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="inline-flex items-center gap-2">
              {item.senderName==='jarvis'&&<img src="/images/jarvis-avatar.png" alt="" width={28} height={28} className="h-7 w-7 shrink-0 rounded-full" loading="lazy" />}
              <strong className={item.senderName === 'Master boy' ? 'text-amber-200' : item.senderName==='jarvis'?'text-cyan-200':'text-emerald-200'}>{item.senderName}</strong>
            </span>
            <time dateTime={item.createdAt} className="text-slate-400">{new Date(item.createdAt).toLocaleString(lang === 'ka' ? 'ka-GE' : lang === 'ru' ? 'ru-RU' : 'en-GB')}</time>
          </div>
          {administrator && <StaffChatAdministratorContact administrator={administrator} lang={lang} />}
          <p className="mt-2 whitespace-pre-wrap break-words text-sm text-slate-100 [overflow-wrap:anywhere]">{item.body}</p>
        </article>;
        })}
      </div>
      <form onSubmit={send} className="space-y-2">
        <textarea aria-label={t.placeholder} placeholder={t.placeholder} value={body} onChange={event => setBody(event.target.value)} maxLength={2000} rows={3} disabled={sending || !selfName}
          className="block w-full min-w-0 resize-y rounded-xl border border-slate-600 bg-slate-950 p-3 text-sm text-slate-100 focus:border-emerald-400 disabled:opacity-50" />
        <div className="flex items-center justify-between gap-2"><span className="text-xs text-slate-400">{body.length}/2000</span>
          <button type="submit" disabled={sending || !selfName || !body.trim()} className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-emerald-300 px-4 py-2 text-sm font-bold text-slate-950 disabled:opacity-50"><Send aria-hidden="true" className="h-4 w-4" />{sending ? t.loading : t.send}</button>
        </div>
        {sendError && <p role="alert" className="text-sm text-rose-200">{t.sendError}</p>}
      </form>
      {administrators && <StaffChatAdministrators administrators={administrators} lang={lang} />}
    </>}
  </div>;
}

const pushText = {
  ka:{enable:'პუშ შეტყობინებების ჩართვა',disable:'პუშ შეტყობინებების გამორთვა',unread:'ახალი შეტყობინება',denied:'შეტყობინებები ბრაუზერის ან ტელეფონის პარამეტრებში დაუშვით.',error:'შეტყობინებების პარამეტრი ვერ შეიცვალა. სცადეთ ხელახლა.'},
  ru:{enable:'Включить пуш-уведомления',disable:'Выключить пуш-уведомления',unread:'Новое сообщение',denied:'Разрешите уведомления в настройках браузера или телефона.',error:'Не удалось изменить настройки уведомлений. Повторите попытку.'},
  en:{enable:'Enable push notifications',disable:'Disable push notifications',unread:'New message',denied:'Allow notifications in your browser or phone settings.',error:'Could not change notification settings. Try again.'},
};
export function StaffGroupChat({ lang, onOpen, cabinetView, backgroundOnly = false }: { lang: Language; onOpen?: () => void; backgroundOnly?: boolean; cabinetView?: {open:boolean; setOpen:React.Dispatch<React.SetStateAction<boolean>>} }) {
  useStaffCabinetPresence();
  const [openedFromPush] = useState(()=>!backgroundOnly && staffChatOpenedFromPush());
  const [localOpen, setLocalOpen, , tracked] = usePhoneView('staff-shared-chat',openedFromPush,{dismissValue:false});
  const open=!backgroundOnly && (cabinetView?.open ?? localOpen);
  const setOpen=cabinetView?.setOpen ?? setLocalOpen;
  // The controlled superadmin view already records its own native Back step.
  usePhoneDismiss(!cabinetView && openedFromPush && open && !tracked, () => setOpen(false));
  const latestSetOpen=useRef(setOpen);
  latestSetOpen.current=setOpen;
  const latestOnOpen=useRef(onOpen);
  latestOnOpen.current=onOpen;
  const [unread,setUnread]=useState(false);
  const [enabled,setEnabled]=useState(false);
  const [busy,setBusy]=useState(false);
  const [pushError,setPushError]=useState('');
  const supported=supportsStaffPush(),t=pushText[lang];
  const seenRequest=useRef(0);
  const updateUnread=(value:boolean)=>{setUnread(value);void reflectStaffBadge(value);};
  const markSeen=(id:string)=>{
    const request=++seenRequest.current;
    void readStaffPushThrough(id).then(result=>{if(request===seenRequest.current)updateUnread(result.unread===true);}).catch(()=>{});
  };
  useEffect(()=>{
    if(openedFromPush && cabinetView)latestSetOpen.current(true);
    if(open)latestOnOpen.current?.();
    if(!backgroundOnly && staffChatOpenedFromPush())clearStaffChatLink();
    if(!backgroundOnly && supported)void currentStaffPush().then(setEnabled).catch(()=>{});
    let live=true,inFlight=false;
    const refresh=async()=>{
      if(!live||inFlight||document.visibilityState==='hidden')return;
      inFlight=true;
      const request=seenRequest.current;
      try{
        const result=await staffPushStatus();
        if(live&&request===seenRequest.current)updateUnread(result.unread===true);
      }catch{/* a transient push error does not interrupt chat */}
      finally{inFlight=false;}
    };
    const openChat=()=>{if(backgroundOnly)return;latestOnOpen.current?.();latestSetOpen.current(true);clearStaffChatLink();};
    const signal=(event:MessageEvent)=>{
      if(event.data?.type==='masterboy-open-staff-chat')openChat();
      if(event.data?.type==='masterboy-staff-chat-unread')void refresh();
    };
    void refresh();
    const timer=setInterval(refresh,15000);
    document.addEventListener('visibilitychange',refresh);
    window.addEventListener('masterboy-open-staff-chat',openChat);
    navigator.serviceWorker?.addEventListener('message',signal);
    return ()=>{live=false;clearInterval(timer);document.removeEventListener('visibilitychange',refresh);window.removeEventListener('masterboy-open-staff-chat',openChat);navigator.serviceWorker?.removeEventListener('message',signal);};
  }, []);
  const togglePush=async()=>{
    setBusy(true);setPushError('');
    try{if(enabled)await disableStaffPush();else await enableStaffPush();setEnabled(!enabled);}
    catch(err){setPushError(err instanceof Error&&err.message==='DENIED'?t.denied:t.error);}
    finally{setBusy(false);}
  };
  // Keep presence and unread badge updates without exposing chat controls in Craftsmen.
  if(backgroundOnly)return null;
  return <section className="min-w-0 rounded-2xl border border-emerald-400/30 bg-slate-900 text-slate-100">
    <button type="button" onClick={() => setOpen(value => !value)} aria-expanded={open} aria-controls="staff-group-chat-panel" data-cabinet-tab="true" aria-pressed={open} data-cabinet-section={open ? 'open' : undefined}
      className="flex min-h-16 w-full items-center gap-3 rounded-2xl px-5 py-4 text-left text-base font-bold focus-visible:outline-2 focus-visible:outline-emerald-300">
      <MessageCircle aria-hidden="true" className="h-5 w-5 shrink-0" /><span className="min-w-0 flex-1 break-words">{copy[lang].title}</span>
      {unread&&<span role="img" aria-label={t.unread} className="h-2.5 w-2.5 shrink-0 rounded-full bg-red-600" />}
      <ChevronDown aria-hidden="true" className={`h-5 w-5 shrink-0 ${open ? 'rotate-180' : ''}`} />
    </button>
    <div id="staff-group-chat-panel" hidden={!open}>{open && <>
      {supported&&<div className="px-4 pt-3"><button type="button" className="px-3 py-2 text-xs" disabled={busy} aria-pressed={enabled} onClick={()=>void togglePush()}>{enabled?t.disable:t.enable}</button>
      {pushError&&<p role="alert" className="mt-2 text-xs text-rose-200">{pushError}</p>}</div>}
      <StaffChatRoom lang={lang} onRead={markSeen} />
    </>}</div>
  </section>;
}
