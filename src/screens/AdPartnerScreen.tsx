import { useOnPageRefresh } from '../pageRefresh.js';
import { formatLocalizedDate, localizeTree } from '../i18n.js';
import React, { useState, useEffect, useRef } from 'react';
import {
  ShieldAlert,
  CreditCard,
  CheckCircle,
  AlertCircle,
  ExternalLink,
  Clock,
  Building,
  LogOut,
  RefreshCw,
  Sparkles,
} from 'lucide-react';
import { Advertisement, Language, User } from '../types.js';
import { api, type TvOrder } from '../api.js';
import {ExternalBannerPartnerPanel} from '../components/ExternalBanner.js';

interface AdPartnerScreenProps {
  lang: Language;
  currentUser: User | null;
  onLogout: () => void;
  onBack: () => void;
}

export const AdPartnerScreen: React.FC<AdPartnerScreenProps> = ({
  lang,
  currentUser,
  onLogout,
}) => {
  const [ad, setAd] = useState<(Advertisement & {days_duration?:number;paidStartsAt?:string}) | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [paying, setPaying] = useState(false);
  const [paymentAvailable, setPaymentAvailable] = useState(false);
  const [orders,setOrders]=useState<TvOrder[]>([]),[paymentTerms,setPaymentTerms]=useState(''),[acceptPayment,setAcceptPayment]=useState(false),[merchant,setMerchant]=useState<{legalName?:string;identificationCode?:string;address?:string;phone?:string;email?:string;configured?:boolean}|null>(null);
  const loadSerial=useRef(0),payLock=useRef(false),requestKey=useRef<string|null>(null),quoteRef=useRef<string|null>(null);
  const words={
   ka:{accept:'ვეთანხმები აღნიშნულ ფასს და ვადას. თანხა ჩამოიჭრება მხოლოდ ბანკის გვერდზე ჩემი დადასტურების შემდეგ, ავტომატური განახლების გარეშე. რეკლამა გამოჩნდება მხოლოდ სუპერ ადმინისტრატორის მიერ ჩემთვის გამოყოფილ ეკრანზე.',pending:'გადახდა დადასტურების მოლოდინშია.',active:'ბანკმა დაადასტურა გადახდა. პაკეტის ვადა შენახულია.',review:'გადახდას სჭირდება დამატებითი შემოწმება. ხელახლა ნუ გადაიხდით.',failed:'გადახდა არ დასრულდა.',refunded:'გადახდა დაბრუნებულია/ნაწილობრივ დაბრუნებულია.',check:'სტატუსის შემოწმება',resume:'გადახდის გაგრძელება',starts:'ფასიანი ვადის დასაწყისი',scheduled:'ფასიანი ვადა დაგეგმილია',expired:'ფასიანი ვადა ამოიწურა',contact:'მომსახურების ან თანხის დაბრუნების საკითხებზე დაუკავშირდით კომპანიას.'},
   ru:{accept:'Согласен с ценой и сроком. Оплата только после подтверждения на странице банка, без автопродления. Реклама показывается только на экране, выделенном суперадминистратором.',pending:'Ожидается подтверждение оплаты.',active:'Банк подтвердил оплату. Срок пакета сохранён.',review:'Требуется проверка оплаты. Не платите повторно.',failed:'Оплата не завершена.',refunded:'Оплата возвращена полностью или частично.',check:'Проверить статус',resume:'Продолжить оплату',starts:'Начало оплаченного срока',scheduled:'Оплаченный срок запланирован',expired:'Оплаченный срок истёк',contact:'По вопросам услуги и возврата обращайтесь в компанию.'},
   en:{accept:'I accept the price and duration. I will only be charged after confirmation on the bank page, with no automatic renewal. The ad appears only when the super administrator assigns the screen to me.',pending:'Payment confirmation is pending.',active:'The bank confirmed payment. Your package period is saved.',review:'Payment requires further review. Do not pay again.',failed:'Payment was not completed.',refunded:'Payment has been fully or partially refunded.',check:'Check status',resume:'Continue payment',starts:'Paid period begins',scheduled:'Paid period scheduled',expired:'Paid period ended',contact:'Contact the company about service or refunds.'}
  }[lang];
  const [accessExpired,setAccessExpired]=useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  // Editable Form fields
  const [companyName, setCompanyName] = useState('');
  const [targetUrl, setTargetUrl] = useState('');
  const [termsAccepted, setTermsAccepted] = useState(false);
  const [settingTerms,setSettingTerms]=useState(false);

  const loadAd = async (hydrateInputs = true) => {
    const serial=++loadSerial.current;
    try {
      setLoading(true);
      setErrorMsg('');
      const [res,disclosure]=await Promise.all([api.getPartnerAd(),api.getMerchantDisclosure().catch(()=>null)]);
      if(serial!==loadSerial.current)return;
      setMerchant(disclosure);setPaymentAvailable(res?.paymentAvailable===true&&disclosure?.configured===true);
      setOrders(res.orders??[]);setPaymentTerms(res.termsVersion??'');
      const quote=JSON.stringify([res.ad?.price_gel,res.ad?.days_duration,res.termsVersion]);if(quoteRef.current!==null&&quoteRef.current!==quote){setAcceptPayment(false);requestKey.current=null;}quoteRef.current=quote;
      if (res?.ad) {
        setAd(res.ad);
        if (hydrateInputs) {
          setCompanyName(res.ad.company_name || '');
          setTargetUrl(res.ad.target_url || '');
          setTermsAccepted(!!res.ad.terms_accepted);
        }
      }
    } catch (err: any) {
      if(serial!==loadSerial.current)return;
      setPaymentAvailable(false);
      if(['AD_PARTNER_ACCESS_EXPIRED','USER_BLOCKED','INVALID_TOKEN','SESSION_EXPIRED','TV_PARTNER_NOT_PROVISIONED'].includes(err?.code))setAccessExpired(true);
      setErrorMsg(err.message || 'ვერ მოხერხდა სარეკლამო პროფილის ჩატვირთვა');
    } finally {
      if(serial===loadSerial.current)setLoading(false);
    }
  };

  useEffect(() => {
    loadAd();
  }, []);
  useEffect(()=>{
    let active=true;
    const verify=()=>{if(document.visibilityState==='visible')void api.getMe().catch(error=>{if(active&&['AD_PARTNER_ACCESS_EXPIRED','USER_BLOCKED','INVALID_TOKEN','SESSION_EXPIRED','TV_PARTNER_NOT_PROVISIONED'].includes(error?.code))setAccessExpired(true);});};
    const timer=setInterval(verify,30000);document.addEventListener('visibilitychange',verify);
    return()=>{active=false;clearInterval(timer);document.removeEventListener('visibilitychange',verify);};
  },[]);
  useOnPageRefresh(() => { if (!loading && !saving && !paying) void loadAd(false); });

  const isPaidAndActive = Boolean(
    ad && ad.is_active && ad.payment_status === 'paid' && new Date(ad.expires_at) > new Date()
  );

  const scheduled=ad?.paidStartsAt && Date.parse(ad.paidStartsAt)>Date.now();
  const paidDate=scheduled?ad?.paidStartsAt:ad?.expires_at;
  const daysRemaining = ad?.expires_at
    ? Math.max(0, Math.ceil((new Date(ad.expires_at).getTime() - Date.now()) / (1000 * 60 * 60 * 24)))
    : 0;
  const adPriceLabel = Number(ad?.price_gel ?? 50).toFixed(2);

  // Handle Terms Agreement
  const handleToggleTerms = async () => {
    if(termsAccepted||settingTerms)return;
    setSettingTerms(true);
    try {
      await api.acceptPartnerTerms();
      setTermsAccepted(true);
      setSuccessMsg('სარეკლამო პოლიტიკის წესებზე თანხმობა დაფიქსირებულია.');
    } catch (err: any) {
      setTermsAccepted(false);
      setErrorMsg(err.message || (lang === 'ka'
        ? 'თანხმობის დაფიქსირება ვერ მოხერხდა'
        : lang === 'ru'
          ? 'Не удалось сохранить согласие.'
          : 'Could not save your agreement.'));
    } finally {setSettingTerms(false);}
  };

  function redirectToBank(order:TvOrder){
    if(order.state!=='PENDING'||!order.redirectUrl)return;
    const url=new URL(order.redirectUrl);
    if(url.protocol!=='https:'||url.username||url.password||url.port||!['payment.bog.ge','payment-sandbox.bog.ge'].includes(url.hostname))throw Error(words.failed);
    window.location.assign(url.href);
  }
  const reportOrder=async(order:TvOrder)=>{
    await loadAd(false);
    if(order.state==='ACTIVE'){setSuccessMsg(words.active);setAcceptPayment(false);requestKey.current=null;}
    else if(order.state==='PENDING')setSuccessMsg(words.pending);
    else {setErrorMsg(order.state==='REVIEW'?words.review:order.state==='REFUNDED'?words.refunded:words.failed);if(order.state==='FAILED'){requestKey.current=null;setAcceptPayment(false);}}
    // A bank return alone is never considered proof of payment.
    if(order.state!=='PENDING'){
      const url=new URL(location.href);
      if(url.searchParams.get('tv_order')===order.id){url.searchParams.delete('tv_order');history.replaceState(history.state,'',url);}
    }
  };
  const checkOrder=async(id:string,resume=false)=>{
    if(payLock.current)return;
    payLock.current=true;setPaying(true);setErrorMsg('');setSuccessMsg('');
    try{const order=await api.partnerPaymentStatus(id);if(resume&&order.state==='PENDING'&&order.redirectUrl){redirectToBank(order);return;}await reportOrder(order);}
    catch(err:any){if(err?.code==='AD_PARTNER_ACCESS_EXPIRED')setAccessExpired(true);else setErrorMsg(err.message||words.failed);}
    finally{payLock.current=false;setPaying(false);}
  };
  useEffect(()=>{
    const id=new URLSearchParams(location.search).get('tv_order');
    if(id&&/^[a-f0-9-]{36}$/i.test(id))void checkOrder(id);
  },[]);
  const handlePay=async()=>{
    if(payLock.current||!ad||!termsAccepted||!acceptPayment||!paymentAvailable||!paymentTerms||orders.some(o=>o.state==='PENDING'||o.state==='REVIEW'))return;
    payLock.current=true;setPaying(true);setErrorMsg('');setSuccessMsg('');
    try{
      requestKey.current??=crypto.randomUUID();
      const order=await api.payPartnerAd({requestKey:requestKey.current,expectedAmountMinor:Math.round(Number(ad.price_gel??50)*100),expectedDurationDays:Number(ad.days_duration??30),termsVersion:paymentTerms});
      if(order.state==='PENDING'&&order.redirectUrl){redirectToBank(order);return;}
      await reportOrder(order);
    }catch(err:any){if(err?.code==='AD_PARTNER_ACCESS_EXPIRED')setAccessExpired(true);else {if(err?.code==='TV_PRICE_CHANGED'){requestKey.current=null;setAcceptPayment(false);}await loadAd(false);setErrorMsg(err.message||words.failed);}}
    finally{payLock.current=false;setPaying(false);}
  };

  // Handle Content Save
  const handleSaveContent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!companyName.trim()||companyName.trim().length>255) {
      setErrorMsg('კომპანიის/ბრენდის ოფიციალური იურიდიული სახელწოდება სავალდებულოა!');
      return;
    }

    try {
      setSaving(true);
      setErrorMsg('');
      setSuccessMsg('');
      const res = await api.updatePartnerAd({
        company_name: companyName.trim(),
        target_url: targetUrl.trim(),
      });
      if (res?.ad) {
        setAd(res.ad);
      }
      await loadAd(false);
      setSuccessMsg('სარეკლამო ბანერის მონაცემები წარმატებით განახლდა!');
    } catch (err: any) {
      setErrorMsg(err.message || 'მონაცემების შენახვა ვერ მოხერხდა');
    } finally {
      setSaving(false);
    }
  };

  if(accessExpired)return <div className="adpartner-dashboard p-4 space-y-3"><p role="alert" className="font-bold text-rose-400">{lang==='ka'?'კაბინეტში წვდომა შეზღუდულია. დაუკავშირდით სუპერ ადმინისტრატორს.':lang==='ru'?'Доступ ограничен. Свяжитесь с суперадминистратором.':'Access is restricted. Contact the super administrator.'}</p><button type="button" onClick={onLogout} className="rounded-xl border px-4 py-2">{lang==='ka'?'გასვლა':lang==='ru'?'Выйти':'Log out'}</button></div>;
  return localizeTree(lang, (
    <div className="adpartner-dashboard flex-1 flex flex-col p-4 pb-24 space-y-5 animate-fade-in text-slate-100 max-w-lg mx-auto w-full">
      {/* Top Header */}
      <div className="flex items-center justify-between pb-3 border-b border-slate-800">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-base font-black text-white flex items-center gap-1.5">
              <span>სარეკლამო პარტნიორის კაბინეტი</span>
            </h1>
            <span className="text-[10px] bg-amber-500/20 text-amber-400 px-2 py-0.5 rounded-full font-bold border border-amber-500/30">
              AD_PARTNER
            </span>
          </div>
          <p className="text-[11px] text-slate-400 mt-0.5">
            ნომერი: <span className="font-mono text-slate-300">{currentUser?.phone}</span>
          </p>
        </div>

        <button
          onClick={onLogout}
          className="mb-logout-action text-xs bg-slate-900 hover:bg-slate-800 border border-slate-700/80 px-2.5 py-1.5 rounded-xl text-slate-300 flex items-center gap-1.5 transition-colors"
          title="გამოსვლა"
        >
          <LogOut className="w-3.5 h-3.5" />
          <span>გასვლა</span>
        </button>
      </div>

      {errorMsg && (
        <div className="bg-rose-500/10 border border-rose-500/30 rounded-2xl p-3 text-xs text-rose-300 flex items-center gap-2.5">
          <AlertCircle className="w-4 h-4 shrink-0 text-rose-400" />
          <span>{errorMsg}</span>
        </div>
      )}

      {successMsg && (
        <div className="bg-emerald-500/10 border border-emerald-500/30 rounded-2xl p-3 text-xs text-emerald-300 flex items-center gap-2.5">
          <CheckCircle className="w-4 h-4 shrink-0 text-emerald-400" />
          <span>{successMsg}</span>
        </div>
      )}

      {/* Package Status Banner */}
      <div className="bg-gradient-to-br from-slate-900 to-slate-950 border border-slate-800 rounded-3xl p-4 shadow-md space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className={`p-2.5 rounded-2xl border ${isPaidAndActive ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/30' : 'bg-amber-500/10 text-amber-400 border-amber-500/30'}`}>
              <Clock className="w-5 h-5" />
            </div>
            <div>
              <span className="text-xs font-bold text-white block">
                {isPaidAndActive ? 'აქტიური სარეკლამო პაკეტი' : ad?.payment_status==='paid'?(scheduled?words.scheduled:words.expired):'გადახდა მოლოდინის რეჟიმში'}
              </span>
              <span className="text-[11px] text-slate-400 block font-mono">
                {isPaidAndActive ? `ვადა: ${daysRemaining} დღე (აქტიურია ${formatLocalizedDate(lang, ad!.expires_at)}-მდე)` : ad?.payment_status==='paid'
                  ? (paidDate?formatLocalizedDate(lang,paidDate):'')
                  : 'ფასიანი პაკეტის გააქტიურება მოლოდინშია'}
              </span>
            </div>
          </div>

          <span className={`text-[10px] font-black uppercase px-2 py-1 rounded-full border ${isPaidAndActive ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40' : 'bg-amber-500/20 text-amber-300 border-amber-500/40'}`}>
            {ad?.payment_status === 'paid' ? 'PAID' : 'PENDING'}
          </span>
        </div>
      </div>

      {ad?.paidStartsAt&&Date.parse(ad.paidStartsAt)>Date.now()&&<p className="text-sm">{words.starts}: {formatLocalizedDate(lang,ad.paidStartsAt)}</p>}
      {/* 1. Strict Advertising Policy (სარეკლამო წესების ბლოკი) */}
      <div className="bg-slate-900 border border-slate-800 rounded-3xl p-4 space-y-3.5 shadow-sm">
        <div className="flex items-center gap-2 text-amber-400">
          <ShieldAlert className="w-5 h-5 shrink-0" />
          <h2 className="text-xs font-black uppercase tracking-wider text-white">
            სარეკლამო წესები და პოლიტიკა (მკაცრი მოთხოვნები)
          </h2>
        </div>

        <div className="bg-slate-950/80 border border-slate-800 rounded-2xl p-3.5 text-xs text-slate-300 space-y-2.5 leading-relaxed">
          <p className="font-semibold text-white">
            დაშვებულია მხოლოდ კომერციული რეკლამა. სავალდებულოა კომპანიის ოფიციალური იურიდიული სახელწოდების ზუსტად მითითება.
          </p>

          <p className="font-bold text-rose-400 text-[11px] uppercase tracking-wide">
            მკაცრად აკრძალულია:
          </p>

          <ol className="list-decimal list-inside space-y-1 text-slate-300 text-[11px] pl-1">
            <li>პოლიტიკური რეკლამა ან ანტირეკლამა;</li>
            <li>შეურაცხმყოფელი, დისკრიმინაციული ან სიძულვილის ენის შემცველი კონტენტი;</li>
            <li>სექსუალური, ეროტიკული ან პორნოგრაფიული ხასიათის გამოსახულება/ტექსტი;</li>
            <li>თამბაქოს, ელექტრონული სიგარეტისა და ნიკოტინის შემცველი ნაწარმის რეკლამა;</li>
            <li>განსხვავებული სექსუალური ორიენტაციის რეკლამა, ლგბტ ან ნებისმიერი სხვა სახის იდეოლოგიური/სოციალური პროპაგანდა;</li>
            <li>სოციალური, რელიგიური შინაარსი/სიმბოლოები და დღესასწაულების გამოხატვა.</li>
          </ol>

          <div className="pt-2 border-t border-slate-800 text-[10px] text-amber-300/90 bg-amber-500/5 p-2 rounded-xl border border-amber-500/20">
            ⚠️ წესების დარღვევის ან არასწორი მონაცემების მითითების შემთხვევაში კომპანია იტოვებს უფლებას ცალმხრივად, მყისიერად გააუქმოს ხელშეკრულება, წაშალოს რეკლამა და დაბლოკოს ანგარიში თანხის დაბრუნების გარეშე.
          </div>
        </div>

        {/* Terms Acceptance Checkbox */}
        <label className="flex items-start gap-3 p-3 bg-slate-950 border border-slate-800 rounded-2xl cursor-pointer hover:border-slate-700 transition-colors">
          <input
            type="checkbox"
            checked={termsAccepted}
            disabled={termsAccepted||settingTerms}
            onChange={handleToggleTerms}
            className="w-4 h-4 mt-0.5 rounded border-slate-700 text-amber-500 focus:ring-amber-400 bg-slate-900"
          />
          <span className="text-xs font-semibold text-slate-200">
            ვადასტურებ, რომ გავეცანი და ვეთანხმები სარეკლამო პოლიტიკის წესებს
          </span>
        </label>
      </div>

      {/* 2. Advertisement package payment block */}
      <div className="bg-slate-900 border border-slate-800 rounded-3xl p-4 space-y-3.5 shadow-sm">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <CreditCard className="w-5 h-5 text-amber-400" />
            <div>
              <h3 className="text-xs font-bold text-white">სარეკლამო პაკეტის შეძენა</h3>
              <p className="text-[10px] text-slate-400">
                {lang === 'ka'
                  ? `საგადახდო სისტემა • ${(ad as any)?.days_duration || 30} დღე`
                  : lang === 'ru'
                    ? `Платёжная система • ${(ad as any)?.days_duration || 30} дн.`
                    : `Payment provider • ${(ad as any)?.days_duration || 30} days`}
              </p>
            </div>
          </div>
          {!paymentAvailable && (
            <p className="rounded-xl border border-amber-500/25 bg-amber-500/5 p-3 text-xs text-amber-200">
              {lang === 'ka' ? 'ონლაინ გადახდა დროებით მიუწვდომელია.' : lang === 'ru' ? 'Онлайн-оплата пока недоступна.' : 'Online payment is not available yet.'}
            </p>
          )}
          <span className="text-sm font-black font-mono text-white bg-slate-950 px-2.5 py-1 rounded-xl border border-slate-800">
            {adPriceLabel} GEL
          </span>
        </div>

        {merchant?.configured&&<div className="text-xs space-y-1"><p>{merchant.legalName} · {merchant.identificationCode}</p><p>{merchant.address}</p><p>{merchant.phone} · {merchant.email}</p><p>{words.contact}</p></div>}
        {orders.map(o=><div key={o.id} className="rounded-xl border p-3 space-y-2 text-sm" data-tv-payment-order={o.state}><p>{o.state==='REVIEW'?words.review:words.pending} · {(o.amountMinor/100).toFixed(2)} GEL</p><div className="flex flex-wrap gap-2"><button type="button" disabled={paying} onClick={()=>void checkOrder(o.id)} className="rounded-xl border px-3 py-2">{words.check}</button>{o.state==='PENDING'&&paymentAvailable&&o.resumable!==false&&<button type="button" disabled={paying} onClick={()=>void checkOrder(o.id,true)} className="rounded-xl border px-3 py-2">{words.resume}</button>}</div></div>)}
        {paymentAvailable&&!orders.length&&<label className="flex gap-2 text-xs items-start"><input data-tv-payment-terms type="checkbox" checked={acceptPayment} onChange={e=>setAcceptPayment(e.target.checked)} disabled={paying||!termsAccepted}/><span>{words.accept}</span></label>}
        <button data-tv-pay type="button"
          onClick={handlePay}
          disabled={!ad||!termsAccepted||!acceptPayment||paying||!paymentAvailable||orders.length>0}
          className="w-full bg-gradient-to-r from-amber-500 to-amber-600 hover:from-amber-400 text-slate-950 font-bold py-3 rounded-2xl text-xs shadow-md transition-all active:scale-[0.98] disabled:opacity-40 disabled:cursor-not-allowed flex items-center justify-center gap-2"
        >
          {paying ? (
            <RefreshCw className="w-4 h-4 animate-spin" />
          ) : (
            <CreditCard className="w-4 h-4 stroke-[2.5]" />
          )}
          <span>
            {!paymentAvailable
              ? (lang === 'ka' ? 'გადახდა მიუწვდომელია' : lang === 'ru' ? 'Оплата недоступна' : 'Payment unavailable')
              : !termsAccepted
              ? 'ჯერ დაეთანხმეთ სარეკლამო წესებს'
              : isPaidAndActive
                ? (lang === 'ka'
                  ? `პაკეტის განახლება / +${String((ad as any)?.days_duration || 30)} დღის დამატება (${adPriceLabel} GEL)`
                  : lang === 'ru'
                    ? `Продлить пакет / +${String((ad as any)?.days_duration || 30)} дней (${adPriceLabel} GEL)`
                    : `Renew package / +${String((ad as any)?.days_duration || 30)} days (${adPriceLabel} GEL)`)
                : (lang === 'ka'
                  ? `გადახდა ბარათით (${adPriceLabel} GEL / ${String((ad as any)?.days_duration || 30)} დღე)`
                  : lang === 'ru'
                    ? `Оплатить картой (${adPriceLabel} GEL / ${String((ad as any)?.days_duration || 30)} дн.)`
                    : `Pay by card (${adPriceLabel} GEL / ${String((ad as any)?.days_duration || 30)} days)`)}

          </span>
        </button>
      </div>

      {/* 3. Profile details are independent of advertising allocation. */}
      <div className="bg-slate-900 border border-slate-800 rounded-3xl p-4 space-y-3.5 shadow-sm">
        <div className="flex items-center justify-between border-b border-slate-800 pb-2.5">
          <div className="flex items-center gap-2">
            <Building className="w-5 h-5 text-amber-400" />
            <div>
              <h3 className="text-xs font-bold text-white">სარეკლამო ბანერის კონტენტის მართვა</h3>
              <p className="text-[10px] text-slate-400">იურიდიული სახელი და ბმული</p>
            </div>
          </div>
        </div>

        {ad ? (
          <form onSubmit={handleSaveContent} className="space-y-3.5 text-xs">
            {/* Company Name (Mandatory) */}
            <div className="space-y-1">
              <label className="text-[11px] font-bold text-slate-300 px-1 flex items-center justify-between">
                <span>კომპანიის / ბრენდის ოფიციალური იურიდიული სახელწოდება</span>
                <span className="text-amber-400 text-[10px] font-bold">სავალდებულო</span>
              </label>
              <input
                type="text"
                required maxLength={255}
                value={companyName}
                onChange={(e) => setCompanyName(e.target.value)}
                placeholder="მაგ: შპს „ელიტ ელექტრონიქსი“ (Elit Electronics)"
                className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3.5 py-2.5 text-xs text-white focus:outline-none focus:border-amber-400 transition-colors"
              />
              <p className="text-[10px] text-slate-400 px-1">
                ეს სახელი გამოჩნდება ტელევიზორის ეკრანზე, როდესაც თქვენი რეკლამა არჩეულია.
              </p>
            </div>

            {/* Target URL */}
            <div className="space-y-1">
              <label className="text-[11px] font-medium text-slate-300 px-1">
                {lang === 'ka' ? 'სამიზნე ბმული (URL)' : lang === 'ru' ? 'Целевая ссылка (URL)' : 'Destination URL'}
              </label>
              <input
                type="url" maxLength={2048}
                value={targetUrl}
                onChange={(e) => setTargetUrl(e.target.value)}
                placeholder="https://yourbrand.ge"
                className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3.5 py-2.5 text-xs text-white font-mono focus:outline-none focus:border-amber-400 transition-colors"
              />
            </div>

            <button
              type="submit"
              disabled={saving}
              className="w-full bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold py-2.5 rounded-xl text-xs shadow transition-all active:scale-[0.98] disabled:opacity-50 flex items-center justify-center gap-2"
            >
              {saving ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
              <span>კომპანიის მონაცემების შენახვა</span>
            </button>
          </form>
        ):null}
      </div>
      <ExternalBannerPartnerPanel lang={lang} key={String(termsAccepted)}/>
    </div>
  ));
};


