import {AccountingAccountField} from '../components/AccountingAccountField.js';
import { SuperAdminCraftsmanPricing, craftsmanPricingTitles, craftsmanPricingSections } from '../components/SuperAdminCraftsmanPricing.js';
import {RegistrationSmsAdmin} from '../components/RegistrationSms.js';
import {GrowthAnalyticsPanel} from '../components/GrowthAnalyticsPanel.js';
import {activeCardColor,useCardColorClock} from '../components/cardColorClock.js';
import {CardColorAdmin} from '../components/CardColor.js';
import { useCraftsmanPresenceCards } from '../craftsmanSitePresence.js';
import { CraftsmanPresenceIndicator } from '../components/CraftsmanPresenceIndicator.js';
import { usePageRefresh } from '../pageRefresh.js';
import { MobileBack, usePhoneDismiss, usePhoneView } from '../mobileBack.js';
import {CraftsmanBlockModeOptions} from '../components/CraftsmanBlockModeOptions.js';
import {CraftsmanBlockRecord} from '../components/CraftsmanBlockRecord.js';
import { formatLocalizedDate, formatLocalizedDateTime, localizeTree } from '../i18n.js';
import React, { useState, useEffect, useRef, useContext } from 'react';
import { FinancialCasesAdmin } from './FinancialCasesAdmin.js';
import { SuperAdminCraftsmanContact } from '../components/SuperAdminCraftsmanContact.js';
import {AdministratorAssistant} from '../components/AdministratorAssistant.js';
import { StaffGroupChat } from '../components/StaffGroupChat.js';
import { Shield, Users, DollarSign, BarChart3, FileText, AlertOctagon, Lock, Unlock, Trash2, Ban, CheckCircle, RefreshCw, X, PhoneCall, Search, ArrowLeft } from 'lucide-react';
import { translations } from '../i18n.js';
import { Language, User, Analytics, AiReport, AdminTop15Member } from '../types.js';
import { api, type AccessBlockMode } from '../api.js';

const crmPlacementText = {
  ka: { outside: 'TOP 15-ის გარეშე', active: 'TOP 15 აქტიურია', listing: 'ჩვეულებრივი განთავსება', days: 'დღე', none: 'აქტიური ვადა არ არის' },
  ru: { outside: 'Без TOP 15', active: 'TOP 15 активен', listing: 'Обычное размещение', days: 'дн.', none: 'Нет активного срока' },
  en: { outside: 'Not in TOP 15', active: 'TOP 15 active', listing: 'Standard listing', days: 'd', none: 'No active term' },
};

function remainingCrmTime(expiresAt: string | null | undefined, now: number, daysLabel: string) {
  const milliseconds = Date.parse(expiresAt ?? '') - now;
  if (!Number.isFinite(milliseconds) || milliseconds <= 0) return null;
  const seconds = Math.ceil(milliseconds / 1000);
  const days = Math.floor(seconds / 86400);
  const clock = [Math.floor(seconds / 3600) % 24, Math.floor(seconds / 60) % 60, seconds % 60]
    .map(value => String(value).padStart(2, '0')).join(':');
  return days ? `${days} ${daysLabel} ${clock}` : clock;
}

const reportFieldLabels: Record<string, string> = {
  title: 'სათაური',
  summary: 'შეჯამება',
  overview: 'მიმოხილვა',
  description: 'აღწერა',
  suggestions: 'რეკომენდაციები',
  recommendations: 'რეკომენდაციები',
  activeSlots: 'აქტიური Top 15 წევრობები',
  totalCraftsmen: 'ხელოსნების რაოდენობა',
  estimatedMonthlyRevenueGEL: 'სავარაუდო თვიური შემოსავალი (₾)',
  refundCount: 'თანხის დაბრუნებები',
  ledgerHealth: 'გადახდების სტატუსი',
  uptime: 'მუშაობის დრო',
  dbLatencyMs: 'ბაზის პასუხის დრო (ms)',
  errorRate: 'შეცდომების წილი',
  activeSessions: 'აქტიური სესიები',
  craftsmanId: 'ხელოსნის ID',
  craftsmanName: 'ხელოსნის სახელი',
  phone: 'ტელეფონი',
  messageSnippet: 'შეტყობინება',
  disputeStatus: 'დავის სტატუსი',
  aiAssessment: 'AI შეფასება',
};

const legacyGeorgianReportText: Record<string, string> = {
  'Autonomous Financial Audit': 'ფინანსური ანგარიში',
  'Autonomous System Optimization Advice': 'სისტემის გაუმჯობესების რეკომენდაციები',
  'System Health & Latency Metric': 'სისტემის მდგომარეობის ანგარიში',
  'PERFECT': 'გამართული',
  'PENDING_HUMAN_REVIEW': 'ადამიანის განხილვას ელოდება',
  'Consider introducing holiday weekend discounts on select craft categories.': 'განიხილე ფასდაკლება ხელოსნების შერჩეულ კატეგორიებზე დღესასწაულების პერიოდში.',
  'SMS verification latency is nominal across Magti and Silknet networks.': 'გადაამოწმე SMS შეტყობინებების მიწოდების დრო ყველა ოპერატორთან.',
  'Recommend keeping 6-month Configuration Lock active for uncompromised runtime integrity.': 'შეინარჩუნე კონფიგურაციის დაბლოკვა უსაფრთხოების წესების შესაბამისად.',
};

function readableReportText(value: unknown): string {
  if (value === null || value === undefined) return '—';
  if (typeof value === 'boolean') return value ? 'დიახ' : 'არა';
  if (typeof value === 'number') return value.toLocaleString('ka-GE');
  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (!trimmed) return '—';
    if (/^\s*[{[]/.test(trimmed)) {
      try { return readableReportText(JSON.parse(trimmed)); } catch { /* display as text below */ }
    }
    if (legacyGeorgianReportText[trimmed]) return legacyGeorgianReportText[trimmed];
    if (!/[\u10A0-\u10FF]/.test(trimmed) && /[A-Za-z]{3}/.test(trimmed)) {
      return 'ძველი ანგარიშის ეს ტექსტი ქართულად არ არის შენახული.';
    }
    return trimmed;
  }
  if (Array.isArray(value)) {
    return value.map(item => readableReportText(item)).filter(Boolean).join('\n');
  }
  if (typeof value === 'object') {
    const fields = Object.entries(value as Record<string, unknown>)
      .filter(([key]) => !['generatedBy', 'type', 'format'].includes(key))
      .map(([key, item]) => {
        const label = reportFieldLabels[key] || 'დამატებითი ინფორმაცია';
        return label + ': ' + readableReportText(item);
      });
    return fields.join('\n');
  }
  return String(value);
}

function reportTypeLabel(type: string, lang: Language): string {
  const labels: Record<string, Record<Language, string>> = {
    ACCOUNTING: { ka: 'ფინანსური ანგარიში', ru: 'Финансовый отчёт', en: 'Financial report' },
    RECOMMENDATIONS: { ka: 'რეკომენდაციები', ru: 'Рекомендации', en: 'Recommendations' },
    HEALTH: { ka: 'სისტემის მდგომარეობა', ru: 'Состояние системы', en: 'System health' },
    DISPUTE: { ka: 'დავა', ru: 'Спор', en: 'Dispute' },
  };
  return labels[type]?.[lang] || labels.RECOMMENDATIONS[lang];
}

const ReadableReportContent: React.FC<{ content: unknown }> = ({ content }) => (
  <div className="bg-slate-950 p-3 rounded-xl border border-slate-800/80 text-[12px] leading-relaxed text-slate-200 whitespace-pre-wrap break-words">
    {readableReportText(content)}
  </div>
);

interface AdminDashboardProps {
  lang: Language;
  currentUser: User;
  onOpenSuperAdmin: () => void;
  onUserUpdated?: (user: User) => void;
  onBack?: () => void;
  restaurantPanel?: React.ReactNode;
  onEventsFocus?: (focused:boolean,close?:()=>void)=>void;
  eventPanel?: React.ReactNode;
}

export const AdminDashboard: React.FC<AdminDashboardProps> = ({
  lang,
  currentUser,
  onOpenSuperAdmin,
  onUserUpdated,
  onBack,
  restaurantPanel,
  onEventsFocus,
  eventPanel,
}) => {
  const t = translations[lang] || translations.ka;
  const isSuperAdmin = currentUser.roles.includes('SUPER_ADMIN');
  const isStaffAdmin = currentUser.roles.includes('ADMIN') && !isSuperAdmin;
  const adminShareLabel = lang === 'ka' ? 'ხელფასი კომპანიის მოგებიდან,  მოიწვიე ხელოსნები, ხელფასიც გაიზრდება' : lang === 'ru' ? 'Назначенная вам доля компании' : 'Your assigned company share';
  const adminShareMissing = lang === 'ka' ? 'წილი მინიჭებული არ არის' : lang === 'ru' ? 'Доля не назначена' : 'No share assigned';

  const refreshVersion = usePageRefresh();
  const [storedTab, setActiveTab] = usePhoneView<'craftsmen' | 'prices' | 'tariffs' | 'listing' | 'top15-settings' | 'analytics' | 'reports' | 'top15' | 'restaurants' | 'events' | 'menu' | 'finance' | 'registration-sms' | keyof typeof craftsmanPricingTitles>(
    'admin-tab', isSuperAdmin ? 'menu' : 'analytics', {closeAtInitial:isSuperAdmin}
  );
  // A legacy super-admin prices history entry opens the consolidated menu.
  const activeTab = isSuperAdmin && (storedTab === 'prices' || storedTab === 'listing' || storedTab === 'top15-settings') ? 'tariffs' : storedTab;
  // Keep this editor mounted while the same administrator changes cabinet tabs.
  // Unsaved details stay in memory only; they are not kept across accounts.
  const [openedEventDirectory,setOpenedEventDirectory]=useState(false);
  useEffect(()=>{
    if(!eventPanel)setOpenedEventDirectory(false);
    else if(activeTab==='events')setOpenedEventDirectory(true);
  },[activeTab,Boolean(eventPanel)]);

  const isPricingSection = (value: typeof activeTab): value is keyof typeof craftsmanPricingTitles =>
    craftsmanPricingSections.some(section=>section===value);
  const activePricingSection = isPricingSection(activeTab);
  const tariffsOpen = activeTab === 'tariffs' || activePricingSection;
  const phoneNavigation = useContext(MobileBack);
  const eventsOpen = Boolean(eventPanel) && activeTab==='events';
  const eventsTitle = lang==='ka'?'დასასვენებელი საცხოვრებლების მართვა':lang==='ru'?'Управление жильём для отдыха':'Holiday rental management';
  const eventsBack = lang==='ka'?'უკან':lang==='ru'?'Назад':'Back';
  const beforeEvents = useRef<typeof activeTab>('analytics');
  const closeEvents = useRef<()=>void>(()=>{});
  closeEvents.current = ()=>setActiveTab(beforeEvents.current,true);
  useEffect(()=>{
    onEventsFocus?.(eventsOpen,eventsOpen?()=>closeEvents.current():undefined);
    return ()=>{if(eventsOpen)onEventsFocus?.(false);};
  },[eventsOpen,onEventsFocus]);
  const openEvents = () => {
    if(activeTab!=='events')beforeEvents.current=activeTab;
    setActiveTab('events');
  };
  const [staffChatRequested, setStaffChatRequested] = useState(false);
  // StaffGroupChat updates its own history entry in the push handler. Leave
  // Events only after that write, so the two updates cannot overwrite each other.
  useEffect(()=>{
    if(!staffChatRequested)return;
    setStaffChatRequested(false);
    if(activeTab==='events')setActiveTab(beforeEvents.current,true);
  },[staffChatRequested,activeTab,setActiveTab]);
  const closePricingSection = () => {
    if (phoneNavigation) phoneNavigation.change('admin-tab', storedTab, 'tariffs', {dismiss:true});
    else setActiveTab('tariffs');
  };
  const selectCraftsmenSection = (section: typeof activeTab) => {
    if(section === 'tariffs' && activePricingSection){closePricingSection();return;}
    const next = activeTab === section ? 'menu' : section;
    setActiveTab(next, activeTab !== 'menu' && next !== 'menu');
  };
  const selectPricingSection = (section: keyof typeof craftsmanPricingTitles) => {
    if(activeTab === section){closePricingSection();return;}
    setActiveTab(section, activePricingSection);
  };
  const [analytics, setAnalytics] = useState<Analytics | null>(null);
  const [craftsmen, setCraftsmen] = useState<any[]>([]);
  const [prices, setPrices] = useState<any[]>([]);
  const [top15Rows, setTop15Members] = useState<AdminTop15Member[] | null>(null);
  const top15Members = top15Rows ?? [];
  const colorNow=useCardColorClock(top15Members);
  const crmTotal = isSuperAdmin && analytics !== null
    ? new Set(craftsmen.filter(c => c.status !== 'BLOCKED' && c.status !== 'DELETED').map(c => c.id)).size
    : null;
  const top15Total = isSuperAdmin && top15Rows !== null
    ? new Set(top15Rows.filter(m => Date.parse(m.expiresAt) > colorNow).map(m => m.craftsmanId)).size
    : null;
  const countLocale = lang === 'ka' ? 'ka-GE' : lang === 'ru' ? 'ru-RU' : 'en-US';
  const formatTotal = (total: number) => total.toLocaleString(countLocale);
  const coloredCraftsmen=new Map<string,string>();
  for(const member of top15Members){
    if(!activeCardColor(member.highlightUntil,colorNow))continue;
    const previous=coloredCraftsmen.get(member.craftsmanId);
    if(!previous||Date.parse(member.highlightUntil!)>Date.parse(previous))coloredCraftsmen.set(member.craftsmanId,member.highlightUntil!);
  }
  const presenceIds=[...new Set<string>(activeTab==='craftsmen'?craftsmen.map(c=>c.id):activeTab==='top15'?top15Members.map(m=>m.craftsmanId):[])].sort().join(',');
  const craftsmanPresence=useCraftsmanPresenceCards(presenceIds,currentUser.id,refreshVersion);
  const [reports, setReports] = useState<AiReport[]>([]);
  const [loading, setLoading] = useState(false);
  const [reportGenerating, setReportGenerating] = useState(false);
  const [deletingCraftsman, setDeletingCraftsman] = useState(false);
  const [craftsmanActionsInProgress, setCraftsmanActionsInProgress] = useState<Set<string>>(() => new Set());
  const [errorMsg, setErrorMsg] = useState('');
  const [successMsg, setSuccessMsg] = useState('');
  const [credentialAction, setCredentialAction] = useState<'phone' | 'password' | null>(null);
  const [credentialCurrentPassword, setCredentialCurrentPassword] = useState('');
  const [credentialNewPhone, setCredentialNewPhone] = useState(currentUser.phone);
  const [credentialNewPassword, setCredentialNewPassword] = useState('');
  const [credentialConfirmPassword, setCredentialConfirmPassword] = useState('');
  const [credentialSaving, setCredentialSaving] = useState(false);
  const [credentialError, setCredentialError] = useState('');
  const [credentialSuccess, setCredentialSuccess] = useState('');

  const securityText = {
    title: lang === 'ka' ? 'ანგარიშის უსაფრთხოება' : lang === 'ru' ? 'Безопасность аккаунта' : 'Account security',
    subtitle: lang === 'ka' ? 'შეცვალე ადმინისტრატორის ანგარიშის ტელეფონის ნომერი ან პაროლი.' : lang === 'ru' ? 'Измените номер телефона или пароль учётной записи администратора.' : 'Update the phone number or password for your administrator account.',
    phoneButton: lang === 'ka' ? 'ტელეფონის ნომრის შეცვლა' : lang === 'ru' ? 'Изменить номер телефона' : 'Change phone number',
    passwordButton: lang === 'ka' ? 'პაროლის შეცვლა' : lang === 'ru' ? 'Изменить пароль' : 'Change password',
    currentPhone: lang === 'ka' ? 'მიმდინარე ნომერი' : lang === 'ru' ? 'Текущий номер' : 'Current number',
    currentPassword: lang === 'ka' ? 'მიმდინარე პაროლი' : lang === 'ru' ? 'Текущий пароль' : 'Current password',
    newPhone: lang === 'ka' ? 'ახალი ტელეფონის ნომერი' : lang === 'ru' ? 'Новый номер телефона' : 'New phone number',
    newPassword: lang === 'ka' ? 'ახალი პაროლი (მინიმუმ 12 სიმბოლო)' : lang === 'ru' ? 'Новый пароль (не менее 12 символов)' : 'New password (at least 12 characters)',
    confirmPassword: lang === 'ka' ? 'გაიმეორე ახალი პაროლი' : lang === 'ru' ? 'Повторите новый пароль' : 'Confirm new password',
    save: lang === 'ka' ? 'შენახვა' : lang === 'ru' ? 'Сохранить' : 'Save',
    cancel: lang === 'ka' ? 'გაუქმება' : lang === 'ru' ? 'Отмена' : 'Cancel',
    phoneSuccess: lang === 'ka' ? 'ტელეფონის ნომერი განახლდა.' : lang === 'ru' ? 'Номер телефона обновлён.' : 'Phone number updated.',
    passwordSuccess: lang === 'ka' ? 'პაროლი განახლდა. სხვა აქტიური სესიები დაიხურა.' : lang === 'ru' ? 'Пароль обновлён. Остальные активные сеансы завершены.' : 'Password updated. Other active sessions were signed out.',
    wrongCurrentPassword: lang === 'ka' ? 'მიმდინარე პაროლი არასწორია.' : lang === 'ru' ? 'Неверный текущий пароль.' : 'The current password is incorrect.',
    invalidPhone: lang === 'ka' ? 'შეიყვანე სწორი ტელეფონის ნომერი.' : lang === 'ru' ? 'Введите корректный номер телефона.' : 'Enter a valid phone number.',
    phoneTaken: lang === 'ka' ? 'ეს ტელეფონის ნომერი უკვე გამოყენებულია.' : lang === 'ru' ? 'Этот номер телефона уже используется.' : 'This phone number is already in use.',
    phoneUnchanged: lang === 'ka' ? 'შეიყვანე მიმდინარე ნომრისგან განსხვავებული ნომერი.' : lang === 'ru' ? 'Введите номер, отличный от текущего.' : 'Enter a phone number different from the current one.',
    passwordMismatch: lang === 'ka' ? 'ახალი პაროლები ერთმანეთს არ ემთხვევა.' : lang === 'ru' ? 'Новые пароли не совпадают.' : 'The new passwords do not match.',
    passwordTooShort: lang === 'ka' ? 'პაროლი უნდა შეიცავდეს მინიმუმ 12 სიმბოლოს.' : lang === 'ru' ? 'Пароль должен содержать не менее 12 символов.' : 'The password must contain at least 12 characters.',
    passwordUnchanged: lang === 'ka' ? 'აირჩიე მიმდინარე პაროლისგან განსხვავებული პაროლი.' : lang === 'ru' ? 'Выберите пароль, отличный от текущего.' : 'Choose a password different from the current one.',
    genericError: lang === 'ka' ? 'ცვლილება ვერ შეინახა. სცადე ხელახლა.' : lang === 'ru' ? 'Не удалось сохранить изменения. Попробуйте ещё раз.' : 'Could not save the change. Please try again.',
  };

  const openCredentialForm = (action: 'phone' | 'password') => {
    setCredentialAction(action);
    setCredentialCurrentPassword('');
    setCredentialNewPhone(currentUser.phone);
    setCredentialNewPassword('');
    setCredentialConfirmPassword('');
    setCredentialError('');
    setCredentialSuccess('');
  };

  const closeCredentialForm = () => {
    setCredentialAction(null);
    setCredentialCurrentPassword('');
    setCredentialNewPassword('');
    setCredentialConfirmPassword('');
    setCredentialError('');
  };

  const handleCredentialSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!credentialAction || credentialSaving) return;
    setCredentialError('');
    setCredentialSuccess('');

    if (credentialAction === 'phone') {
      const normalizedPhone = credentialNewPhone.trim().replace(/[()\\s.-]/g, '');
      if (!/^\\+?\\d{8,15}$/.test(normalizedPhone)) {
        setCredentialError(securityText.invalidPhone);
        return;
      }
    } else {
      if (credentialNewPassword.length < 12 || credentialNewPassword.length > 128) {
        setCredentialError(securityText.passwordTooShort);
        return;
      }
      if (credentialNewPassword !== credentialConfirmPassword) {
        setCredentialError(securityText.passwordMismatch);
        return;
      }
    }

    setCredentialSaving(true);
    try {
      if (credentialAction === 'phone') {
        const result = await api.updateAdminPhone(credentialCurrentPassword, credentialNewPhone);
        onUserUpdated?.(result.user);
        setCredentialSuccess(securityText.phoneSuccess);
      } else {
        await api.updateAdminPassword(credentialCurrentPassword, credentialNewPassword);
        setCredentialSuccess(securityText.passwordSuccess);
      }
      setCredentialAction(null);
      setCredentialCurrentPassword('');
      setCredentialNewPassword('');
      setCredentialConfirmPassword('');
    } catch (err: any) {
      const code = err?.code;
      setCredentialError(
        code === 'INVALID_CURRENT_PASSWORD' ? securityText.wrongCurrentPassword :
        code === 'INVALID_PHONE' ? securityText.invalidPhone :
        code === 'PHONE_ALREADY_REGISTERED' ? securityText.phoneTaken :
        code === 'PHONE_UNCHANGED' ? securityText.phoneUnchanged :
        code === 'PASSWORD_UNCHANGED' ? securityText.passwordUnchanged :
        securityText.genericError
      );
    } finally {
      setCredentialSaving(false);
    }
  };

  // CRM Filters
  const [crmSearch, setCrmSearch] = useState('');
  const [crmStatusFilter, setCrmStatusFilter] = useState<'ALL' | 'ACTIVE' | 'UNPAID_DRAFT' | 'BLOCKED' | 'OUTSIDE_TOP15'>('ALL');

  const [crmNow, setCrmNow] = useState(Date.now);
  const crmLabels = crmPlacementText[lang];
  useEffect(() => {
    if (activeTab !== 'craftsmen') return;
    const tick = () => setCrmNow(Date.now());
    tick();
    const timer = window.setInterval(tick, 1000);
    return () => window.clearInterval(timer);
  }, [activeTab]);

  // Modals (replaces window.prompt/confirm)
  const [craftsmanConfirmation, setCraftsmanConfirmation] = useState<{ id: string; name: string; action: 'delete' | 'block' } | null>(null);
  const [confirmationInput, setConfirmationInput] = useState('');
  const [blockRecordId,setBlockRecordId]=useState<string|null>(null);
  const [strictAccessBlocks,setStrictAccessBlocks]=useState(false);
  const [blockMode,setBlockMode]=useState<AccessBlockMode>('partial');
  const [ipWarningIds,setIpWarningIds]=useState<Set<string>>(()=>new Set());
  const [ipWarningsUnavailable,setIpWarningsUnavailable]=useState(false);
  const [ipWarningVersion,refreshIpWarnings]=useState(0);
  useEffect(()=>{
    if(activeTab!=='craftsmen'||!strictAccessBlocks){
      setIpWarningIds(new Set());setIpWarningsUnavailable(false);return;
    }
    const controller=new AbortController();
    let busy=false;
    async function update(){
      if(busy||document.visibilityState==='hidden')return;
      busy=true;
      try{
        const result=await api.getCraftsmanAccessBlockWarnings(controller.signal);
        if(!controller.signal.aborted){setIpWarningIds(new Set(result.profileIds));setIpWarningsUnavailable(false);}
      }catch{
        if(!controller.signal.aborted){setIpWarningIds(new Set());setIpWarningsUnavailable(true);}
      }finally{busy=false;}
    }
    void update();
    const poll=window.setInterval(()=>void update(),30_000);
    const onVisible=()=>void update();
    document.addEventListener('visibilitychange',onVisible);
    return()=>{controller.abort();window.clearInterval(poll);document.removeEventListener('visibilitychange',onVisible);};
  },[activeTab,strictAccessBlocks,ipWarningVersion,refreshVersion]);
  const confirmationDialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = confirmationDialog.current;
    if (!craftsmanConfirmation || !dialog) return;
    dialog.showModal();
    return () => dialog.close();
  }, [craftsmanConfirmation]);
  const deleteConfirmationWord = 'წაშლა';
  const requiresTypedConfirmation = craftsmanConfirmation?.action === 'delete';
  const confirmationInputInvalid = requiresTypedConfirmation && confirmationInput.trim() !== deleteConfirmationWord;
  const confirmationBusy = deletingCraftsman || (craftsmanConfirmation !== null && craftsmanActionsInProgress.has(craftsmanConfirmation.id));
  const openCraftsmanConfirmation = (id: string, name: string, action: 'delete' | 'block') => {
    setConfirmationInput('');
    setBlockMode('partial');
    setCraftsmanConfirmation({ id, name, action });
  };
  const [editingPrice, setEditingPrice] = useState<{
    cityId: string;
    professionId: string;
    currentGEL: string;
  } | null>(null);
  usePhoneDismiss(!!editingPrice, () => setEditingPrice(null));
  const [newPriceInput, setNewPriceInput] = useState('');
  const [priceUpdating, setPriceUpdating] = useState(false);

  const loadAllCraftsmen = async () => {
    const firstPage = await api.getAdminCraftsmen('', '', 1, 50);
    setStrictAccessBlocks(firstPage.strictAccessBlocks===true);
    const allCraftsmen = [...(firstPage.content || [])];
    const totalPages = Number(firstPage.totalPages) || 1;
    for (let page = 2; page <= totalPages; page += 4) {
      const pageNumbers = Array.from({ length: Math.min(4, totalPages - page + 1) }, (_, index) => page + index);
      const pageResults = await Promise.all(pageNumbers.map(pageNumber => api.getAdminCraftsmen('', '', pageNumber, 50)));
      for (const pageResult of pageResults) allCraftsmen.push(...(pageResult.content || []));
    }
    return allCraftsmen;
  };

  const loadData = async () => {
    try {
      setLoading(true);
      const [anData, cmData, prData, repData, top15Data] = await Promise.all([
        api.getAnalytics(),
        loadAllCraftsmen(),
        api.getAdminTop15Prices(),
        api.getReports(),
        api.getAdminTop15Members().catch(() => null),
      ]);
      setAnalytics(anData);
      setCraftsmen(cmData);
      setPrices(prData || []);
      if (Array.isArray(top15Data) || !isSuperAdmin) setTop15Members(top15Data ?? []);
      setReports(repData.content || []);
    } catch (err: any) {
      console.error(err);
      setErrorMsg(err.message || 'Error loading admin data');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, [refreshVersion]);
  // Both staff roles read the same current public color entitlement, without
  // requesting private purchase evidence or changing the CRM list/filter order.
  useEffect(()=>{
    if(activeTab!=='top15'&&activeTab!=='craftsmen'&&!(isSuperAdmin&&activeTab==='menu'))return;
    let live=true,serial=0;
    const refresh=()=>{
      if(document.hidden)return;
      const current=++serial;
      void api.getAdminTop15Members().then(rows=>{if(live&&current===serial&&Array.isArray(rows))setTop15Members(rows);}).catch(()=>{});
    };
    refresh();const timer=setInterval(refresh,60_000);
    window.addEventListener('mb-promotion-changed',refresh);
    window.addEventListener('mb-card-color-changed',refresh);
    document.addEventListener('visibilitychange',refresh);
    return()=>{live=false;clearInterval(timer);window.removeEventListener('mb-promotion-changed',refresh);window.removeEventListener('mb-card-color-changed',refresh);document.removeEventListener('visibilitychange',refresh);};
  },[activeTab,isSuperAdmin]);

  const handleBlockUser = async (craftsmanId: string, isBlocked: boolean, mode?:AccessBlockMode) => {
    if (!craftsmanId || craftsmanActionsInProgress.has(craftsmanId)) return;
    setErrorMsg('');
    setSuccessMsg('');
    setCraftsmanActionsInProgress(current => new Set(current).add(craftsmanId));
    try {
      if (isBlocked) {
        await api.unblockUser(craftsmanId);
        setSuccessMsg(lang === 'ka' ? 'ხელოსანი განიბლოკა' : lang === 'ru' ? 'Мастер разблокирован' : 'Craftsman unblocked');
      } else {
        await api.blockUser(craftsmanId,mode);
        setSuccessMsg(lang === 'ka' ? 'ხელოსანი დაიბლოკა' : lang === 'ru' ? 'Мастер заблокирован' : 'Craftsman blocked');
      }
      refreshIpWarnings(current=>current+1);
      await loadData();
    } catch (err: any) {
      setErrorMsg(err.message || (lang === 'ka' ? 'მოქმედება ვერ შესრულდა' : 'The action failed'));
    } finally {
      setCraftsmanActionsInProgress(current => {
        const next = new Set(current);
        next.delete(craftsmanId);
        return next;
      });
    }
  };

  const confirmCraftsmanAction = async () => {
    if (!craftsmanConfirmation || confirmationBusy || confirmationInputInvalid) return;
    const { id, action } = craftsmanConfirmation;
    if (action === 'block') {
      setCraftsmanConfirmation(null);
      await handleBlockUser(id, false, strictAccessBlocks?blockMode:undefined);
      return;
    }
    setErrorMsg('');
    setSuccessMsg('');
    setDeletingCraftsman(true);
    try {
      await api.deleteCraftsman(id);
      setCraftsmen(current => current.filter(item => item.id !== id));
      setTop15Members(current => current?.filter(item => item.craftsmanId !== id) ?? null);
      setSuccessMsg(lang === 'ka' ? 'ხელოსანი სიიდან წაიშალა' : lang === 'ru' ? 'Мастер удалён из списка' : 'Craftsman removed from the list');
      setCraftsmanConfirmation(null);
      void loadData();
    } catch (err: any) {
      setErrorMsg(err.message || (lang === 'ka' ? 'წაშლა ვერ შესრულდა' : 'Delete failed'));
    } finally {
      setDeletingCraftsman(false);
    }
  };

  const renderCraftsmanActions = (craftsmanId: string, name: string, phone: string | undefined, isBlocked: boolean, hasFullUnblockButton = false) => (
    <div className="flex items-center gap-1.5 shrink-0">
      {phone && (
        <a
          href={`tel:${phone}`}
          title="Call Craftsman"
          className="p-1.5 rounded-lg bg-emerald-950/80 border border-emerald-800 text-emerald-400 hover:bg-emerald-900 transition-colors"
        >
          <PhoneCall className="w-3.5 h-3.5" />
        </a>
      )}
      {!hasFullUnblockButton && <button
        onClick={() => isBlocked ? void handleBlockUser(craftsmanId, true) : openCraftsmanConfirmation(craftsmanId, name, 'block')}
        title={isBlocked ? 'Unblock' : 'Block'}
        aria-label={isBlocked ? 'Unblock craftsman' : 'Block craftsman'}
        disabled={craftsmanActionsInProgress.has(craftsmanId)}
        className={`p-1.5 rounded-lg border text-xs ${
          isBlocked
            ? 'bg-emerald-950 border-emerald-800 text-emerald-400'
            : 'bg-rose-950 border-rose-800 text-rose-400'
        }`}
      >
        <Ban className="w-3.5 h-3.5" />
      </button>}
      <button data-destructive="true"
        onClick={() => openCraftsmanConfirmation(craftsmanId, name, 'delete')}
        title="Delete"
        aria-label="Delete craftsman"
        disabled={deletingCraftsman || craftsmanActionsInProgress.has(craftsmanId)}
        className="p-1.5 rounded-lg bg-slate-950 border border-slate-800 text-slate-400 hover:text-rose-400 disabled:opacity-50 disabled:cursor-wait"
      >
        <Trash2 className="w-3.5 h-3.5" />
      </button>
    </div>
  );

  const submitUpdatePrice = async () => {
    if (!editingPrice || !newPriceInput || isNaN(parseFloat(newPriceInput))) return;
    const amountMinor = Math.round(parseFloat(newPriceInput) * 100);
    setErrorMsg('');
    setSuccessMsg('');
    setPriceUpdating(true);
    try {
      await api.updateTop15Price(editingPrice.cityId, editingPrice.professionId, amountMinor);
      setSuccessMsg('Price updated successfully');
      setEditingPrice(null);
      loadData();
    } catch (err: any) {
      if (err.status === 423) {
        setErrorMsg('423 CONFIG_LOCKED: Cannot modify prices during 6-month Configuration Lock.');
      } else {
        setErrorMsg(err.message);
      }
    } finally {
      setPriceUpdating(false);
    }
  };

  const handleTriggerAiReport = async (type: string) => {
    if (reportGenerating) return;
    setErrorMsg('');
    setSuccessMsg('');
    setReportGenerating(true);
    try {
      await api.generateReport(type);
      setSuccessMsg(lang === 'ru' ? 'Отчёт создан на грузинском языке.' : lang === 'en' ? 'Report created in Georgian.' : 'ანგარიში ქართულ ენაზე შეიქმნა.');
      await loadData();
    } catch (err: any) {
      setErrorMsg(err.message || (lang === 'ka' ? 'ანგარიშის შექმნა ვერ მოხერხდა' : 'Report generation failed'));
    } finally {
      setReportGenerating(false);
    }
  };

  return localizeTree(lang, (
    <div data-sa-tools={isSuperAdmin?activeTab:undefined} className="admin-console relative isolate mx-auto flex w-full max-w-[1440px] flex-1 flex-col gap-5 px-4 pb-24 pt-5 text-slate-100 animate-fade-in sm:gap-6 lg:px-6">
      {eventPanel&&(eventsOpen||openedEventDirectory)&&<section id="events-admin-tab" aria-labelledby="events-admin-title"
        hidden={!eventsOpen} className="min-w-0 space-y-3">
        <header className="flex min-w-0 flex-wrap items-center gap-3 rounded-3xl border border-cyan-400/20 bg-slate-900/80 p-4">
          {!onEventsFocus&&<button type="button" onClick={onBack ?? (()=>setActiveTab(beforeEvents.current))} className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-slate-600 bg-slate-950 px-3 text-sm font-semibold">
            <ArrowLeft aria-hidden="true" className="h-4 w-4"/> {eventsBack}
          </button>}
          <h2 id="events-admin-title" className="min-w-0 break-words text-xl font-bold text-white">{eventsTitle}</h2>
        </header>
        {eventPanel}
      </section>}
      <div hidden={eventsOpen} style={{display:eventsOpen?'none':'contents'}}>
      {/* Admin cabinet identity */}
      <header className="relative overflow-hidden rounded-[1.75rem] border border-cyan-400/20 bg-[radial-gradient(ellipse_at_top_right,_rgba(34,211,238,0.12),_transparent_45%),linear-gradient(135deg,_rgba(15,23,42,0.98),_rgba(17,24,39,0.96)_58%,_rgba(12,74,110,0.36))] p-5 shadow-[0_18px_50px_rgba(2,6,23,0.34)] sm:p-6">
        <div className="pointer-events-none absolute -right-12 -top-20 h-56 w-56 rounded-full border border-cyan-300/10" />
        <div className="relative flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex min-w-0 items-start gap-4">
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border border-cyan-300/25 bg-cyan-400/10 text-cyan-200 shadow-inner shadow-cyan-100/5">
              <Shield className="h-6 w-6" />
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-xl font-bold tracking-tight text-white sm:text-2xl">{t.adminCabinet}</h2>
                <span className="inline-flex max-w-full items-center truncate rounded-full border border-slate-500/40 bg-slate-800/70 px-3 py-1 text-xs font-semibold text-slate-200">
                  {currentUser.roles.join(', ')}
                </span>
              </div>
              <p className="mt-1.5 text-sm text-slate-300">{currentUser.phone}</p>
            </div>
          </div>
          {isStaffAdmin && (
            <div className="min-w-[180px] rounded-xl border border-emerald-300/20 bg-emerald-300/5 px-4 py-2">
              <p className="text-[10px] font-semibold uppercase tracking-wide text-emerald-200/80">{adminShareLabel}</p>
              <p className="mt-0.5 text-lg font-extrabold text-emerald-100">
                {typeof currentUser.adminSharePercent === 'number'
                  ? String(currentUser.adminSharePercent) + '%'
                  : adminShareMissing}
              </p>
            </div>
          )}
          {isSuperAdmin && (
            <button
              onClick={onOpenSuperAdmin}
              className="min-h-10 shrink-0 rounded-xl border border-violet-300/25 bg-violet-400/10 px-4 py-2 text-sm font-bold text-violet-100 transition-colors hover:border-violet-200/40 hover:bg-violet-400/15 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-violet-300"
            >
              ⚙️ Super Admin
            </button>
          )}
        </div>
      </header>

      {isStaffAdmin && <AccountingAccountField lang={lang}/>}
      {!isSuperAdmin && <StaffGroupChat lang={lang} onOpen={()=>{if(eventsOpen)setStaffChatRequested(true);}} />}
      {isStaffAdmin && <AdministratorAssistant lang={lang} />}
      {!isSuperAdmin && <FinancialCasesAdmin lang={lang} />}

      {isStaffAdmin && (
        <section className="admin-console-panel rounded-2xl border border-slate-700/70 bg-slate-950/60 p-4 sm:p-5 space-y-4" aria-labelledby="admin-account-security-title">
          <div>
            <h2 id="admin-account-security-title" className="text-sm font-bold text-white">{securityText.title}</h2>
            <p className="mt-1 text-xs leading-relaxed text-slate-400">{securityText.subtitle}</p>
          </div>

          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <button
              type="button"
              onClick={() => openCredentialForm('phone')}
              aria-expanded={credentialAction === 'phone'} data-cabinet-section={credentialAction === 'phone' ? 'open' : undefined}
              className="flex min-h-12 items-center justify-between gap-3 rounded-xl border border-slate-700 bg-slate-900/80 px-4 py-3 text-left transition-colors hover:border-amber-400/50 hover:bg-slate-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-400"
            >
              <span>
                <span className="block text-sm font-bold text-black">{securityText.phoneButton}</span>
                <span className="mt-1 block text-xs text-black">{securityText.currentPhone}: {currentUser.phone}</span>
              </span>
              <PhoneCall className="h-4 w-4 shrink-0 text-amber-300" />
            </button>
            <button
              type="button"
              onClick={() => openCredentialForm('password')}
              aria-expanded={credentialAction === 'password'} data-cabinet-section={credentialAction === 'password' ? 'open' : undefined}
              className="flex min-h-12 items-center justify-between gap-3 rounded-xl border border-slate-700 bg-slate-900/80 px-4 py-3 text-left transition-colors hover:border-amber-400/50 hover:bg-slate-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-400"
            >
              <span className="block text-sm font-bold text-black">{securityText.passwordButton}</span>
              <Lock className="h-4 w-4 shrink-0 text-amber-300" />
            </button>
          </div>

          {credentialSuccess && (
            <div role="status" className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-200">{credentialSuccess}</div>
          )}
          {credentialError && (
            <div role="alert" className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-200">{credentialError}</div>
          )}

          {credentialAction && (
            <form onSubmit={handleCredentialSubmit} className="space-y-3 rounded-xl border border-slate-700/70 bg-slate-900/60 p-3 sm:p-4">
              <label className="block space-y-1.5 text-xs font-medium text-slate-300">
                <span>{securityText.currentPassword}</span>
                <input
                  type="password"
                  autoComplete="current-password"
                  required
                  maxLength={128}
                  value={credentialCurrentPassword}
                  onChange={event => setCredentialCurrentPassword(event.target.value)}
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2.5 text-sm text-white outline-none focus:border-amber-400"
                />
              </label>

              {credentialAction === 'phone' ? (
                <label className="block space-y-1.5 text-xs font-medium text-slate-300">
                  <span>{securityText.newPhone}</span>
                  <input
                    type="tel"
                    inputMode="tel"
                    autoComplete="tel"
                    required
                    maxLength={64}
                    value={credentialNewPhone}
                    onChange={event => setCredentialNewPhone(event.target.value)}
                    className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2.5 text-sm text-white outline-none focus:border-amber-400"
                  />
                </label>
              ) : (
                <>
                  <label className="block space-y-1.5 text-xs font-medium text-slate-300">
                    <span>{securityText.newPassword}</span>
                    <input
                      type="password"
                      autoComplete="new-password"
                      required
                      minLength={12}
                      maxLength={128}
                      value={credentialNewPassword}
                      onChange={event => setCredentialNewPassword(event.target.value)}
                      className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2.5 text-sm text-white outline-none focus:border-amber-400"
                    />
                  </label>
                  <label className="block space-y-1.5 text-xs font-medium text-slate-300">
                    <span>{securityText.confirmPassword}</span>
                    <input
                      type="password"
                      autoComplete="new-password"
                      required
                      minLength={12}
                      maxLength={128}
                      value={credentialConfirmPassword}
                      onChange={event => setCredentialConfirmPassword(event.target.value)}
                      className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2.5 text-sm text-white outline-none focus:border-amber-400"
                    />
                  </label>
                </>
              )}

              <div className="flex flex-wrap justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={closeCredentialForm}
                  disabled={credentialSaving}
                  className="min-h-10 rounded-lg border border-slate-700 px-4 py-2 text-xs font-semibold text-slate-300 hover:bg-slate-800 disabled:opacity-50"
                >
                  {securityText.cancel}
                </button>
                <button
                  type="submit"
                  disabled={credentialSaving}
                  className="min-h-10 rounded-lg bg-amber-400 px-4 py-2 text-xs font-bold text-slate-950 hover:bg-amber-300 disabled:cursor-wait disabled:opacity-50"
                >
                  {credentialSaving ? (lang === 'ka' ? 'ინახება…' : lang === 'ru' ? 'Сохранение…' : 'Saving…') : securityText.save}
                </button>
              </div>
            </form>
          )}
        </section>
      )}

      {/* Lock Status Alert */}
      {analytics?.configLocked && (
        <div className="bg-amber-500/10 border border-amber-500/40 rounded-2xl p-3 flex items-center justify-between text-xs text-amber-300">
          <div className="flex items-center gap-2">
            <Lock className="w-4 h-4 text-amber-400" />
            <span>{t.lockStatus}:</span>
          </div>
          <span className="font-mono font-bold text-[11px] bg-slate-950 px-2 py-0.5 rounded border border-amber-500/30">
            {formatLocalizedDate(lang, analytics.configLockedUntil || '')}
          </span>
        </div>
      )}

      {errorMsg && (
        <div className="bg-rose-500/10 border border-rose-500/30 rounded-xl p-3 text-xs text-rose-300 flex items-center gap-2">
          <AlertOctagon className="w-4 h-4 shrink-0 text-rose-400" />
          <span>{errorMsg}</span>
        </div>
      )}

      {successMsg && (
        <div className="bg-emerald-500/10 border border-emerald-500/30 rounded-xl p-3 text-xs text-emerald-300 flex items-center gap-2">
          <CheckCircle className="w-4 h-4 shrink-0 text-emerald-400" />
          <span>{successMsg}</span>
        </div>
      )}

      {/* Tabs */}
      {isSuperAdmin ? (
        <div className="admin-console-tabs grid grid-cols-1 gap-2 rounded-2xl border border-slate-700/70 bg-slate-950/50 p-2 sm:grid-cols-2">
          {([
            ['analytics', {ka:'ანალიტიკა', ru:'Аналитика', en:'Analytics'}],
            ['craftsmen', {ka:'ხელოსნები (CRM)', ru:'Мастера (CRM)', en:'Craftsmen (CRM)'}],
            ['tariffs', {ka:'ფასების რეგულირება', ru:'Настройка цен', en:'Price settings'}],
            ['top15', {ka:'Top 15 წევრები', ru:'Участники Top 15', en:'Top 15 Members'}],
            ['reports', {ka:'AI ანგარიშები', ru:'AI Отчёты', en:'AI Reports'}],
            ['finance', {ka:'ფინანსური დავები', ru:'Финансовые споры', en:'Financial cases'}],
            ['registration-sms', {ka:'ხელოსნების SMS ვერიფიკაცია',ru:'SMS-проверка мастеров',en:'Craftsman SMS verification'}],
          ] as const).map(([section, title]) => {
            const selected = section === 'tariffs' ? tariffsOpen : activeTab === section;
            const total = section === 'craftsmen' ? crmTotal : section === 'top15' ? top15Total : null;
            return <button key={section} id={`craftsmen-tools-${section}`} type="button"
              data-cabinet-tab="true" aria-pressed={selected} aria-expanded={selected} data-cabinet-section={selected ? 'open' : undefined}
              aria-controls={section==='finance' ? 'craftsmen-tools-finance-panel' : 'craftsmen-tools-content'}
              onClick={() => selectCraftsmenSection(section)}
              className={`min-h-12 min-w-0 break-words rounded-xl border border-slate-700 px-4 py-3 text-left text-base font-bold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-400 ${selected?'bg-amber-500 text-slate-950 shadow':'bg-slate-900 text-slate-100'}`}>
              {title[lang]}{total !== null && <> ({formatTotal(total)})</>}
            </button>;
          })}
        </div>
      ) : <div className="admin-console-tabs grid grid-cols-2 gap-1.5 rounded-2xl border border-slate-700/70 bg-slate-950/50 p-1.5 text-xs font-semibold sm:grid-cols-5">
        <button
          type="button"
          data-cabinet-tab="true"
          aria-pressed={activeTab === 'analytics'} data-cabinet-section={activeTab === 'analytics' ? 'open' : undefined}
          onClick={() => setActiveTab('analytics')}
          className={`min-h-11 flex-1 px-3 py-2.5 text-sm rounded-xl transition-all ${
            activeTab === 'analytics' ? 'bg-amber-500 text-slate-950 font-bold shadow' : 'text-slate-400 hover:text-white'
          }`}
        >
          {lang === 'ka' ? 'ანალიტიკა' : lang === 'ru' ? 'Аналитика' : 'Analytics'}
        </button>
        <button
          type="button"
          data-cabinet-tab="true"
          aria-pressed={activeTab === 'craftsmen'} data-cabinet-section={activeTab === 'craftsmen' ? 'open' : undefined}
          onClick={() => setActiveTab('craftsmen')}
          className={`min-h-11 flex-1 px-3 py-2.5 text-sm rounded-xl transition-all ${
            activeTab === 'craftsmen' ? 'bg-amber-500 text-slate-950 font-bold shadow' : 'text-slate-400 hover:text-white'
          }`}
        >
          {lang === 'ka' ? 'ხელოსნები (CRM)' : lang === 'ru' ? 'Мастера (CRM)' : 'Craftsmen'}
        </button>
        <button
          type="button"
          data-cabinet-tab="true"
          aria-pressed={activeTab === 'prices'} data-cabinet-section={activeTab === 'prices' ? 'open' : undefined}
          onClick={() => setActiveTab('prices')}
          className={`min-h-11 flex-1 px-3 py-2.5 text-sm rounded-xl transition-all ${
            activeTab === 'prices' ? 'bg-amber-500 text-slate-950 font-bold shadow' : 'text-slate-400 hover:text-white'
          }`}
        >
          {lang === 'ka' ? 'Top 15 ფასები' : lang === 'ru' ? 'Цены Top 15' : 'Top 15 Prices'}
        </button>
        <button
          type="button"
          data-cabinet-tab="true"
          aria-pressed={activeTab === 'top15'} data-cabinet-section={activeTab === 'top15' ? 'open' : undefined}
          onClick={() => setActiveTab('top15')}
          className={`min-h-11 flex-1 px-3 py-2.5 text-sm rounded-xl transition-all ${
            activeTab === 'top15' ? 'bg-amber-500 text-slate-950 font-bold shadow' : 'text-slate-400 hover:text-white'
          }`}
        >
          {lang === 'ka' ? 'Top 15 წევრები' : lang === 'ru' ? 'Участники Top 15' : 'Top 15 Members'}
        </button>
        <button
          type="button"
          data-cabinet-tab="true"
          aria-pressed={activeTab === 'reports'} data-cabinet-section={activeTab === 'reports' ? 'open' : undefined}
          onClick={() => setActiveTab('reports')}
          className={`min-h-11 flex-1 px-3 py-2.5 text-sm rounded-xl transition-all ${
            activeTab === 'reports' ? 'bg-amber-500 text-slate-950 font-bold shadow' : 'text-slate-400 hover:text-white'
          }`}
        >
          {lang === 'ka' ? 'AI ანგარიშები' : lang === 'ru' ? 'AI Отчёты' : 'AI Reports'}
        </button>
      </div>}

      {isSuperAdmin && <StaffGroupChat lang={lang} backgroundOnly />}
      {isSuperAdmin && <div id="craftsmen-tools-finance-panel" hidden={activeTab!=='finance'}>
        <FinancialCasesAdmin lang={lang}/>
      </div>}

      {restaurantPanel&&<button type="button" aria-pressed={activeTab==='restaurants'} data-cabinet-section={activeTab==='restaurants' ? 'parent' : undefined} onClick={()=>setActiveTab('restaurants')} className={"w-full min-h-12 rounded-xl border border-slate-700 p-3 text-base font-bold "+(activeTab==='restaurants'?'bg-emerald-600 text-white':'bg-slate-900 text-slate-100')}>{lang==='ka'?'რესტორნებისა და საცხობების მართვა':lang==='ru'?'Управление ресторанами и пекарнями':'Restaurant management'}</button>}
      {activeTab==='restaurants'&&restaurantPanel}
      {eventPanel&&<button type="button" aria-pressed={eventsOpen} aria-expanded={eventsOpen} aria-controls="events-admin-tab"
        onClick={openEvents} className="w-full min-h-12 rounded-xl border border-slate-700 bg-slate-900 p-3 text-base font-bold text-slate-100">{eventsTitle}</button>}
      <div id={isSuperAdmin ? 'craftsmen-tools-content' : undefined} className="contents">
      {isSuperAdmin && activeTab==='registration-sms' && <div className="admin-console-panel space-y-4 rounded-2xl p-4 sm:p-5">
        <RegistrationSmsAdmin lang={lang}/>
        <section className="space-y-2 border-t border-slate-700 pt-3">
          <h3 className="font-semibold">{{ka:'პაროლის აღდგენა SMS-ით',ru:'Восстановление пароля по SMS',en:'SMS password recovery'}[lang]}</h3>
          <RegistrationSmsAdmin lang={lang} purpose="recovery"/>
        </section>
      </div>}
      {isSuperAdmin && tariffsOpen && (
        <section data-sa-pricing className="space-y-3">
          <div id="craftsmen-pricing-panel">
            {(activeTab==='tariffs'||activePricingSection)&&<SuperAdminCraftsmanPricing key={activeTab} lang={lang} section={activeTab} onOpenPrices={closePricingSection}
              onTop15Saved={saved=>{const keys=new Set(saved.map(price=>`${price.cityId}:${price.professionId}`));setPrices(previous=>[...previous.filter(row=>!keys.has(`${row.cityId}:${row.professionId}`)),...saved]);}}/>}
          </div>
          <div data-sa-pricing-menu className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {craftsmanPricingSections.map(section => (
              <button key={section} id={`craftsmen-tools-${section}`} type="button"
                data-cabinet-tab="true" aria-pressed={activeTab===section} aria-expanded={activeTab===section}
                data-cabinet-section={activeTab===section?'open':undefined} aria-controls="craftsmen-pricing-panel"
                onClick={()=>selectPricingSection(section)}
                className="min-h-12 min-w-0 break-words rounded-xl border border-slate-700 bg-slate-900 px-4 py-3 text-left text-base font-bold text-slate-100">
                {craftsmanPricingTitles[section][lang]}
              </button>
            ))}
          </div>
        </section>
      )}
      {/* Current Top 15 members */}
      {activeTab === 'top15' && (
        <div className="space-y-3">
          <section className="admin-console-panel space-y-4 rounded-2xl p-4 sm:p-5">
            <div className="flex items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-bold text-white">
                  {lang === 'ka' ? 'აქტიური Top 15 წევრები' : lang === 'ru' ? 'Активные участники Top 15' : 'Active Top 15 members'}
                  {top15Total !== null && <> ({formatTotal(top15Total)})</>}
                </h3>
                <p className="mt-1 text-xs text-slate-400">
                  {lang === 'ka'
                    ? 'აქ ჩანს მხოლოდ მოქმედი წევრობები, რომლებიც წაშლილ ან დაბლოკილ ხელოსნებს არ უკავშირდება.'
                    : lang === 'ru'
                    ? 'Здесь показаны действующие членства, не связанные с удалёнными или заблокированными мастерами.'
                    : 'Only current memberships attached to non-deleted, non-blocked craftsmen are shown.'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => void loadData()}
                disabled={loading}
                className="inline-flex min-h-10 shrink-0 items-center gap-2 rounded-xl border border-cyan-300/20 bg-cyan-400/10 px-3 py-2 text-xs font-semibold text-cyan-100 disabled:opacity-50"
              >
                <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
                {lang === 'ka' ? 'განახლება' : lang === 'ru' ? 'Обновить' : 'Refresh'}
              </button>
            </div>

            {top15Members.length === 0 ? (
              <p className="rounded-xl border border-slate-700/70 bg-slate-950/40 p-4 text-sm text-slate-400">
                {lang === 'ka' ? 'აქტიური Top 15 წევრობა არ მოიძებნა.' : lang === 'ru' ? 'Активных членств Top 15 не найдено.' : 'No active Top 15 memberships found.'}
              </p>
            ) : (
              <div data-sa-record-grid="top15" className="space-y-2">
                {top15Members.map((member) => (
                  <article key={member.id} data-top15-color={activeCardColor(coloredCraftsmen.get(member.craftsmanId),colorNow)?'on':undefined} className={`admin-console-panel rounded-xl p-4${isSuperAdmin ? ' flex items-center justify-between' : ''}`}>
                    <div className={isSuperAdmin ? 'min-w-0 flex-1 pr-2' : undefined}>
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <h4 className="font-bold text-white">{member.craftsmanName}</h4>
                      <span className="rounded-full border border-emerald-300/20 bg-emerald-400/10 px-2.5 py-1 text-[11px] font-semibold text-emerald-200">
                        {lang === 'ka' ? 'აქტიური' : lang === 'ru' ? 'Активно' : 'Active'}
                      </span>
                    </div>
                    <CraftsmanPresenceIndicator lang={lang} presence={craftsmanPresence[member.craftsmanId]} />
                    <p className="mt-1.5 text-sm text-slate-300">
                      {member.cityName[lang]} · {member.professionName[lang]}
                    </p>
                    <SuperAdminCraftsmanContact lang={lang} isSuperAdmin={isSuperAdmin} phone={member.phone} bankAccount={member.bankAccount} />
                    {isSuperAdmin&&<p data-referral-invitation={member.referralInvitationActive?'active':'inactive'} className="mt-2 w-fit max-w-full break-words rounded-xl border-2 border-slate-500 bg-sky-100 px-2 py-1 text-xs font-semibold text-slate-950">
                      {member.referralInvitationActive
                        ?(lang==='ka'?'კოდით მოწვევა: აქვს უფლება':lang==='ru'?'Приглашение по коду: разрешено':'Code invitations: enabled')
                        :(lang==='ka'?'კოდით მოწვევა: არ აქვს უფლება':lang==='ru'?'Приглашение по коду: недоступно':'Code invitations: not enabled')}
                    </p>}
                    {isSuperAdmin&&<CardColorAdmin lang={lang} kind="craftsman" id={member.id}/>}
                    <p className="mt-2 text-xs text-slate-400">
                      {lang === 'ka' ? 'იწურება:' : lang === 'ru' ? 'Истекает:' : 'Expires:'} {formatLocalizedDateTime(lang, member.expiresAt)}
                    </p>
                    </div>
                    {isSuperAdmin && renderCraftsmanActions(member.craftsmanId, member.craftsmanName, member.phone, false)}
                  </article>
                ))}
              </div>
            )}
          </section>
        </div>
      )}

      {/* Analytics Tab */}
      {activeTab === 'analytics' && <GrowthAnalyticsPanel lang={lang} isolated={isSuperAdmin}/>}
      {activeTab === 'analytics' && analytics && (
        <div className="space-y-3">
          <div data-sa-stat-grid className="grid grid-cols-2 gap-3 sm:grid-cols-4 xl:grid-cols-5">
            <div className="admin-console-panel rounded-2xl p-4 sm:p-5 space-y-2">
              <span className="text-[10px] text-slate-400 uppercase font-bold">Revenue (Top 15)</span>
              <p className="text-xl font-black text-amber-400 font-mono">
                {analytics.totalRevenueGEL.toFixed(2)} GEL
              </p>
            </div>

            <div className="admin-console-panel rounded-2xl p-4 sm:p-5 space-y-2">
              <span className="text-[10px] text-slate-400 uppercase font-bold">Active Top 15</span>
              <p className="text-xl font-black text-emerald-400 font-mono">
                {analytics.activeTop15Slots} slots
              </p>
            </div>

            <div className="admin-console-panel rounded-2xl p-4 sm:p-5 space-y-2">
              <span className="text-[10px] text-slate-400 uppercase font-bold">{lang === 'ka' ? 'ხელოსნები სულ (დაბლოკილების გარეშე)' : lang === 'ru' ? 'Всего мастеров (без заблокированных)' : 'Total craftsmen (excluding blocked)'}</span>
              <p className="text-xl font-black text-white font-mono">
                {analytics.unblockedCraftsmen}
              </p>
            </div>

            <div className="admin-console-panel rounded-2xl p-4 sm:p-5 space-y-2">
              <span className="text-[10px] text-slate-400 uppercase font-bold">Disputes Flagged</span>
              <p className="text-xl font-black text-rose-400 font-mono">
                {analytics.totalDisputes}
              </p>
            </div>

            <div className="admin-console-panel rounded-2xl p-4 sm:p-5 space-y-2">
              <span className="text-[10px] text-slate-400 uppercase font-bold">{lang === 'ka' ? 'დაბლოკილი ხელოსნები' : lang === 'ru' ? 'Заблокированные мастера' : 'Blocked craftsmen'}</span>
              <p className="text-xl font-black text-rose-400 font-mono">
                {analytics.blockedCraftsmen}
              </p>
            </div>
          </div>

          <div className="admin-console-note rounded-2xl p-4 text-xs text-slate-300">
            AI can prepare accounting and ledger reports when requested; it does not continuously audit payments.
          </div>
        </div>
      )}

      {/* Craftsmen Moderation Tab */}
      {activeTab === 'craftsmen' && (
        <div className="space-y-3">
          {/* CRM Search & Filters */}
          <div className="admin-console-panel rounded-2xl p-4 space-y-3">
            {crmTotal !== null && <h3 className="text-sm font-bold text-white">
              {lang === 'ka' ? 'ხელოსნები სულ (დაბლოკილების გარეშე)' : lang === 'ru' ? 'Всего мастеров (без заблокированных)' : 'Total craftsmen (excluding blocked)'}: {formatTotal(crmTotal)}
            </h3>}
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
              <input
                type="text"
                value={crmSearch}
                onChange={(e) => setCrmSearch(e.target.value)}
                placeholder="ხელოსნის ან ნომრის ძიება..."
                className="w-full bg-slate-950 border border-slate-700/80 rounded-xl pl-9 pr-3 py-2 text-xs text-white focus:outline-none focus:border-amber-500"
              />
            </div>

            <div className="flex gap-1.5 overflow-x-auto pb-1 scrollbar-none text-[10px]">
              {(['ALL', 'OUTSIDE_TOP15', 'ACTIVE', 'UNPAID_DRAFT', 'BLOCKED'] as const).map((st) => (
                <button
                  key={st}
                  type="button"
                  data-cabinet-tab="true"
                  aria-pressed={crmStatusFilter === st}
                  onClick={() => setCrmStatusFilter(st)}
                  className="px-2.5 py-1 rounded-lg font-bold transition-all whitespace-nowrap"
                >
                  {st === 'ALL'
                    ? t.allStatuses
                    : st === 'OUTSIDE_TOP15'
                    ? crmLabels.outside
                    : st === 'ACTIVE'
                    ? 'აქტიური'
                    : st === 'UNPAID_DRAFT'
                    ? (lang === 'ka' ? 'გადასახდელი' : lang === 'ru' ? 'К оплате' : 'Payment due')
                    : 'დაბლოკილი'}
                </button>
              ))}
            </div>
          </div>

          {strictAccessBlocks&&ipWarningsUnavailable&&<p role="status" className="text-xs text-amber-200">
            {lang==='ka'?'IP-ის დამთხვევები დროებით ვერ გადამოწმდა.':lang==='ru'?'Не удалось проверить совпадения IP.':'IP matches could not be checked.'}
          </p>}
          <div data-sa-record-grid="crm" className="space-y-2">
            {craftsmen
              .filter((c) => {
                const q = crmSearch.toLowerCase().trim();
                const matchesSearch =
                  !q ||
                  c.name?.toLowerCase().includes(q) ||
                  c.phone?.includes(q) ||
                  c.cityId?.toLowerCase().includes(q) ||
                  c.professionId?.toLowerCase().includes(q);
                const matchesStatus = crmStatusFilter === 'OUTSIDE_TOP15'
                  ? !(Date.parse(c.top15ExpiresAt ?? '') > crmNow)
                  : crmStatusFilter === 'ALL' || c.status === crmStatusFilter;
                return matchesSearch && matchesStatus;
              })
              .map((c) => {
                const isBlocked = c.status === 'BLOCKED';
                const hasFullUnblockButton = isBlocked && c.hasAccessBlock === true;
                const sharedIp=!isBlocked&&ipWarningIds.has(c.id);
                const top15Timer = remainingCrmTime(c.top15ExpiresAt, crmNow, crmLabels.days);
                const listingTimer = c.listing?.status === 'ACTIVE'
                  ? remainingCrmTime(c.listing.expiresAt, crmNow, crmLabels.days)
                  : null;
                return (
                  <div
                    key={c.id}
                    data-top15-color={!isBlocked&&activeCardColor(coloredCraftsmen.get(c.id),colorNow)?'on':undefined}
                    className={`admin-console-panel admin-console-row rounded-2xl p-3 sm:p-4 flex items-center justify-between text-sm transition-colors ${sharedIp?'ring-1 ring-rose-400':''}`}
                  >
                    <div className="min-w-0 flex-1 pr-2">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <h4 className="font-bold text-white truncate">{c.name}</h4>
                        <span
                          className={`text-[9px] px-1.5 py-0.2 rounded font-mono ${
                            isBlocked
                              ? 'bg-rose-500/20 text-rose-400'
                              : c.status === 'ACTIVE'
                              ? 'bg-emerald-500/20 text-emerald-400'
                              : 'bg-amber-500/20 text-amber-400'
                          }`}
                        >
                          {c.status}
                        </span>
                      </div>
                      <CraftsmanPresenceIndicator lang={lang} presence={craftsmanPresence[c.id]} />
                      <p className="text-[11px] text-slate-400 font-mono mt-0.5">
                        {!isSuperAdmin && <>{c.phone} • </>}{c.cityId?.replace('city-', '').toUpperCase()}
                      </p>
                      <div className="mt-1.5 space-y-1 text-[11px]">
                        <div className={top15Timer ? 'font-semibold text-amber-300' : 'text-slate-300'}>
                          {top15Timer ? crmLabels.active : crmLabels.outside}
                          {top15Timer && <>: <time dateTime={c.top15ExpiresAt} role="timer" className="tabular-nums whitespace-nowrap">{top15Timer}</time></>}
                        </div>
                        <div className="text-slate-300">
                          {crmLabels.listing}: {listingTimer
                            ? <time dateTime={c.listing.expiresAt} role="timer" className="tabular-nums whitespace-nowrap">{listingTimer}</time>
                            : crmLabels.none}
                        </div>
                      </div>
                      {sharedIp&&<p className="mt-2 rounded-lg bg-rose-500/15 px-2 py-1 text-xs font-semibold text-rose-200">
                        {lang==='ka'?'დაფიქსირებული IP ემთხვევა დაბლოკილი ანგარიშის IP-ს. ეს ვინაობას არ ადასტურებს.':
                          lang==='ru'?'Зафиксированный IP совпал с IP заблокированного аккаунта. Это не подтверждает личность.':
                          'Observed IP matches a blocked account. This does not establish identity.'}
                      </p>}
                      <SuperAdminCraftsmanContact lang={lang} isSuperAdmin={isSuperAdmin} phone={c.phone} bankAccount={c.bankAccount} />
                      {hasFullUnblockButton && (
                        <div className="mt-2 flex flex-wrap gap-1.5">
                          <button type="button" onClick={() => setBlockRecordId(c.id)}
                            className="max-w-full rounded-lg border border-slate-600 px-2 py-1.5 text-xs text-slate-100">
                            {lang === 'ka' ? 'დაბლოკვის ჩანაწერი' : lang === 'ru' ? 'Запись о блокировке' : 'Block record'}
                          </button>
                          <button type="button" onClick={() => void handleBlockUser(c.id, true)}
                            disabled={craftsmanActionsInProgress.has(c.id)}
                            aria-busy={craftsmanActionsInProgress.has(c.id)}
                            className="min-h-9 max-w-full whitespace-normal rounded-lg border border-emerald-700 bg-emerald-950/80 px-2 py-1.5 text-left text-xs font-semibold text-emerald-200 hover:bg-emerald-900 disabled:opacity-50">
                            {lang === 'ka' ? 'ბლოკის სრულად მოხსნა' : lang === 'ru' ? 'Полностью снять блокировку' : 'Remove block completely'}
                          </button>
                        </div>
                      )}
                    </div>

                    {renderCraftsmanActions(c.id, c.name, c.phone, isBlocked, hasFullUnblockButton)}
                  </div>
                );
              })}
          </div>
        </div>
      )}

      {/* Prices Tab (§7.3) */}
      {!isSuperAdmin && activeTab === 'prices' && (
        <div className="space-y-2">
          <p className="text-[11px] text-slate-400 px-1">
            Top 15 slot price per city + profession. Click to change price.
          </p>
          {prices.map((p) => (
            <button
              type="button"
              key={`${p.cityId}:${p.professionId}`}
              onClick={() => {
                setEditingPrice({
                  cityId: p.cityId,
                  professionId: p.professionId,
                  currentGEL: (p.amountMinor / 100).toString(),
                });
                setNewPriceInput((p.amountMinor / 100).toString());
              }}
              className="admin-console-panel admin-console-row w-full text-left rounded-2xl p-4 flex items-center justify-between text-sm transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-400"
            >
              <span>
                <span className="font-bold text-white block">
                  {p.cityId.replace('city-', '').toUpperCase()} • {p.professionId.replace('prof-', '').toUpperCase()}
                </span>
                <span className="text-[10px] text-slate-500 font-mono block">
                  Updated: {formatLocalizedDate(lang, p.updatedAt)}
                </span>
              </span>
              <span className="font-mono font-bold text-amber-400 text-sm bg-slate-950 px-2.5 py-1 rounded-lg border border-slate-800">
                {(p.amountMinor / 100).toFixed(2)} GEL
              </span>
            </button>
          ))}
        </div>
      )}

      {/* Reports Tab (§3.6 & §7.5) */}
      {activeTab === 'reports' && (
        <div className="space-y-3">
          <section className="admin-console-note space-y-3 rounded-2xl p-4">
            <div className="flex items-center justify-between gap-3">
              <h3 className="text-sm font-bold text-cyan-100">
                {lang === 'ka' ? 'მონაცემთა ბაზის მიმდინარე სურათი' : lang === 'ru' ? 'Текущий срез базы данных' : 'Current database snapshot'}
              </h3>
              <button
                type="button"
                onClick={() => void loadData()}
                disabled={loading}
                className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-cyan-300/20 bg-slate-950/40 px-3 py-2 text-xs font-semibold text-cyan-100 disabled:opacity-50"
              >
                <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
                {lang === 'ka' ? 'განახლება' : lang === 'ru' ? 'Обновить' : 'Refresh'}
              </button>
            </div>
            <div data-sa-stat-grid className="grid grid-cols-2 gap-3">
              <div className="rounded-xl border border-slate-700/60 bg-slate-950/40 p-3">
                <p className="text-[11px] text-slate-400">{lang === 'ka' ? 'ხელოსნები სულ (დაბლოკილების გარეშე)' : lang === 'ru' ? 'Всего мастеров (без заблокированных)' : 'Total craftsmen (excluding blocked)'}</p>
                <p className="mt-1 text-lg font-bold text-white">{analytics?.unblockedCraftsmen ?? 0}</p>
              </div>
              <div className="rounded-xl border border-slate-700/60 bg-slate-950/40 p-3">
                <p className="text-[11px] text-slate-400">{lang === 'ka' ? 'დაბლოკილი ხელოსნები' : lang === 'ru' ? 'Заблокированные мастера' : 'Blocked craftsmen'}</p>
                <p className="mt-1 text-lg font-bold text-rose-400">{analytics?.blockedCraftsmen ?? 0}</p>
              </div>
              <div className="rounded-xl border border-slate-700/60 bg-slate-950/40 p-3">
                <p className="text-[11px] text-slate-400">{lang === 'ka' ? 'აქტიური Top 15 წევრობები' : lang === 'ru' ? 'Активные членства Top 15' : 'Active Top 15 memberships'}</p>
                <p className="mt-1 text-lg font-bold text-emerald-200">{analytics?.activeTop15Slots ?? top15Members.length}</p>
              </div>
            </div>
            <p className="text-xs text-slate-400">
              {lang === 'ka'
                ? 'ქვემოთ მოცემული AI ანგარიშები შენახულია შექმნის დროის მდგომარეობით; თარიღი თითოეულ ანგარიშზეა მითითებული.'
                : lang === 'ru'
                ? 'Отчёты ИИ ниже отражают данные на момент создания; дата указана в каждом отчёте.'
                : 'AI reports below reflect data from when they were created; each report shows its timestamp.'}
            </p>
          </section>
          <div data-sa-action-grid className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <button
              onClick={() => handleTriggerAiReport('ACCOUNTING')}
              disabled={reportGenerating}
              aria-busy={reportGenerating}
              className="flex-1 bg-slate-900 hover:bg-slate-800 border border-slate-700 text-xs font-semibold py-2 rounded-xl text-amber-300 disabled:opacity-50 disabled:cursor-wait"
            >
              + Accounting Report
            </button>
            <button
              onClick={() => handleTriggerAiReport('RECOMMENDATIONS')}
              disabled={reportGenerating}
              aria-busy={reportGenerating}
              className="flex-1 bg-slate-900 hover:bg-slate-800 border border-slate-700 text-xs font-semibold py-2 rounded-xl text-indigo-300 disabled:opacity-50 disabled:cursor-wait"
            >
              + Strategy Report
            </button>
          </div>

          <div data-sa-record-grid="reports" className="space-y-2.5">
            {reports.map((r) => (
              <div
                key={r.id}
                className="admin-console-panel rounded-2xl p-4 space-y-3 text-xs"
              >
                <div className="flex items-center justify-between">
                  <span
                    className={`font-black text-[10px] px-2 py-0.5 rounded-full border ${
                      r.type === 'DISPUTE'
                        ? 'bg-rose-500/20 text-rose-300 border-rose-500/40'
                        : r.type === 'ACCOUNTING'
                        ? 'bg-amber-500/20 text-amber-300 border-amber-500/40'
                        : 'bg-indigo-500/20 text-indigo-300 border-indigo-500/40'
                    }`}
                  >
                    {reportTypeLabel(r.type, lang)}
                  </span>
                  <span className="text-[10px] text-slate-500 font-mono">
                    {formatLocalizedDateTime(lang, r.createdAt)}
                  </span>
                </div>

                {r.craftsmanName && (
                  <p className="text-[11px] text-amber-400 font-semibold">
                    ხელოსანი: {r.craftsmanName}
                  </p>
                )}

                <ReadableReportContent content={r.content} />
              </div>
            ))}
          </div>
        </div>
      )}

      </div>
      {/* Edit Top 15 Price Modal (Replaces window.prompt) */}
      {!isSuperAdmin && editingPrice && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="admin-console-modal bg-slate-900 border border-slate-800 rounded-3xl p-5 max-w-xs w-full space-y-4 shadow-2xl animate-scale-up">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <h3 className="text-xs font-bold text-white uppercase tracking-wider">
                Update Top 15 Price
              </h3>
              <button
                type="button"
                onClick={() => setEditingPrice(null)}
                className="p-1 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div>
              <p className="text-[11px] text-slate-400">
                {editingPrice.cityId.replace('city-', '').toUpperCase()} • {editingPrice.professionId.replace('prof-', '').toUpperCase()}
              </p>
              <p className="text-[10px] text-slate-500">Current: {editingPrice.currentGEL} GEL</p>
            </div>

            <div className="space-y-1.5">
              <label className="text-[10px] text-slate-400">New Price (GEL)</label>
              <input
                type="number"
                step="0.5"
                value={newPriceInput}
                onChange={(e) => setNewPriceInput(e.target.value)}
                placeholder="50.00"
                className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-amber-500 font-mono"
              />
            </div>

            <div className="pt-2 flex gap-2">
              <button
                type="button"
                onClick={() => setEditingPrice(null)}
                className="flex-1 py-2.5 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-xl text-xs font-semibold"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={submitUpdatePrice}
                disabled={priceUpdating}
                className="flex-1 py-2.5 bg-gradient-to-r from-amber-500 to-amber-600 hover:from-amber-400 text-slate-950 rounded-xl text-xs font-bold disabled:opacity-50"
              >
                {priceUpdating ? '...' : 'Save Price'}
              </button>
            </div>
          </div>
        </div>
      )}

      {activeTab==='craftsmen'&&blockRecordId&&<CraftsmanBlockRecord id={blockRecordId} lang={lang} onClose={()=>setBlockRecordId(null)}/>}

      {/* Confirm destructive craftsman actions before sending a request. */}
      {craftsmanConfirmation && (
        <dialog
          ref={confirmationDialog}
          aria-labelledby="crm-confirm-title"
          onCancel={event => {
            event.preventDefault();
            if (!confirmationBusy) setCraftsmanConfirmation(null);
          }}
          className="fixed inset-0 m-0 h-full w-full max-h-none max-w-none bg-black/80 backdrop-blur-sm open:flex items-center justify-center p-4"
        >
          <section
            className="admin-console-modal bg-slate-900 border border-slate-800 rounded-3xl p-5 max-w-xs w-full max-h-[90dvh] overflow-y-auto space-y-4 shadow-2xl animate-scale-up text-center"
          >
            <div className="w-12 h-12 rounded-2xl bg-rose-500/10 text-rose-400 border border-rose-500/30 flex items-center justify-center mx-auto">
              {craftsmanConfirmation.action === 'delete' ? <Trash2 className="w-6 h-6" /> : <Ban className="w-6 h-6" />}
            </div>
            <div>
              <h3 id="crm-confirm-title" className="text-sm font-bold text-white mb-1">
                {craftsmanConfirmation.action === 'delete'
                  ? lang === 'ka' ? 'ხელოსნის წაშლა' : lang === 'ru' ? 'Удалить мастера' : 'Remove craftsman'
                  : lang === 'ka' ? 'ხელოსნის დაბლოკვა' : lang === 'ru' ? 'Заблокировать мастера' : 'Block craftsman'}
              </h3>
              <p className="text-xs text-slate-300 break-words">{craftsmanConfirmation.name}</p>
            </div>
            {strictAccessBlocks&&craftsmanConfirmation.action==='block'&&
              <CraftsmanBlockModeOptions lang={lang} mode={blockMode} onChange={setBlockMode} disabled={confirmationBusy}/>}
            {requiresTypedConfirmation && <div className="space-y-2 text-left">
              <label htmlFor="crm-confirm-word" className="block text-sm text-slate-200">
                {lang === 'ka' ? 'დასადასტურებლად ჩაწერეთ:' : lang === 'ru' ? 'Для подтверждения введите:' : 'To confirm, type:'}
                {' '}<strong lang="ka">{deleteConfirmationWord}</strong>
              </label>
              <input
                id="crm-confirm-word"
                type="text"
                autoFocus
                autoComplete="off"
                autoCorrect="off"
                spellCheck={false}
                value={confirmationInput}
                disabled={confirmationBusy}
                onChange={event => setConfirmationInput(event.target.value)}
                className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-base text-white"
              />
            </div>}
            <div className="pt-2 flex gap-2">
              <button type="button" onClick={() => setCraftsmanConfirmation(null)} disabled={confirmationBusy}
                className="flex-1 py-2.5 rounded-xl text-xs font-semibold disabled:opacity-50">
                {lang === 'ka' ? 'გაუქმება' : lang === 'ru' ? 'Отмена' : 'Cancel'}
              </button>
              <button data-destructive={craftsmanConfirmation.action === 'delete'} type="button" onClick={confirmCraftsmanAction}
                disabled={confirmationBusy || confirmationInputInvalid}
                className="flex-1 py-2.5 rounded-xl text-xs font-bold disabled:opacity-50 disabled:cursor-not-allowed">
                {confirmationBusy ? '…' : lang === 'ka' ? 'დადასტურება' : lang === 'ru' ? 'Подтвердить' : 'Confirm'}
              </button>
            </div>
          </section>
        </dialog>
      )}
      </div>
    </div>
  ));
};


