import { ServicePolicyLinks } from '../components/ServicePolicyLinks.js';
import { useOnPageRefresh } from '../pageRefresh.js';
import {ReferralPurchaseNotice} from '../components/ReferralPanel.js';
import { localizeTree } from '../i18n.js';
import React, { useState, useEffect, useRef } from 'react';
import { Star, Clock, ShieldCheck, CheckCircle2, AlertCircle, ChevronRight } from 'lucide-react';
import { translations, formatLocalizedDateTime } from '../i18n.js';
import type { Top15OfferSnapshot } from '../../server/types.js';
import { Language, City, Profession } from '../types.js';
import { redirectToBog } from '../bogCheckout.js';
import { api } from '../api.js';
import { getProfessionDisplayNumber, ProfessionIcon } from '../components/ProfessionPicker.js';

interface Top15ScreenProps {
  lang: Language;
  onOpenFinancialTerms: () => void;
  onBack: () => void;
  onSuccess: () => void;
  initialProfessionId?:string;
}

export const Top15Screen: React.FC<Top15ScreenProps> = ({
  lang,
  onOpenFinancialTerms,
  onBack,
  onSuccess,
  initialProfessionId,
}) => {
  const t = translations[lang] || translations.ka;
  const offerText=t.top15Offer;
  const period=(offer?:Top15OfferSnapshot|null)=>offer?`${offer.durationMonths} ${offerText.monthUnit}`:`30 ${offerText.dayUnit}`;
  const [cities, setCities] = useState<City[]>([]);
  const [professions, setProfessions] = useState<Profession[]>([]);
  const [cityId, setCityId] = useState('');
  const [professionId, setProfessionId] = useState('');
  const [ownedProfessionIds,setOwnedProfessionIds]=useState<string[]>([]);
  const latestCategory=useRef('');
  latestCategory.current=`${cityId}:${professionId}`;
  const professionDisplayNumber = getProfessionDisplayNumber(professions, professionId);

  // Flow State
  const [availability, setAvailability] = useState<{ freeSlots: number; amountMinor: number; currency: string; specialOffer?:Top15OfferSnapshot|null; alreadyActive?:boolean } | null>(null);
  const [reservation, setReservation] = useState<{ reservationId: string; ttlSeconds: number; amountMinor: number; currency: string; specialOffer?:Top15OfferSnapshot|null } | null>(null);
  const [freeMembership,setFreeMembership]=useState<{startsAt:string;expiresAt:string}|null>(null);
  const [countdown, setCountdown] = useState<number>(0);
  const [isSuccess, setIsSuccess] = useState(false);
  const [loading, setLoading] = useState(false);
  const [paymentWait, setPaymentWait] = useState<number | null>(null);
  const [errorMsg, setErrorMsg] = useState('');

  const [craftsmanProfile, setCraftsmanProfile] = useState<any>(null);
  const [bankAccount, setBankAccount] = useState('');
  const [bankAccountRequired, setBankAccountRequired] = useState(false);
  const needsBankAccount = (availability?.amountMinor ?? 0) > 0
    && (bankAccountRequired || (craftsmanProfile && !craftsmanProfile.bankAccount?.trim()));
  const bankAccountMessage = lang === 'ka' ? 'ფასიანი TOP 15-ის ადგილის შესაძენად მიუთითეთ თქვენი ანგარიშის ნომერი (IBAN). შეგიძლიათ გამოიყენოთ საქართველოში მოქმედი ნებისმიერი ბანკის ანგარიში.'
    : lang === 'ru' ? 'Для покупки места в Top 15 укажите номер своего банковского счёта (IBAN). Подойдёт счёт в любом банке, действующем в Грузии.'
    : 'To buy a Top 15 spot, enter your bank account number (IBAN). You can use an account with any bank operating in Georgia.';
  const displayedOffer=reservation ? reservation.specialOffer : availability?.specialOffer;

  useEffect(() => {
    async function loadMeta() {
      try {
        const [cList, pList, myProfile] = await Promise.all([
          api.getCities(),
          api.getProfessions(),
          api.getMyCraftsman().catch(() => null),
        ]);
        setCities(cList);
        setProfessions(pList);
        if (myProfile && myProfile.craftsman) {
          setCraftsmanProfile(myProfile.craftsman);
          setCityId(myProfile.craftsman.cityId);
          const owned=[myProfile.craftsman.professionId,...(myProfile.additionalProfessions || []).filter((p:any)=>p.status==='ACTIVE'&&Date.parse(p.expiresAt)>Date.now()).map((p:any)=>p.professionId)];
          setOwnedProfessionIds(owned);
          setProfessionId(initialProfessionId&&owned.includes(initialProfessionId)?initialProfessionId:myProfile.craftsman.professionId);
        } else {
          if (cList.length > 0) setCityId(cList[0].id);
          if (pList.length > 0) setProfessionId(pList[0].id);
        }
      } catch (e) {
        console.error(e);
      }
    }
    loadMeta();
  }, []);

  // Check Availability (§4.2 step 2)
  const checkAvailability = async (preserveError=false) => {
    if (!cityId || !professionId) return;
    if(!preserveError) setErrorMsg('');
    const category=`${cityId}:${professionId}`;
    try {
      setLoading(true);
      const res = await api.getTop15Availability(cityId, professionId);
      if(category!==latestCategory.current)return;
      setAvailability(res);
    } catch (err: any) {
      if(category!==latestCategory.current)return;
      setErrorMsg(err.message || 'Error checking availability');
      setAvailability(null);
    } finally {
      if(category===latestCategory.current)setLoading(false);
    }
  };

  useEffect(() => {
    if (cityId && professionId) {
      setAvailability(null);setReservation(null);setCountdown(0);setBankAccountRequired(false);
      checkAvailability();
    }
  }, [cityId, professionId]);

  useOnPageRefresh(() => { if (!reservation && !isSuccess && !loading && paymentWait === null && cityId && professionId) void checkAvailability(); });

  // Keep the full-state signal fresh while this screen is open.
  useEffect(() => {
    if (!cityId || !professionId) return;
    const timer = window.setInterval(async () => {
      if(document.hidden)return;
      try {
        const latest = await api.getTop15Availability(cityId, professionId);
        if(`${cityId}:${professionId}`===latestCategory.current)setAvailability(latest);
      } catch {
        // Preserve the last known availability if a transient refresh fails.
      }
    }, 5000);
    return () => window.clearInterval(timer);
  }, [cityId, professionId]);

  // Hold Countdown Timer (§4.2 step 3)
  useEffect(() => {
    let timer: any;
    if (reservation && countdown > 0) {
      timer = setInterval(() => {
        setCountdown((c) => {
          if (c <= 1) {
            clearInterval(timer);
            setReservation(null);
            setErrorMsg(previous => previous || (lang === 'ka' ? 'დაჯავშნის 3-წუთიანი დრო ამოიწურა. სცადეთ თავიდან.' : 'Reservation time expired (3 mins).'));
            return 0;
          }
          return c - 1;
        });
      }, 1000);
    }
    return () => clearInterval(timer);
  }, [reservation, countdown]);

  // Reserve Slot (§4.2 step 3 & 4)
  const handleReserve = async () => {
    if (loading || !availability || availability.alreadyActive || availability.freeSlots<=0) return;
    if (needsBankAccount && !bankAccount.trim()) { setErrorMsg(bankAccountMessage); return; }
    setErrorMsg('');
    try {
      setLoading(true);
      if(availability.amountMinor>0) {
      const provs = await api.getPaymentProviders();
      if (provs.length === 0) {
        setReservation(null);
        setErrorMsg(lang === 'ka'
          ? 'Top 15-ის ონლაინ გადახდა ჯერ მიუწვდომელია; ადგილი არ დაჯავშნილა.'
          : lang === 'ru'
            ? 'Онлайн-оплата Top 15 пока недоступна; место не зарезервировано.'
            : 'Top 15 online payment is not available yet; no slot was reserved.');
        return;
      }
      }
      const res = await api.reserveTop15Slot(cityId, professionId, availability, needsBankAccount ? bankAccount : undefined);
      if (needsBankAccount && bankAccount) {
        setCraftsmanProfile((previous: any) => ({ ...previous, bankAccount }));
        setBankAccount('');
        setBankAccountRequired(false);
      }
      if(res.freeActivation && res.status==='SUCCEEDED') {
        setFreeMembership(res.membership);setIsSuccess(true);return;
      }
      setReservation(res);
      setCountdown(res.ttlSeconds || 180);
    } catch (err: any) {
      if (err.code === 'BANK_ACCOUNT_REQUIRED') setBankAccountRequired(true);
      setErrorMsg(err.code === 'BANK_ACCOUNT_REQUIRED' ? bankAccountMessage : (err.message || 'Failed to reserve slot'));
      if (['TOP15_FULL','TOP15_PRICE_CHANGED','OFFER_EXHAUSTED','OFFER_ALREADY_USED','OFFER_LISTING_TERM_TOO_SHORT'].includes(err.code)) void checkAvailability(true);
    } finally {
      setLoading(false);
    }
  };

  // Pay Slot with Idempotency Key (§4.2 step 5)
  const handlePay = async () => {
    if (!reservation || loading || availability?.alreadyActive) return;
    setErrorMsg('');
    try {
      setLoading(true);
      const providers = await api.getPaymentProviders();
      const providerId = providers[0]?.id;
      if (!providerId) {
        setErrorMsg(lang === 'ka' ? 'ონლაინ გადახდა ამჟამად მიუწვდომელია.' : lang === 'ru' ? 'Онлайн-оплата сейчас недоступна.' : 'Online payment is currently unavailable.');
        return;
      }
      const idempotencyKey = `idem-${reservation.reservationId}`;
      setPaymentWait(10);
      const payRes = await api.payTop15(reservation.reservationId, providerId, idempotencyKey, true);
      if (redirectToBog(payRes)) return;
      if (payRes.status === 'SUCCEEDED') {
        setIsSuccess(true);
      } else {
        setErrorMsg('Payment could not be completed.');
      }
    } catch (err: any) {
      if (err.code === 'BANK_ACCOUNT_REQUIRED') {
        setBankAccountRequired(true);
        setReservation(null);
        setCountdown(0);
        setErrorMsg(bankAccountMessage);
        return;
      }
      const reference = typeof err.data?.reference === 'string' && /^[a-f0-9-]{36}$/.test(err.data.reference)
        ? ` (${lang === 'ka' ? 'შეცდომის ნომერი' : lang === 'ru' ? 'Номер ошибки' : 'Error reference'}: ${err.data.reference})`
        : '';
      const message = err.code === 'BOG_ORDER_REJECTED'
        ? (lang === 'ka' ? 'გადახდა ვერ შესრულდა. სცადეთ ხელახლა ან დაუკავშირდით მხარდაჭერას.' : lang === 'ru' ? 'Не удалось выполнить оплату. Повторите попытку или обратитесь в поддержку.' : 'Payment could not be completed. Retry or contact support.')
        : err.code === 'PAYMENT_PROVIDER_UNAVAILABLE' || err.code === 'PAYMENT_PROVIDER_NOT_READY'
        ? (lang === 'ka' ? 'ონლაინ გადახდა ამჟამად მიუწვდომელია.' : lang === 'ru' ? 'Онлайн-оплата сейчас недоступна.' : 'Online payment is currently unavailable.')
        : (err.message || 'Payment failed');
      setErrorMsg(message + reference);
      if(['TOP15_PRICE_CHANGED','OFFER_EXHAUSTED','OFFER_ALREADY_USED'].includes(err.code)) { setReservation(null);void checkAvailability(true); }
      if (err.code === 'TOP15_FULL' || err.code === 'TOP15_PAYMENT_LOST') {
        setReservation(null);
        setCountdown(0);
        void checkAvailability();
      }
    } finally {
      setLoading(false);
      setPaymentWait(null);
    }
  };

  useEffect(() => {
    if (!loading || paymentWait === null || paymentWait <= 0) return;
    const timer = window.setInterval(() => setPaymentWait(previous => previous === null ? null : Math.max(0, previous - 1)), 1000);
    return () => window.clearInterval(timer);
  }, [loading, paymentWait]);

  const formatCountdown = (secs: number) => {
    const m = Math.floor(secs / 60)
      .toString()
      .padStart(2, '0');
    const s = (secs % 60).toString().padStart(2, '0');
    return `${m}:${s}`;
  };

  if (isSuccess) {
    return localizeTree(lang, (
      <div className="flex-1 flex flex-col items-center justify-center p-6 text-center space-y-4 animate-fade-in text-slate-100">
        <div className="w-20 h-20 rounded-full bg-emerald-500/20 border-2 border-emerald-400 flex items-center justify-center text-emerald-400 shadow-xl shadow-emerald-950/40">
          <CheckCircle2 className="w-10 h-10" />
        </div>
        <h2 className="text-xl font-black text-white">
          {lang === 'ka' ? 'გილოცავთ! TOP 15 გააქტიურებულია' : 'Success! Top 15 Activated'}
        </h2>
        <p className="text-xs text-slate-300 max-w-xs leading-relaxed">
          {freeMembership ? offerText.free : lang === 'ka'
            ? 'თქვენი პროფილი გამოჩნდება რჩეულთა სიაში პრიორიტეტულად მომდევნო 30 დღის განმავლობაში.'
            : 'Your craftsman profile will be prioritized in the Top 15 block for the next 30 days.'}
        </p>

        {freeMembership&&<div className="space-y-1 text-xs text-slate-200"><p>{offerText.active}</p><p>{offerText.start}: {formatLocalizedDateTime(lang,freeMembership.startsAt)}</p><p>{offerText.end}: {formatLocalizedDateTime(lang,freeMembership.expiresAt)}</p></div>}

        <button
          onClick={onSuccess}
          className="w-full max-w-xs bg-emerald-600 hover:bg-emerald-500 text-white font-bold py-3 rounded-xl shadow mt-4 text-xs"
        >
          {lang === 'ka' ? 'კაბინეტში დაბრუნება' : 'Back to Dashboard'}
        </button>
      </div>
    ));
  }

  return localizeTree(lang, (
    <div className="flex-1 flex flex-col p-4 pb-20 justify-between animate-fade-in text-slate-100">
      <div className="space-y-4">
        {/* Status Header Badge */}
        <div className="flex items-center justify-between pb-1">
          <span className="text-xs font-bold text-amber-400 bg-amber-500/10 px-3 py-1.5 rounded-xl border border-amber-500/30 flex items-center gap-1.5">
            <Star className="w-3.5 h-3.5 fill-amber-400" />
            <span>{t.reserveSlot}</span>
          </span>
          <span className="text-[11px] text-slate-400 font-medium">
            {period(displayedOffer)}
          </span>
        </div>

        {/* Hero Card */}
        <div className="bg-gradient-to-br from-amber-500/20 via-slate-900 to-slate-900 border border-amber-500/40 rounded-3xl p-4 shadow-md">
          <div className="flex items-center gap-2 mb-1">
            <Star className="w-4 h-4 text-amber-400 fill-amber-400" />
            <h3 className="text-sm font-black text-white">{t.top15Badge}</h3>
          </div>
          <p className="text-[11px] text-slate-300 leading-relaxed">
            {displayedOffer ? offerText.offerTerms : t.top15Desc}
          </p>
        </div>

        {errorMsg && (
          <div className="bg-rose-500/10 border border-rose-500/30 rounded-xl p-3 flex items-center gap-2 text-xs text-rose-300">
            <AlertCircle className="w-4 h-4 shrink-0 text-rose-400" />
            <span>{errorMsg}</span>
          </div>
        )}

        {/* Step 1 & 2: Category Selection & Availability */}
        {!reservation ? (
          <div className="space-y-3 bg-slate-900 border border-slate-800 rounded-3xl p-4">
            {ownedProfessionIds.length>1&&<label className="block text-sm text-slate-200">{lang==='ka'?'TOP 15-ის პროფესია':lang==='ru'?'Профессия для TOP 15':'Profession for TOP 15'}
              <select className="mt-2 w-full rounded-xl border border-slate-700 bg-slate-950 p-3 text-slate-100" value={professionId} disabled={loading||paymentWait!==null} onChange={event=>setProfessionId(event.target.value)}>
                {professions.filter(profession=>ownedProfessionIds.includes(profession.id)).map(profession=><option key={profession.id} value={profession.id}>{profession.name}</option>)}
              </select>
            </label>}
            <div className="bg-slate-950/80 border border-slate-800 rounded-2xl p-3 space-y-1">
              <span className="text-sm text-amber-300 font-bold uppercase tracking-wide block">
                თქვენი რეგისტრაციის განყოფილება:
              </span>
              <div className="flex min-w-0 flex-wrap items-center gap-3 text-base font-bold text-white">
                <span className="min-w-0 break-words">{cities.find(c => c.id === cityId)?.name || '...'}</span>
                <span aria-hidden="true" className="shrink-0 text-slate-500">•</span>
                <ProfessionIcon professionId={professionId} size="sm" />
                {professionDisplayNumber && (
                  <span aria-hidden="true" className="shrink-0 rounded-lg border border-amber-500/20 bg-amber-500/10 px-2 py-1.5 text-sm font-extrabold tabular-nums text-amber-300">
                    {professionDisplayNumber}
                  </span>
                )}
                <span className="min-w-0 break-words">{professions.find(p => p.id === professionId)?.name || '...'}</span>
              </div>
              <p className="text-[10px] text-slate-400 leading-relaxed">
                {professionId!==craftsmanProfile?.professionId
                  ? (lang==='ka'?'დამატებითი პროფესიის TOP 15 ყოველთვის ფასიანია. აქციები არ მოქმედებს.':lang==='ru'?'TOP 15 дополнительной профессии всегда платный. Акции не действуют.':'TOP 15 for an additional profession is always paid. Promotions do not apply.')
                  : 'წესების მიხედვით, ხელოსანს Top 15-ში ადგილის ყიდვის უფლება აქვს მხოლოდ თავისი რეგისტრაციის ქალაქისა და პროფესიის განყოფილებაში.'}
              </p>
            </div>

            {/* Live Availability Status */}
            {availability && (
              <div className="mt-3 pt-3 border-t border-slate-800 space-y-2 text-xs">
                <div className="flex items-center justify-between">
                  <span className="text-slate-400">{t.freeSlots}:</span>
                  <span className={`font-bold ${availability.freeSlots > 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                    {availability.freeSlots} / 15 {availability.freeSlots > 0 ? 'თავისუფალია' : 'სავსეა'}
                  </span>
                </div>

                <div className="flex items-center justify-between">
                  <span className="text-slate-400">{t.price}:</span>
                  <span className="font-bold text-white font-mono text-sm">
                    {(availability.amountMinor / 100).toFixed(2)} {availability.currency} ({period(availability.specialOffer)})
                  </span>
                </div>

                {!availability.alreadyActive && availability.freeSlots > 0 && needsBankAccount && (
                  <label className="block space-y-1.5">
                    <span className="block text-xs font-semibold text-slate-200">{bankAccountMessage}</span>
                    <input
                      type="text"
                      autoComplete="off"
                      maxLength={64}
                      aria-required="true"
                      value={bankAccount}
                      onChange={event => setBankAccount(event.target.value.toUpperCase().replace(/\s/g, ''))}
                      className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white font-mono focus:outline-none focus:border-amber-500"
                    />
                  </label>
                )}
                {availability.alreadyActive ? (
                  <p role="status" className="rounded-xl bg-emerald-950/60 p-3 text-emerald-300 text-xs">{lang==='ka'?'ამ ქალაქსა და პროფესიაში უკვე აქტიური TOP 15 გაქვთ.':lang==='ru'?'В этом городе и профессии у вас уже есть активный TOP 15.':'You already have active TOP 15 in this city and profession.'}</p>
                ) : availability.freeSlots > 0 ? (
                  <button
                    onClick={handleReserve}
                    disabled={loading}
                    className="w-full mt-3 bg-gradient-to-r from-amber-500 to-amber-600 hover:from-amber-400 text-slate-950 font-bold py-3 rounded-xl shadow text-xs transition-all active:scale-95 disabled:opacity-50"
                  >
                    {loading ? '...' : availability.amountMinor===0 ? offerText.freeActivate : `${t.reserveSlot} (3 min)`}
                  </button>
                ) : (
                  <div className="p-3 bg-rose-500/10 border border-rose-500/30 rounded-xl text-center text-rose-300 text-xs space-y-1">
                    <p className="font-bold">⚠️ Top 15 ამჟამად შევსებულია (15/15)</p>
                    <p className="text-[11px] text-slate-400">
                      {lang==='ka'?'ადგილი ხელმისაწვდომი გახდება მოქმედი წევრობის დასრულების შემდეგ.':lang==='ru'?'Место станет доступно после окончания действующего членства.':'A slot becomes available when an existing membership ends.'}
                    </p>
                  </div>
                )}
              </div>
            )}
          </div>
        ) : (
          /* Step 3, 4, 5: Slot Held -> Provider Select -> Pay */
          <div className="space-y-4 bg-slate-900 border border-slate-800 rounded-3xl p-4">
            {/* 3-Minute Hold Countdown Banner (§4.2 step 3) */}
            <div className="bg-amber-500/10 border border-amber-500/40 rounded-2xl p-3 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Clock className="w-5 h-5 text-amber-400 animate-pulse" />
                <div>
                  <span className="text-xs font-bold text-white block">
                    {lang === 'ka' ? 'მოთხოვნის ვადა' : lang === 'ru' ? 'Срок заявки' : 'Request expires in'}
                  </span>
                  <span className="text-[10px] text-slate-400 block">
                    {lang === 'ka' ? 'ადგილი გაიცემა გადახდის რიგის შემდეგ' : lang === 'ru' ? 'Место назначается после очереди оплаты' : 'Slot is assigned after payment arbitration'}
                  </span>
                </div>
              </div>
              <div className="text-base font-black font-mono text-amber-400 bg-slate-950 px-2.5 py-1 rounded-lg border border-amber-500/30">
                {formatCountdown(countdown)}
              </div>
            </div>

            <div className="pt-2 border-t border-slate-800 flex items-center justify-between text-xs">
              <span className="text-slate-400">თანხა გადასახდელად:</span>
              <span className="font-bold text-white font-mono text-base">
                {(reservation.amountMinor / 100).toFixed(2)} {reservation.currency}
              </span>
            </div>

            <div className="rounded-xl border border-slate-700 bg-slate-950/60 p-3 text-xs text-slate-300 space-y-2">
              {reservation.specialOffer&&<p>{offerText.offerTerms} {period(reservation.specialOffer)}</p>}
      <ServicePolicyLinks lang={lang} topics={['craftsmen']} />
              <button type="button" onClick={onOpenFinancialTerms} className="text-amber-400 underline text-left">{lang === 'ka' ? 'Top 15-ის გადახდისა და დაბრუნების წესები' : lang === 'ru' ? 'Правила оплаты и возврата Top 15' : 'Top 15 payment and refund terms'}</button>
            </div>
            {availability?.alreadyActive && <p role="status" className="rounded-xl bg-emerald-950/60 p-3 text-emerald-300 text-xs">{lang==='ka'?'ამ ქალაქსა და პროფესიაში უკვე აქტიური TOP 15 გაქვთ.':lang==='ru'?'В этом городе и профессии у вас уже есть активный TOP 15.':'You already have active TOP 15 in this city and profession.'}</p>}
            <button
              onClick={handlePay}
              aria-busy={loading}
              disabled={loading || countdown <= 0 || availability?.alreadyActive || (availability?.freeSlots ?? 0) <= 0}
              className="w-full bg-gradient-to-r from-emerald-600 to-emerald-500 hover:from-emerald-400 text-white font-bold py-3.5 rounded-xl shadow-lg shadow-emerald-950/40 text-xs transition-all active:scale-95 disabled:opacity-50 flex items-center justify-center gap-1.5"
            >
              <ShieldCheck className="w-4 h-4" />
              <span>{loading
                ? paymentWait !== null && paymentWait > 0
                  ? (lang === 'ka' ? `ადგილის დადასტურება • ${paymentWait} წმ` : lang === 'ru' ? `Подтверждение места • ${paymentWait} с` : `Confirming slot • ${paymentWait}s`)
                  : (lang === 'ka' ? 'გადახდის გვერდი მზადდება…' : lang === 'ru' ? 'Подготовка страницы оплаты…' : 'Preparing payment page…')
                : `${t.pay} • ${(reservation.amountMinor / 100).toFixed(2)} GEL`}</span>
            </button>
          </div>
        )}
      </div>

      <ReferralPurchaseNotice lang={lang} cityId={cityId} professionId={professionId} amountMinor={reservation?.amountMinor??availability?.amountMinor}/>
      {availability?.amountMinor!==0&&<p className="text-center text-[11px] text-slate-500 pt-4">
        {lang === 'ka'
          ? 'გადახდის მოთხოვნების 10-წამიანი რიგი • გამარჯვებულს დაეკავება ადგილი'
          : '10-second payment request window • the first request gets the slot'}
      </p>}
    </div>
  ));
};


