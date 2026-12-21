import { ServicePolicyLinks } from '../components/ServicePolicyLinks.js';
import {normalizedRestaurantIban} from '../../server/restaurants/iban.js';
import {CardColorOwner} from '../components/CardColor.js';
import { usePageRefresh } from '../pageRefresh.js';
import React,{useEffect,useRef,useState} from 'react';
import {api} from '../api.js';
import type {Language} from '../types.js';
import {portalCopy} from './portalCopy.js';
import {gelAmount} from './portalMoney.js';
import {apiError,buttonClass,panelClass,primaryClass} from './portalUtils.js';
import {clearRestaurantOrder,redirectRestaurantCheckout,savedRestaurantOrder} from './top15Checkout.js';
import {RESTAURANT_TOP15_TERMS_VERSION,restaurantTop15Terms} from '../../server/restaurants/terms.js';

type Order={id:string;requestKey:string;state:string;endsAt:string|null;amountMinor:number;redirectUrl:string|null;campaignId?:string|null};
type Quote={bankAccount?:string|null;registrationGraceEndsAt?:string|null;amountMinor:number;cityId:string;campaignId:string|null;freeSlots:number;currentOrder?:Order;paidCheckoutAvailable:boolean;termsVersion?:string};
const copy={
  ka:{pending:'გადახდის დადასტურების მოლოდინშია. ბანკის პასუხამდე ადგილი შენარჩუნებულია.',check:'გადახდის შემოწმება',continue:'გადახდის გაგრძელება',review:'გადახდას გადამოწმება სჭირდება. დაგვიკავშირდით მთავარ გვერდზე მითითებული საკონტაქტო მონაცემებით.',failed:'შეძენა არ გააქტიურდა. განაახლეთ ინფორმაცია და სცადეთ ხელახლა.',accept:'გავეცანი და ვეთანხმები პირობებს',days:'30 დღე',grace:'უფასო რეგისტრაციის ვადა',graceNotice:'ვადის გასვლის შემდეგ TOP 15-ის გარეშე ანგარიში, კერძები და ფოტოები წაიშლება.'},
  ru:{pending:'Ожидается подтверждение оплаты. Место сохранено до ответа банка.',check:'Проверить оплату',continue:'Продолжить оплату',review:'Платёж требует проверки. Свяжитесь с нами по контактам на главной странице.',failed:'Размещение не активировано. Обновите информацию и повторите попытку.',accept:'Прочитал и принимаю условия',days:'30 дней',grace:'Срок бесплатной регистрации',graceNotice:'После истечения срока без TOP 15 аккаунт, блюда и фотографии будут удалены.'},
  en:{pending:'Awaiting payment confirmation. Your place is held until the bank responds.',check:'Check payment',continue:'Continue payment',review:'Payment needs review. Contact us using the homepage contact details.',failed:'Placement was not activated. Refresh the information and try again.',accept:'I have read and accept the terms',days:'30 days',grace:'Free registration deadline',graceNotice:'Without TOP 15, the account, dishes and photos will be deleted after the deadline.'},
} as const;

const bankCopy={
 ka:{title:'საბანკო ანგარიშის ნომერი (IBAN)',hint:'ფასიანი TOP 15-ისთვის მიუთითეთ საქართველოში მოქმედი ბანკის ანგარიში. ნომერი საჯაროდ არ ჩანს. გადახდის ბარათის მონაცემები შეიყვანეთ მხოლოდ ბანკის გვერდზე.',invalid:'მიუთითეთ სწორი ქართული IBAN (22 სიმბოლო).',change:'ანგარიშის ნომრის შეცვლა',save:'ანგარიშის ნომრის შენახვა',cancel:'გაუქმება',saved:'საბანკო ანგარიშის ნომერი შენახულია.'},
 ru:{title:'Номер банковского счёта (IBAN)',hint:'Для платного TOP 15 укажите счёт в банке Грузии. Номер не публикуется. Реквизиты карты вводятся только на странице банка.',invalid:'Введите корректный грузинский IBAN (22 символа).',change:'Изменить номер счёта',save:'Сохранить номер счёта',cancel:'Отмена',saved:'Номер банковского счёта сохранён.'},
 en:{title:'Bank account number (IBAN)',hint:'For paid TOP 15, enter an account at a Georgian bank. The number is not public. Enter card details only on the bank page.',invalid:'Enter a valid Georgian IBAN (22 characters).',change:'Change bank account',save:'Save bank account',cancel:'Cancel',saved:'Bank account saved.'},
} as const;

export function RestaurantOwnerTop15({lang,cityId,active}:{lang:Language;cityId:string;active:boolean}){
  const t=portalCopy[lang],c=copy[lang],b=bankCopy[lang];
  const refreshVersion = usePageRefresh();
  const [now,setNow]=useState(Date.now);
  useEffect(()=>{const timer=setInterval(()=>setNow(Date.now()),1000);return()=>clearInterval(timer);},[]);
  const [quote,setQuote]=useState<Quote|null>(null),[order,setOrder]=useState<Order|null>(null);
  const [error,setError]=useState(''),[sending,setSending]=useState(false),[accepted,setAccepted]=useState(false),[reload,setReload]=useState(0);
  const [bankInput,setBankInput]=useState(''),[editingBank,setEditingBank]=useState(false),[bankBusy,setBankBusy]=useState(false),[bankNotice,setBankNotice]=useState('');
  const pending=useRef(false),draft=useRef<{signature:string;requestKey:string}|null>(null);
  useEffect(()=>{
    const controller=new AbortController();
    setQuote(null);setOrder(null);setAccepted(false);setError('');setBankInput('');setEditingBank(false);setBankNotice('');
    if(active)void api.request<Quote>('/restaurants/me/top15',{signal:controller.signal}).then(value=>{
      if(controller.signal.aborted||value.cityId!==cityId)return;
      setQuote(value);setOrder(value.currentOrder??null);setBankInput(value.bankAccount??'');
      const id=savedRestaurantOrder()??value.currentOrder?.id;
      if(id)return api.request<Order>('/restaurants/me/top15/'+id+'/reconcile',{method:'POST',body:'{}',signal:controller.signal}).then(result=>{
        if(!controller.signal.aborted){setOrder(result);if(result.state!=='PENDING')clearRestaurantOrder(id);}
      });
    }).catch(error=>{if(!controller.signal.aborted){if(error?.status===404){const id=savedRestaurantOrder();if(id)clearRestaurantOrder(id);}setError(apiError(error,t));}});
    return ()=>controller.abort();
  },[cityId,active,reload,t,refreshVersion]);
  useEffect(()=>{
    if(order?.state!=='PENDING')return;
    const controller=new AbortController();
    let attempts=0,timer:ReturnType<typeof setTimeout>;
    const poll=()=>{
      if(controller.signal.aborted||++attempts>12)return;
      void api.request<Order>('/restaurants/me/top15/'+order.id+'/reconcile',{method:'POST',body:'{}',signal:controller.signal}).then(result=>{
        if(!controller.signal.aborted){setOrder(result);if(result.state!=='PENDING')clearRestaurantOrder(order.id);}
      }).catch(()=>{}).finally(()=>{if(!controller.signal.aborted)timer=setTimeout(poll,5000);});
    };
    timer=setTimeout(poll,5000);
    return ()=>{controller.abort();clearTimeout(timer);};
  },[order?.id,order?.state]);
  // A new campaign/price must not change the immutable amount of a pending order.
  const free=order?.state==='PENDING'?order.amountMinor===0:quote?.amountMinor===0&&Boolean(quote.campaignId);
  const resuming=order?.state==='PENDING'&&!order.redirectUrl;
  const newPaid=!!quote&&!free&&!resuming&&order?.state!=='PENDING';
  const needsAccount=newPaid&&!quote?.bankAccount;
  const validAccount=normalizedRestaurantIban(bankInput);
  const accountReady=!needsAccount||!!validAccount;
  const graceExpired=Boolean(quote?.registrationGraceEndsAt&&Date.parse(quote.registrationGraceEndsAt)<=now&&!resuming);
  const purchasable=active&&quote&&!graceExpired&&(quote.freeSlots>0||resuming)&&(free||quote.paidCheckoutAvailable&&quote.termsVersion===RESTAURANT_TOP15_TERMS_VERSION);
  async function activate(){
    if(!purchasable||!quote||pending.current||!free&&!accepted||!accountReady||editingBank||bankBusy)return;
    const amount=resuming?order.amountMinor:quote.amountMinor;
    const signature=quote.cityId+':'+quote.campaignId+':'+quote.amountMinor+':'+quote.termsVersion;
    if(draft.current?.signature!==signature)draft.current={signature,requestKey:resuming?order.requestKey:crypto.randomUUID()};
    pending.current=true;setSending(true);setError('');
    try{
      const confirmed=await api.request<Order>('/restaurants/me/top15',{method:'POST',body:JSON.stringify({requestKey:draft.current.requestKey,
        expectedAmountMinor:amount,expectedCampaignId:resuming?(order.campaignId??null):quote.campaignId,...(!free?{acceptedTermsVersion:RESTAURANT_TOP15_TERMS_VERSION,...(needsAccount?{bankAccount:validAccount}:{})}:{})})});
      if(confirmed.amountMinor!==amount)throw new Error('RESTAURANT_PRICE_CHANGED');
      setOrder(confirmed);
      if(needsAccount&&validAccount)setQuote(current=>current?{...current,bankAccount:validAccount}:current);
      if(confirmed.state==='ACTIVE')draft.current=null;
      if(confirmed.state==='PENDING'&&confirmed.redirectUrl)redirectRestaurantCheckout(confirmed);
      else if(confirmed.state!=='ACTIVE')setError(c.pending);
    }catch(error){setError((error as {code?:string})?.code?.includes('BANK_ACCOUNT')?b.invalid:apiError(error,t));}
    finally{pending.current=false;setSending(false);}
  }
  async function updateBank(){
    if(!validAccount||bankBusy||sending||!editingBank)return;
    setBankBusy(true);setBankNotice('');setError('');
    try{
      const result=await api.request<{bankAccount:string}>('/restaurants/me/top15/bank-account',{method:'PUT',body:JSON.stringify({bankAccount:validAccount})});
      setQuote(current=>current?{...current,bankAccount:result.bankAccount}:current);
      setBankInput(result.bankAccount);setEditingBank(false);setBankNotice(b.saved);
    }catch(error){setError((error as {code?:string})?.code?.includes('BANK_ACCOUNT')?b.invalid:apiError(error,t));}
    finally{setBankBusy(false);}
  }
  useEffect(()=>{if(order?.state==='ACTIVE'&&order.endsAt&&Date.parse(order.endsAt)<=now&&Number.isFinite(Date.parse(order.endsAt))){draft.current=null;setReload(n=>n+1);}},[order?.state,order?.endsAt,now]);
  const activeOrder=order?.state==='ACTIVE'&&order.endsAt&&Number.isFinite(Date.parse(order.endsAt))&&Date.parse(order.endsAt)>now;
  const endsAt=activeOrder?new Intl.DateTimeFormat(lang==='ka'?'ka-GE':lang==='ru'?'ru-RU':'en-GB',{
    dateStyle:'medium',timeStyle:'short',timeZone:'Asia/Tbilisi'}).format(new Date(order!.endsAt!)):null;
  const remaining=endsAt?Math.max(0,Math.ceil((Date.parse(order!.endsAt!)-now)/1000)):0;
  const timer=[Math.floor(remaining/3600)%24,Math.floor(remaining/60)%60,remaining%60].map(n=>String(n).padStart(2,'0')).join(':');
  const graceEnd=activeOrder&&order?.endsAt?new Date(Date.parse(order.endsAt)+7*86400000).toISOString():quote?.registrationGraceEndsAt;
  return <section className={panelClass}><h2 className="text-xl font-bold">{t.top15}</h2>
    {!active&&<p className="text-slate-300">{t.top15Notice}</p>}
    {graceEnd&&<div className="text-amber-300"><p>{c.grace}: {new Intl.DateTimeFormat(lang==='ka'?'ka-GE':lang==='ru'?'ru-RU':'en-GB',{dateStyle:'medium',timeStyle:'short',timeZone:'Asia/Tbilisi'}).format(new Date(graceEnd))} (UTC+4)</p><p>{c.graceNotice}</p></div>}
    {quote&&<p>{t.price}: {gelAmount(order?.state==='PENDING'||activeOrder?order!.amountMinor:quote.amountMinor)} GEL · {c.days} · {t.vacant}: {quote.freeSlots}</p>}
    {quote&&(quote.bankAccount||needsAccount&&!activeOrder&&quote.paidCheckoutAvailable)&&<section className="space-y-2 rounded-xl border border-slate-600 p-3" aria-label={b.title}>
      <h3 className="font-bold">{b.title}</h3><p className="text-sm break-words">{b.hint}</p>
      {quote.bankAccount&&!editingBank?<><p className="break-all font-mono" dir="ltr">{quote.bankAccount}</p>
        <button type="button" className={buttonClass} disabled={sending||bankBusy} onClick={()=>{setBankInput(quote.bankAccount!);setEditingBank(true);setBankNotice('');}}>{b.change}</button></>:
        <><label className="block">{b.title}<input name="restaurantBankAccount" aria-label={b.title} dir="ltr" type="text" autoComplete="off" maxLength={64} value={bankInput} onChange={e=>setBankInput(e.target.value)} className="block min-w-0 w-full rounded-lg border border-slate-600 bg-slate-950 p-3 text-base" disabled={sending||bankBusy} required /></label>
        {bankInput.trim()&&!validAccount&&<p className="text-rose-300 text-sm">{b.invalid}</p>}
        {editingBank&&<div className="flex flex-wrap gap-2"><button type="button" className={primaryClass} disabled={!validAccount||bankBusy||sending} onClick={()=>void updateBank()}>{b.save}</button>
        <button type="button" disabled={bankBusy} className={buttonClass} onClick={()=>{setBankInput(quote.bankAccount??'');setEditingBank(false);}}>{b.cancel}</button></div>}</>}
      {bankNotice&&<p role="status" className="text-emerald-300">{bankNotice}</p>}
    </section>}
    {!free&&quote?.paidCheckoutAvailable&&(!order||resuming||order.state==='EXPIRED'||order.state==='ACTIVE'&&!activeOrder)&&<label className="flex items-start gap-3"><input type="checkbox" className="mt-1 size-5 shrink-0" checked={accepted} onChange={event=>setAccepted(event.target.checked)}/><span><strong>{c.accept}</strong><br/>{restaurantTop15Terms[lang]}</span></label>}
    <ServicePolicyLinks lang={lang} topics={['restaurants']} />
    {endsAt?<div className="font-semibold text-emerald-300"><p role="status">{t.enabledUntil}: {endsAt} (UTC+4)</p><p>{t.timeLeft}: {Math.floor(remaining/86400)} · {timer}</p></div>:order?.state==='PENDING'?<>
      <p role="status">{c.pending}</p>
      {resuming&&<button type="button" className={primaryClass} disabled={!purchasable||!free&&!accepted||sending||editingBank||bankBusy} onClick={activate}>{sending?t.loading:c.continue}</button>}
      {order.redirectUrl&&<button type="button" className={primaryClass} onClick={()=>redirectRestaurantCheckout(order)}>{c.continue}</button>}
      <button type="button" className={buttonClass} disabled={sending} onClick={()=>setReload(n=>n+1)}>{c.check}</button>
    </>:order&&['REVIEW','REFUNDED','FAILED','STALE'].includes(order.state)?<>
      <p role="status">{order.state==='REVIEW'?c.review:c.failed}</p>
      <button type="button" className={buttonClass} onClick={()=>{draft.current=null;setReload(n=>n+1);}}>{t.reload}</button>
    </>:<>
      {!purchasable&&<p>{graceExpired?t.registrationExpired:quote?.freeSlots===0?t.soldOut:t.top15Notice}</p>}
      <button type="button" className={primaryClass} disabled={!purchasable||sending||!free&&!accepted||!accountReady||editingBank||bankBusy} onClick={activate}>{sending?t.loading:free?t.activateFree:t.purchase}</button>
    </>}
    {activeOrder&&order&&<CardColorOwner lang={lang} kind="restaurant" id={order.id}/>}
    {error&&<div role="alert"><p className="text-rose-300">{error}</p><button type="button" className={buttonClass} disabled={sending} onClick={()=>setReload(n=>n+1)}>{t.reload}</button></div>}
  </section>;
}
