import {activeCardColor} from '../components/cardColorClock.js';
import {validWorkHours} from '../../server/shared/craftsman-input.js';
import {CardColorOwner} from '../components/CardColor.js';
import { usePageRefresh } from '../pageRefresh.js';
import { usePhoneDismiss, usePhoneView } from '../mobileBack.js';
import { formatLocalizedDate, formatLocalizedDateTime, localizeTree } from '../i18n.js';
import React, { useState, useEffect, useLayoutEffect } from 'react';
import { UserCheck, Star, MessageSquare, Settings, Eye, EyeOff, Plus, Clock, LogOut, CheckCircle2, AlertTriangle, ShieldAlert, CreditCard, RefreshCw, X, AlertCircle, Trash2, Camera } from 'lucide-react';
import { translations } from '../i18n.js';
import { Language, User, Top15Membership, CraftsmanListingInfo } from '../types.js';
import { api } from '../api.js';
import { photoPreviewUrl } from '../photo-url.js';
import { redirectToBog } from '../bogCheckout.js';
import {GuidedRegistrationResult} from '../components/GuidedRegistrationResult.js';
import { AdditionalProfessionPanel } from '../components/AdditionalProfessionPanel.js';
import { ReferralPanel } from '../components/ReferralPanel.js';
import type { CraftsmanListing } from '../../server/types.js';

interface CraftsmanDashboardProps {
  lang: Language;
  currentUser: User;
  onOpenTop15Purchase: (professionId?:string) => void;
  onTop15FocusChange?: (active: boolean) => void;
  onOpenSupportChat: () => void;
  onOpenFinancialTerms: () => void;
  onLogout: () => void;
  onBack?: () => void;
}

export const CraftsmanDashboard: React.FC<CraftsmanDashboardProps> = ({
  lang,
  currentUser,
  onOpenTop15Purchase,
  onTop15FocusChange,
  onOpenSupportChat,
  onOpenFinancialTerms,
  onLogout,
  onBack,
}) => {
  const t = translations[lang] || translations.ka;
  const [craftsman, setCraftsman] = useState<any>(null);
  const [listing, setListing] = useState<CraftsmanListingInfo | null>(null);
  const [additionalProfessions,setAdditionalProfessions]=useState<CraftsmanListing[]>([]);
  const [memberships, setMemberships] = useState<Top15Membership[]>([]);
  const [top15FocusRequired, setTop15FocusRequired] = useState(false);
  const [loading, setLoading] = useState(true);
  const [focusFreeSlots, setFocusFreeSlots] = useState<number | null>(null);
  // A full/unavailable category must not trap a new craftsman in a purchase-only cabinet.
  // Once released, don't interrupt work by re-locking on a background refresh.
  const [focusDeferred, setFocusDeferred] = useState(false);
  const top15Focus = !loading && top15FocusRequired && memberships.length === 0 && !focusDeferred
    && focusFreeSlots !== null && focusFreeSlots > 0;
  const [updating, setUpdating] = useState(false);
  const [top15Now, setTop15Now] = useState(() => Date.now());
  const [remainingSeconds, setRemainingSeconds] = useState<number>(0);
  const [top15Price, setTop15Price] = useState<{ amountMinor: number; currency: string; specialOffer?: import('../../server/types.js').Top15OfferSnapshot|null } | null>(null);
  const [top15PriceLoading, setTop15PriceLoading] = useState(true);

  const [editingProfile, setEditingProfile] = useState(false);
  const [profileDraft, setProfileDraft] = useState({ name: '', description: '', workingHours: {} as Record<string, string> });
  const [profileSaving, setProfileSaving] = useState(false);
  const [profileError, setProfileError] = useState('');
  const profileText = lang === 'ka'
    ? { title: 'პროფილის რედაქტირება', name: 'სახელი და გვარი', description: 'აღწერა', hours: 'სამუშაო საათები', save: 'შენახვა', cancel: 'გაუქმება', error: 'შენახვა ვერ მოხერხდა', required: 'მიუთითეთ სახელი' }
    : lang === 'ru'
    ? { title: 'Редактировать профиль', name: 'Имя и фамилия', description: 'Описание', hours: 'Часы работы', save: 'Сохранить', cancel: 'Отмена', error: 'Не удалось сохранить', required: 'Укажите имя' }
    : { title: 'Edit profile', name: 'Full name', description: 'Description', hours: 'Working hours', save: 'Save', cancel: 'Cancel', error: 'Could not save', required: 'Enter a name' };

  const openProfileEditor = () => {
    if (!craftsman) return;
    setProfileDraft({ name: craftsman.name || '', description: craftsman.description || '', workingHours: { ...(craftsman.workingHours || {}) } });
    setProfileError('');
    setEditingProfile(true);
  };

  const saveProfile = async (event: React.FormEvent) => {
    event.preventDefault();
    if (profileSaving || !craftsman) return;
    if (!profileDraft.name.trim()) { setProfileError(profileText.required); return; }
    const hoursChanged=JSON.stringify(craftsman.workingHours||{})!==JSON.stringify(profileDraft.workingHours);
    if (hoursChanged && !validWorkHours(profileDraft.workingHours)) {
      setProfileError(lang==='ka'?'სამუშაო საათები მიუთითეთ ფორმატით 09:00-18:00. დასვენების დღე ცარიელი დატოვეთ.':lang==='ru'?'Укажите часы в формате 09:00-18:00. Выходной оставьте пустым.':'Use 09:00-18:00 for working hours. Leave days off blank.');
      return;
    }
    setProfileSaving(true);
    setProfileError('');
    try {
      const updated = await api.updateMyCraftsman({ name: profileDraft.name.trim(), description:profileDraft.description, ...(hoursChanged?{workingHours:profileDraft.workingHours}:{}) });
      setCraftsman((previous: any) => ({ ...previous, ...updated }));
      setEditingProfile(false);
    } catch (error) {
      setProfileError(error instanceof Error ? error.message : profileText.error);
    } finally {
      setProfileSaving(false);
    }
  };

  // Renewal / Pay Modal
  const [showRenewalModal, setShowRenewalModal] = useState(false);
  const [paying, setPaying] = useState(false);
  const [renewalError, setRenewalError] = useState('');
  const refreshVersion = usePageRefresh();
  const [financialCaseOpen, setFinancialCaseOpen] = usePhoneView('craftsman-financial-cases',false,{closeAtInitial:true});
  const [financialPayments, setFinancialPayments] = useState<Array<{id:string;amountMinor:number;currency:string;createdAt:string}>>([]);
  const [financialCases, setFinancialCases] = useState<Array<{id:string;status:string;payment_intent_id:string;created_at:string}>>([]);
  const [casePaymentId, setCasePaymentId] = useState('');
  const [caseReason, setCaseReason] = useState('NOT_ACTIVATED');
  const [caseDescription, setCaseDescription] = useState('');
  const [caseBusy, setCaseBusy] = useState(false);
  const [caseError, setCaseError] = useState('');

  const openFinancialCases = () => setFinancialCaseOpen(true);
  useEffect(() => {
    if (!financialCaseOpen) return;
    let current = true;
    setCaseError('');
    void Promise.all([api.getMyFinancialPayments(), api.getMyFinancialCases()]).then(([payments, cases]) => {
      if (!current) return;
      setFinancialPayments(payments);
      setFinancialCases(cases);
      setCasePaymentId(payments[0]?.id || '');
    }).catch((error: unknown) => {
      if (current) setCaseError(error instanceof Error ? error.message : 'Could not load payment cases.');
    });
    return () => { current = false; };
  }, [financialCaseOpen, refreshVersion]);

  const submitFinancialCase = async (event: React.FormEvent) => {
    event.preventDefault();
    setCaseError('');
    setCaseBusy(true);
    try {
      const created = await api.createFinancialCase(casePaymentId, caseReason, caseDescription);
      setFinancialCases(previous => [created, ...previous]);
      setCaseDescription('');
    } catch (error: any) { setCaseError(error.message || 'Could not save the case.'); }
    finally { setCaseBusy(false); }
  };

  // Photo Management Modal & Delete Confirm (Replaces window.prompt/alert/confirm)
  const [photoModalOpen, setPhotoModalOpen] = useState(false);
  const [photoInputUrl, setPhotoInputUrl] = useState('');
  const [photoSaving, setPhotoSaving] = useState(false);
  const [photoError, setPhotoError] = useState('');
  const [showDeletePhotoConfirm, setShowDeletePhotoConfirm] = useState(false);

  usePhoneDismiss(editingProfile, () => { if (profileSaving) return false; setEditingProfile(false); });
  usePhoneDismiss(showRenewalModal, () => { if (paying) return false; setShowRenewalModal(false); });
  usePhoneDismiss(photoModalOpen, () => { if (photoSaving) return false; setPhotoModalOpen(false); });
  usePhoneDismiss(showDeletePhotoConfirm, () => { if (photoSaving) return false; setShowDeletePhotoConfirm(false); });

  const [paymentProviders, setPaymentProviders] = useState<{ id: string; name: string }[]>([]);
  const [pendingBankOrders, setPendingBankOrders] = useState<Awaited<ReturnType<typeof api.getPendingBogPayments>>>([]);
  const [profileLoadError, setProfileLoadError] = useState('');
  const [profileActionError, setProfileActionError] = useState('');

  const listingPriceLabel = listing?.price && Number.isFinite(listing.price.amountMinor)
    ? `${(listing.price.amountMinor / 100).toFixed(2)} ${listing.price.currency || 'GEL'}`
    : (lang === 'ka' ? 'ფასი მიუწვდომელია' : lang === 'ru' ? 'Цена недоступна' : 'Price unavailable');
  const top15PriceLabel = top15Price
    ? `${(top15Price.amountMinor / 100).toFixed(2)} ${top15Price.currency}`
    : top15PriceLoading
      ? (lang === 'ka' ? 'ფასი იტვირთება…' : lang === 'ru' ? 'Загрузка цены…' : 'Loading price…')
      : (lang === 'ka' ? 'ფასი მიუწვდომელია' : lang === 'ru' ? 'Цена недоступна' : 'Price unavailable');

  const paymentAvailable = paymentProviders.length > 0;
  const paymentUnavailableMessage = lang === 'ka'
    ? 'ონლაინ გადახდა ამჟამად არ არის ჩართული. ეს მოქმედება ახლა მიუწვდომელია.'
    : lang === 'ru'
      ? 'Онлайн-оплата сейчас не настроена. Это действие пока недоступно.'
      : 'Online payment is not configured yet. This action is unavailable.';

  const loadProfile = async () => {
    try {
      setProfileLoadError('');
      setLoading(true);
      const [resProfile, resMemberships, resListing, provList, pending] = await Promise.all([
        api.getMyCraftsman(),
        api.getMyMemberships(),
        api.getCraftsmanListing().catch(() => null),
        api.getPaymentProviders().catch(() => []),
        api.getPendingBogPayments().catch(() => []),
      ]);
      setCraftsman(resProfile.craftsman);
      setAdditionalProfessions(resProfile.additionalProfessions || []);
      setTop15FocusRequired(resProfile.top15FocusRequired === true);
      setTop15Now(Date.now());
      setMemberships(resMemberships);
      setPaymentProviders(Array.isArray(provList) ? provList : []);
      setPendingBankOrders(Array.isArray(pending) ? pending : []);
      if (resListing) {
        setListing(resListing);
        if (resListing.secondsRemaining !== undefined) {
          setRemainingSeconds(resListing.secondsRemaining);
        }
      }
    } catch (err: any) {
      console.error('Failed to load craftsman data:', err);
      setProfileLoadError(err.message || (lang === 'ka'
        ? 'პროფილის მონაცემები ვერ ჩაიტვირთა.'
        : lang === 'ru'
          ? 'Не удалось загрузить данные профиля.'
          : 'Could not load profile data.'));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadProfile();
  }, [refreshVersion]);

  useEffect(() => {
    const cityId = craftsman?.cityId;
    const professionId = craftsman?.professionId;
    setTop15Price(null);
    if (!cityId || !professionId) { setTop15PriceLoading(false); return; }
    let cancelled = false;
    setTop15PriceLoading(true);
    const loadPrice=async()=>{
      try {
        let price;
        if (top15FocusRequired) {
          try {
            const quote=await api.getTop15Availability(cityId,professionId);
            if(cancelled)return;
            if(!Number.isSafeInteger(quote?.freeSlots)||quote.freeSlots<0||!Number.isSafeInteger(quote?.amountMinor)||quote.amountMinor<0||!quote.currency)throw new Error('Availability not verified');
            setFocusFreeSlots(quote.freeSlots);
            if(quote.freeSlots===0||quote.alreadyActive===true)setFocusDeferred(true);
            price=quote;
          } catch {
            if(cancelled)return;
            setFocusFreeSlots(null);
            setFocusDeferred(true);
            price=await api.getTop15Price(cityId,professionId);
          }
        } else price=await api.getTop15Price(cityId,professionId);
        if (!cancelled && Number.isSafeInteger(price?.amountMinor) && price.amountMinor >= 0 && typeof price.currency === 'string' && price.currency.trim()) {
          setTop15Price({ amountMinor: price.amountMinor, currency: price.currency, specialOffer: price.specialOffer });
        }
      } catch { /* Keep the cabinet usable when a quote is unavailable. */ }
      finally { if(!cancelled)setTop15PriceLoading(false); }
    };
    void loadPrice();
    const timer=window.setInterval(()=>{if(!document.hidden)void loadPrice();},15000);
    return () => { cancelled = true;window.clearInterval(timer); };
  }, [craftsman?.cityId, craftsman?.professionId, top15FocusRequired, refreshVersion]);

  useLayoutEffect(() => {
    onTop15FocusChange?.(top15Focus);
    return () => onTop15FocusChange?.(false);
  }, [top15Focus, onTop15FocusChange]);

  // Catch a confirmed bank callback or an activation completed on another device.
  useEffect(() => {
    if (!top15Focus) return;
    let cancelled = false;
    let checking = false;
    const recheck = async () => {
      if (checking || document.hidden) return;
      checking = true;
      try {
        const updated = await api.getMyMemberships();
        if (!cancelled && Array.isArray(updated) && updated.length > 0) {
          setTop15Now(Date.now());
          setMemberships(updated);
        }
      } catch { /* A failed status read does not unlock the cabinet. */ }
      finally { checking = false; }
    };
    const timer = window.setInterval(recheck, 15000);
    document.addEventListener('visibilitychange', recheck);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', recheck);
    };
  }, [top15Focus]);

  useEffect(() => {
    if (!showRenewalModal) return;
    let cancelled = false;
    api.getPaymentProviders().then(providers => {
      if (!cancelled) setPaymentProviders(providers);
    }).catch(() => {
      if (!cancelled) setPaymentProviders([]);
    });
    return () => { cancelled = true; };
  }, [showRenewalModal]);

  // Server-authoritative live countdown timer (§4.2)
  useEffect(() => {
    if (remainingSeconds <= 0) return;
    const interval = setInterval(() => {
      setRemainingSeconds((prev) => Math.max(0, prev - 1));
    }, 1000);
    return () => clearInterval(interval);
  }, [remainingSeconds]);

  const lastTop15Expiry = memberships.reduce((latest, membership) => {
    const expiry = Date.parse(membership.expiresAt);
    return membership.status === 'ACTIVE' && expiry > latest ? expiry : latest;
  }, 0);

  useEffect(() => {
    if (lastTop15Expiry <= Date.now()) return;
    const tick = () => {
      const now = Date.now();
      setTop15Now(now);
      if (now >= lastTop15Expiry) window.clearInterval(timer);
    };
    const timer = window.setInterval(tick, 1000);
    return () => window.clearInterval(timer);
  }, [lastTop15Expiry]);

  const activeTop15 = memberships.filter((membership) =>
    membership.status === 'ACTIVE'
    && Date.parse(membership.startsAt) <= top15Now
    && Date.parse(membership.expiresAt) > top15Now,
  );
  const colorActive=activeTop15.some(m=>activeCardColor(m.highlightUntil,top15Now));
  const hasActiveMembership=activeTop15.length>0;
  useEffect(()=>{
    if(!hasActiveMembership)return;
    let live=true,serial=0;
    const refresh=()=>{
      if(document.hidden)return;
      const current=++serial;
      void api.getMyMemberships().then(rows=>{if(live&&current===serial&&Array.isArray(rows))setMemberships(rows);}).catch(()=>{});
    };
    const timer=setInterval(refresh,60_000);
    window.addEventListener('mb-card-color-changed',refresh);
    document.addEventListener('visibilitychange',refresh);
    return()=>{live=false;clearInterval(timer);window.removeEventListener('mb-card-color-changed',refresh);document.removeEventListener('visibilitychange',refresh);};
  },[hasActiveMembership]);
  const primaryTop15Active=activeTop15.some(m=>m.cityId===craftsman?.cityId&&m.professionId===craftsman?.professionId);
  const top15Label = lang === 'ka' ? 'აქტიურია TOP 15-ში' : lang === 'ru' ? 'Активен в TOP 15' : 'Active in TOP 15';
  const top15RemainingLabel = lang === 'ka' ? 'დარჩენილი დრო' : lang === 'ru' ? 'Осталось' : 'Time remaining';

  const togglePhoneVisibility = async () => {
    if (!craftsman || updating) return;
    setProfileActionError('');
    try {
      setUpdating(true);
      const updated = await api.updateMyCraftsman({
        phoneVisible: !craftsman.phoneVisible,
      });
      setCraftsman(updated);
    } catch (err: any) {
      console.error(err);
      setProfileActionError(err.message || (lang === 'ka'
        ? 'ტელეფონის ხილვადობის შეცვლა ვერ მოხერხდა.'
        : lang === 'ru'
          ? 'Не удалось изменить видимость телефона.'
          : 'Could not update phone visibility.'));
    } finally {
      setUpdating(false);
    }
  };

  const handlePayOrRenew = async () => {
    if (paying) return;
    setRenewalError('');
    try {
      setPaying(true);
      const providers = await api.getPaymentProviders();
      setPaymentProviders(providers);
      const providerId = providers[0]?.id;
      if (!providerId) {
        setRenewalError(paymentUnavailableMessage);
        return;
      }
      if (listing?.status === 'UNPAID_DRAFT') {
        const res = await api.payCraftsmanListing(providerId, true);
        if (redirectToBog(res)) return;
        if (res.listing) {
          setListing(res.listing);
          setRemainingSeconds(res.listing.secondsRemaining || 0);
        }
      } else {
        const res = await api.renewCraftsmanListing(providerId, true);
        if (redirectToBog(res)) return;
        if (res.listing) {
          setListing(res.listing);
          setRemainingSeconds(res.listing.secondsRemaining || 0);
        }
      }
      setShowRenewalModal(false);
      loadProfile();
    } catch (err: any) {
      setRenewalError(err.code === 'BOG_ORDER_REJECTED'
        ? (lang === 'ka' ? 'გადახდა ვერ შესრულდა. სცადეთ ხელახლა ან დაუკავშირდით მხარდაჭერას.' : lang === 'ru' ? 'Не удалось выполнить оплату. Повторите попытку или обратитесь в поддержку.' : 'Payment could not be completed. Retry or contact support.')
        : err.code === 'PAYMENT_PROVIDER_UNAVAILABLE' || err.code === 'PAYMENT_PROVIDER_NOT_READY'
        ? paymentUnavailableMessage : (err.message || 'Payment failed'));
    } finally {
      setPaying(false);
    }
  };

  const handleSavePhoto = async () => {
    if (photoSaving) return;
    if (!photoInputUrl.trim()) {
      setPhotoError(lang === 'ka' ? 'შეიყვანეთ ვალიდური ფოტოს URL' : 'Please enter a valid photo URL');
      return;
    }
    setPhotoError('');
    setPhotoSaving(true);
    try {
      // Updating the existing row leaves the old photo intact if validation
      // or database persistence fails.
      const added = craftsman?.photos?.[0]
        ? await api.updatePhoto(craftsman.photos[0].id, photoInputUrl.trim())
        : await api.addPhoto(photoInputUrl.trim(), true);
      setCraftsman({ ...craftsman, photos: [added] });
      setPhotoModalOpen(false);
    } catch (e: any) {
      setPhotoError(e.message || 'Failed to update photo');
    } finally {
      setPhotoSaving(false);
    }
  };

  const handleDeletePhoto = async () => {
    if (!craftsman?.photos?.[0] || photoSaving) return;
    setPhotoSaving(true);
    try {
      await api.deletePhoto(craftsman.photos[0].id);
      setCraftsman({ ...craftsman, photos: [] });
      setShowDeletePhotoConfirm(false);
    } catch (e: any) {
      setPhotoError(e.message || 'Failed to delete photo');
    } finally {
      setPhotoSaving(false);
    }
  };

  // Format seconds into Days, Hours, Minutes, Seconds
  const days = Math.floor(remainingSeconds / (24 * 3600));
  const hours = Math.floor((remainingSeconds % (24 * 3600)) / 3600);
  const minutes = Math.floor((remainingSeconds % 3600) / 60);
  const seconds = remainingSeconds % 60;

  if (loading) {
    return localizeTree(lang, (
      <div className="craftsman-dashboard flex-1 flex items-center justify-center text-slate-400">
        <div className="w-8 h-8 border-2 border-amber-500 border-t-transparent rounded-full animate-spin" />
      </div>

    ));
  }

  if (profileLoadError) {
    return localizeTree(lang, (
      <div className="craftsman-dashboard flex-1 flex flex-col items-center justify-center gap-4 p-6 text-center text-slate-100">
        <p role="alert" className="max-w-sm text-sm text-rose-300">{profileLoadError}</p>
        <button
          type="button"
          onClick={loadProfile}
          className="rounded-xl bg-amber-500 px-4 py-2.5 text-sm font-bold text-slate-950 hover:bg-amber-400 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-300"
        >
          {lang === 'ka' ? 'სცადეთ ხელახლა' : lang === 'ru' ? 'Повторить' : 'Try again'}
        </button>
      </div>
    ));
  }

  const quoteStart = Date.now();
  let quoteEnd = quoteStart + 30 * 86400000;
  if (top15Focus && top15Price?.specialOffer) {
    const offset = 4 * 3600000;
    const civil = new Date(quoteStart + offset);
    const day = civil.getUTCDate();
    civil.setUTCDate(1);
    civil.setUTCMonth(civil.getUTCMonth() + top15Price.specialOffer.durationMonths);
    civil.setUTCDate(Math.min(day, new Date(Date.UTC(civil.getUTCFullYear(), civil.getUTCMonth() + 1, 0)).getUTCDate()));
    quoteEnd = civil.getTime() - offset;
  }
  const listingNeedsRenewal = Boolean(listing && (
    listing.status !== 'ACTIVE' || (listing.expiresAt && Date.parse(listing.expiresAt) < quoteEnd)
  ));

  const top15PurchaseCard = (
      <div className="bg-gradient-to-br from-amber-500/20 via-slate-900 to-slate-900 border border-amber-500/40 rounded-3xl p-5 shadow-lg space-y-3">
        <GuidedRegistrationResult lang={lang} onHelp={onOpenSupportChat}/>
        <div className="flex items-center gap-2">
          <Star className="w-5 h-5 text-amber-400 fill-amber-400" />
          <h3 id={top15Focus ? "craftsman-top15-focus-title" : undefined} className="text-sm font-black text-white">{t.top15Badge}</h3>
        </div>
        {primaryTop15Active ? (
          <p data-top15-featured-status className="text-base font-bold text-emerald-400 leading-relaxed break-words">
            {lang === 'ka' ? 'თქვენ რჩეული ხელოსნების სიაში ხართ' : lang === 'ru' ? 'Вы в списке избранных мастеров' : 'You are on the featured craftspeople list'}
          </p>
        ) : top15FocusRequired&&focusFreeSlots===0 ? (
          <p role="status" className="text-xs text-amber-300">{lang==='ka'?'ამ კატეგორიაში TOP 15 შევსებულია. კაბინეტის დანარჩენი ფუნქციები ხელმისაწვდომია.':lang==='ru'?'TOP 15 в этой категории заполнен. Остальные функции кабинета доступны.':'TOP 15 in this category is full. The rest of your cabinet is available.'}</p>
        ) : top15Price && (
          <p className="text-xs text-red-400 leading-relaxed">
            {top15Price.amountMinor === 0 ? (
              lang === 'ka' ? <>იყიდე <span className="text-emerald-400">უფასოდ</span> და რჩეულ ხელოსნებში გამოჩნდები</>
                : lang === 'ru' ? <>Получите место <span className="text-emerald-400">бесплатно</span> и появитесь в списке избранных мастеров</>
                : <>Get a spot for <span className="text-emerald-400">free</span> and appear among the featured craftspeople</>
            ) : (
              lang === 'ka' ? 'იყიდე და გამოჩნდები რჩეულ ხელოსნებში' : lang === 'ru' ? 'Купите место и появитесь в списке избранных мастеров' : 'Buy a spot to appear among the featured craftspeople'
            )}
          </p>
        )}
        {top15Price?.specialOffer && (
          <p className="text-xs text-slate-300 leading-relaxed">{t.top15Offer.offerTerms}</p>
        )}
        <p className="text-sm font-bold text-amber-300">
          {top15Price && `${t.price}: `}{top15PriceLabel}{top15Price && ` / ${top15Price.specialOffer ? top15Price.specialOffer.durationMonths : 30} ${top15Price.specialOffer ? t.top15Offer.monthUnit : t.top15Offer.dayUnit}`}
        </p>
        {!primaryTop15Active && (
        <button
          onClick={()=>onOpenTop15Purchase()}
          className="w-full bg-gradient-to-r from-amber-500 to-amber-600 hover:from-amber-400 text-slate-950 font-bold py-2.5 px-4 rounded-xl shadow-lg flex items-center justify-center gap-2 text-xs transition-all active:scale-95"
        >
          <Plus className="w-4 h-4 stroke-[3]" />
          <span>{top15FocusRequired&&focusFreeSlots===0 ? (lang==='ka'?'თავისუფალი ადგილის შემოწმება':lang==='ru'?'Проверить доступность':'Check availability') : <>{t.buyTop15}{top15Price && ` • ${top15PriceLabel}`}</>}</span>
        </button>
        )}
        {top15Focus && listingNeedsRenewal && (
          <button type="button" onClick={() => setShowRenewalModal(true)} className="w-full rounded-xl px-4 py-2 text-xs font-bold">
            {lang === 'ka' ? 'TOP 15-ისთვის განაახლე განთავსება' : lang === 'ru' ? 'Продлите размещение для TOP 15' : 'Renew listing for TOP 15'}
          </button>
        )}
        {top15Focus && pendingBankOrders.length > 0 && (
          <div className="flex flex-col gap-2">
            {pendingBankOrders.map(order => <a key={order.id} href={`/?bog_order=${encodeURIComponent(order.id)}`} className="text-xs text-amber-400 underline">
              {order.kind === 'ADDITIONAL_PROFESSION' ? (lang === 'ka' ? 'დამატებითი პროფესია' : lang === 'ru' ? 'Дополнительная профессия' : 'Additional profession') : order.kind === 'TOP15' ? 'TOP 15' : lang === 'ka' ? 'პროფილის განთავსება' : lang === 'ru' ? 'Размещение профиля' : 'Profile listing'} · {lang === 'ka' ? 'გადახდის მდგომარეობა' : lang === 'ru' ? 'Статус оплаты' : 'Payment status'}
            </a>)}
          </div>
        )}
      </div>
  );
  const renewalModal = showRenewalModal ? (
        <div className="fixed inset-0 bg-slate-950/80 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-800 rounded-3xl p-5 max-w-sm w-full space-y-4 shadow-2xl animate-fade-in">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-white">
                {listing?.status === 'UNPAID_DRAFT'
                  ? (lang === 'ka' ? 'გამოწერის გადახდა' : 'Pay Subscription')
                  : (lang === 'ka' ? 'გამოწერის განახლება (+180 დღე)' : 'Renew Subscription (+180d)')}
              </h3>
              <button
                onClick={() => setShowRenewalModal(false)}
                className="text-slate-400 hover:text-white text-xs p-1"
              >
                ✕
              </button>
            </div>

            <div className="bg-slate-950 p-3 rounded-2xl border border-slate-800 space-y-1">
              <div className="flex items-center justify-between text-xs">
                <span className="text-slate-400">{lang === 'ka' ? 'პროდუქტი:' : 'Product:'}</span>
                <span className="font-semibold text-white">{lang==='ka'?'180-დღიანი ხილვადობა':lang==='ru'?'Видимость на 180 дней':'180 days of visibility'}</span>
              </div>
              <div className="flex items-center justify-between text-xs">
                <span className="text-slate-400">{lang === 'ka' ? 'ღირებულება:' : 'Amount:'}</span>
                <span className="font-bold text-amber-400 font-mono text-sm">{listingPriceLabel}</span>
              </div>
            </div>

            {renewalError && (
              <div className="p-2.5 bg-rose-500/10 border border-rose-500/30 rounded-xl text-xs text-rose-300">
                {renewalError}
              </div>
            )}

            {paymentProviders.length === 0 && (
              <div role="status" className="p-3 rounded-xl border border-amber-500/30 bg-amber-500/10 text-xs text-amber-200">
                {paymentUnavailableMessage}
              </div>
            )}

            <div className="space-y-2 text-xs text-slate-300">
              <button type="button" onClick={onOpenFinancialTerms} className="text-amber-400 underline text-left">{lang === 'ka' ? 'გადახდისა და დაბრუნების წესები' : lang === 'ru' ? 'Условия оплаты и возврата' : 'Payment and refund terms'}</button>
            </div>

            <div className="pt-2 flex gap-2">
              <button
                type="button"
                onClick={() => setShowRenewalModal(false)}
                className="flex-1 py-2.5 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-xl text-xs font-semibold"
              >
                {lang === 'ka' ? 'გაუქმება' : 'Cancel'}
              </button>
              <button
                type="button"
                onClick={handlePayOrRenew}
                aria-busy={paying}
                disabled={paying || !paymentAvailable}
                className="flex-1 py-2.5 bg-gradient-to-r from-amber-500 to-amber-600 hover:from-amber-400 text-slate-950 rounded-xl text-xs font-bold disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {paying
                  ? (lang === 'ka' ? 'გადახდის გვერდი მზადდება…' : lang === 'ru' ? 'Подготовка страницы оплаты…' : 'Preparing payment page…')
                  : !paymentAvailable
                    ? (lang === 'ka' ? 'გადახდა მიუწვდომელია' : lang === 'ru' ? 'Оплата недоступна' : 'Payment unavailable')
                    : (lang === 'ka'
                      ? `გადახდა (${listingPriceLabel})`
                      : lang === 'ru'
                        ? `Оплатить (${listingPriceLabel})`
                        : `Pay (${listingPriceLabel})`)}
              </button>
            </div>
          </div>
        </div>
  ) : null;

  return localizeTree(lang, (
    <>
    <div inert={top15Focus} className="craftsman-dashboard flex-1 flex flex-col p-4 pb-20 space-y-4 animate-fade-in text-slate-100">
      {/* Craftsman Header with Listing Status Badge */}
      <div data-top15-color={colorActive?'on':undefined} className="bg-slate-900 border border-slate-800 rounded-3xl p-4 flex items-center justify-between gap-2 shadow-sm">
        <div className="flex min-w-0 items-center gap-3">
          <div className="w-12 h-12 rounded-2xl bg-amber-500/10 border border-amber-500/30 flex items-center justify-center text-amber-400 font-bold text-xl shrink-0">
            {craftsman?.name?.charAt(0) || 'C'}
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-1.5">
              <h2 className="break-words min-w-0 text-base font-bold text-white">{craftsman?.name || 'ხელოსანი'}</h2>
              <span
                className={`text-[10px] px-1.5 py-0.5 rounded font-semibold border ${
                  activeTop15.length > 0 || listing?.status === 'ACTIVE'
                    ? 'bg-emerald-500/20 text-emerald-400 border-emerald-500/30'
                    : listing?.status === 'EXPIRED'
                    ? 'bg-rose-500/20 text-rose-400 border-rose-500/30'
                    : 'bg-amber-500/20 text-amber-400 border-amber-500/30'
                }`}
              >
                {activeTop15.length > 0 ? top15Label : (listing?.status || 'ACTIVE')}
              </span>
            </div>
            {activeTop15.map((membership) => {
              const remaining = Math.ceil((Date.parse(membership.expiresAt) - top15Now) / 1000);
              const clock = [Math.floor(remaining / 3600) % 24, Math.floor(remaining / 60) % 60, remaining % 60]
                .map(part => String(part).padStart(2, '0')).join(':');
              return (
                <div key={membership.id} className="mt-1 space-y-0.5 text-xs text-slate-300">
                  {activeTop15.length > 1 && <div>{membership.cityName} • {membership.professionName}</div>}
                  <div>
                    {t.top15Offer.start}: <time dateTime={membership.startsAt}>{formatLocalizedDateTime(lang, membership.startsAt, { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Tbilisi' })}</time>
                  </div>
                  <div className="tabular-nums">
                    {top15RemainingLabel}: <span role="timer">{Math.floor(remaining / 86400)} {t.top15Offer.dayUnit} {clock}</span>
                  </div>
                </div>
              );
            })}
            <p className="text-xs text-amber-300 font-mono">{currentUser.phone}</p>
          </div>
        </div>

        <button
          onClick={onLogout}
          title={t.logout}
          className="mb-logout-action shrink-0 p-2 rounded-xl bg-slate-950 border border-slate-800 hover:bg-slate-800 text-slate-400 hover:text-rose-400 transition-colors"
        >
          <LogOut className="w-4 h-4" />
        </button>
      </div>

      {activeTop15.map(m=><CardColorOwner key={m.id} lang={lang} kind="craftsman" id={m.id}/>)}
      <div className="flex items-start justify-between gap-3 text-xs">
        <button type="button" onClick={openFinancialCases} aria-haspopup="dialog" data-cabinet-section={financialCaseOpen ? 'open' : undefined} className="min-w-0 text-left text-xs text-amber-400 underline">{lang === 'ka' ? 'გადახდის დავა და დაბრუნების მოთხოვნა' : lang === 'ru' ? 'Спор по оплате и запрос возврата' : 'Payment dispute or refund request'}</button>
        {listing?.status === 'ACTIVE' && (
          <div className="flex shrink-0 flex-col items-end gap-1">
            <span className="whitespace-nowrap text-xs text-slate-300 tabular-nums" title={lang === 'ka' ? 'გამოწერის დარჩენილი დრო' : lang === 'ru' ? 'Оставшееся время подписки' : 'Listing time remaining'}>
              {days} {lang === 'ka' ? 'დღე' : lang === 'ru' ? 'дн.' : 'days'} {String(hours).padStart(2, '0')}:{String(minutes).padStart(2, '0')}:{String(seconds).padStart(2, '0')}
            </span>
            <button
              onClick={() => setShowRenewalModal(true)}
              className="text-[11px] font-bold text-amber-400 hover:text-amber-300 bg-amber-500/10 px-2.5 py-1 rounded-xl border border-amber-500/30 transition-colors flex items-center gap-1"
            >
              <RefreshCw className="w-3 h-3" />
              <span>{lang === 'ka' ? 'განახლება (+180 დღე)' : 'Renew (+180d)'}</span>
            </button>
          </div>
        )}
      </div>
      {pendingBankOrders.map(order => <a key={order.id} href={`/?bog_order=${encodeURIComponent(order.id)}`} className="self-start text-xs text-amber-400 underline">
        {order.kind === 'ADDITIONAL_PROFESSION' ? (lang === 'ka' ? 'დამატებითი პროფესია' : lang === 'ru' ? 'Дополнительная профессия' : 'Additional profession') : order.kind === 'TOP15' ? 'Top 15' : lang === 'ka' ? 'პროფილის განთავსება' : lang === 'ru' ? 'Размещение профиля' : 'Profile listing'} · {lang === 'ka' ? 'გადახდის მდგომარეობა' : lang === 'ru' ? 'Статус оплаты' : 'Payment status'}
      </a>)}



      {!top15Focus && top15PurchaseCard}
      {!top15Focus && <ReferralPanel lang={lang} onUsed={loadProfile}/>}
      <AdditionalProfessionPanel lang={lang} craftsman={craftsman} listings={additionalProfessions}
        onTop15={professionId=>onOpenTop15Purchase(professionId)} onTerms={onOpenFinancialTerms}/>

      {/* Existing listing warnings and inactive states (§4.2, §24.5). */}
      {listing?.status === 'ACTIVE' ? (
        <>
          {/* Warning Banners per §4.2 */}
          {days < 7 ? (
            <div className="p-2.5 bg-rose-500/15 border border-rose-500/40 rounded-2xl flex items-center justify-between text-xs text-rose-300">
              <div className="flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0" />
                <span>{lang === 'ka' ? `გამოწერა იწურება ${days} დღეში!` : `Listing expires in ${days} days!`}</span>
              </div>
              <button
                onClick={() => setShowRenewalModal(true)}
                className="bg-rose-500 hover:bg-rose-400 text-slate-950 text-[10px] font-bold px-2.5 py-1 rounded-lg"
              >
                {listingPriceLabel}
              </button>
            </div>
          ) : days < 30 ? (
            <div className="p-2.5 bg-amber-500/15 border border-amber-500/40 rounded-2xl flex items-center justify-between text-xs text-amber-300">
              <div className="flex items-center gap-2">
                <Clock className="w-4 h-4 text-amber-400 shrink-0" />
                <span>{lang === 'ka' ? 'განაახლეთ სიაში დარჩენისთვის (<30 დღე)' : 'Renew to stay listed (<30 days)'}</span>
              </div>
              <button
                onClick={() => setShowRenewalModal(true)}
                className="bg-amber-500 hover:bg-amber-400 text-slate-950 text-[10px] font-bold px-2.5 py-1 rounded-lg"
              >
                {listingPriceLabel}
              </button>
            </div>
          ) : null}
        </>
      ) : listing?.status === 'EXPIRED' ? (
        <div className="bg-rose-950/40 border border-rose-500/50 rounded-3xl p-4 shadow space-y-2.5">
          <div className="flex items-center gap-2 text-rose-400">
            <ShieldAlert className="w-5 h-5 shrink-0" />
            <span className="text-xs font-bold uppercase tracking-wider">
              {lang === 'ka' ? 'გამოწერის ვადა ამოიწურა (30-დღიანი საშეღავათო პერიოდი)' : 'Listing Expired (30-day Grace Period)'}
            </span>
          </div>
          <p className="text-xs text-slate-300 leading-relaxed">
            {lang === 'ka'
              ? 'თქვენი პროფილი დროებით დამალულია ძიებიდან. განაახლეთ 30 დღის განმავლობაში, რათა მონაცემები არ წაიშალოს სამუდამოდ.'
              : 'Your profile is hidden from search. Renew within 30 days to avoid permanent data purge.'}
          </p>
          <button
            onClick={() => setShowRenewalModal(true)}
            className="w-full bg-gradient-to-r from-rose-500 to-rose-600 hover:from-rose-400 text-white font-bold py-2.5 px-4 rounded-xl text-xs shadow"
          >
            {lang === 'ka'
              ? `გამოწერის განახლება (${listingPriceLabel})`
              : lang === 'ru'
                ? `Продлить размещение (${listingPriceLabel})`
                : `Renew Listing (${listingPriceLabel})`}
          </button>
        </div>
      ) : listing?.status === 'UNPAID_DRAFT' ? (
        <div className="bg-amber-950/40 border border-amber-500/50 rounded-3xl p-4 shadow space-y-2.5">
          <div className="flex items-center gap-2 text-amber-400">
            <CreditCard className="w-5 h-5 shrink-0" />
            <span className="text-xs font-bold uppercase tracking-wider">
              {lang === 'ka' ? 'პროფილი არააქტიურია (გადაუხდელი)' : 'Profile Inactive (Unpaid)'}
            </span>
          </div>
          <p className="text-xs text-slate-300 leading-relaxed">
            {lang === 'ka'
              ? `ძიებაში გამოჩენისთვის გადაიხადეთ ${listingPriceLabel} და მიიღეთ 180-დღიანი ხილვადობა.`
              : lang === 'ru'
                ? `Оплатите ${listingPriceLabel}, чтобы профиль был виден в поиске 180 дней.`
                : `Pay ${listingPriceLabel} for 180 days of visibility in search results.`}
          </p>
          <button
            onClick={() => setShowRenewalModal(true)}
            className="w-full bg-gradient-to-r from-amber-500 to-amber-600 hover:from-amber-400 text-slate-950 font-bold py-2.5 px-4 rounded-xl text-xs shadow"
          >
            {lang === 'ka'
              ? `გადახდა (${listingPriceLabel}) და გააქტიურება`
              : lang === 'ru'
                ? `Оплатить (${listingPriceLabel}) и активировать`
                : `Pay (${listingPriceLabel}) & Activate`}
          </button>
        </div>
      ) : null}

      <div className="flex rounded-2xl bg-slate-900/80 p-1 border border-slate-800 text-xs font-semibold">
        <button
          type="button"
          data-cabinet-tab="true"
          aria-haspopup="dialog"
          data-cabinet-section={editingProfile ? 'open' : undefined}
          onClick={openProfileEditor}
          className="flex-1 py-2 rounded-xl transition-all bg-amber-500 text-slate-950 shadow"
        >
          {t.myProfile}
        </button>
      </div>

      <div className="space-y-4">
          {/* Phone Visibility Switch (§3.4) */}
          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 flex items-center justify-between">
            <div>
              <span className="text-xs font-bold text-white block flex items-center gap-1.5">
                {craftsman?.phoneVisible ? (
                  <Eye className="w-4 h-4 text-emerald-400" />
                ) : (
                  <EyeOff className="w-4 h-4 text-slate-500" />
                )}
                <span>{t.phoneVisibility}</span>
              </span>
              <span className="text-[11px] text-slate-400 block max-w-[220px]">
                {t.phoneVisibilityDesc}
              </span>
            </div>
            <button
              type="button"
              aria-label={craftsman?.phoneVisible
                ? (lang === 'ka' ? 'ტელეფონის დამალვა' : lang === 'ru' ? 'Скрыть телефон' : 'Hide phone')
                : (lang === 'ka' ? 'ტელეფონის გამოჩენა' : lang === 'ru' ? 'Показать телефон' : 'Show phone')}
              aria-pressed={Boolean(craftsman?.phoneVisible)}
              onClick={togglePhoneVisibility}
              disabled={updating}
              className={`relative h-6 w-12 shrink-0 bg-none! rounded-full! ${
                craftsman?.phoneVisible ? 'bg-green-600! border-green-400!' : 'bg-black! border-slate-500!'
              }`}
            >
              <span
                aria-hidden="true"
                className={`absolute top-1/2 size-4 -translate-y-1/2 rounded-full bg-white ${
                  craftsman?.phoneVisible ? 'right-1' : 'left-1'
                }`}
              />
            </button>
          </div>
          {profileActionError && (
            <p role="alert" className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-300">
              {profileActionError}
            </p>
          )}

          {/* Quick Action: AI Support Chat */}
          <button
            type="button"
            onClick={onOpenSupportChat}
            className="w-full text-left bg-gradient-to-r from-slate-900 to-indigo-950/40 border border-indigo-500/40 rounded-2xl p-4 flex items-center justify-between hover:border-indigo-400 transition-all shadow-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-300"
          >
            <span className="flex items-center gap-3">
              <span className="p-2.5 rounded-xl bg-indigo-500/20 text-slate-950 border border-indigo-500/30">
                <MessageSquare className="w-5 h-5" />
              </span>
              <span>
                <span className="text-xs font-bold text-slate-950 block">{t.supportChat}</span>
                <span className="text-[11px] text-slate-900 block">{t.supportSubtitle}</span>
                <span className="text-[10px] text-slate-800 block">{lang === 'ka' ? 'დღეში 7 შეტყობინების ლიმიტი' : lang === 'ru' ? 'Лимит: 7 сообщений в день' : '7 messages per day'}</span>
              </span>
            </span>
            <span className="text-xs text-slate-950 font-bold bg-amber-100/80 px-2.5 py-1 rounded-lg border border-amber-700/30">
              {lang === 'ka' ? 'ჩატის გახსნა' : lang === 'ru' ? 'Открыть чат' : 'Open chat'}
            </span>
          </button>

          {/* Photo Management (Max 1 Photo Rule) */}
          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 space-y-3">
            <div className="flex items-center justify-between">
              <div>
                <span className="text-xs font-bold text-white block">
                  პროფილის ფოტო
                </span>
                <span className="text-[10px] text-amber-400 font-semibold block">
                  {lang === 'ka' ? 'მთავარი ფოტო' : 'Primary Photo'}
                </span>
              </div>
              <span className="text-[10px] bg-slate-800 text-slate-300 px-2 py-0.5 rounded font-mono">
                {craftsman?.photos?.length || 0} / 1
              </span>
            </div>

            {craftsman?.photos && craftsman.photos.length > 0 ? (
              <div className="flex items-center gap-3 bg-slate-950 p-2.5 rounded-xl border border-slate-800">
                <div className="w-16 h-16 rounded-xl overflow-hidden bg-slate-800 border border-amber-500/40 shrink-0">
                  <img
                    src={craftsman.photos[0].url}
                    alt={craftsman.name}
                    className="w-full h-full object-cover"
                  />
                </div>
                <div className="flex-1 min-w-0">
                  <span className="text-xs font-semibold text-white truncate block">
                    მთავარი ფოტო (აქტიური)
                  </span>
                  <span className="text-[10px] text-slate-500 block truncate font-mono">
                    {craftsman.photos[0].url}
                  </span>
                  <div className="flex gap-2 mt-2">
                    <button
                      onClick={() => {
                        setPhotoInputUrl(craftsman.photos[0].url);
                        setPhotoError('');
                        setPhotoModalOpen(true);
                      }}
                      className="text-[10px] text-amber-400 hover:underline font-semibold"
                    >
                      {lang === 'ka' ? 'ფოტოს შეცვლა' : 'Change Photo'}
                    </button>
                    <button data-destructive="true"
                      onClick={() => setShowDeletePhotoConfirm(true)}
                      className="text-[10px] text-rose-400 hover:underline font-semibold ml-2"
                    >
                      {lang === 'ka' ? 'წაშლა' : 'Delete'}
                    </button>
                  </div>
                </div>
              </div>
            ) : (
              <div className="bg-slate-950/60 p-3 rounded-xl border border-dashed border-slate-800 flex items-center justify-between">
                <span className="text-xs text-slate-400">
                  {lang === 'ka' ? 'ფოტო არ არის ატვირთული' : 'No photo uploaded'}
                </span>
                <button
                  onClick={() => {
                    setPhotoInputUrl('');
                    setPhotoError('');
                    setPhotoModalOpen(true);
                  }}
                  className="bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold px-3 py-1.5 rounded-lg transition-colors"
                >
                  {lang === 'ka' ? 'ფოტოს დამატება' : 'Add Photo'}
                </button>
              </div>
            )}
          </div>

      </div>

      {editingProfile && (
        <div className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4">
          <form onSubmit={saveProfile} role="dialog" aria-modal="true" aria-label={profileText.title} className="bg-slate-900 border border-slate-800 rounded-3xl p-5 max-w-sm w-full max-h-[85vh] overflow-y-auto space-y-3">
            <h3 className="font-bold text-white">{profileText.title}</h3>
            {(['name', 'description'] as const).map((field) => (
              <label key={field} className="block text-xs text-slate-300 space-y-1">
                <span>{profileText[field]}</span>
                <textarea rows={field === 'description' ? 4 : 1} required={field === 'name'} disabled={profileSaving} value={profileDraft[field]} onChange={(event) => setProfileDraft(previous => ({ ...previous, [field]: event.target.value }))} className="w-full bg-slate-950 rounded-xl border border-slate-700 p-2 text-white" />
              </label>
            ))}
            <p className="text-xs text-slate-300">{profileText.hours}</p>
            {(['monday','tuesday','wednesday','thursday','friday','saturday','sunday'] as const).map((day, index) => (
              <label key={day} className="flex items-center gap-2 text-xs text-slate-300">
                <span className="w-28">{new Intl.DateTimeFormat(lang === 'ka' ? 'ka-GE' : lang === 'ru' ? 'ru-RU' : 'en-US', { weekday: 'long', timeZone: 'UTC' }).format(new Date(Date.UTC(2024, 0, 1 + index)))}</span>
                <input value={profileDraft.workingHours[day] || ''} disabled={profileSaving} placeholder="09:00-18:00" onChange={event => { const value = event.target.value; setProfileDraft(previous => ({ ...previous, workingHours: { ...previous.workingHours, [day]: value } })); }} className="min-w-0 flex-1 bg-slate-950 rounded-xl border border-slate-700 p-2 text-white" />
              </label>
            ))}
            {profileError && <p role="alert" className="text-xs text-rose-300">{profileError}</p>}
            <div className="flex gap-2">
              <button type="button" disabled={profileSaving} onClick={() => setEditingProfile(false)} className="flex-1 rounded-xl bg-slate-800 p-2 text-xs">{profileText.cancel}</button>
              <button type="submit" disabled={profileSaving} className="flex-1 rounded-xl bg-amber-500 text-slate-950 font-bold p-2 text-xs">{profileSaving ? '...' : profileText.save}</button>
            </div>
          </form>
        </div>
      )}

      {financialCaseOpen && (
        <div className="fixed inset-0 bg-slate-950/80 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div role="dialog" aria-modal="true" className="bg-slate-900 border border-slate-800 rounded-3xl p-5 max-w-sm w-full max-h-[85vh] overflow-y-auto space-y-4 text-xs">
            <div className="flex justify-between items-center"><h3 className="font-bold text-white">{lang === 'ka' ? 'ფინანსური მოთხოვნები' : lang === 'ru' ? 'Финансовые запросы' : 'Financial cases'}</h3><button type="button" onClick={() => setFinancialCaseOpen(false)}>✕</button></div>
            <button type="button" onClick={onOpenFinancialTerms} className="text-amber-400 underline">{lang === 'ka' ? 'გადახდისა და დაბრუნების წესები' : lang === 'ru' ? 'Правила оплаты и возврата' : 'Payment and refund terms'}</button>
            {caseError && <p role="alert" className="text-rose-300">{caseError}</p>}
            {financialPayments.length > 0 && <form onSubmit={submitFinancialCase} className="space-y-3">
              <label className="block space-y-1"><span>{lang === 'ka' ? 'გადახდა' : 'Payment'}</span><select required value={casePaymentId} onChange={event => setCasePaymentId(event.target.value)} className="w-full bg-slate-950 border border-slate-700 rounded-xl p-2">{financialPayments.map(payment => <option key={payment.id} value={payment.id}>{payment.id} · {(payment.amountMinor / 100).toFixed(2)} {payment.currency}</option>)}</select></label>
              <label className="block space-y-1"><span>{lang === 'ka' ? 'მიზეზი' : 'Reason'}</span><select value={caseReason} onChange={event => setCaseReason(event.target.value)} className="w-full bg-slate-950 border border-slate-700 rounded-xl p-2"><option value="NOT_ACTIVATED">{lang === 'ka' ? 'არ გააქტიურდა' : 'Not activated'}</option><option value="DUPLICATE_CHARGE">{lang === 'ka' ? 'ორმაგი ჩამოჭრა' : 'Duplicate charge'}</option><option value="EARLY_STOP">{lang === 'ka' ? 'ვადამდე შეწყდა' : 'Ended early'}</option><option value="OTHER">{lang === 'ka' ? 'სხვა' : 'Other'}</option></select></label>
              <label className="block space-y-1"><span>{lang === 'ka' ? 'აღწერეთ პრობლემა' : 'Describe the issue'}</span><textarea required minLength={10} maxLength={2000} value={caseDescription} onChange={event => setCaseDescription(event.target.value)} className="w-full bg-slate-950 border border-slate-700 rounded-xl p-2" rows={4} /></label>
              <p className="text-slate-400">{lang === 'ka' ? 'არ მოგვწეროთ სრული საბარათე ნომერი ან CVV.' : 'Do not send a full card number or CVV.'}</p>
              <button disabled={caseBusy} className="bg-amber-500 text-slate-950 font-bold rounded-xl p-2 disabled:opacity-50">{lang === 'ka' ? 'მოთხოვნის გაგზავნა' : 'Submit request'}</button>
            </form>}
            {financialPayments.length === 0 && <p className="text-slate-400">{lang === 'ka' ? 'გადახდა ჯერ არ ჩანს.' : 'No payment found.'}</p>}
            {financialCases.map(item => <div key={item.id} className="border border-slate-700 rounded-xl p-2"><p>{item.id} · {item.status}</p><p className="text-slate-400">{item.payment_intent_id}</p></div>)}
          </div>
        </div>
      )}

      {!top15Focus && renewalModal}

      {/* Photo Add / Change In-App Modal (Replaces window.prompt/alert) */}
      {photoModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-800 rounded-3xl p-5 max-w-xs w-full space-y-4 shadow-2xl animate-scale-up">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <div className="flex items-center gap-2">
                <Camera className="w-4 h-4 text-amber-400" />
                <h3 className="text-xs font-bold text-white uppercase tracking-wider">
                  {craftsman?.photos?.length > 0
                    ? (lang === 'ka' ? 'ფოტოს შეცვლა' : 'Change Photo')
                    : (lang === 'ka' ? 'ფოტოს დამატება' : 'Add Photo')}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setPhotoModalOpen(false)}
                className="p-1 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="text-[11px] text-slate-400 leading-relaxed">
              {lang === 'ka'
                ? 'შეიყვანეთ ფოტოს ბმული (მაგ. https://...):'
                : 'Enter direct image URL (e.g. https://...):'}
            </p>

            {photoError && (
              <div className="p-2.5 bg-rose-500/10 border border-rose-500/30 rounded-xl text-xs text-rose-300 flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 text-rose-400" />
                <span>{photoError}</span>
              </div>
            )}

            <div className="space-y-1.5">
              <input
                type="url"
                value={photoInputUrl}
                onChange={(e) => setPhotoInputUrl(e.target.value)}
                placeholder="https://images.unsplash.com/..."
                className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-amber-500 font-mono"
              />
            </div>

            {photoInputUrl && (
              <div className="w-20 h-20 rounded-xl overflow-hidden border border-slate-700 mx-auto">
                <img
                  src={photoPreviewUrl(photoInputUrl)}
                  alt="Preview"
                  className="w-full h-full object-cover"
                  onError={() => setPhotoError(lang === 'ka' ? 'ფოტოს ჩატვირთვა ვერ მოხერხდა' : 'Failed to load preview')}
                />
              </div>
            )}

            <div className="pt-2 flex gap-2">
              <button
                type="button"
                onClick={() => setPhotoModalOpen(false)}
                className="flex-1 py-2.5 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-xl text-xs font-semibold"
              >
                {lang === 'ka' ? 'გაუქმება' : 'Cancel'}
              </button>
              <button
                type="button"
                onClick={handleSavePhoto}
                disabled={photoSaving}
                className="flex-1 py-2.5 bg-gradient-to-r from-amber-500 to-amber-600 hover:from-amber-400 text-slate-950 rounded-xl text-xs font-bold disabled:opacity-50"
              >
                {photoSaving ? '...' : (lang === 'ka' ? 'შენახვა' : 'Save')}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Delete Photo Confirmation Modal */}
      {showDeletePhotoConfirm && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-800 rounded-3xl p-5 max-w-xs w-full space-y-4 shadow-2xl animate-scale-up text-center">
            <div className="w-12 h-12 rounded-2xl bg-rose-500/10 text-rose-400 border border-rose-500/30 flex items-center justify-center mx-auto">
              <Trash2 className="w-6 h-6" />
            </div>

            <div>
              <h3 className="text-sm font-bold text-white mb-1">
                {lang === 'ka' ? 'ფოტოს წაშლა' : 'Delete Photo'}
              </h3>
              <p className="text-xs text-slate-400">
                {lang === 'ka'
                  ? 'ნამდვილად გსურთ პროფილის ფოტოს წაშლა?'
                  : 'Are you sure you want to delete your profile photo?'}
              </p>
            </div>

            <div className="pt-2 flex gap-2">
              <button
                type="button"
                onClick={() => setShowDeletePhotoConfirm(false)}
                className="flex-1 py-2.5 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-xl text-xs font-semibold"
              >
                {lang === 'ka' ? 'გაუქმება' : 'Cancel'}
              </button>
              <button data-destructive="true"
                type="button"
                onClick={handleDeletePhoto}
                disabled={photoSaving}
                className="flex-1 py-2.5 bg-rose-600 hover:bg-rose-500 text-white rounded-xl text-xs font-bold disabled:opacity-50"
              >
                {photoSaving ? '...' : (lang === 'ka' ? 'წაშლა' : 'Delete')}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
    {top15Focus && (
      <div className="craftsman-dashboard fixed inset-0 z-[45] flex items-center justify-center overflow-y-auto overscroll-contain bg-slate-950/85 p-4 backdrop-blur-sm"
        role="dialog" aria-modal="true" aria-labelledby="craftsman-top15-focus-title"
      >
        <div className="m-auto w-full max-w-lg">{top15PurchaseCard}</div>
        {renewalModal}
      </div>
    )}
    </>
  ));
};
