import {measure} from '../growthAnalytics.js';
import { ServicePolicyLinks } from '../components/ServicePolicyLinks.js';
import {useEffect,useLayoutEffect,useRef,useState,type FormEvent} from 'react';
import {api} from '../api.js';
import type {City,Language} from '../types.js';
import type {EventListingKind} from './EventDirectory.js';
import {button,input,ownerCopy,primary,surface} from './EventOwnerFields.js';

export type EventCommerceProduct = 'registration'|'top15'|'color';
type EventOrderState = 'PENDING'|'ACTIVE'|'FAILED'|'REVIEW'|'REFUNDED';
export type EventCommerceOrder = {
  id:string; listingId:string; kind:EventListingKind; cityId:string|null; product:EventCommerceProduct; amountMinor:number;
  currency:'GEL'; state:EventOrderState;redirectUrl?:string;
};
export type EventCommerceQuote = {
  listingId:string;kind:EventListingKind;registrationFeeTetri:number;registrationCityId?:string;registrationCityAvailable?:boolean;registered:boolean;placementAvailable:boolean;ownerHidden?:boolean;registrationExpiresAt:string|null;
  cities:Array<{cityId:string;kind:EventListingKind;registrationFeeTetri:number;top15FeeTetri:number;colorFeeTetri:number;
    smsEnabled:boolean;occupied:number;top15ExpiresAt:string|null;colorExpiresAt:string|null;
    top15RegularFeeTetri?:number;top15Campaign?:{id:string;endsAt:string;remaining:number}|null}>;
  orders?:EventCommerceOrder[];termsVersion:string;paidCheckoutAvailable:boolean;
};
const orderKey='mb_event_order';
const uuid=/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i;
export type EventOrderReturn={orderId:string;listingId:string};
export function savedEventOrder():EventOrderReturn|null {
  try {
    const saved=JSON.parse(sessionStorage.getItem(orderKey)??'null');
    return saved&&uuid.test(saved.orderId)&&uuid.test(saved.listingId)?{orderId:saved.orderId,listingId:saved.listingId}:null;
  } catch { return null; }
}
export function clearSavedEventOrder(){
  try { sessionStorage.removeItem(orderKey); } catch {}
}
function orderReturn(){
  const saved=savedEventOrder();
  const fromUrl=new URLSearchParams(window.location.search).get('event_order');
  return saved&&(!fromUrl||saved.orderId===fromUrl)?saved:null;
}
function bankRedirect(order:EventCommerceOrder) {
  if(!order.redirectUrl||!uuid.test(order.id)||!uuid.test(order.listingId))return;
  const url=new URL(order.redirectUrl);
  if(url.protocol!=='https:'||url.username||url.password||url.port||
    !['payment.bog.ge','payment-sandbox.bog.ge'].includes(url.hostname))throw new Error('Invalid bank checkout');
  // Only opaque IDs needed to reopen the receipt; never persist quotes,
  // financial data, business details, SMS proof, or credentials.
  try { sessionStorage.setItem(orderKey,JSON.stringify({orderId:order.id,listingId:order.listingId})); } catch {}
  window.location.assign(url.href);
}
const copy={
  ka:{ heading:'რეგისტრაცია და განთავსება', registration:'რეგისტრაციის აქტივაცია', registrationActive:'რეგისტრაცია აქტიურია',
    top15:'TOP 15', color:'ბარათის გამორჩევა', ends:'მოქმედებს', full:'რჩეული ადგილები შევსებულია.', approval:'TOP 15-ისთვის საჭიროა გამოქვეყნებული ბარათი და აქტიური რეგისტრაცია.',
    colorNeedsTop:'ბარათის გამორჩევისთვის ჯერ გაააქტიურე TOP 15 ამ ქალაქში.', unavailable:'ბანკის გვერდი ახლა მიუწვდომელია.', confirm:'დაადასტურე', resume:'ბანკის გვერდის გახსნა',
    promotion:'უფასო TOP 15 აქცია', remaining:'დარჩენილია', active:'დადასტურებულია', failed:'ვერ დასრულდა', review:'გადახდა მოწმდება', refunded:'თანხა დაბრუნებულია', free:'0 ლარი', expires:'ვადის გასვლის თარიღი'},
  ru:{ heading:'Регистрация и размещение', registration:'Активировать регистрацию', registrationActive:'Регистрация активна',
    top15:'TOP 15', color:'Выделить карточку', ends:'Действует до', full:'Все места уже заняты.', approval:'Для TOP 15 нужны опубликованная карточка и активная регистрация.',
    colorNeedsTop:'Сначала активируйте TOP 15 в этом городе.', unavailable:'Страница банка сейчас недоступна.', confirm:'Подтвердить', resume:'Открыть страницу банка',
    promotion:'Бесплатная акция TOP 15', remaining:'Осталось', active:'Подтверждено', failed:'Не завершено', review:'Платёж проверяется', refunded:'Возвращён', free:'0 лари', expires:'Срок действия'},
  en:{ heading:'Registration and placement', registration:'Activate registration', registrationActive:'Registration active',
    top15:'TOP 15', color:'Highlight listing', ends:'Active until', full:'All featured places are taken.', approval:'TOP 15 requires a published listing and an active registration.',
    colorNeedsTop:'Activate TOP 15 in this city first.', unavailable:'Bank checkout is not available right now.', confirm:'Confirm', resume:'Open the bank page',
    promotion:'Free TOP 15 promotion', remaining:'Remaining', active:'Confirmed', failed:'Not completed', review:'Payment under review', refunded:'Refunded', free:'GEL 0', expires:'Expiration date'},
} as const;
const locale={ka:'ka-GE',ru:'ru-RU',en:'en-GE'} as const;
const validAmount=(value:unknown):value is number=>typeof value==='number'&&Number.isSafeInteger(value)&&value>=0;
const dateString=(value:string|null|undefined,lang:Language)=>{
  const date=value?new Date(value):null;
  return date&&Number.isFinite(date.valueOf())?new Intl.DateTimeFormat(locale[lang],{dateStyle:'medium',timeStyle:'short',timeZone:'Asia/Tbilisi'}).format(date):null;
};

export function EventOwnerCommerce({lang,listingId,status,cities}:{
  lang:Language;listingId:string;status:string;cities:ReadonlyArray<City>;
}) {
  const t=ownerCopy[lang],c=copy[lang],endpoint='/events/owner/commerce/'+encodeURIComponent(listingId);
  const [gateNotice,setGateNotice]=useState('');
  const [quote,setQuote]=useState<EventCommerceQuote|null>(null);
  const [cityId,setCityId]=useState('');
  const [error,setError]=useState<'quoteFailed'|'quoteChanged'|'failed'|'paymentUnknown'|null>(null);
  const [loading,setLoading]=useState(true),[recheck,setRecheck]=useState(0);
  const [pending,setPending]=useState(false);
  const [confirm,setConfirm]=useState<{product:EventCommerceProduct;amount:number;cityId?:string;requestKey:string;version:string;campaignId?:string;registrationCityId?:string}|null>(null);
  const [accepted,setAccepted]=useState(false);
  const [order,setOrder]=useState<EventCommerceOrder|null>(null);
  const activeRequest=useRef(false),mounted=useRef(false);
  useLayoutEffect(()=>{mounted.current=true;return()=>{mounted.current=false;};},[]);
  const intent=useRef(new Map<string,string>());
  const selected=quote?.cities.find(city=>city.cityId===cityId);
  const campaign=selected?.top15FeeTetri===0&&selected.top15Campaign&&uuid.test(selected.top15Campaign.id)&&
    Number.isSafeInteger(selected.top15Campaign.remaining)&&selected.top15Campaign.remaining>0?selected.top15Campaign:null;
  const money=(amount:number)=>amount===0?c.free:new Intl.NumberFormat(locale[lang],{style:'currency',currency:'GEL'}).format(amount/100);
  useEffect(()=>{
    const request=new AbortController();
    setQuote(null);setLoading(true);
    void api.request<EventCommerceQuote>(endpoint,{signal:request.signal,cache:'no-store'}).then(data=>{
      if(request.signal.aborted)return;
      if(data?.listingId!==listingId||!validAmount(data.registrationFeeTetri)||typeof data.registered!=='boolean'||
        typeof data.placementAvailable!=='boolean'||typeof data.paidCheckoutAvailable!=='boolean'||typeof data.termsVersion!=='string'||!Array.isArray(data.cities)||
        data.cities.some(city=>!validAmount(city.top15FeeTetri)||!validAmount(city.colorFeeTetri)||typeof city.cityId!=='string'))
        throw new Error('Invalid commerce quote');
      const pendingOrders=Array.isArray(data.orders)?data.orders.filter(order=>uuid.test(order?.id)&&
        order.listingId===listingId&&(order.state==='PENDING'||order.state==='REVIEW')):[];
      if(pendingOrders.length)setOrder(previous=>pendingOrders.find(order=>order.id===previous?.id)??pendingOrders[0]);
      setQuote(data);setCityId(previous=>data.cities.some(city=>city.cityId===previous)?previous:data.cities[0]?.cityId??'');
    }).catch(()=>{if(!request.signal.aborted)setError('quoteFailed');})
      .finally(()=>{if(!request.signal.aborted)setLoading(false);});
    return ()=>request.abort();
  },[endpoint,listingId,recheck]);
  useEffect(()=>{
    const saved=orderReturn();
    if(!saved||saved.listingId!==listingId)return;
    const request=new AbortController();
    void api.request<EventCommerceOrder>(endpoint+'/orders/'+encodeURIComponent(saved.orderId),{signal:request.signal,cache:'no-store'})
      .then(result=>{if(!request.signal.aborted)setOrder(result);})
      .catch(()=>{if(!request.signal.aborted)setError('paymentUnknown');});
    return ()=>request.abort();
  },[endpoint,listingId]);
  function choose(product:EventCommerceProduct,amount:number,city?:string) {
    if(!quote||pending||product!=='registration'&&!quote.placementAvailable||!validAmount(amount)||(amount>0&&!quote.paidCheckoutAvailable))return;
    const campaignId=product==='top15'&&amount===0?campaign?.id:undefined;
    const registrationCityId=product==='registration'?quote.registrationCityId:undefined;
    const key=JSON.stringify([product,city,amount,quote.termsVersion,campaignId,registrationCityId]);
    if(!intent.current.has(key))intent.current.set(key,crypto.randomUUID());
    setConfirm({product,amount,cityId:city,requestKey:intent.current.get(key)!,version:quote.termsVersion,campaignId,registrationCityId});
    setAccepted(false);setError(null);
  }
  function acceptOrder(result:EventCommerceOrder){
    if(!uuid.test(result?.id)||result.listingId!==listingId||!['PENDING','ACTIVE','FAILED','REVIEW','REFUNDED'].includes(result.state))
      throw new Error('Invalid order response');
    setOrder(result);
    if(result.state==='ACTIVE'||result.state==='FAILED'||result.state==='REFUNDED'){
      clearSavedEventOrder();
      const u=new URL(window.location.href);
      if(u.searchParams.get('event_order')===result.id){
        u.searchParams.delete('event_order');window.history.replaceState(window.history.state,'',u);
      }
      setRecheck(value=>value+1);
      if(result.state!=='ACTIVE')intent.current.clear();
    }
  }
  async function create(event:FormEvent){
    event.preventDefault();
    setGateNotice('');
    if(!confirm||!quote||activeRequest.current||(confirm.amount>0&&!accepted))return;
    activeRequest.current=true;setPending(true);setError(null);
    const growthAction=confirm.product==='registration'?'registration_purchase':confirm.product==='top15'?'top15_submit':'color_submit';
    measure(`${quote.kind==='hall'?'apartment':'holiday_home'}_${growthAction}` as const);
    try{
      const result=await api.request<EventCommerceOrder>(endpoint+'/orders',{method:'POST',body:JSON.stringify({
        product:confirm.product,cityId:confirm.cityId,requestKey:confirm.requestKey,expectedAmountMinor:confirm.amount,
        acceptedTermsVersion:confirm.amount>0?confirm.version:undefined,expectedCampaignId:confirm.campaignId,expectedRegistrationCityId:confirm.registrationCityId,
      })});
      // Completing a request after the owner leaves must not start a bank
      // navigation. The server order remains recoverable via a fresh quote.
      if(!mounted.current)return;
      acceptOrder(result);setConfirm(null);
      if(result.state==='PENDING'&&result.redirectUrl)bankRedirect(result);
    } catch(e){
      const code=(e as {code?:string;status?:number})?.code;
      if(code==='GLOBAL_REGISTRATION_PAUSED'||code==='GLOBAL_PURCHASE_PAUSED'||code==='OPERATION_STATUS_UNAVAILABLE'){
        setGateNotice((e as Error).message);
      }else if(code?.includes('QUOTE')||(e as {status?:number})?.status===409){setError('quoteChanged');setConfirm(null);setRecheck(value=>value+1);}
      else setError('paymentUnknown');
    }finally{activeRequest.current=false;setPending(false);}
  }
  async function reconcile(){
    if(!order||activeRequest.current)return;
    activeRequest.current=true;setPending(true);setError(null);
    try{
      const result=await api.request<EventCommerceOrder>(endpoint+'/orders/'+encodeURIComponent(order.id)+'/reconcile',{method:'POST',body:'{}'});
      if(mounted.current)acceptOrder(result);
    }catch{setError('paymentUnknown');}
    finally{activeRequest.current=false;setPending(false);}
  }

  const openOrder=order?.state==='PENDING'||order?.state==='REVIEW';
  const canFeature=status==='APPROVED'&&quote?.registered&&quote.placementAvailable;
  const rentalUnavailable=lang==='ka'?'განთავსება მიუწვდომელია: საცხოვრებელი დამალულია, დაუმტკიცებელია ან თავისუფალი ღამე აღარ აქვს. უკვე შეძენილი ადგილის ვადა ჩვეულებრივ გრძელდება; განაახლე კალენდარი ან ხილვადობა.':lang==='ru'?'Размещение недоступно: объявление скрыто, не одобрено или нет свободных ночей. Срок уже приобретённого размещения продолжается. Обновите календарь или видимость.':'Placement unavailable: the listing is hidden, unapproved, or has no available nights. Existing placement continues to expire normally. Update availability or visibility.';
  const orderMessage=order?.state==='ACTIVE'?c.active:order?.state==='FAILED'?c.failed:order?.state==='REVIEW'?c.review:
    order?.state==='REFUNDED'?c.refunded:t.pendingPayment;
  return <section className={surface} data-testid="event-owner-commerce">
    <h3 className="font-bold">{c.heading}</h3>
    {error&&<p role="alert">{t[error]}</p>}
    {loading&&<p role="status">{t.loading}</p>}
    {!loading&&!quote&&<button className={button} type="button" onClick={()=>{setError(null);setRecheck(v=>v+1);}}>{t.retry}</button>}
    {order&&<div className="grid gap-2" data-event-order-state={order.state}>
      <p role="status">{c[order.product]}: {orderMessage}</p>
      {openOrder&&<button type="button" className={button} onClick={()=>void reconcile()} disabled={pending}>{t.confirmPayment}</button>}
      {order.state==='PENDING'&&order.redirectUrl&&<button type="button" className={button} disabled={pending} onClick={()=>{
        try{bankRedirect(order);}catch{setError('paymentUnknown');}
      }}>{c.resume}</button>}
    </div>}
    {quote&&<>
      {quote.registered?<p>{c.registrationActive}{quote.registrationExpiresAt?' · '+dateString(quote.registrationExpiresAt,lang):''}</p>:
      quote.registrationCityAvailable===false?<p>{lang==='ka'?'რეგისტრაციისთვის აირჩიე მოქმედი ქალაქი ბარათის რედაქტირებისას.':lang==='ru'?'Для регистрации выберите доступный город в настройках карточки.':'Edit the listing and select an available city to activate registration.'}</p>:
      <button className={primary} type="button" onClick={()=>choose('registration',quote.registrationFeeTetri)}
        disabled={pending||openOrder||(quote.registrationFeeTetri>0&&!quote.paidCheckoutAvailable)}>
        {c.registration}{quote.registrationCityId?' · '+(cities.find(city=>city.id===quote.registrationCityId)?.name??quote.registrationCityId):''} · {money(quote.registrationFeeTetri)}
      </button>}
      {!quote.paidCheckoutAvailable&&<p>{c.unavailable}</p>}
      {quote.cities.length>0&&<label>{t.city}<select className={input} value={cityId} disabled={pending} onChange={e=>{setCityId(e.target.value);setConfirm(null);}}>
        {quote.cities.map(city=><option value={city.cityId} key={city.cityId}>{cities.find(item=>item.id===city.cityId)?.name??city.cityId}</option>)}
      </select></label>}
      {selected&&<>
        {canFeature&&campaign&&selected.occupied<15&&!selected.top15ExpiresAt&&<p data-testid="event-top15-campaign">
          {c.promotion} · {c.remaining}: {campaign.remaining}
          {dateString(campaign.endsAt,lang)?' · '+c.ends+' '+dateString(campaign.endsAt,lang):''}
        </p>}
        {selected.top15ExpiresAt?<p>{c.top15} · {c.ends} {dateString(selected.top15ExpiresAt,lang)}</p>:
          <button type="button" className={button} disabled={!canFeature||selected.occupied>=15||pending||openOrder||(selected.top15FeeTetri>0&&!quote.paidCheckoutAvailable)}
            onClick={()=>choose('top15',selected.top15FeeTetri,cityId)}>{c.top15} · {money(selected.top15FeeTetri)}</button>}
        {!canFeature&&<p>{quote.registered&&!quote.placementAvailable?rentalUnavailable:c.approval}</p>}
        {canFeature&&selected.occupied>=15&&!selected.top15ExpiresAt&&<p>{c.full}</p>}
        {selected.colorExpiresAt?<p>{c.color} · {c.ends} {dateString(selected.colorExpiresAt,lang)}</p>:
          <button type="button" className={button} disabled={!canFeature||!selected.top15ExpiresAt||pending||openOrder||(selected.colorFeeTetri>0&&!quote.paidCheckoutAvailable)}
            onClick={()=>choose('color',selected.colorFeeTetri,cityId)}>{c.color} · {money(selected.colorFeeTetri)}</button>}
        {!selected.top15ExpiresAt&&<p>{c.colorNeedsTop}</p>}
      </>}
    </>}
    {gateNotice&&<p role="alert" className="text-rose-300">{gateNotice}</p>}
    {confirm&&quote&&<form onSubmit={create} className={surface}>
      <p>{c[confirm.product]} · {money(confirm.amount)}</p>
      <ServicePolicyLinks lang={lang} topics={[quote.kind === 'hall' ? 'holiday-apartments' : 'holiday-homes']} />
      {confirm.amount>0&&<label className="inline-flex min-h-11 items-center gap-2">
        <input type="checkbox" required checked={accepted} onChange={e=>setAccepted(e.target.checked)} disabled={pending}/>{t.paymentConsent}
      </label>}
      <button type="submit" className={primary} disabled={pending||(confirm.amount>0&&!accepted)}>
        {pending?t.saving:confirm.amount>0?t.checkout:c.confirm}
      </button>
      <button type="button" className={button} disabled={pending} onClick={()=>setConfirm(null)}>{t.cancel}</button>
    </form>}
  </section>;
}
