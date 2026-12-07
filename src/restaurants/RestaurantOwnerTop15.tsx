import React,{useEffect,useRef,useState} from 'react';
import {api} from '../api.js';
import type {Language} from '../types.js';
import {portalCopy} from './portalCopy.js';
import {gelAmount} from './portalMoney.js';
import {apiError,panelClass,primaryClass} from './portalUtils.js';

type Top15Quote={amountMinor:number;cityId:string;campaignId:string|null;freeSlots:number;durationDays:30;currentOrder?:Top15Order};
type Top15Order={id:string;state:string;endsAt:string|null;amountMinor:number};

export function RestaurantOwnerTop15({lang,cityId,active}:{lang:Language;cityId:string;active:boolean}){
  const t=portalCopy[lang];
  const [quote,setQuote]=useState<Top15Quote|null>(null),[order,setOrder]=useState<Top15Order|null>(null);
  const [error,setError]=useState(''),[sending,setSending]=useState(false);
  const pending=useRef(false),draft=useRef<{signature:string;requestKey:string}|null>(null);
  useEffect(()=>{
    const controller=new AbortController();
    setQuote(null);setOrder(null);
    if(active)void api.request<Top15Quote>('/restaurants/me/top15',{signal:controller.signal}).then(value=>{
      if(!controller.signal.aborted&&value.cityId===cityId){setQuote(value);setOrder(value.currentOrder??null);}
    }).catch(()=>{});
    return ()=>controller.abort();
  },[cityId,active]);
  const mayActivate=active&&quote?.amountMinor===0&&Boolean(quote.campaignId)&&(quote.freeSlots??0)>0;
  async function activate(){
    if(!mayActivate||!quote||pending.current)return;
    const signature=quote.cityId+':'+quote.campaignId;
    if(draft.current?.signature!==signature)draft.current={signature,requestKey:crypto.randomUUID()};
    pending.current=true;setSending(true);setError('');
    try{
      const confirmed=await api.request<Top15Order>('/restaurants/me/top15',{method:'POST',body:JSON.stringify({requestKey:draft.current.requestKey,expectedAmountMinor:0})});
      if(confirmed.state!=='ACTIVE'||confirmed.amountMinor!==0||!confirmed.endsAt||!Number.isFinite(Date.parse(confirmed.endsAt)))throw new Error('RESTAURANT_TOP15_NOT_ACTIVE');
      setOrder(confirmed);
    }catch(error){setError(apiError(error,t));}
    finally{pending.current=false;setSending(false);}
  }
  const endsAt=order?.endsAt?new Intl.DateTimeFormat(lang==='ka'?'ka-GE':lang==='ru'?'ru-RU':'en-GB',{dateStyle:'medium',timeStyle:'short',timeZone:'Asia/Tbilisi'}).format(new Date(order.endsAt)):null;
  return <section className={panelClass}><h2 className="text-xl font-bold">{t.top15}</h2>
    {quote&&<p>{t.price}: {gelAmount(quote.amountMinor)} GEL · {t.vacant}: {quote.freeSlots}</p>}
    {endsAt?<p role="status">{t.enabledUntil}: {endsAt} (UTC+4)</p>:mayActivate
      ?<button type="button" className={primaryClass} disabled={sending} onClick={activate}>{sending?t.loading:t.activateFree}</button>
      :<><p>{quote?.freeSlots===0?t.soldOut:t.top15Notice}</p><button type="button" className={primaryClass} disabled>{t.purchase}</button></>}
    {error&&<p role="alert" className="text-rose-300">{error}</p>}
  </section>;
}
