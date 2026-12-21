import { policyPath, servicePolicies } from '../servicePolicies.js';
import {RegistrationPasswordToggle} from '../components/RegistrationPasswordField.js';
import {useGrowthStep} from '../growthAnalytics.js';
import {CraftsmanNameChoices,nameChoiceCopy} from '../components/CraftsmanNameChoices.js';
import {initialReferralCode,ReferralRegistrationField} from '../components/ReferralPanel.js';
import {referralError} from '../components/referralCopy.js';
import {RegistrationSmsControl,registrationSmsError,useRegistrationSms} from '../components/RegistrationSms.js';
import { useOnPageRefresh } from '../pageRefresh.js';
import { localizeTree } from '../i18n.js';
import React, { useState, useEffect } from 'react';
import { ArrowLeft, Check, Sparkles, AlertCircle, Camera, Clock, ShieldCheck, Phone, Lock } from 'lucide-react';
import { translations } from '../i18n.js';
import { Language, City, Profession } from '../types.js';
import { api } from '../api.js';
import { ProfessionPicker } from '../components/ProfessionPicker.js';
import { photoPreviewUrl } from '../photo-url.js';
import { FINANCIAL_TERMS_VERSION } from '../financialTerms.js';
import { getBogRegistrationProof, redirectToBog } from '../bogCheckout.js';
import {GuidedRegistration} from '../components/GuidedRegistration.js';
import {guidedCopy,transferableRegistrationFields} from '../guidedRegistration.js';
import {usePhoneView} from '../mobileBack.js';

interface RegistrationWizardProps {
  lang: Language;
  onOpenFinancialTerms: () => void;
  onCancel: () => void;
  onComplete: () => void;
  onLogin?: () => void;
  step?: number;
  onStepChange?: (step: number) => void;
}

const StandardRegistrationWizard: React.FC<RegistrationWizardProps & {initialData?:Record<string,unknown>}> = ({
  lang,
  onOpenFinancialTerms,
  onCancel,
  onComplete,
  step: controlledStep,
  onStepChange,
  initialData,
}) => {
  const [financialTermsAccepted, setFinancialTermsAccepted] = useState(false);
  const t = translations[lang] || translations.ka;
  const [internalStep, setInternalStep] = useState(1);
  const step = controlledStep !== undefined ? controlledStep : internalStep;
  useGrowthStep('craft_standard_step',step,!api.getToken());
  const setStep = (next: number | ((s: number) => number)) => {
    const nextVal = typeof next === 'function' ? next(step) : next;
    if (onStepChange) {
      onStepChange(nextVal);
    } else {
      setInternalStep(nextVal);
    }
  };
  const [cities, setCities] = useState<City[]>([]);
  const [professions, setProfessions] = useState<Profession[]>([]);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [showPassword, setShowPassword] = useState(true);
  const [registrationPrice, setRegistrationPrice] = useState<{ amountMinor: number; currency: string; scope: string } | null>(null);
  const [priceLoading, setPriceLoading] = useState(true);
  const [priceError, setPriceError] = useState('');
  const [paymentProviders, setPaymentProviders] = useState<{ id: string; name: string; code?: string }[]>([]);
  const paymentAvailable = paymentProviders.length > 0;

  // Form State
  const [formData, setFormData] = useState({
    bankAccount:'',
    name: '',
    referralCode:initialReferralCode(),
    phone: '+9955',
    password: '',
    description: '',
    cityId: '',
    professionId: '',
    phoneVisible: true,
    photoUrl: '',
    workingHours: {
      monday: '09:00-18:00',
      tuesday: '09:00-18:00',
      wednesday: '09:00-18:00',
      thursday: '09:00-18:00',
      friday: '09:00-18:00',
      saturday: '10:00-15:00',
      sunday: null,
    },
    ...transferableRegistrationFields(initialData),
  });

  const [priceReload,setPriceReload] = useState(0);
  const {cityId,professionId}=formData;
  const scope=JSON.stringify([cityId,professionId]);
  const selectedPrice=registrationPrice?.scope===scope ? registrationPrice : null;
  const priceChangedMessage=lang==='ka'?'რეგისტრაციის ფასი შეიცვალა. გადაამოწმეთ მონაცემები.':lang==='ru'?'Цена регистрации изменилась. Проверьте данные.':'The registration price changed. Review your details.';
  const isFreeRegistration = selectedPrice?.amountMinor === 0;
  const registrationPriceLabel = selectedPrice
    ? `${(selectedPrice.amountMinor / 100).toFixed(2)} ${selectedPrice.currency}`
    : '—';

  const [accountPhone,setAccountPhone]=useState('');
  const smsPhone=accountPhone||formData.phone;
  const sms=useRegistrationSms(smsPhone);

  useEffect(() => {
    async function init() {
      try {
        const [cList, pList] = await Promise.all([
          api.getCities().catch(() => []),
          api.getProfessions().catch(() => []),
        ]);
        setCities(cList);
        setProfessions(pList);
        if (cList.length > 0 && !formData.cityId) {
          setFormData((prev) => ({ ...prev, cityId: cList[0].id }));
        }
        if (api.getToken()) {
          try {
            const me = await api.getMe();
            if (me?.phone) {
              setAccountPhone(me.phone);
              setFormData((prev) => ({ ...prev, phone: me.phone }));
            }
          } catch {}
        }

        // Restore draft if server has saved state
        try {
          const myDraftRes = await api.getMyCraftsman();
          if (myDraftRes && myDraftRes.draft) {
            setStep(myDraftRes.draft.step || 1);
            const { bankAccount: _bankAccount, ...draftData } = myDraftRes.draft.data || {};
            setFormData((prev) => ({ ...prev, ...draftData }));
          }
        } catch {
          // Clean initial wizard step for new craftsmen
        }
      } catch (err) {
        console.error('Failed to init wizard:', err);
      }
    }
    init();
  }, []);

  useEffect(() => {
    setFinancialTermsAccepted(false);
    setPriceError('');
    if (!cityId || !professionId) { setPriceLoading(false); return; }
    let live=true;
    setPriceLoading(true);
    api.getCraftsmanRegistrationPrice(cityId,professionId).then(price=>{
      if(live)setRegistrationPrice({...price,scope});
    }).catch(()=>{
      if(!live)return;
      setRegistrationPrice(null);
      setPriceError(lang==='ka'?'რეგისტრაციის ტარიფი ვერ ჩაიტვირთა. განაახლეთ გვერდი.':lang==='ru'?'Не удалось загрузить тариф. Обновите страницу.':'Could not load the registration price. Refresh the page.');
    }).finally(()=>{if(live)setPriceLoading(false);});
    return ()=>{live=false;};
  }, [cityId,professionId,scope,lang,priceReload]);

  useEffect(() => {
    if (step !== 3 || !selectedPrice || selectedPrice.amountMinor === 0) return;
    let cancelled = false;
    api.getPaymentProviders().then(providers => {
      if (!cancelled) setPaymentProviders(providers);
    }).catch(() => {
      if (!cancelled) setPaymentProviders([]);
    });
    return () => { cancelled = true; };
  }, [step, selectedPrice?.amountMinor]);

  useOnPageRefresh(() => {
    if (loading || priceLoading) return;
    void api.getCities().then(setCities).catch(() => {});
    void api.getProfessions().then(setProfessions).catch(() => {});
    setPriceReload(v=>v+1);
  });

  // Server-side draft auto-save (§4.2 & §6.3)
  const autoSaveDraft = async (newStep: number, updatedData: any) => {
    if (!api.getToken()) return;
    try {
      const {password: _password, bankAccount:_bankAccount, ...draftFields} = updatedData;
      await api.saveDraft(newStep, draftFields);
    } catch (err) {
      console.warn('Draft auto-save warning:', err);
    }
  };

  const handleNext = () => {
    setErrorMsg('');
    // Autofill can update DOM controls without a React change event.
    const details = step === 1 ? {
      ...formData,
      phone: api.getToken() ? formData.phone : (document.getElementById('craftsman-register-phone') as HTMLInputElement | null)?.value ?? formData.phone,
      password: (document.getElementById('craftsman-register-password') as HTMLInputElement | null)?.value ?? formData.password,
    } : formData;
    if (step === 1) {
      if (!details.name.trim()) {
        setErrorMsg(lang === 'ka' ? 'შეიყვანეთ სახელი ან აირჩიეთ ნიკნეიმი' : lang === 'ru' ? 'Введите имя или выберите никнейм' : 'Enter your name');
        return;
      }
      if (!details.phone || details.phone.trim().length < 8) {
        setErrorMsg(lang === 'ka' ? 'შეიყვანეთ ვალიდური ტელეფონის ნომერი (მინ. 8 ციფრი)' : 'Enter valid phone number');
        return;
      }
      if (!api.getToken() && (!details.password || details.password.length < 12)) {
        setErrorMsg(lang === 'ka' ? 'პაროლი უნდა შედგებოდეს მინიმუმ 12 სიმბოლოსგან' : 'Password must be at least 12 characters');
        return;
      }
      if (!formData.cityId || !formData.professionId) {
        setErrorMsg(lang === 'ka' ? 'აირჩიეთ ქალაქი და პროფესია' : 'Select city and profession');
        return;
      }
    }

    const nextStep = step + 1;
    if(step===1)setFormData(details);
    setStep(nextStep);
    autoSaveDraft(nextStep, details);
  };

  const handleSubmit = async () => {
    if (loading) return;
    setErrorMsg('');
    if (sms.enabled && !sms.proof) return;
    if (!selectedPrice || priceLoading) {
      setErrorMsg(priceError || (lang === 'ka' ? 'რეგისტრაციის ტარიფი ჯერ არ ჩაიტვირთა' : lang === 'ru' ? 'Тариф регистрации ещё не загружен' : 'Registration price has not loaded yet'));
      return;
    }
    try {
      setLoading(true);
      const currentPrice=await api.getCraftsmanRegistrationPrice(cityId,professionId);
      if(currentPrice.amountMinor!==selectedPrice.amountMinor){setRegistrationPrice({...currentPrice,scope});setFinancialTermsAccepted(false);setErrorMsg(priceChangedMessage);return;}
      if(!isFreeRegistration&&!/^GE\d{2}[A-Z0-9]{18}$/.test(formData.bankAccount.toUpperCase().replace(/\s/g,''))){setErrorMsg(lang==='ka'?'შეიყვანეთ თქვენი საბანკო ანგარიშის ნომერი (IBAN).':lang==='ru'?'Укажите ваш банковский счёт (IBAN).':'Enter your bank account number (IBAN).');return;}
      const providers = isFreeRegistration ? [] : await api.getPaymentProviders();
      const providerId = providers[0]?.id;
      if (!isFreeRegistration) {
        setPaymentProviders(providers);
        if (!providerId) {
          setErrorMsg(lang === 'ka'
            ? 'ონლაინ გადახდა ჯერ ხელმისაწვდომი არ არის. ანგარიში არ შეიქმნება, სანამ გადახდა არ დადასტურდება.'
            : lang === 'ru'
              ? 'Онлайн-оплата пока недоступна. Аккаунт не будет создан до подтверждения платежа.'
              : 'Online payment is not available yet. The account will not be created until payment is confirmed.');
          return;
        }
      }
      const payload = {
        ...formData,
        ...(sms.proof?{registrationSmsProof:sms.proof}:{}),
        paid: !isFreeRegistration,
        expectedAmountMinor: selectedPrice.amountMinor,
        ...(isFreeRegistration ? {} : { providerId, checkoutProof: getBogRegistrationProof(), financialTermsAccepted, financialTermsVersion: FINANCIAL_TERMS_VERSION }),
        photos: formData.photoUrl.trim() ? [{ url: formData.photoUrl.trim() }] : [],
      };

      if (sms.proof) sms.submitted();
      if (api.getToken()) {
        const res = await api.registerCraftsman(payload);
        if (redirectToBog(res)) return;
      } else {
        const res = await api.directRegisterCraftsman(payload);
        if (redirectToBog(res)) return;
        if (res.sessionEstablished !== true) throw new Error('Sign-in was not confirmed. Please refresh and sign in.');
        api.setBrowserSession(true);
      }
      onComplete();
    } catch (err: any) {
      if(err.code?.startsWith('REFERRAL_')){setStep(3);setErrorMsg(referralError(lang,err.code));return;}
      if(err.code==='REGISTRATION_PRICE_CHANGED'){setPriceReload(v=>v+1);setErrorMsg(priceChangedMessage);return;}
      if(err.code==='NICKNAME_TAKEN'){setStep(1);setErrorMsg(nameChoiceCopy[lang].taken);return;}
      sms.handleError(err);
      setErrorMsg(registrationSmsError(lang,err) ?? (err.code === 'BOG_ORDER_REJECTED'
        ? (lang === 'ka' ? 'გადახდა ვერ შესრულდა. სცადეთ ხელახლა ან დაუკავშირდით მხარდაჭერას.' : lang === 'ru' ? 'Не удалось выполнить оплату. Повторите попытку или обратитесь в поддержку.' : 'Payment could not be completed. Retry or contact support.')
        : err.code === 'PAYMENT_PROVIDER_NOT_READY' || err.code === 'PAYMENT_PROVIDER_UNAVAILABLE'
        ? (lang === 'ka'
          ? 'ონლაინ გადახდა ამჟამად მიუწვდომელია. ანგარიში არ შექმნილა; სცადეთ მოგვიანებით.'
          : lang === 'ru'
            ? 'Онлайн-оплата сейчас недоступна. Аккаунт не создан; попробуйте позже.'
            : 'Online payment is currently unavailable. No account was created; please try again later.')
        : (err.message || 'Registration failed')));
    } finally {
      setLoading(false);
    }
  };

  return localizeTree(lang, (
    <div className="mb-registration mb-standard-registration flex-1 flex flex-col p-4 pb-20 justify-between animate-fade-in text-slate-100" data-step={step}>
      <div>
        <div className="mb-registration-step flex items-center justify-between mb-3">
          <div className="flex items-center gap-2">
            <span className="text-xs font-bold text-amber-400 bg-amber-500/10 px-2.5 py-1 rounded-lg border border-amber-500/30">
              {lang === 'ka' ? `ნაბიჯი ${step} / 3` : `Step ${step} / 3`}
            </span>
            <span className="text-xs font-semibold text-slate-300">
              {step === 1 && (lang === 'ka' ? 'პირადი მონაცემები' : 'Personal Info')}
              {step === 2 && (lang === 'ka' ? 'სამუშაო გრაფიკი' : 'Working Hours')}
              {step === 3 && (isFreeRegistration
                ? (lang === 'ka' ? 'უფასო რეგისტრაცია' : lang === 'ru' ? 'Бесплатная регистрация' : 'Free registration')
                : lang === 'ka' ? `გამოწერა (${registrationPriceLabel})` : lang === 'ru' ? `Подписка (${registrationPriceLabel})` : `Subscription (${registrationPriceLabel})`)}
            </span>
          </div>
          {step === 1 && <a href={policyPath('privacy')} target="_blank" rel="noopener noreferrer"
            aria-label={servicePolicies[lang].privacy + ' (' + servicePolicies[lang].newTab + ')'}
            className="inline-flex min-h-6 shrink-0 items-center ps-1 text-[11px] underline underline-offset-2 focus-visible:outline-2 focus-visible:outline-current">
            {{ka:'მონაცემთა დაცვა',ru:'О данных',en:'Privacy'}[lang]}
          </a>}
          {step > 1 && (
            <button
              type="button"
              onClick={() => setStep(step - 1)}
              className="text-xs text-slate-400 hover:text-amber-400 flex items-center gap-1 transition-colors px-2.5 py-1 rounded-lg bg-slate-900 border border-slate-800 hover:border-amber-500/40"
            >
              <ArrowLeft className="w-3.5 h-3.5 text-amber-400" />
              <span>{lang === 'ka' ? 'წინა ნაბიჯი' : 'Prev Step'}</span>
            </button>
          )}
        </div>

        {/* Progress Bar */}
        <div className="mb-registration-progress w-full bg-slate-800 h-1.5 rounded-full overflow-hidden mb-6">
          <div
            className="bg-amber-500 h-full transition-all duration-300 rounded-full"
            style={{ width: `${(step / 3) * 100}%` }}
          />
        </div>

        {step !== 1 && <h2 className="mb-registration-title text-xl font-black text-white mb-1">
          {step === 2 && (lang === 'ka' ? 'სამუშაო საათები და პარამეტრები' : 'Working Hours & Settings')}
          {step === 3 && (isFreeRegistration
            ? (lang === 'ka' ? 'უფასო რეგისტრაცია (6 თვე)' : lang === 'ru' ? 'Бесплатная регистрация (6 месяцев)' : 'Free registration (6 months)')
            : lang === 'ka'
              ? `გამოწერის გადახდა (${registrationPriceLabel} / 6 თვე)`
              : lang === 'ru'
                ? `Оплата подписки (${registrationPriceLabel} / 6 месяцев)`
                : `Subscription payment (${registrationPriceLabel} / 6 months)`)}
        </h2>}

        {errorMsg && (
          <div className="bg-rose-500/10 border border-rose-500/30 rounded-xl p-3 flex items-center gap-2 text-xs text-rose-300 mb-4">
            <AlertCircle className="w-4 h-4 shrink-0 text-rose-400" />
            <span>{errorMsg}</span>
          </div>
        )}

        {/* Step 1: Personal Info & Profession & Photo */}
        {step === 1 && (
          <div className="mb-registration-fields space-y-4">
            <div className="mb-registration-identity grid gap-2">
              <div className="space-y-1.5">
                <CraftsmanNameChoices lang={lang} onSelect={name=>setFormData(previous=>({...previous,name}))}/>
                <input
                  aria-label={lang==='ka'?'სახელი ან ნიკნეიმი':lang==='ru'?'Имя или никнейм':'Name or nickname'}
                  type="text"
                  value={formData.name}
                  onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                  placeholder={lang==='ka'?'სახელი ან ნიკნეიმი':lang==='ru'?'Имя или никнейм':'Name or nickname'}
                  className="w-full bg-slate-900 border border-slate-700 rounded-xl px-4 py-2.5 text-sm text-white focus:outline-none focus:border-amber-500"
                  required
                />
              </div>
              <div className="space-y-1.5">
                <label className="text-[11px] font-medium text-slate-400 px-1">
                  {t.city} *
                </label>
                <select
                  value={formData.cityId}
                  onChange={(e) => setFormData({ ...formData, cityId: e.target.value })}
                  className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2.5 text-xs text-white focus:outline-none focus:border-amber-500"
                >
                  {cities.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <label htmlFor="craftsman-register-phone" className="text-[11px] font-medium text-slate-400 px-1">
                  {t.phoneInput} *
                </label>
                <div className="relative">
                  <input
                    id="craftsman-register-phone" name="username" type="tel" inputMode="tel" autoComplete="username" autoCapitalize="none"
                    value={formData.phone}
                    onChange={(e) => setFormData({ ...formData, phone: e.target.value })}
                    placeholder="+995599000000"
                    disabled={!!api.getToken()}
                    className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2.5 text-xs text-white font-mono focus:outline-none focus:border-amber-500 disabled:opacity-60"
                    required
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <label htmlFor="craftsman-register-password" className="text-[11px] font-medium text-slate-400 px-1">
                  {t.setPassword} *
                </label>
                <div className="relative mb-registration-password-inline">
                  <input
                    id="craftsman-register-password" name="password" autoComplete="new-password" autoCapitalize="none" spellCheck={false}
                    type={showPassword ? 'text' : 'password'}
                    defaultValue={formData.password}
                    onChange={(e) => setFormData({ ...formData, password: e.target.value })}
                    minLength={12}
                    placeholder="••••••••"
                    className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2.5 text-xs text-white font-mono focus:outline-none focus:border-amber-500"
                    required={!api.getToken()}
                  />
                  <RegistrationPasswordToggle lang={lang} fieldId="craftsman-register-password" label={t.setPassword} iconOnly
                    visible={showPassword} onToggle={()=>setShowPassword(value=>!value)}/>
                </div>
              </div>
            </div>

            <div className="mb-registration-profession">
              <ProfessionPicker
                professions={professions}
                value={formData.professionId}
                onChange={(professionId) => setFormData((prev) => ({ ...prev, professionId }))}
                label={`${t.profession} *`}
                ariaLabel={t.profession}
                placeholder={t.selectProfession}
                allLabel={t.allProfessions}
                searchPlaceholder={t.searchProfession}
                noResultsLabel={t.noProfessionMatch}
                closeLabel={t.close}
                labelClassName="px-1 text-sm font-medium text-slate-300"
                buttonClassName="min-h-14 rounded-xl border-slate-700 bg-slate-900 px-3 py-2.5 text-lg"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-[11px] font-medium text-slate-400 px-1">
                {t.description}
              </label>
              <textarea
                value={formData.description}
                onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                rows={3}
                placeholder="აღწერეთ თქვენი გამოცდილება, სერვისები და პირობები..."
                className="w-full bg-slate-900 border border-slate-700 rounded-xl px-4 py-2 text-xs text-white focus:outline-none focus:border-amber-500 resize-none"
              />
            </div>

            <div className="mb-registration-photo space-y-1.5">
              <label className="text-[11px] font-medium text-slate-400 px-1 flex items-center justify-between">
                <span>პროფილის ფოტოს URL</span>
                <span className="text-amber-400 font-bold text-[10px]">მაქსიმუმ 1 ფოტო</span>
              </label>
              <input
                type="url"
                value={formData.photoUrl}
                onChange={(e) => setFormData({ ...formData, photoUrl: e.target.value })}
                className="w-full bg-slate-900 border border-slate-700 rounded-xl px-4 py-2 text-xs text-white focus:outline-none focus:border-amber-500 font-mono"
              />
              {formData.photoUrl.trim() && (
                <div className="w-16 h-16 rounded-xl overflow-hidden border border-slate-700 mt-2">
                  <img src={photoPreviewUrl(formData.photoUrl)} alt="Preview" className="w-full h-full object-cover" />
                </div>
              )}
            </div>
          </div>
        )}

        {/* Step 2: Working Hours & Phone Visibility */}
        {step === 2 && (
          <div className="space-y-4">
            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 flex items-center justify-between">
              <div>
                <span className="text-xs font-bold text-white block">
                  {t.phoneVisibility}
                </span>
                <span className="text-[11px] text-slate-400 block max-w-[220px]">
                  {t.phoneVisibilityDesc}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setFormData({ ...formData, phoneVisible: !formData.phoneVisible })}
                className={`w-12 h-6 rounded-full transition-colors relative p-0.5 ${
                  formData.phoneVisible ? 'bg-emerald-500' : 'bg-slate-700'
                }`}
              >
                <div
                  className={`w-5 h-5 rounded-full bg-white transition-transform ${
                    formData.phoneVisible ? 'translate-x-6' : 'translate-x-0'
                  }`}
                />
              </button>
            </div>

            <div className="space-y-2">
              <label className="text-[11px] font-medium text-slate-400 px-1">
                {t.workingHours}
              </label>
              <div className="grid grid-cols-2 gap-2 text-xs">
                <div className="p-2.5 bg-slate-900 border border-slate-800 rounded-xl">
                  <span className="text-slate-400 block text-[10px]">ორშაბათი - პარასკევი</span>
                  <span className="font-semibold text-white">09:00 - 18:00</span>
                </div>
                <div className="p-2.5 bg-slate-900 border border-slate-800 rounded-xl">
                  <span className="text-slate-400 block text-[10px]">შაბათი</span>
                  <span className="font-semibold text-white">10:00 - 15:00</span>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Step 3: Subscription Payment (§3.11, §4.2, §24) */}
        {step === 3 && (
          <div className="mb-registration-subscription space-y-4">
            <ReferralRegistrationField lang={lang} value={formData.referralCode} onChange={referralCode=>setFormData(previous=>({...previous,referralCode}))}/>
            {priceError && <div className="rounded-xl border border-rose-500/30 bg-rose-950/30 p-3 text-xs text-rose-300">{priceError}</div>}
            {isFreeRegistration && <div className="mb-registration-notice flex items-center gap-2 rounded-xl border border-sky-500/30 bg-sky-950/30 p-3 text-xs text-sky-200">
              <ShieldCheck className="h-4 w-4 shrink-0" />
              <span>{lang === 'ka'
                  ? 'ტარიფი 0 ლარია: რეგისტრაცია უფასოა და საბანკო გადახდა არ შესრულდება.'
                  : lang === 'ru'
                    ? 'Тариф составляет 0 GEL: регистрация бесплатна, банковская операция не выполняется.'
                    : 'The price is 0 GEL: registration is free and no bank payment will be made.'}</span>
            </div>}
            <div className="mb-registration-summary bg-gradient-to-br from-amber-500/20 via-slate-900 to-slate-900 border border-amber-500/40 rounded-3xl p-5 shadow-lg space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold uppercase tracking-wider text-amber-400">
                  {isFreeRegistration?(lang === 'ka' ? 'ხელოსნის 6-თვიანი გამოწერა' : lang === 'ru' ? 'Размещение мастера на 6 месяцев' : '6-Month Craftsman Listing'):(lang==='ka'?'განთავსება — 180 დღე':lang==='ru'?'Размещение — 180 дней':'Listing — 180 days')}
                </span>
                <span className="text-lg font-black text-white font-mono">
                  {registrationPriceLabel}
                </span>
              </div>
              {isFreeRegistration&&<>
              <p className="text-xs text-slate-300 leading-relaxed">
                {lang === 'ka'
                  ? 'გამოწერა მოიცავს 180 დღიან ხილვადობას "სხვა ხელოსნების" სიაში თქვენი ქალაქისა და პროფესიის მიხედვით.'
                  : lang === 'ru'
                    ? 'Подписка включает 180 дней видимости в списке «Другие мастера» для выбранных города и профессии.'
                    : 'Subscription covers 180 days of visibility in the "Other craftsmen" list for your city and profession.'}
              </p>
              <div className="flex items-center gap-2 text-[11px] text-emerald-400 bg-emerald-950/40 p-2.5 rounded-xl border border-emerald-500/30">
                <ShieldCheck className="w-4 h-4 shrink-0" />
                <span>
                  {lang === 'ka'
                    ? 'გარანტირებული 180 დღე (სერვერული ტაიმერი). განახლება შესაძლებელია ნებისმიერ დროს.'
                    : lang === 'ru'
                      ? 'Гарантированные 180 дней (таймер сервера). Продлить можно в любое время.'
                      : 'Guaranteed 180 days server timer. Can be renewed anytime.'}
                </span>
              </div>
              </>}
            </div>

            {!isFreeRegistration && selectedPrice && paymentProviders.length === 0 && (
              <p className="rounded-xl border border-amber-500/20 bg-amber-500/5 p-3 text-xs text-amber-200">
                {lang === 'ka' ? 'გადახდის მეთოდი ჯერ არ არის ხელმისაწვდომი.' : lang === 'ru' ? 'Способ оплаты пока недоступен.' : 'No payment method is available yet.'}
              </p>
            )}
            {!isFreeRegistration && <label className="block min-w-0 space-y-1 rounded-xl border-2 border-slate-500 bg-slate-50 p-3 text-sm text-slate-950">
              <span>{lang==='ka'?'საბანკო ანგარიშის ნომერი (IBAN)':lang==='ru'?'Банковский счёт (IBAN)':'Bank account number (IBAN)'}</span>
              <input name="bankAccount" required autoComplete="off" autoCapitalize="characters" spellCheck={false} maxLength={32} value={formData.bankAccount} onChange={e=>setFormData(old=>({...old,bankAccount:e.target.value.toUpperCase().replace(/\s/g,'')}))} className="min-h-11 w-full min-w-0 rounded-xl border-2 border-slate-500 bg-white p-3 text-base text-slate-950"/>
              <span className="block break-words text-xs">{lang==='ka'?'საქართველოში არსებული ნებისმიერი ბანკის თქვენი IBAN.':lang==='ru'?'Ваш IBAN любого банка Грузии.':'Your IBAN from any bank in Georgia.'}</span>
            </label>}
            {!isFreeRegistration && <div className="rounded-xl border border-slate-700 bg-slate-900 p-3 text-xs text-slate-300 space-y-2">
              <button type="button" onClick={onOpenFinancialTerms} className="text-amber-400 underline text-left">{lang === 'ka' ? 'გადახდისა და დაბრუნების სრული წესები' : lang === 'ru' ? 'Полные правила оплаты и возврата' : 'Full payment and refund terms'}</button>
              <label className="flex items-center gap-2 text-slate-200">
                <input type="checkbox" checked={financialTermsAccepted} onChange={event => setFinancialTermsAccepted(event.target.checked)} className="accent-amber-400" />
                {lang === 'ka' ? 'გავეცანი გადახდისა და დაბრუნების წესებს და ვეთანხმები' : lang === 'ru' ? 'Я ознакомился с правилами оплаты и возврата и согласен с ними' : 'I have read and agree to the payment and refund terms'}
              </label>
            </div>}
          </div>
        )}
      </div>

      {/* Action Buttons */}
      <div className="mb-registration-actions pt-6 space-y-2">
        {step < 3 ? (
          <button
            type="button"
            onClick={handleNext}
            className="w-full bg-gradient-to-r from-amber-500 to-amber-600 hover:from-amber-400 text-slate-950 font-bold py-3.5 px-4 rounded-xl shadow-lg flex items-center justify-center gap-2 text-sm transition-all active:scale-[0.98]"
          >
            <span>{t.next}</span>
          </button>
        ) : (
          <div className="space-y-2">
            {sms.enabled&&<RegistrationSmsControl key={smsPhone} lang={lang} phone={smsPhone} purpose="craftsman" proof={sms.proof} onProof={sms.setProof} disabled={loading}/>}
            <button
              type="button"
              onClick={handleSubmit}
            aria-busy={loading}
            disabled={(!isFreeRegistration&&!/^GE\d{2}[A-Z0-9]{18}$/.test(formData.bankAccount)) || (sms.enabled&&!sms.proof) || loading || priceLoading || !selectedPrice || (!isFreeRegistration && (!paymentAvailable || !financialTermsAccepted))}
              className="w-full bg-gradient-to-r from-emerald-500 to-emerald-600 hover:from-emerald-400 text-slate-950 font-bold py-3.5 px-4 rounded-xl shadow-lg flex items-center justify-center gap-2 text-sm transition-all active:scale-[0.98] disabled:opacity-50"
            >
              {loading ? (
                <div className="w-5 h-5 border-2 border-slate-950 border-t-transparent rounded-full animate-spin" />
              ) : (
                <>
                  <Check className="w-4 h-4 stroke-[3]" />
                  <span>{isFreeRegistration
                    ? (lang === 'ka' ? 'უფასო რეგისტრაცია და აქტივაცია' : lang === 'ru' ? 'Бесплатная регистрация и активация' : 'Register free and activate')
                    : lang === 'ka'
                      ? `გადახდა (${registrationPriceLabel}) და აქტივაცია`
                      : lang === 'ru'
                        ? `Оплатить (${registrationPriceLabel}) и активировать`
                        : `Pay (${registrationPriceLabel}) and activate`}</span>
                </>
              )}
            </button>

          </div>
        )}

        {/* Already registered? Login */}
        <div className="pt-2 text-center border-t border-slate-800">
          <button
            type="button"
            onClick={onCancel}
            className="text-xs text-amber-400 hover:underline font-semibold"
          >
            {t.alreadyRegistered} {t.signIn}
          </button>
        </div>
      </div>
    </div>
  ));
};

export const RegistrationWizard:React.FC<RegistrationWizardProps>=(props)=>{
  const [guidedStep,setGuidedStep]=usePhoneView('guided-registration-step',window.history.state?.mbGuidedRegistration===true?0:-1);
  const [initialData,setInitialData]=useState<Record<string,unknown>>({});
  useGrowthStep('craft_guided_step',guidedStep+1,guidedStep>=0&&!api.getToken());
  const c=guidedCopy[props.lang];
  useEffect(()=>{window.history.replaceState({...window.history.state,mbGuidedRegistration:guidedStep>=0},'');},[guidedStep]);
  return guidedStep>=0?<GuidedRegistration lang={props.lang} step={guidedStep} onStep={setGuidedStep}
    onComplete={props.onComplete} onLogin={props.onLogin||props.onCancel}
    onStandard={fields=>{setInitialData(transferableRegistrationFields(fields));setGuidedStep(-1,true);props.onStepChange?.(1);}}/>
    :<div className="mb-standard-registration-layout"><button type="button" disabled={!!api.getToken()} onClick={()=>setGuidedStep(0)} className="mb-standard-registration-switch m-3 min-h-12 rounded-xl border border-cyan-400 bg-cyan-950 px-4 py-3 text-base font-bold text-cyan-100 disabled:hidden">{c.start}</button><StandardRegistrationWizard {...props} initialData={initialData}/></div>;
};


