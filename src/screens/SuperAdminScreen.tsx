import { formatLocalizedDate, formatLocalizedTime, localizeTree } from '../i18n.js';
import React, { useState, useEffect } from 'react';
import { Top15OfferPanel } from '../components/Top15OfferPanel.js';
import { StaffGroupChat } from '../components/StaffGroupChat.js';
import {
  Key,
  Lock,
  Unlock,
  ShieldAlert,
  Cpu,
  Building2,
  Smartphone,
  PhoneCall,
  CheckCircle,
  AlertCircle,
  Link,
  CreditCard,
  Megaphone,
  Trash2,
  Plus,
  X,
  Eye,
  EyeOff,
  Settings2,
  ChevronDown,
} from 'lucide-react';
import { translations } from '../i18n.js';
import { Language, User, Advertisement } from '../types.js';
import { api } from '../api.js';

const CabinetPanel: React.FC<{id:string;lang:Language;title:string;icon:React.ReactNode;open:boolean;onToggle:()=>void;children:React.ReactNode}> = ({id,lang,title,icon,open,onToggle,children}) => (
  <section className={open ? 'min-w-0 space-y-3 @min-[640px]/superadmin:col-span-2' : 'min-w-0'}>
    <button type="button" id={`superadmin-${id}-toggle`} aria-expanded={open} aria-controls={`superadmin-${id}-panel`} data-cabinet-tab="true" aria-pressed={open} onClick={onToggle}
      style={{minHeight:'5rem'}} className="flex w-full items-center gap-3 rounded-2xl px-5 py-5 text-left text-base font-bold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-300">
      {icon}<span className="min-w-0 flex-1 break-words">{title}</span><ChevronDown aria-hidden="true" className={`h-5 w-5 transition-transform motion-reduce:transition-none ${open ? 'rotate-180' : ''}`} />
    </button>
    <div id={`superadmin-${id}-panel`} role="region" aria-labelledby={`superadmin-${id}-toggle`} hidden={!open}>{localizeTree(lang,children)}</div>
  </section>
);

const cabinetPanelCopy = {
  ka: {hint:'აირჩიეთ სამართავი განყოფილება',recipient:'გადახდის მიმღების რეკვიზიტები',listing:'ხელოსნის განცხადების ფასი',top15:'TOP 15 — ფასები და შეთავაზებები',credentials:'უსაფრთხოების მონაცემების განახლება',payments:'გადახდის სისტემების მართვა',advertisements:'სარეკლამო ბანერების მართვა',backend:'სერვერთან კავშირის მონაცემები',storage:'პარამეტრების მუდმივი შენახვა'},
  ru: {hint:'Выберите раздел управления',recipient:'Реквизиты получателя платежа',listing:'Цена размещения мастера',top15:'TOP 15 — цены и предложения',credentials:'Обновление данных безопасности',payments:'Управление платёжными системами',advertisements:'Управление рекламными баннерами',backend:'Данные подключения к серверу',storage:'Постоянное хранение настроек'},
  en: {hint:'Choose a management section',recipient:'Payment recipient details',listing:'Craftsman listing price',top15:'TOP 15 — prices and offers',credentials:'Security credential update',payments:'Payment system management',advertisements:'Advertisement management',backend:'Server connection details',storage:'Persistent settings storage'},
} as const;

const AgentMessageContent: React.FC<{ text: string }> = ({ text }) => <>{text}</>;

const superAdminAgentCopy = {
  ka: {
    title: 'ბუღალტერი და ეკონომიკურ-სტრატეგიული მრჩეველი',
    description: 'აგენტს შეუძლია მიმდინარე შეჯამების წაკითხვა, ანგარიშების მომზადება და რეკომენდაციების გაცემა. აპის ჩანაწერებსა და პარამეტრებს ვერ ცვლის.',
    on: 'ჩართულია',
    off: 'გამორთულია',
    enable: 'აგენტის ჩართვა',
    disable: 'აგენტის გამორთვა',
    rules: 'მრჩევლის მუშაობის მითითებები',
    rulesHint: 'მიუთითე ანალიზის პრიორიტეტები ან პასუხის ფორმა. წესები უფლებებს ვერ ანიჭებს; პაროლები და API გასაღებები არ შეიყვანო.',
    reloadRules: 'შენახული წესების ხელახლა ჩატვირთვა',
    rulesReloaded: 'შენახული წესები ჩაიტვირთა.',
    saveRules: 'წესების შენახვა',
    rulesSaved: 'წესები შენახულია.',
    addRules: 'წესების დამატება',
    editRules: 'წესების კორექტირება',
    deleteRules: 'წესების წაშლა',
    confirmDeleteRules: 'წაშალო აგენტისთვის შენახული წესები?',
    rulesDeleted: 'აგენტის წესები წაიშალა.',
    noRules: 'წესები ჯერ არ არის შენახული.',
    cancel: 'გაუქმება',
    chat: 'ჩატი აგენტთან',
    chatHint: 'აგენტს აქვს მხოლოდ მიმდინარე შეჯამების წაკითხვის შესაძლებლობა. მას შეუძლია ანალიზი და რჩევები; ცვლილებებს სუპერადმინი თავად აკეთებს.',
    placeholder: 'დაწერე დავალება...',
    send: 'გაგზავნა',
    waiting: 'ამუშავებს...',
    noMessages: 'ჩატი ჯერ ცარიელია.',
    chatRetention: 'ჩატის შეტყობინებები 7 დღის შემდეგ ავტომატურად იშლება.',
    clearChat: 'ჩატის ისტორიის წაშლა',
    confirmClearChat: 'წაიშალოს ჩატის მთელი ისტორია? ეს მოქმედება ვერ აღდგება.',
    chatDeleted: 'ჩატის ისტორია წაიშალა.',
    privacy: 'ყოველ შეტყობინებაზე აგენტი იღებს აპის მიმდინარე, შეჯამებულ მონაცემებს: ხელოსნების, ფასების, გადახდების, პროვაიდერებისა და სისტემის სტატუსს. შეჯამებაში არ შედის გასაღებები, პაროლები, IBAN-ები, საიდენტიფიკაციო ან ტელეფონის ნომრები. ჩატის ტექსტი და შეჯამება არჩეულ AI პროვაიდერს ეგზავნება. ჩატის ისტორია Supabase-ში ინახება და 7 დღის შემდეგ ავტომატურად იშლება; წესები ცალკე ინახება.',
    loadFailed: 'აგენტის შენახული პარამეტრები ვერ ჩაიტვირთა.',
    failed: 'აგენტის მოთხოვნა ვერ შესრულდა.',
  },
  ru: {
    title: 'Бухгалтер и экономический/стратегический советник',
    description: 'Агент читает текущую сводку, готовит бухгалтерские отчёты и экономические/стратегические рекомендации. Он не может менять записи и настройки приложения.',
    on: 'Включён',
    off: 'Выключен',
    enable: 'Включить агента',
    disable: 'Выключить агента',
    rules: 'Инструкции для советника',
    rulesHint: 'Укажите приоритеты анализа или формат ответа. Правила не дают агенту дополнительных прав; не вводите пароли и API-ключи.',
    reloadRules: 'Загрузить сохранённые правила',
    rulesReloaded: 'Сохранённые правила загружены.',
    saveRules: 'Сохранить правила',
    rulesSaved: 'Правила сохранены.',
    addRules: 'Добавить правила',
    editRules: 'Изменить правила',
    deleteRules: 'Удалить правила',
    confirmDeleteRules: 'Удалить сохранённые правила агента?',
    rulesDeleted: 'Правила агента удалены.',
    noRules: 'Правила ещё не сохранены.',
    cancel: 'Отмена',
    chat: 'Чат с агентом',
    chatHint: 'Агент может только читать текущую сводку, анализировать её и давать рекомендации. Изменения выполняет суперадминистратор в панели.',
    placeholder: 'Напишите поручение...',
    send: 'Отправить',
    waiting: 'Обрабатывает...',
    noMessages: 'Чат пока пуст.',
    chatRetention: 'Сообщения чата автоматически удаляются через 7 дней.',
    clearChat: 'Удалить историю чата',
    confirmClearChat: 'Удалить всю историю чата? Это действие нельзя отменить.',
    chatDeleted: 'История чата удалена.',
    privacy: 'При каждом сообщении агент получает текущую агрегированную сводку приложения: мастера, цены, платежи, провайдеры и состояние системы. В сводке нет ключей, паролей, IBAN, идентификационных номеров и телефонов. Текст чата и сводка передаются выбранному провайдеру ИИ. История чата хранится в Supabase и автоматически удаляется через 7 дней; правила хранятся отдельно.',
    loadFailed: 'Не удалось загрузить сохранённые настройки агента.',
    failed: 'Не удалось выполнить запрос агенту.',
  },
  en: {
    title: 'Accountant and economic/strategic adviser',
    description: 'The agent reads the current summary, prepares accounting reports, and gives economic and strategic advice. It cannot change application records or settings.',
    on: 'Enabled',
    off: 'Disabled',
    enable: 'Enable agent',
    disable: 'Disable agent',
    rules: 'Adviser instructions',
    rulesHint: 'Set analysis priorities or answer format. Rules cannot grant permissions; do not enter passwords or API keys.',
    reloadRules: 'Reload saved rules',
    rulesReloaded: 'Saved rules loaded.',
    saveRules: 'Save rules',
    rulesSaved: 'Rules saved.',
    addRules: 'Add rules',
    editRules: 'Edit rules',
    deleteRules: 'Delete rules',
    confirmDeleteRules: 'Delete the saved agent rules?',
    rulesDeleted: 'Agent rules deleted.',
    noRules: 'No rules have been saved yet.',
    cancel: 'Cancel',
    chat: 'Chat with agent',
    chatHint: 'The agent can only read the current summary, analyze it, and give recommendations. The superadmin makes changes in the dashboard.',
    placeholder: 'Write a task...',
    send: 'Send',
    waiting: 'Working...',
    noMessages: 'The chat is empty.',
    chatRetention: 'Chat messages are automatically deleted after 7 days.',
    clearChat: 'Delete chat history',
    confirmClearChat: 'Delete the entire chat history? This cannot be undone.',
    chatDeleted: 'Chat history deleted.',
    privacy: 'Each message includes a current aggregate summary of craftsmen, prices, payments, providers, and system status. It excludes API keys, passwords, IBANs, tax IDs, and phone numbers. Chat text and the summary go to the selected AI provider. Chat history is stored in Supabase and automatically deleted after 7 days; rules are stored separately.',
    loadFailed: 'Could not load the saved agent settings.',
    failed: 'The agent request failed.',
  },
} as const;

interface SuperAdminScreenProps {
  lang: Language;
  currentUser: User;
  onBack: () => void;
  onOpenAdminTools: () => void;
}

export const SuperAdminScreen: React.FC<SuperAdminScreenProps> = ({
  lang,
  currentUser,
  onBack,
  onOpenAdminTools,
}) => {
  const t = translations[lang] || translations.ka;
  const panelCopy = cabinetPanelCopy[lang];
  const [openPanel,setOpenPanel] = useState<string|null>(null);
  const togglePanel = (id:string) => setOpenPanel(current=>current===id ? null : id);
  const adminCopy = ({
    ka: {
      remove: 'ადმინისტრატორის წაშლა', confirmRemove: 'გაუუქმდეს ადმინისტრატორის წვდომა ამ ნომერს?', removed: 'ადმინისტრატორი წაიშალა.', removeError: 'წაშლა ვერ მოხერხდა.',
      title: 'ადმინისტრატორების მართვა',
      description: 'შექმენი ადმინისტრატორის ანგარიში, მიუთითე უნიკალური ტელეფონის ნომერი და კომპანიის წილში მისი პროცენტი.',
      create: 'ადმინისტრატორის შექმნა', hide: 'ფორმის დახურვა', phone: 'ტელეფონის ნომერი', call: 'დარეკვა',
      password: 'პაროლი (მინიმუმ 12 სიმბოლო)', share: 'კომპანიის წილი (%)', save: 'შენახვა', cancel: 'გაუქმება',
      empty: 'ადმინისტრატორები ჯერ არ არის დამატებული.',
      locked: 'კონფიგურაციის ჩაკეტვის დროს ადმინისტრატორის შექმნა მიუწვდომელია.',
      created: 'ადმინისტრატორის ანგარიში წარმატებით შეიქმნა.',
      duplicate: 'ამ ტელეფონის ნომრით ანგარიში უკვე არსებობს. გამოიყენე სხვა ნომერი.',
      loadFailed: 'ადმინისტრატორების სია ვერ ჩაიტვირთა.',
      createFailed: 'ადმინისტრატორის შექმნა ვერ მოხერხდა.',
      invalidShare: 'წილი მიუთითე 0-დან 100-მდე, მაქსიმუმ ორი ათწილადი ნიშნით.',
      assignedShare: 'კომპანიის შენთვის მინიჭებული წილი', notAssigned: 'წილი მინიჭებული არ არის', admins: 'ადმინისტრატორები',
    },
    ru: {
      remove: 'Удалить администратора', confirmRemove: 'Отозвать права администратора у этого номера?', removed: 'Администратор удалён.', removeError: 'Не удалось удалить администратора.',
      title: 'Управление администраторами',
      description: 'Создайте учетную запись администратора, укажите уникальный номер телефона и его долю в компании.',
      create: 'Создать администратора', hide: 'Закрыть форму', phone: 'Номер телефона', call: 'Позвонить',
      password: 'Пароль (не менее 12 символов)', share: 'Доля компании (%)', save: 'Сохранить', cancel: 'Отмена',
      empty: 'Администраторы пока не добавлены.',
      locked: 'Создание администратора недоступно, пока настройки заблокированы.',
      created: 'Учетная запись администратора создана.',
      duplicate: 'Учетная запись с таким номером телефона уже существует. Укажите другой номер.',
      loadFailed: 'Не удалось загрузить список администраторов.',
      createFailed: 'Не удалось создать администратора.',
      invalidShare: 'Укажите долю от 0 до 100, максимум с двумя знаками после запятой.',
      assignedShare: 'Назначенная вам доля компании', notAssigned: 'Доля не назначена', admins: 'Администраторы',
    },
    en: {
      remove: 'Delete administrator', confirmRemove: 'Remove administrator access for this number?', removed: 'Administrator removed.', removeError: 'Could not remove administrator.',
      title: 'Administrator management',
      description: 'Create an administrator account with a unique phone number and its percentage share of the company.',
      create: 'Create administrator', hide: 'Close form', phone: 'Phone number', call: 'Call',
      password: 'Password (at least 12 characters)', share: 'Company share (%)', save: 'Save', cancel: 'Cancel',
      empty: 'No administrators have been added yet.',
      locked: 'Administrator creation is unavailable while configuration is locked.',
      created: 'Administrator account created successfully.',
      duplicate: 'An account with this phone number already exists. Use another number.',
      loadFailed: 'Could not load the administrator list.',
      createFailed: 'Could not create the administrator account.',
      invalidShare: 'Enter a share from 0 to 100 with up to two decimal places.',
      assignedShare: 'Your assigned company share', notAssigned: 'No share assigned', admins: 'Administrators',
    },
  } as const)[lang];

  const aiCopy = {
    ka: {
      title: 'AI პროვაიდერი',
      description: 'აირჩიე AI პროვაიდერი. მისი API გასაღები ინახება მხოლოდ სერვერზე და უკან არ ბრუნდება.',
      active: 'არჩეული',
      ready: 'გასაღები დამატებულია',
      missing: 'გასაღები არ არის',
      provider: 'AI პროვაიდერი',
      chooseProvider: 'ჯერ აირჩიე AI პროვაიდერი.',
      key: 'API გასაღები',
      placeholder: 'ჩასვი გასაღები — შენახვის შემდეგ ველი გასუფთავდება',
      save: 'გასაღების შენახვა / პროვაიდერის არჩევა',
      saved: 'AI პროვაიდერი შემოწმდა და პარამეტრები Supabase-ში უსაფრთხოდ შეინახა.',
      savedUnverified: 'API გასაღები დაცულად შეინახა, მაგრამ პროვაიდერთან კავშირის შემოწმება დროებით ვერ დასრულდა. გასაღები ცალკეა შენახული; მისი გამოყენებისთვის პროვაიდერი აირჩიე.',
      selected: 'შენახული პროვაიდერი არჩეულია. ჩატი ამ პროვაიდერის ცალკე შენახულ გასაღებს გამოიყენებს.',
      required: 'არჩეული პროვაიდერის API გასაღები ჯერ უნდა დაამატო.',
      invalid: 'გასაღები უარყოფილია. გადაამოწმე მისი სისწორე და შერჩეულ მოდელზე წვდომა.',
      saveFailed: 'AI პარამეტრები ვერ შეინახა. გადაამოწმე მონაცემთა ბაზის განახლება.',
      adminTools: 'ადმინისტრირების ინსტრუმენტები',
      note: 'ორივე მხარდაჭერილი AI პროვაიდერი გამოდგება ხელოსნების მხარდაჭერის ჩატისა და მოთხოვნისამებრ ანგარიშების მოსამზადებლად.',
      processing: 'მხარდაჭერის შეტყობინებები დასამუშავებლად არჩეულ AI პროვაიდერს ეგზავნება.',
      billing: 'OpenAI API-ის გამოყენების საფასური ChatGPT-ის გამოწერისგან ცალკეა.'
    },
    ru: {
      title: 'Провайдер ИИ',
      description: 'Выберите провайдера ИИ. API-ключ хранится только на сервере и не возвращается.',
      active: 'Выбран',
      ready: 'Ключ добавлен',
      missing: 'Ключ не добавлен',
      provider: 'Провайдер ИИ',
      chooseProvider: 'Сначала выберите провайдера ИИ.',
      key: 'API-ключ',
      placeholder: 'Вставьте ключ — поле очистится после сохранения',
      save: 'Сохранить ключ / выбрать провайдера',
      saved: 'Провайдер ИИ проверен, настройки безопасно сохранены в Supabase.',
      savedUnverified: 'API-ключ сохранён безопасно, но временно не удалось проверить подключение к провайдеру. Ключ сохранён отдельно; выберите провайдера, чтобы использовать его.',
      selected: 'Сохранённый провайдер выбран. Чат будет использовать его отдельный API-ключ.',
      required: 'Сначала добавьте API-ключ выбранного провайдера.',
      invalid: 'Ключ отклонён. Проверьте его и доступ к выбранной модели.',
      saveFailed: 'Не удалось сохранить настройки ИИ. Проверьте обновление базы данных.',
      adminTools: 'Инструменты администрирования',
      note: 'Оба поддерживаемых провайдера ИИ подходят для чата поддержки мастеров и подготовки отчётов по запросу.',
      processing: 'Сообщения поддержки отправляются выбранному провайдеру ИИ для обработки.',
      billing: 'Использование OpenAI API оплачивается отдельно от подписки ChatGPT.'
    },
    en: {
      title: 'AI provider',
      description: 'Choose an AI provider. Its API key stays on the server and is never returned.',
      active: 'Selected',
      ready: 'Key configured',
      missing: 'Key not set',
      provider: 'AI provider',
      chooseProvider: 'Choose an AI provider first.',
      key: 'API key',
      placeholder: 'Paste the key; this field clears after saving',
      save: 'Save key / select provider',
      saved: 'AI provider verified and settings saved securely in Supabase.',
      savedUnverified: 'The API key was saved securely, but the provider could not be checked right now. The key is stored separately; select that provider to use it.',
      selected: 'The saved provider is selected. The chat will use its separately stored API key.',
      required: 'Add an API key for the selected provider first.',
      invalid: 'The API key was rejected. Check that it is valid and has access to the selected model.',
      saveFailed: 'AI settings could not be saved. Check the database migration and try again.',
      adminTools: 'Administration tools',
      note: 'Both supported AI providers can power craftsman support chat and prepare reports when requested. Choose the option you prefer.',
      processing: 'Support messages are sent to the selected AI provider for processing.',
      billing: 'OpenAI API usage is billed separately from a ChatGPT subscription.'
    },
  }[lang] || {
    title: 'AI provider', description: 'Choose an AI provider. Its API key stays on the server and is never returned.',
    active: 'Selected', ready: 'Key configured', missing: 'Key not set', provider: 'AI provider', chooseProvider: 'Choose an AI provider first.',
    key: 'API key', placeholder: 'Paste the key; this field clears after saving', save: 'Verify and save',
    saved: 'AI provider verified and settings saved securely in Supabase.', required: 'Add an API key for the selected provider first.',
    adminTools: 'Administration tools', note: 'Both supported AI providers are available.',
    billing: 'OpenAI API usage is billed separately from a ChatGPT subscription.',
    processing: 'Support messages are sent to the selected AI provider for processing.',
  };

  // AI provider state. API keys are write-only and never restored to the browser.
  const [aiKeyInput, setAiKeyInput] = useState('');
  const [aiModelInput, setAiModelInput] = useState('');
  const [selectedAIProvider, setSelectedAIProvider] = useState<'gemini' | 'openai' | ''>('');
  const [geminiStatus, setGeminiStatus] = useState<any>(null);

  const [agentConfig, setAgentConfig] = useState<{ enabled: boolean; rules: string; messages: Array<{ role: 'user' | 'assistant'; content: string; createdAt: string }> }>({
    enabled: false,
    rules: '',
    messages: [],
  });
  const [agentRulesDraft, setAgentRulesDraft] = useState('');
  const [agentRulesEditing, setAgentRulesEditing] = useState(false);
  const [agentInput, setAgentInput] = useState('');
  const [agentBusy, setAgentBusy] = useState(false);
  const [agentError, setAgentError] = useState('');
  const [agentNotice, setAgentNotice] = useState('');

  // Recipient Account State (§3.5)
  const [recipient, setRecipient] = useState<any>({ iban: '', bankName: '', beneficiary: '', taxNumber: '', merchantAddress: '', merchantPhone: '', merchantEmail: '' });

  // Config Lock State (§3.5)
  const [configLock, setConfigLock] = useState<any>({ locked: false, lockedUntil: null });
  const [unlockCredential, setUnlockCredential] = useState('');

  // Bootstrap Migration State (§16.3)
  const [bootstrapStatus, setBootstrapStatus] = useState<any>(null);
  const [newPhone, setNewPhone] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [bootstrapOtp, setBootstrapOtp] = useState('');

  // Backend Config (§16.4)
  const [backendConfig, setBackendConfig] = useState<any>(null);

  // Craftsman Listing Price (§6.6, R-25)
  const [listingPrice, setListingPrice] = useState<{ amountMinor: number; currency: string }>({ amountMinor: 1000, currency: 'GEL' });
  const [newListingPriceGEL, setNewListingPriceGEL] = useState('10');

  const [top15Cities, setTop15Cities] = useState<Array<{id:string;name:string}>>([]);
  const [top15Professions, setTop15Professions] = useState<Array<{id:string;name:string}>>([]);
  const [top15Prices, setTop15Prices] = useState<Array<{cityId:string;professionId:string;amountMinor:number}>>([]);
  const [top15CityId, setTop15CityId] = useState('');
  const [top15ProfessionId, setTop15ProfessionId] = useState('');
  const [top15PriceGEL, setTop15PriceGEL] = useState('');
  const [top15Busy, setTop15Busy] = useState(false);
  const [top15Error, setTop15Error] = useState('');
  const [top15Notice, setTop15Notice] = useState('');

  // Payment Providers State (Bank of Georgia, TBC Bank, Stripe)
  const [paymentProviders, setPaymentProviders] = useState<any[]>([]);
  const [editingProvider, setEditingProvider] = useState<any | null>(null);
  const [providerForm, setProviderForm] = useState({
    clientId: '',
    secretKey: '',
    apiKey: '',
    webhookSecret: '',
    isActive: false,
  });
  const [showKeyMask, setShowKeyMask] = useState(false);
  const [bogVerification, setBogVerification] = useState<{ ok: boolean; message: string } | null>(null);
  const [checkingBog, setCheckingBog] = useState(false);
  const [providerSaveError, setProviderSaveError] = useState('');
  const [bogEnvironment, setBogEnvironment] = useState<'live' | 'sandbox'>('live');

  // Commercial Advertisements (§Task 10)
  const [ads, setAds] = useState<Advertisement[]>([]);
  const [showCreateAdModal, setShowCreateAdModal] = useState(false);
  const [deleteConfirmAd, setDeleteConfirmAd] = useState<Advertisement | null>(null);
  const [newAdCompany, setNewAdCompany] = useState('');
  const [newAdPhone, setNewAdPhone] = useState('+9955');
  const [newAdPassword, setNewAdPassword] = useState('');
  const [newAdDays, setNewAdDays] = useState('30');
  const [newAdPrice, setNewAdPrice] = useState('50');

  const [persistenceStatus, setPersistenceStatus] = useState<any>(null);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [successMsg, setSuccessMsg] = useState('');
  const [showLockConfirmModal, setShowLockConfirmModal] = useState(false);
  const [managedAdmins, setManagedAdmins] = useState<User[]>([]);
  const [showCreateAdmin, setShowCreateAdmin] = useState(false);
  const [newAdminPhone, setNewAdminPhone] = useState('');
  const [newAdminPassword, setNewAdminPassword] = useState('');
  const [newAdminSharePercent, setNewAdminSharePercent] = useState('');
  const [adminSaving, setAdminSaving] = useState(false);
  const [adminError, setAdminError] = useState('');
  const [adminNotice, setAdminNotice] = useState('');

  const loadAll = async () => {
    try {
      setLoading(true);
      void Promise.all([api.getCities(), api.getProfessions(), api.getAdminTop15Prices()])
        .then(([cities, professions, prices]) => {
          setTop15Cities(cities); setTop15Professions(professions); setTop15Prices(prices); setTop15Error('');
        })
        .catch(() => setTop15Error('Top 15-ის ფასები ვერ ჩაიტვირთა.'));
      const [aiStat, recStat, lockStat, bootStat, backStat, listPriceStat, provStat, adsStat, persistStat, agentStat, adminsStat] = await Promise.all([
        api.getAiProviderStatus(),
        api.getRecipientAccount(),
        api.getConfigLock(),
        api.getBootstrapStatus(),
        api.getBackendConfig(),
        api.getListingPrice().catch(() => null),
        api.getProviders('payment').catch(() => []),
        api.getAdminAds().catch(() => []),
        api.getPersistenceStatus().catch(() => null),
        api.getSuperAdminAgent().catch(() => null),
        api.getAdmins().catch(() => null),
      ]);
      setGeminiStatus(aiStat);
      if (agentStat) {
        setAgentConfig(agentStat);
        setAgentRulesDraft(agentStat.rules || '');
        setAgentRulesEditing(false);
      } else {
        setAgentError(superAdminAgentCopy[lang].loadFailed);
      }
      setSelectedAIProvider(aiStat.selectedProvider === 'openai' || aiStat.selectedProvider === 'gemini' ? aiStat.selectedProvider : '');
      setAiModelInput(aiStat.selectedProvider === 'gemini' ? (aiStat.geminiModel || '') : (aiStat.openaiModel || ''));
      setRecipient(recStat);
      setConfigLock(lockStat);
      setBootstrapStatus(bootStat);
      setBackendConfig(backStat);
      setPersistenceStatus(persistStat);
      if (listPriceStat) {
        setListingPrice(listPriceStat);
        setNewListingPriceGEL((listPriceStat.amountMinor / 100).toString());
      }
      setPaymentProviders(provStat || []);
      setAds(adsStat || []);
      if (adminsStat) {
        setManagedAdmins(adminsStat);
        setAdminError('');
      } else {
        setAdminError(adminCopy.loadFailed);
      }
    } catch (err: any) {
      console.error(err);
      setErrorMsg(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAll();
  }, []);

  useEffect(() => {
    const cleanupExpiredChatMessages = () => {
      const cutoff = Date.now() - 7 * 24 * 60 * 60 * 1000;
      setAgentConfig(current => {
        const messages = current.messages.filter(message => {
          const createdAt = Date.parse(message.createdAt);
          return Number.isFinite(createdAt) && createdAt >= cutoff;
        });
        return messages.length === current.messages.length ? current : { ...current, messages };
      });
    };
    const timer = window.setInterval(cleanupExpiredChatMessages, 60 * 1000);
    return () => window.clearInterval(timer);
  }, []);

  // Changing the form selection must not silently activate another provider.
  // Activation happens only after the administrator explicitly saves the form.
  const handleAiProviderChange = (provider: 'gemini' | 'openai' | '') => {
    setSelectedAIProvider(provider);
    setAiKeyInput('');
    setAiModelInput(provider === 'gemini' ? (geminiStatus?.geminiModel || '') : provider === 'openai' ? (geminiStatus?.openaiModel || '') : '');
    setErrorMsg('');
    setSuccessMsg('');
  };

  // Save the selected provider's key, or activate its separately saved key.
  const handleSaveAiProvider = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedAIProvider) {
      setErrorMsg(aiCopy.chooseProvider);
      return;
    }
    const hasSelectedKey = selectedAIProvider === 'gemini'
      ? geminiStatus?.geminiConfigured
      : geminiStatus?.openaiConfigured;
    if (!aiKeyInput.trim() && !hasSelectedKey) {
      setErrorMsg(aiCopy.required);
      return;
    }
    if (!aiModelInput.trim()) {
      setErrorMsg(lang === 'ka' ? 'აირჩიეთ ან ჩაწერეთ AI მოდელის იდენტიფიკატორი.' : lang === 'ru' ? 'Укажите модель ИИ.' : 'Enter an AI model identifier.');
      return;
    }
    setErrorMsg('');
    setSuccessMsg('');
    try {
      setLoading(true);
      const res = await api.updateAiProvider(selectedAIProvider, aiKeyInput.trim() || undefined, aiModelInput.trim());
      setGeminiStatus(res);
      setAiKeyInput('');
      if (res.providerVerified) {
        setSelectedAIProvider(res.selectedProvider || selectedAIProvider);
        setSuccessMsg(aiCopy.saved);
      } else if (res.keySaved && !res.providerSelected) {
        setSelectedAIProvider(res.selectedProvider || '');
        setSuccessMsg(aiCopy.savedUnverified);
      } else {
        setSelectedAIProvider(res.selectedProvider || selectedAIProvider);
        setSuccessMsg(aiCopy.selected);
      }
    } catch (err: any) {
      const errorCode = err.code || err.data?.code;
      if (err.status === 423) {
        setErrorMsg('423 CONFIG_LOCKED: Cannot modify AI settings during the configuration lock.');
      } else if (errorCode === 'AI_SETTINGS_PERSIST_FAILED') {
        setErrorMsg(aiCopy.saveFailed);
      } else {
        setErrorMsg(err.message || aiCopy.invalid);
      }
    } finally {
      setLoading(false);
    }
  };

  const handleToggleAgent = async () => {
    setAgentError('');
    setAgentNotice('');
    try {
      setAgentBusy(true);
      const updated = await api.updateSuperAdminAgent({ enabled: !agentConfig.enabled }) as typeof agentConfig;
      setAgentConfig(updated);
      setAgentNotice(updated.enabled ? superAdminAgentCopy[lang].on : superAdminAgentCopy[lang].off);
    } catch (err: any) {
      setAgentError(err.message || superAdminAgentCopy[lang].failed);
    } finally {
      setAgentBusy(false);
    }
  };

  const handleReloadAgentRules = async () => {
    setAgentError('');
    setAgentNotice('');
    try {
      setAgentBusy(true);
      const saved = await api.getSuperAdminAgent() as typeof agentConfig;
      setAgentConfig(saved);
      setAgentRulesDraft(saved.rules || '');
      setAgentRulesEditing(false);
      setAgentNotice(superAdminAgentCopy[lang].rulesReloaded);
    } catch (err: any) {
      setAgentError(err.message || superAdminAgentCopy[lang].loadFailed);
    } finally {
      setAgentBusy(false);
    }
  };

  const handleSaveAgentRules = async () => {
    setAgentError('');
    setAgentNotice('');
    try {
      setAgentBusy(true);
      const updated = await api.updateSuperAdminAgent({ rules: agentRulesDraft }) as typeof agentConfig;
      setAgentConfig(updated);
      setAgentRulesDraft(updated.rules || '');
      setAgentRulesEditing(false);
      setAgentNotice(superAdminAgentCopy[lang].rulesSaved);
    } catch (err: any) {
      setAgentError(err.message || superAdminAgentCopy[lang].failed);
    } finally {
      setAgentBusy(false);
    }
  };

  const handleDeleteAgentRules = async () => {
    if (!window.confirm(superAdminAgentCopy[lang].confirmDeleteRules)) return;
    setAgentError('');
    setAgentNotice('');
    try {
      setAgentBusy(true);
      const updated = await api.updateSuperAdminAgent({ rules: '' }) as typeof agentConfig;
      setAgentConfig(updated);
      setAgentRulesDraft('');
      setAgentRulesEditing(false);
      setAgentNotice(superAdminAgentCopy[lang].rulesDeleted);
    } catch (err: any) {
      setAgentError(err.message || superAdminAgentCopy[lang].failed);
    } finally {
      setAgentBusy(false);
    }
  };

  const handleClearAgentChat = async () => {
    if (!agentConfig.messages.length || !window.confirm(superAdminAgentCopy[lang].confirmClearChat)) return;
    setAgentError('');
    setAgentNotice('');
    try {
      setAgentBusy(true);
      await api.clearSuperAdminAgentChat();
      setAgentConfig(current => ({ ...current, messages: [] }));
      setAgentInput('');
      setAgentNotice(superAdminAgentCopy[lang].chatDeleted);
    } catch (err: any) {
      setAgentError(err.message || superAdminAgentCopy[lang].failed);
    } finally {
      setAgentBusy(false);
    }
  };

  const handleAgentChat = async (e: React.FormEvent) => {
    e.preventDefault();
    const text = agentInput.trim();
    if (!text || !agentConfig.enabled || agentBusy || agentRulesEditing) return;
    setAgentError('');
    setAgentNotice('');
    try {
      setAgentBusy(true);
      const updated: any = await api.sendSuperAdminAgentMessage(text);
      setAgentConfig({ enabled: updated.enabled, rules: updated.rules || '', messages: updated.messages || [] });
      setAgentInput('');
    } catch (err: any) {
      if (Array.isArray(err.data?.messages)) {
        setAgentConfig((current) => ({ ...current, messages: err.data.messages }));
        setAgentInput('');
      }
      setAgentError(err.message || superAdminAgentCopy[lang].failed);
    } finally {
      setAgentBusy(false);
    }
  };

  // Update Recipient Account
  const handleUpdateRecipient = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setSuccessMsg('');
    try {
      setLoading(true);
      await api.updateRecipientAccount(recipient);
      setSuccessMsg('Recipient company account updated.');
    } catch (err: any) {
      if (err.status === 423) {
        setErrorMsg('423 CONFIG_LOCKED: Recipient account locked.');
      } else {
        setErrorMsg(err.message);
      }
    } finally {
      setLoading(false);
    }
  };

  // Activate 6-Month Config Lock (§3.5)
  const executeActivateLock = async () => {
    setShowLockConfirmModal(false);
    setErrorMsg('');
    setSuccessMsg('');
    try {
      setLoading(true);
      const res = await api.activateConfigLock();
      setConfigLock(res);
      setSuccessMsg(lang === 'ka'
        ? 'კონფიგურაცია 6 თვით ჩაიკეტა. აპი არჩეულ AI პროვაიდერზე იმუშავებს.'
        : lang === 'ru'
          ? 'Настройки заблокированы на 6 месяцев. Приложение будет использовать выбранный провайдер ИИ.'
          : 'Configuration locked for 6 months. The app will use the selected AI provider.');
    } catch (err: any) {
      setErrorMsg(err.message);
    } finally {
      setLoading(false);
    }
  };

  // Unlock with credential
  const handleUnlock = async () => {
    setErrorMsg('');
    setSuccessMsg('');
    try {
      setLoading(true);
      const res = await api.unlockConfig(unlockCredential);
      setConfigLock(res);
      setUnlockCredential('');
      setSuccessMsg('Configuration successfully unlocked.');
    } catch (err: any) {
      setErrorMsg(err.message);
    } finally {
      setLoading(false);
    }
  };

  // Bootstrap Migration (§16.3)
  const handleMigrateBootstrap = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setSuccessMsg('');
    try {
      setLoading(true);
      await api.migrateBootstrap(newPhone, newPassword, bootstrapOtp);
      setSuccessMsg('Bootstrap disabled forever! Super Admin credentials finalized.');
      loadAll();
    } catch (err: any) {
      setErrorMsg(err.message);
    } finally {
      setLoading(false);
    }
  };

  // Update Listing Subscription Price (§6.6, R-25)
  const handleUpdateListingPrice = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setSuccessMsg('');
    try {
      setLoading(true);
      const val = parseFloat(newListingPriceGEL);
      if (!Number.isFinite(val) || val < 0) {
        setErrorMsg('Enter a valid price of 0 GEL or more');
        return;
      }
      const res = await api.updateListingPrice(Math.round(val * 100));
      setListingPrice(res);
      setSuccessMsg(`Listing subscription price updated to ${val} GEL.`);
    } catch (err: any) {
      if (err.status === 423) {
        setErrorMsg('423 CONFIG_LOCKED: Cannot modify listing price during 6-month lock.');
      } else {
        setErrorMsg(err.message || 'Failed to update listing price');
      }
    } finally {
      setLoading(false);
    }
  };

  const selectedTop15Price = top15Prices.find(p => p.cityId === top15CityId && p.professionId === top15ProfessionId);
  useEffect(() => {
    setTop15PriceGEL(selectedTop15Price ? (selectedTop15Price.amountMinor / 100).toFixed(2) : '');
  }, [top15CityId, top15ProfessionId, selectedTop15Price?.amountMinor]);

  const handleUpdateTop15Price = async (e: React.FormEvent) => {
    e.preventDefault();
    setTop15Error(''); setTop15Notice('');
    const amount = Number(top15PriceGEL);
    if (!top15CityId || !top15ProfessionId || !top15PriceGEL.trim() || !Number.isFinite(amount) || amount <= 0 || !/^\d+(?:\.\d{1,2})?$/.test(top15PriceGEL.trim())) {
      setTop15Error('აირჩიე ქალაქი, პროფესია და დადებითი ფასი, მაქსიმუმ ორი ათწილადით.'); return;
    }
    try {
      setTop15Busy(true);
      const result = await api.updateTop15Price(top15CityId, top15ProfessionId, Math.round(amount * 100));
      setTop15Prices(current => [...current.filter(p => !(p.cityId === top15CityId && p.professionId === top15ProfessionId)), result]);
      setTop15Notice('Top 15-ის ფასი შენახულია.');
    } catch (err: any) {
      setTop15Error(err.status === 423 ? 'ფასის შეცვლა დაბლოკილია კონფიგურაციის საკეტით.' : (err.message || 'Top 15-ის ფასი ვერ შეიცვალა.'));
    } finally { setTop15Busy(false); }
  };

  // Payment Providers Handlers (Bank of Georgia, TBC, Stripe)
  const handleOpenEditProvider = (prov: any) => {
    setProviderSaveError('');
    setBogVerification(null);
    setBogEnvironment('live');
    setEditingProvider(prov);
    setProviderForm({
      clientId: prov.clientId || '',
      // Secret values are never returned by the API; blank means keep the saved value.
      secretKey: '',
      apiKey: '',
      webhookSecret: '',
      isActive: prov.isActive,
    });
    setShowKeyMask(false);
  };

  const handleVerifyBog = async () => {
    setBogVerification(null);
    setCheckingBog(true);
    try {
      const result = await api.verifyBogCredentials(providerForm.clientId, providerForm.secretKey, bogEnvironment);
      if (result.verified !== true) throw new Error(lang === 'ka' ? 'ბანკის ავტორიზაციის დადასტურება ვერ მივიღეთ.' : lang === 'ru' ? 'Подтверждение авторизации от банка не получено.' : 'Bank authentication was not confirmed.');
      setBogVerification({ ok: true, message: lang === 'ka' ? 'ბანკმა ავტორიზაცია დაადასტურა. გადახდა არ დაწყებულა.' : lang === 'ru' ? 'Банк подтвердил авторизацию. Платёж не инициирован.' : 'Bank authentication succeeded. No payment was started.' });
    } catch (error) {
      setBogVerification({ ok: false, message: error instanceof Error ? error.message : 'Bank authentication could not be checked.' });
    } finally {
      setCheckingBog(false);
    }
  };

  const handleSaveProvider = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingProvider || loading || checkingBog || (editingProvider.id === 'prov-bog' && bogEnvironment === 'sandbox')) return;
    setProviderSaveError('');
    setErrorMsg('');
    setSuccessMsg('');
    try {
      setLoading(true);
      const result = await api.updatePaymentProvider(editingProvider.id, providerForm);
      setPaymentProviders(current => current.map(provider => provider.id === result.provider.id ? result.provider : provider));
      setProviderForm(form => ({ ...form, secretKey: '', apiKey: '', webhookSecret: '' }));
      setSuccessMsg(`საგადახდო პროვაიდერი „${editingProvider.name}“ წარმატებით განახლდა!`);
      setEditingProvider(null);
    } catch (err: any) {
      setProviderSaveError(err.message || 'პროვაიდერის განახლება ვერ მოხერხდა');
    } finally {
      setLoading(false);
    }
  };

  const handleToggleProviderActive = async (prov: any) => {
    setErrorMsg('');
    setSuccessMsg('');
    try {
      setLoading(true);
      const newActive = !prov.isActive;
      await api.updatePaymentProvider(prov.id, { isActive: newActive });
      setSuccessMsg(`${prov.name} ${newActive ? 'ჩართულია კონფიგურაციაში' : 'გამორთულია'}!`);
      const updated = await api.getProviders('payment');
      setPaymentProviders(updated);
    } catch (err: any) {
      if (err.status === 423) {
        setErrorMsg('423 CONFIG_LOCKED: Cannot toggle provider during lock.');
      } else {
        setErrorMsg(err.message || 'სტატუსის შეცვლა ვერ მოხერხდა');
      }
    } finally {
      setLoading(false);
    }
  };

  // Advertisements Handlers (§Task 10)
  const handleBlockAndDeleteAd = async (adId: string) => {
    try {
      setLoading(true);
      setErrorMsg('');
      setSuccessMsg('');
      await api.blockAndDeleteAdminAd(adId);
      setSuccessMsg('სარეკლამო ბანერი წაიშალა და პარტნიორის ანგარიში დაიბლოკა!');
      loadAll();
    } catch (err: any) {
      setErrorMsg(err.message || 'წაშლა და დაბლოკვა ვერ მოხერხდა');
    } finally {
      setLoading(false);
      setDeleteConfirmAd(null);
    }
  };

  const handleCreateAd = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      setLoading(true);
      setErrorMsg('');
      setSuccessMsg('');
      await api.createAdminAd({
        company_name: newAdCompany.trim(),
        phone_number: newAdPhone.trim(),
        password: newAdPassword.trim(),
        days: parseInt(newAdDays || '30', 10),
        price_gel: parseFloat(newAdPrice || '50'),
      });
      setSuccessMsg('სარეკლამო პარტნიორი წარმატებით შეიქმნა!');
      setNewAdCompany('');
      setNewAdPhone('+9955');
      setNewAdPassword('');
      setShowCreateAdModal(false);
      loadAll();
    } catch (err: any) {
      setErrorMsg(err.message || 'შექმნა ვერ მოხერხდა');
    } finally {
      setLoading(false);
    }
  };

  const removeAdmin = async (admin: User) => {
    if (!window.confirm(adminCopy.confirmRemove + ' ' + admin.phone)) return;
    setAdminSaving(true);
    setAdminError('');
    setAdminNotice('');
    try {
      await api.request('/admin/admins/' + encodeURIComponent(admin.id), { method: 'DELETE' });
      setManagedAdmins(previous => previous.filter(item => item.id !== admin.id));
      setAdminNotice(adminCopy.removed);
    } catch {
      setAdminError(adminCopy.removeError);
    } finally {
      setAdminSaving(false);
    }
  };

  const handleCreateAdmin = async (e: React.FormEvent) => {
    e.preventDefault();
    setAdminError('');
    setAdminNotice('');
    const sharePercent = Number(newAdminSharePercent);
    const shareCents = Math.round(sharePercent * 100);
    if (!Number.isFinite(sharePercent) || sharePercent < 0 || sharePercent > 100 || Math.abs(sharePercent * 100 - shareCents) > 1e-7) {
      setAdminError(adminCopy.invalidShare);
      return;
    }

    try {
      setAdminSaving(true);
      const createdAdmin = await api.createAdmin({
        phone: newAdminPhone.trim(),
        password: newAdminPassword,
        adminSharePercent: sharePercent,
      });
      setManagedAdmins(current => [...current.filter(admin => admin.id !== createdAdmin.id), createdAdmin]);
      setNewAdminPhone('');
      setNewAdminPassword('');
      setNewAdminSharePercent('');
      setShowCreateAdmin(false);
      setAdminNotice(adminCopy.created);
    } catch (err: any) {
      setAdminError(err.status === 409 ? adminCopy.duplicate : err.status === 423 ? adminCopy.locked : adminCopy.createFailed);
    } finally {
      setAdminSaving(false);
    }
  };

  return localizeTree(lang, (
    <div className="superadmin-dashboard @container/superadmin min-w-0 relative isolate mx-auto flex w-full max-w-[1480px] flex-1 flex-col gap-5 px-4 pb-24 pt-5 text-slate-100 animate-fade-in">
      <header className="flex min-w-0 items-center gap-3 rounded-3xl border border-cyan-400/20 bg-slate-900/80 p-5">
        <ShieldAlert className="h-7 w-7 text-cyan-200" />
        <div className="min-w-0"><h2 className="text-xl font-bold text-white">{t.superAdminCabinet}</h2><p className="mt-1 text-sm text-slate-400">{panelCopy.hint}</p></div>
      </header>
      <StaffGroupChat lang={lang} />
      <button type="button" onClick={onOpenAdminTools} style={{minHeight:'5rem'}} className="flex w-full items-center gap-3 rounded-2xl px-5 py-5 text-left text-base font-bold">
        <Settings2 className="h-5 w-5" /><span className="min-w-0 flex-1 break-words">{aiCopy.adminTools}</span>
      </button>

      {errorMsg && (
        <div className="bg-rose-500/10 border border-rose-500/30 rounded-xl p-3 text-xs text-rose-300 flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0 text-rose-400" />
          <span>{errorMsg}</span>
        </div>
      )}

      {successMsg && (
        <div className="bg-emerald-500/10 border border-emerald-500/30 rounded-xl p-3 text-xs text-emerald-300 flex items-center gap-2">
          <CheckCircle className="w-4 h-4 shrink-0 text-emerald-400" />
          <span>{successMsg}</span>
        </div>
      )}

      <CabinetPanel lang={lang} id="admins" title={adminCopy.title} icon={<ShieldAlert className="h-5 w-5" />} open={openPanel==='admins'} onToggle={()=>togglePanel('admins')}>
      <section className="superadmin-panel rounded-3xl p-5 @min-[640px]/superadmin:p-6 space-y-4">
        <div className="flex flex-col gap-3 @min-[640px]/superadmin:flex-row @min-[640px]/superadmin:items-center @min-[640px]/superadmin:justify-between">
          <div>
            <h3 className="text-base font-bold text-white">{adminCopy.title}</h3>
            <p className="mt-1 max-w-3xl text-xs leading-relaxed text-slate-400">{adminCopy.description}</p>
          </div>
          <button
            type="button"
            onClick={() => {
              setShowCreateAdmin(current => !current);
              setAdminError('');
              setAdminNotice('');
            }}
            disabled={configLock.locked || adminSaving}
            className="min-h-10 shrink-0 rounded-xl border border-cyan-300/25 bg-cyan-300/10 px-4 py-2 text-sm font-bold text-cyan-100 transition-colors hover:border-cyan-200/40 hover:bg-cyan-300/15 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {showCreateAdmin ? adminCopy.hide : adminCopy.create}
          </button>
        </div>

        {configLock.locked && <p className="rounded-xl border border-amber-400/20 bg-amber-400/5 px-3 py-2 text-xs text-amber-200">{adminCopy.locked}</p>}
        {adminError && <p role="alert" className="rounded-xl border border-rose-400/20 bg-rose-400/5 px-3 py-2 text-xs text-rose-200">{adminError}</p>}
        {adminNotice && <p role="status" className="rounded-xl border border-emerald-400/20 bg-emerald-400/5 px-3 py-2 text-xs text-emerald-200">{adminNotice}</p>}

        {showCreateAdmin && (
          <form onSubmit={handleCreateAdmin} className="grid grid-cols-1 gap-3 rounded-2xl border border-slate-700/80 bg-slate-950/50 p-4 @min-[768px]/superadmin:grid-cols-2">
            <label className="space-y-1 text-xs font-semibold text-slate-300">
              <span>{adminCopy.phone}</span>
              <input
                type="tel"
                autoComplete="tel"
                inputMode="tel"
                value={newAdminPhone}
                onChange={event => setNewAdminPhone(event.target.value)}
                required
                className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2.5 text-sm text-white outline-none focus:border-cyan-300"
              />
            </label>
            <label className="space-y-1 text-xs font-semibold text-slate-300">
              <span>{adminCopy.password}</span>
              <input
                type="password"
                autoComplete="new-password"
                minLength={12}
                maxLength={128}
                value={newAdminPassword}
                onChange={event => setNewAdminPassword(event.target.value)}
                required
                className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2.5 text-sm text-white outline-none focus:border-cyan-300"
              />
            </label>
            <label className="space-y-1 text-xs font-semibold text-slate-300 @min-[768px]/superadmin:col-span-2">
              <span>{adminCopy.share}</span>
              <input
                type="number"
                inputMode="decimal"
                min="0"
                max="100"
                step="0.01"
                value={newAdminSharePercent}
                onChange={event => setNewAdminSharePercent(event.target.value)}
                required
                className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2.5 text-sm text-white outline-none focus:border-cyan-300 @min-[768px]/superadmin:max-w-xs"
              />
            </label>
            <div className="flex flex-wrap gap-2 @min-[768px]/superadmin:col-span-2">
              <button
                type="submit"
                disabled={adminSaving || configLock.locked}
                className="min-h-10 rounded-xl bg-cyan-300 px-5 py-2 text-sm font-bold text-slate-950 transition-colors hover:bg-cyan-200 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {adminSaving ? '…' : adminCopy.save}
              </button>
              <button
                type="button"
                onClick={() => setShowCreateAdmin(false)}
                disabled={adminSaving}
                className="min-h-10 rounded-xl border border-slate-600 px-5 py-2 text-sm font-semibold text-slate-200 transition-colors hover:bg-slate-800 disabled:opacity-50"
              >
                {adminCopy.cancel}
              </button>
            </div>
          </form>
        )}

        <div className="space-y-2">
          <h4 className="text-xs font-bold uppercase tracking-wide text-slate-400">{adminCopy.admins} ({managedAdmins.length})</h4>
          {managedAdmins.length === 0 ? (
            <p className="rounded-xl border border-slate-800 bg-slate-950/40 px-3 py-3 text-xs text-slate-500">{adminCopy.empty}</p>
          ) : (
            <div className="grid grid-cols-1 gap-2 @min-[640px]/superadmin:grid-cols-2 @min-[1280px]/superadmin:grid-cols-3">
              {managedAdmins.map(admin => (
                <div key={admin.id} className="flex min-w-0 flex-wrap items-center gap-3 rounded-xl border border-slate-800 bg-slate-950/50 px-3 py-3">
                  <span dir="ltr" className="w-full break-all text-sm font-semibold text-slate-200">{admin.phone}</span>
                  <span className="shrink-0 rounded-full border border-cyan-300/20 bg-cyan-300/5 px-2.5 py-1 text-xs font-bold text-cyan-100">
                    {typeof admin.adminSharePercent === 'number' ? String(admin.adminSharePercent) + '%' : adminCopy.notAssigned}
                  </span>
                  <a href={`tel:${admin.phone}`} aria-label={`${adminCopy.call}: ${admin.phone}`}
                    className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-emerald-800 bg-emerald-950/80 px-2 py-2 text-xs font-semibold text-emerald-400 transition-colors hover:bg-emerald-900">
                    <PhoneCall aria-hidden="true" className="h-3.5 w-3.5 shrink-0" />
                    {adminCopy.call}
                  </a>
                  {admin.id !== currentUser.id && !admin.roles.includes('SUPER_ADMIN') && (
                    <button type="button" disabled={adminSaving || configLock.locked}
                      onClick={() => removeAdmin(admin)}
                      className="rounded-lg border border-rose-400/40 px-2 py-2 text-xs font-semibold text-rose-300 disabled:opacity-50">
                      {adminCopy.remove}
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      </section>
      </CabinetPanel>

      <div className="grid grid-cols-1 items-start gap-4 @min-[640px]/superadmin:grid-cols-2">
      {/* 1. Configuration Lock (§3.5 & §3.6) */}
      <CabinetPanel lang={lang} id="lock" title={t.lockStatus} icon={<Lock className="h-5 w-5" />} open={openPanel==='lock'} onToggle={()=>togglePanel('lock')}>
      <div className="superadmin-panel rounded-3xl p-5 @min-[640px]/superadmin:p-6 space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className={`p-2 rounded-xl border ${configLock.locked ? 'bg-amber-500/10 text-amber-400 border-amber-500/30' : 'bg-slate-800 text-slate-300 border-slate-700'}`}>
              {configLock.locked ? <Lock className="w-5 h-5" /> : <Unlock className="w-5 h-5" />}
            </div>
            <div>
              <h3 className="text-xs font-bold text-white">{t.lockStatus}</h3>
              <p className="text-[10px] text-slate-400">
                {configLock.locked ? `Locked until ${formatLocalizedDate(lang, configLock.lockedUntil)}` : 'Unlocked (Config edits allowed)'}
              </p>
            </div>
          </div>
        </div>

        {configLock.locked ? (
          <div className="space-y-2 pt-2 border-t border-slate-800">
            <p className="text-[11px] text-amber-300">
              {lang === 'ka' ? 'ავტონომიური რეჟიმი ჩართულია. ჩატი და ანგარიშები იყენებს არჩეულ AI პროვაიდერს. პარამეტრების ცვლილება დაბლოკილია.' : lang === 'ru' ? 'Автономный режим включён. Чат и отчёты используют выбранный провайдер ИИ. Изменение настроек заблокировано.' : 'Autonomous mode is active. Chat and reports use the selected AI provider. Configuration edits are locked.'}
            </p>
            <div className="flex gap-2">
              <input
                type="password"
                value={unlockCredential}
                onChange={(e) => setUnlockCredential(e.target.value)}
                placeholder="Emergency Unlock Credential"
                className="flex-1 bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs font-mono text-white focus:outline-none focus:border-amber-500"
              />
              <button
                onClick={handleUnlock}
                className="bg-slate-800 hover:bg-slate-700 text-amber-400 font-bold px-3 py-2 rounded-xl text-xs border border-slate-700 shrink-0"
              >
                Unlock
              </button>
            </div>
          </div>
        ) : (
          <button
            onClick={() => setShowLockConfirmModal(true)}
            disabled={loading || !geminiStatus?.configured}
            className="w-full bg-gradient-to-r from-amber-500 to-amber-600 hover:from-amber-400 text-slate-950 font-bold py-2.5 rounded-xl text-xs shadow disabled:opacity-50"
          >
            {t.activateLock}
          </button>
        )}
      </div>
      </CabinetPanel>

      {/* 2. AI provider setup: Gemini and OpenAI */}
      <CabinetPanel lang={lang} id="ai" title={aiCopy.title} icon={<Cpu className="h-5 w-5" />} open={openPanel==='ai'} onToggle={()=>togglePanel('ai')}>
      <div className="superadmin-panel rounded-3xl p-5 @min-[640px]/superadmin:p-6 space-y-4">
        <div className="superadmin-action-row flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <div className="p-2 rounded-xl bg-indigo-500/10 text-indigo-400 border border-indigo-500/30">
              <Cpu className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-xs font-bold text-white">{aiCopy.title}</h3>
              <p className="text-[10px] text-slate-400">{aiCopy.description}</p>
            </div>
          </div>
          <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${geminiStatus?.configured ? 'bg-emerald-500/20 text-emerald-400 border-emerald-500/40' : 'bg-rose-500/20 text-rose-400 border-rose-500/40'}`}>
            {geminiStatus?.configured ? aiCopy.ready : aiCopy.missing}
          </span>
        </div>

        <div className="bg-indigo-950/40 border border-indigo-500/30 rounded-2xl p-3 text-[11px] text-indigo-300 space-y-2">
          <p className="font-semibold text-white">{aiCopy.note}</p>
          <p className="text-[10px] text-slate-300">{aiCopy.billing}</p>
          <p className="text-[10px] text-slate-400">{aiCopy.processing}</p>
          <div className="flex flex-wrap gap-2">
            <span className={`text-[10px] rounded-full border px-2 py-1 ${geminiStatus?.geminiConfigured ? 'text-emerald-300 border-emerald-500/40' : 'text-slate-400 border-slate-700'}`}>
              Gemini: {geminiStatus?.geminiConfigured ? aiCopy.ready : aiCopy.missing}
            </span>
            <span className={`text-[10px] rounded-full border px-2 py-1 ${geminiStatus?.openaiConfigured ? 'text-emerald-300 border-emerald-500/40' : 'text-slate-400 border-slate-700'}`}>
              OpenAI: {geminiStatus?.openaiConfigured ? aiCopy.ready : aiCopy.missing}
            </span>
          </div>
          <div className="flex flex-wrap gap-3 pt-1 text-[10px]">
            <a href="https://aistudio.google.com/app/apikey" target="_blank" rel="noreferrer" className="text-indigo-300 underline underline-offset-2">Google AI Studio — Gemini key</a>
            <a href="https://platform.openai.com/api-keys" target="_blank" rel="noreferrer" className="text-indigo-300 underline underline-offset-2">OpenAI Platform — API key</a>
          </div>
        </div>

        <form onSubmit={handleSaveAiProvider} className="space-y-2.5 pt-1">
          <div className="space-y-1">
            <label className="text-[10px] text-slate-400">{aiCopy.provider}</label>
            <select
              disabled={loading || configLock.locked}
              value={selectedAIProvider}
              onChange={(e) => { void handleAiProviderChange(e.target.value as 'gemini' | 'openai' | ''); }}
              className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-indigo-400"
            >
              <option value="" disabled>{aiCopy.chooseProvider}</option>
              <option value="gemini">Google Gemini</option>
              <option value="openai">OpenAI (ChatGPT API)</option>
            </select>
          </div>
          <div className="space-y-1">
            <label className="text-[10px] text-slate-400">{selectedAIProvider === 'gemini' ? 'Gemini' : selectedAIProvider === 'openai' ? 'OpenAI (ChatGPT API)' : aiCopy.key}</label>
            <input
              type="password"
              autoComplete="new-password"
              value={aiKeyInput}
              onChange={(e) => setAiKeyInput(e.target.value)}
              placeholder={aiCopy.placeholder}
              className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white font-mono focus:outline-none focus:border-indigo-400"
              required={selectedAIProvider === 'gemini' ? !geminiStatus?.geminiConfigured : selectedAIProvider === 'openai' ? !geminiStatus?.openaiConfigured : false}
            />
          </div>
          <div className="space-y-1">
            <label className="text-[10px] text-slate-400">{lang === 'ka' ? 'AI მოდელი' : lang === 'ru' ? 'Модель ИИ' : 'AI model'}</label>
            <input
              type="text"
              autoComplete="off"
              value={aiModelInput}
              onChange={(e) => setAiModelInput(e.target.value)}
              placeholder={lang === 'ka' ? 'მოდელის იდენტიფიკატორი' : lang === 'ru' ? 'Идентификатор модели' : 'Model identifier'}
              maxLength={128}
              required
              disabled={loading || configLock.locked || !selectedAIProvider}
              className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white font-mono focus:outline-none focus:border-indigo-400"
            />
          </div>
          <button
            type="submit"
            disabled={loading || configLock.locked || !selectedAIProvider}
            className="w-full bg-indigo-600 hover:bg-indigo-500 text-white font-bold py-2 rounded-xl text-xs transition-all disabled:opacity-50"
          >
            {aiCopy.save}
          </button>
        </form>
      </div>
      </CabinetPanel>
      </div>

      {/* Superadmin accountant/adviser: analysis preferences and chat */}
      <CabinetPanel lang={lang} id="adviser" title={superAdminAgentCopy[lang].title} icon={<Cpu className="h-5 w-5" />} open={openPanel==='adviser'} onToggle={()=>togglePanel('adviser')}>
      <section className="superadmin-panel superadmin-panel-featured rounded-3xl p-5 @min-[640px]/superadmin:p-6 space-y-5" aria-labelledby="superadmin-agent-title">
        <div className="superadmin-action-row flex items-start justify-between gap-3">
          <div>
            <h3 id="superadmin-agent-title" className="text-sm font-bold text-white">{superAdminAgentCopy[lang].title}</h3>
            <p className="mt-1 text-[11px] text-slate-400">{superAdminAgentCopy[lang].description}</p>
          </div>
          <button
            type="button"
            onClick={handleToggleAgent}
            disabled={agentBusy}
            aria-pressed={agentConfig.enabled}
            className={`shrink-0 rounded-xl px-3 py-2 text-xs font-bold transition-colors disabled:opacity-50 ${agentConfig.enabled ? 'bg-emerald-600 text-white' : 'bg-slate-700 text-slate-200'}`}
          >
            {agentConfig.enabled ? superAdminAgentCopy[lang].disable : superAdminAgentCopy[lang].enable}
          </button>
        </div>

        <div className={`inline-flex rounded-full border px-2.5 py-1 text-[10px] font-bold ${agentConfig.enabled ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-300' : 'border-slate-700 bg-slate-800 text-slate-400'}`}>
          {agentConfig.enabled ? superAdminAgentCopy[lang].on : superAdminAgentCopy[lang].off}
        </div>

        <div className="space-y-2">
          <div className="superadmin-action-row flex items-center justify-between gap-2">
            <h4 className="text-xs font-semibold text-white">{superAdminAgentCopy[lang].rules}</h4>
            {!agentRulesEditing && (
              <button
                type="button"
                onClick={handleReloadAgentRules}
                disabled={agentBusy}
                className="rounded-lg bg-slate-800 px-3 py-1.5 text-[10px] font-semibold text-slate-200 hover:bg-slate-700 disabled:opacity-50"
              >
                {superAdminAgentCopy[lang].reloadRules}
              </button>
            )}
          </div>
          {agentRulesEditing ? (
            <>
              <textarea
                id="superadmin-agent-rules"
                value={agentRulesDraft}
                onChange={(e) => setAgentRulesDraft(e.target.value)}
                maxLength={6000}
                rows={4}
                placeholder={superAdminAgentCopy[lang].rulesHint}
                className="w-full resize-y rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white placeholder:text-slate-500 focus:border-indigo-400 focus:outline-none"
              />
              <p className="text-[10px] text-slate-500">{superAdminAgentCopy[lang].rulesHint}</p>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={handleSaveAgentRules}
                  disabled={agentBusy || agentRulesDraft.length > 6000}
                  className="rounded-xl bg-indigo-600 px-4 py-2 text-xs font-bold text-white hover:bg-indigo-500 disabled:opacity-50"
                >
                  {superAdminAgentCopy[lang].saveRules}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setAgentRulesDraft(agentConfig.rules || '');
                    setAgentRulesEditing(false);
                  }}
                  disabled={agentBusy}
                  className="rounded-xl bg-slate-800 px-4 py-2 text-xs font-bold text-slate-200 hover:bg-slate-700 disabled:opacity-50"
                >
                  {superAdminAgentCopy[lang].cancel}
                </button>
                {agentConfig.rules.trim() && (
                  <button
                    type="button"
                    onClick={handleDeleteAgentRules}
                    disabled={agentBusy}
                    className="rounded-xl bg-rose-900/70 px-4 py-2 text-xs font-bold text-rose-100 hover:bg-rose-800 disabled:opacity-50"
                  >
                    {superAdminAgentCopy[lang].deleteRules}
                  </button>
                )}
              </div>
            </>
          ) : (
            <>
              <div className="min-h-12 rounded-xl border border-slate-800 bg-slate-950 px-3 py-2 text-xs text-slate-200">
                {agentConfig.rules.trim()
                  ? <p className="whitespace-pre-wrap break-words">{agentConfig.rules}</p>
                  : <p className="text-slate-500">{superAdminAgentCopy[lang].noRules}</p>}
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setAgentRulesDraft(agentConfig.rules || '');
                    setAgentRulesEditing(true);
                  }}
                  disabled={agentBusy}
                  className="rounded-xl bg-indigo-600 px-4 py-2 text-xs font-bold text-white hover:bg-indigo-500 disabled:opacity-50"
                >
                  {agentConfig.rules.trim() ? superAdminAgentCopy[lang].editRules : superAdminAgentCopy[lang].addRules}
                </button>
                {agentConfig.rules.trim() && (
                  <button
                    type="button"
                    onClick={handleDeleteAgentRules}
                    disabled={agentBusy}
                    className="rounded-xl bg-rose-900/70 px-4 py-2 text-xs font-bold text-rose-100 hover:bg-rose-800 disabled:opacity-50"
                  >
                    {superAdminAgentCopy[lang].deleteRules}
                  </button>
                )}
              </div>
            </>
          )}
        </div>

        <div className="space-y-2 border-t border-slate-800 pt-4">
          <div className="superadmin-action-row flex items-start justify-between gap-2">
            <div>
              <h4 className="text-xs font-bold text-white">{superAdminAgentCopy[lang].chat}</h4>
              <p className="mt-1 text-[10px] text-slate-400">{superAdminAgentCopy[lang].chatHint}</p>
            </div>
            <button
              type="button"
              onClick={handleClearAgentChat}
              disabled={agentBusy || agentConfig.messages.length === 0}
              className="shrink-0 rounded-lg bg-rose-900/70 px-2.5 py-1.5 text-[10px] font-bold text-rose-100 hover:bg-rose-800 disabled:opacity-50"
            >
              {superAdminAgentCopy[lang].clearChat}
            </button>
          </div>
          <p className="text-[10px] text-slate-500">{superAdminAgentCopy[lang].chatRetention}</p>
          <div className="max-h-72 space-y-2 overflow-y-auto rounded-xl border border-slate-800 bg-slate-950 p-3" aria-live="polite">
            {agentConfig.messages.length === 0 && <p className="text-xs text-slate-500">{superAdminAgentCopy[lang].noMessages}</p>}
            {agentConfig.messages.map((message, index) => (
              <div key={`${message.createdAt}-${index}`} className={`max-w-[90%] whitespace-pre-wrap break-words rounded-xl px-3 py-2 text-xs ${message.role === 'user' ? 'ml-auto bg-indigo-600/30 text-indigo-100' : 'bg-slate-800 text-slate-200'}`}>
                <AgentMessageContent text={message.content} />
              </div>
            ))}
          </div>
          <form onSubmit={handleAgentChat} className="flex items-end gap-2">
            <textarea
              value={agentInput}
              onChange={(e) => setAgentInput(e.target.value)}
              maxLength={4000}
              rows={2}
              disabled={!agentConfig.enabled || agentBusy || agentRulesEditing}
              placeholder={superAdminAgentCopy[lang].placeholder}
              className="min-w-0 flex-1 resize-y rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white placeholder:text-slate-500 focus:border-indigo-400 focus:outline-none disabled:opacity-50"
            />
            <button
              type="submit"
              disabled={!agentConfig.enabled || agentBusy || agentRulesEditing || !agentInput.trim()}
              className="rounded-xl bg-indigo-600 px-4 py-2 text-xs font-bold text-white hover:bg-indigo-500 disabled:opacity-50"
            >
              {agentBusy ? superAdminAgentCopy[lang].waiting : superAdminAgentCopy[lang].send}
            </button>
          </form>
          {agentError && <p role="alert" className="text-xs text-rose-300">{agentError}</p>}
          {agentNotice && <p role="status" className="text-xs text-emerald-300">{agentNotice}</p>}
          <p className="text-[10px] leading-relaxed text-slate-500">{superAdminAgentCopy[lang].privacy}</p>
        </div>
      </section>
      </CabinetPanel>

      <div className="grid grid-cols-1 items-start gap-4 @min-[640px]/superadmin:grid-cols-2">
      {/* 3. Recipient Account (§3.5) */}
      <CabinetPanel lang={lang} id="recipient" title={panelCopy.recipient} icon={<Building2 className="h-5 w-5" />} open={openPanel==='recipient'} onToggle={()=>togglePanel('recipient')}>
      <div className="superadmin-panel rounded-3xl p-5 @min-[640px]/superadmin:p-6 space-y-4">
        <div className="flex items-center gap-2">
          <div className="p-2 rounded-xl bg-emerald-500/10 text-emerald-400 border border-emerald-500/30">
            <Building2 className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-xs font-bold text-white">Payment Recipient Account</h3>
            <p className="text-[10px] text-slate-400">Receiving company bank account for Top 15</p>
          </div>
        </div>

        <form onSubmit={handleUpdateRecipient} className="space-y-2 text-xs">
          <div className="space-y-1">
            <label className="text-[10px] text-slate-400">Company IBAN</label>
            <input
              type="text"
              value={recipient.iban || ''}
              onChange={(e) => setRecipient({ ...recipient, iban: e.target.value })}
              className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 font-mono text-white"
            />
          </div>

          <div className="space-y-1">
            <label className="text-[10px] text-slate-400">Bank Name</label>
            <input
              type="text"
              value={recipient.bankName || ''}
              onChange={(e) => setRecipient({ ...recipient, bankName: e.target.value })}
              className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white"
            />
          </div>

          <div className="space-y-1">
            <label className="text-[10px] text-slate-400">Beneficiary Legal Entity</label>
            <input
              type="text"
              value={recipient.beneficiary || ''}
              onChange={(e) => setRecipient({ ...recipient, beneficiary: e.target.value })}
              className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white"
            />
          </div>
          <div className="rounded-xl border border-amber-500/30 bg-amber-500/5 p-3 space-y-2">
            <p className="text-[10px] font-semibold text-amber-200">UniPay საჯარო იურიდიული ინფორმაცია — გამოჩნდება ხელოსნის წესებში, არა საჯარო პროფილებში.</p>
            <input type="text" placeholder="მეწარმის საიდენტიფიკაციო კოდი / პირადი ნომერი" value={recipient.taxNumber || ''} onChange={(e) => setRecipient({ ...recipient, taxNumber: e.target.value })} className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white" />
            <input type="text" placeholder="იურიდიული ან საკონტაქტო მისამართი" value={recipient.merchantAddress || ''} onChange={(e) => setRecipient({ ...recipient, merchantAddress: e.target.value })} className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white" />
            <input type="tel" placeholder="საკონტაქტო ტელეფონი" value={recipient.merchantPhone || ''} onChange={(e) => setRecipient({ ...recipient, merchantPhone: e.target.value })} className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white" />
            <input type="email" placeholder="საკონტაქტო ელფოსტა" value={recipient.merchantEmail || ''} onChange={(e) => setRecipient({ ...recipient, merchantEmail: e.target.value })} className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white" />
          </div>

          <button
            type="submit"
            disabled={loading || configLock.locked}
            className="w-full bg-slate-800 hover:bg-slate-700 text-slate-200 font-bold py-2 rounded-xl text-xs border border-slate-700"
          >
            Update Recipient Details
          </button>
        </form>
      </div>
      </CabinetPanel>

      {/* 4. Craftsman Listing Subscription Price (§6.6, R-25) */}
      <CabinetPanel lang={lang} id="listing" title={panelCopy.listing} icon={<CreditCard className="h-5 w-5" />} open={openPanel==='listing'} onToggle={()=>togglePanel('listing')}>
      <div className="superadmin-panel rounded-3xl p-5 @min-[640px]/superadmin:p-6 space-y-4">
        <div className="superadmin-action-row flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className="p-2 rounded-xl bg-amber-500/10 text-amber-400 border border-amber-500/30">
              <CreditCard className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-xs font-bold text-white">Craftsman Listing Price (R-25)</h3>
              <p className="text-[10px] text-slate-400">180-day subscription for "Other craftsmen" visibility</p>
            </div>
          </div>
          <span className="text-xs font-mono font-bold text-amber-400 bg-amber-500/10 px-2 py-0.5 rounded-lg border border-amber-500/30">
            {(listingPrice.amountMinor / 100).toFixed(2)} {listingPrice.currency}
          </span>
        </div>

        <form onSubmit={handleUpdateListingPrice} className="space-y-2 text-xs">
          <div className="space-y-1">
            <label className="text-[10px] text-slate-400">Price in GEL (0 GEL enables free registration)</label>
            <input
              type="number"
              step="0.01"
              min="0"
              value={newListingPriceGEL}
              onChange={(e) => setNewListingPriceGEL(e.target.value)}
              className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white font-mono text-xs focus:outline-none focus:border-amber-400"
            />
          </div>

          <button
            type="submit"
            disabled={loading || configLock.locked}
            className="w-full bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold py-2 rounded-xl text-xs transition-colors disabled:opacity-50"
          >
            Update Listing Subscription Price
          </button>
        </form>
      </div>
      </CabinetPanel>

      {/* Top 15 pricing beside standard listing pricing. */}
      <CabinetPanel lang={lang} id="top15" title={panelCopy.top15} icon={<CreditCard className="h-5 w-5" />} open={openPanel==='top15'} onToggle={()=>togglePanel('top15')}>
      <div className="superadmin-panel rounded-3xl p-5 @min-[640px]/superadmin:p-6 space-y-4">
        <div className="flex items-center gap-2">
          <CreditCard className="w-5 h-5 text-amber-400" />
          <div>
            <h3 className="text-xs font-bold text-white">Top 15-ის ფასის რეგულირება</h3>
            <p className="text-[10px] text-slate-400">ცალკე ფასი თითოეული ქალაქისა და პროფესიისთვის</p>
          </div>
        </div>
        <form onSubmit={handleUpdateTop15Price} className="space-y-3 text-xs">
          <label className="block space-y-1">
            <span className="text-slate-400">ქალაქი / City</span>
            <select required value={top15CityId} onChange={e => setTop15CityId(e.target.value)} className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white">
              <option value="">აირჩიე ქალაქი</option>
              {top15Cities.map(city => <option key={city.id} value={city.id}>{city.name}</option>)}
            </select>
          </label>
          <label className="block space-y-1">
            <span className="text-slate-400">პროფესია / Profession</span>
            <select required value={top15ProfessionId} onChange={e => setTop15ProfessionId(e.target.value)} className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white">
              <option value="">აირჩიე პროფესია</option>
              {top15Professions.map(prof => <option key={prof.id} value={prof.id}>{prof.name}</option>)}
            </select>
          </label>
          {top15CityId && top15ProfessionId && <p className="text-amber-400">მიმდინარე ფასი: {selectedTop15Price ? (selectedTop15Price.amountMinor / 100).toFixed(2) + ' GEL' : '—'}</p>}
          <label className="block space-y-1">
            <span className="text-slate-400">Top 15-ის ფასი (GEL)</span>
            <input type="number" required min="0.01" step="0.01" value={top15PriceGEL} onChange={e => setTop15PriceGEL(e.target.value)} className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white font-mono" />
          </label>
          {top15Error && <p role="alert" className="text-red-400">{top15Error}</p>}
          {top15Notice && <p role="status" className="text-emerald-400">{top15Notice}</p>}
          <button type="submit" disabled={top15Busy || configLock.locked || !top15CityId || !top15ProfessionId} className="w-full bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold py-2 rounded-xl text-xs disabled:opacity-50">
            {top15Busy ? '...' : 'Top 15-ის ფასის შენახვა'}
          </button>
        </form>
        <Top15OfferPanel lang={lang} cities={top15Cities} professions={top15Professions} locked={configLock.locked} />
      </div>
      </CabinetPanel>

      {/* 4. Mandatory Credential Migration */}
      {bootstrapStatus?.bootstrapEnabled && (
        <CabinetPanel lang={lang} id="credentials" title={panelCopy.credentials} icon={<Key className="h-5 w-5" />} open={openPanel==='credentials'} onToggle={()=>togglePanel('credentials')}>
      <div className="superadmin-panel superadmin-panel-migration rounded-3xl p-5 @min-[640px]/superadmin:p-6 space-y-4 @min-[1280px]/superadmin:col-span-2">
          <div className="flex items-center gap-2">
            <ShieldAlert className="w-5 h-5 text-purple-400" />
            <div>
              <h3 className="text-xs font-bold text-white">Mandatory Credential Migration</h3>
              <p className="text-[10px] text-purple-300">
                Permanently disable bootstrap credentials and initialize real phone + password.
              </p>
            </div>
          </div>

          <form onSubmit={handleMigrateBootstrap} className="space-y-2 text-xs">
            <div className="space-y-1">
              <label className="text-[10px] text-slate-400">New Phone Number (E.164)</label>
              <input
                type="tel"
                value={newPhone}
                onChange={(e) => setNewPhone(e.target.value)}
                className="w-full bg-slate-950 border border-purple-500/40 rounded-xl px-3 py-2 text-white font-mono"
                required
              />
            </div>

            <div className="space-y-1">
              <label className="text-[10px] text-slate-400">New Password (min 12 chars)</label>
              <input
                type="password"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="Upper + Lower + Digit (12+ chars)"
                className="w-full bg-slate-950 border border-purple-500/40 rounded-xl px-3 py-2 text-white font-mono"
                required
              />
            </div>

            <div className="space-y-1">
              <label className="text-[10px] text-slate-400">SMS Verification Code</label>
              <input
                type="text"
                value={bootstrapOtp}
                onChange={(e) => setBootstrapOtp(e.target.value)}
                className="w-full bg-slate-950 border border-purple-500/40 rounded-xl px-3 py-2 text-white font-mono"
                required
              />
            </div>

            <button
              type="submit"
              disabled={loading || configLock.locked}
              className="w-full bg-gradient-to-r from-purple-600 to-indigo-600 hover:from-purple-500 text-white font-bold py-2.5 rounded-xl text-xs shadow"
            >
              Finalize Migration & Invalidate Bootstrap
            </button>
          </form>
        </div>
      </CabinetPanel>
      )}
      </div>

      <div className="grid grid-cols-1 items-start gap-4 @min-[640px]/superadmin:grid-cols-2">
      {/* 5. Payment Providers Configuration (BOG, TBC Bank, Stripe) */}
      <CabinetPanel lang={lang} id="payments" title={panelCopy.payments} icon={<CreditCard className="h-5 w-5" />} open={openPanel==='payments'} onToggle={()=>togglePanel('payments')}>
      <div className="superadmin-panel rounded-3xl p-5 @min-[640px]/superadmin:p-6 space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className="p-2 rounded-xl bg-emerald-500/10 text-emerald-400 border border-emerald-500/30">
              <CreditCard className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-xs font-bold text-white">საგადახდო სისტემები (BOG, TBC, Stripe)</h3>
              <p className="text-[10px] text-slate-400">საქართველოს ბანკი, თიბისი და Stripe-ის მონაცემების შეყვანა</p>
            </div>
          </div>
        </div>
        <div className="rounded-xl border border-amber-500/25 bg-amber-500/5 p-3 text-xs leading-relaxed text-amber-100">
          {lang === 'ka'
            ? 'BOG-ისთვის შეიყვანეთ Public Key და Secret Key, შეამოწმეთ ავტორიზაცია, შემდეგ შეინახეთ და ჩართეთ. გამორთვა ახალ შეკვეთებს აჩერებს. უკვე დაწყებული გადახდების დადასტურება გაგრძელდება.'
            : lang === 'ru'
              ? 'Для BOG укажите Public Key и Secret Key, проверьте авторизацию, сохраните и включите провайдера. Отключение остановит новые заказы. Подтверждение уже начатых платежей продолжится.'
              : 'For BOG, enter the Public Key and Secret Key, verify authentication, save, and enable the provider. Disabling stops new orders. Existing payments can still be reconciled.'}
        </div>

        <div className="space-y-2.5 pt-1">
          {paymentProviders.map((prov) => (
            <div
              key={prov.id}
              className="bg-slate-950/70 border border-slate-800 rounded-2xl p-3 text-xs space-y-2 hover:border-slate-700 transition-colors"
            >
              <div className="superadmin-action-row flex items-center justify-between gap-2">
                <div className="flex min-w-0 flex-wrap items-center gap-2">
                  <span className="font-bold text-white text-xs truncate">
                    {prov.name}
                  </span>
                  <span
                    className={`text-[9px] font-bold px-2 py-0.5 rounded-full border shrink-0 ${
                      prov.isActive
                        ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/30'
                        : 'bg-slate-800 text-slate-400 border-slate-700'
                    }`}
                  >
                    {prov.isActive ? 'აქტიური' : 'გამორთული'}
                  </span>
                </div>

                <div className="flex max-w-full flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => handleToggleProviderActive(prov)}
                    disabled={loading || prov.id === 'prov-stripe'}
                    className={`text-[10px] font-bold px-2 py-1 rounded-lg border transition-colors ${
                      prov.isActive
                        ? 'bg-rose-950/40 text-rose-300 border-rose-800 hover:bg-rose-900'
                        : 'bg-emerald-950/40 text-emerald-300 border-emerald-800 hover:bg-emerald-900'
                    }`}
                  >
                    {prov.id === 'prov-stripe' ? 'მიუწვდომელია' : prov.isActive ? 'გათიშვა' : 'ჩართვა'}
                  </button>

                  <button
                    type="button"
                    onClick={() => handleOpenEditProvider(prov)}
                    disabled={loading}
                    className="p-1.5 bg-slate-800 hover:bg-slate-700 text-amber-400 rounded-lg border border-slate-700 transition-colors"
                    title="მონაცემების შეყვანა / რედაქტირება"
                  >
                    <Settings2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              <div className="text-[11px] text-slate-400 font-mono space-y-0.5 bg-slate-900/60 p-2 rounded-xl border border-slate-850">
                {prov.clientId && <p>Client ID: <span className="text-slate-200">{prov.clientId}</span></p>}
                {prov.apiKeyMasked && <p>API Key: <span className="text-slate-200">{prov.apiKeyMasked}</span></p>}
                {prov.secretKeyConfigured && <p>Secret Key: <span className="text-slate-200">configured</span></p>}
                {prov.webhookSecretConfigured && <p>Webhook Secret: <span className="text-slate-200">configured</span></p>}
              </div>
            </div>
          ))}
        </div>
      </div>
      </CabinetPanel>

      {/* 6. Commercial Advertisements Management (§Task 10) */}
      <CabinetPanel lang={lang} id="advertisements" title={panelCopy.advertisements} icon={<Megaphone className="h-5 w-5" />} open={openPanel==='advertisements'} onToggle={()=>togglePanel('advertisements')}>
      <div className="superadmin-panel rounded-3xl p-5 @min-[640px]/superadmin:p-6 space-y-4">
        <div className="superadmin-action-row flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className="p-2 rounded-xl bg-amber-500/10 text-amber-400 border border-amber-500/30">
              <Megaphone className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-xs font-bold text-white">სარეკლამო ბანერების მართვა</h3>
              <p className="text-[10px] text-slate-400">კომერციული ბანერები, ვადები და მკაცრი პოლიტიკა</p>
            </div>
          </div>
          <button
            onClick={() => setShowCreateAdModal(true)}
            disabled={loading}
            className="text-[11px] font-bold bg-amber-500 hover:bg-amber-400 text-slate-950 px-3 py-1.5 rounded-xl transition-colors shadow-sm"
          >
            + ახალი პარტნიორი
          </button>
        </div>

        {ads.length === 0 ? (
          <p className="text-xs text-slate-500 py-2 text-center">აქტიური ან რეგისტრირებული ბანერები არ არის</p>
        ) : (
          <div className="space-y-2.5 pt-1">
            {ads.map((adItem) => {
              const isExpired = new Date(adItem.expires_at) < new Date();
              return (
                <div
                  key={adItem.id}
                  className="bg-slate-950/70 border border-slate-800 rounded-2xl p-3 text-xs space-y-2 hover:border-slate-700 transition-colors"
                >
                  <div className="superadmin-action-row flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="font-bold text-white text-xs truncate">
                          {adItem.company_name}
                        </span>
                        <span
                          className={`text-[9px] font-bold px-1.5 py-0.5 rounded border ${
                            adItem.is_active && !isExpired && adItem.payment_status === 'paid'
                              ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/30'
                              : 'bg-rose-500/10 text-rose-400 border-rose-500/30'
                          }`}
                        >
                          {adItem.is_active && !isExpired && adItem.payment_status === 'paid' ? 'აქტიური' : 'არააქტიური/ვადაგასული'}
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-400 font-mono mt-0.5">
                        {adItem.phone_number} • {adItem.payment_status === 'paid' ? 'გადახდილი' : 'გადაუხდელი'}
                      </p>
                      <p className="text-[10px] text-slate-500 mt-0.5">
                        ვადა: {formatLocalizedDate(lang, adItem.expires_at)} {isExpired && '(ვადა გასულია)'}
                      </p>
                    </div>

                    <button
                      type="button"
                      onClick={() => setDeleteConfirmAd(adItem)}
                      disabled={loading}
                      className="px-2.5 py-1.5 bg-rose-950/60 hover:bg-rose-900 text-rose-300 rounded-xl border border-rose-800/80 text-[11px] font-bold flex items-center gap-1.5 shrink-0 transition-colors"
                      title="წაშლა და დაბლოკვა"
                    >
                      <Trash2 className="w-3.5 h-3.5 text-rose-400" />
                      <span>წაშლა და დაბლოკვა</span>
                    </button>
                  </div>

                  {adItem.image_url && (
                    <div className="relative aspect-[16/6] w-full rounded-xl overflow-hidden border border-slate-800 bg-slate-900 mt-1">
                      <img src={adItem.image_url} alt={adItem.company_name} className="w-full h-full object-cover" />
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
      </CabinetPanel>
      </div>

      <div className="grid grid-cols-1 items-start gap-4 @min-[640px]/superadmin:grid-cols-2">
      {/* 7. Signed Backend URL */}
      {backendConfig && (
        <CabinetPanel lang={lang} id="backend" title={panelCopy.backend} icon={<Link className="h-5 w-5" />} open={openPanel==='backend'} onToggle={()=>togglePanel('backend')}>
      <div className="superadmin-panel rounded-2xl p-4 text-xs space-y-2">
          <div className="flex items-center gap-1.5 text-slate-400">
            <Link className="w-3.5 h-3.5 text-amber-400" />
            <span className="font-bold text-[11px]">Signed Backend URL</span>
          </div>
          <p className="font-mono text-[10px] text-slate-300 truncate">
            {backendConfig.baseUrl}
          </p>
          <p className="font-mono text-[9px] text-slate-500 truncate">
            Signature: {backendConfig.signature}
          </p>
        </div>
      </CabinetPanel>
      )}

      {/* 8. SuperAdmin Persistent Storage Status */}
      {persistenceStatus && (
        <CabinetPanel lang={lang} id="storage" title={panelCopy.storage} icon={<CheckCircle className="h-5 w-5" />} open={openPanel==='storage'} onToggle={()=>togglePanel('storage')}>
      <div className="superadmin-panel rounded-2xl border-emerald-400/20 p-4 text-xs space-y-2">
          <div className="superadmin-action-row flex items-center justify-between">
            <div className="flex items-center gap-1.5 text-emerald-400 font-bold text-[11px]">
              <CheckCircle className="w-3.5 h-3.5" />
              <span>სუპერადმინის კონფიგურაციების მუდმივი შენახვა</span>
            </div>
            <span className={`px-2 py-0.5 rounded-full text-[9px] font-mono font-bold border ${persistenceStatus.databaseConnected ? 'bg-emerald-500/10 text-emerald-300 border-emerald-500/30' : 'bg-rose-500/10 text-rose-300 border-rose-500/30'}`}>
              {persistenceStatus.databaseConnected ? t.databaseConnected : t.databaseDisconnected}
            </span>
          </div>
          <p className="text-[10px] text-slate-400 leading-relaxed">
            ყველა პარამეტრი (ტარიფები, პროვაიდერები, რეკლამები, რეკვიზიტები, საკეტი) საიმედოდ ინახება და ავტომატურად აღდგება სერვერის ცივი გადატვირთვის / Cold Start-ის შემდეგ.
          </p>
          <div className="flex items-center gap-2 pt-0.5 text-[9px] font-mono text-slate-500">
            <span>სინქრონიზებული: {formatLocalizedTime(lang, persistenceStatus.lastCheck)}</span>
          </div>
        </div>
      </CabinetPanel>
      )}
      </div>

      {/* Lock Confirmation Modal (Replaces window.confirm) */}
      {showLockConfirmModal && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-800 rounded-3xl p-5 max-w-xs w-full space-y-4 shadow-2xl animate-scale-up text-center">
            <div className="w-12 h-12 rounded-2xl bg-amber-500/10 text-amber-400 border border-amber-500/30 flex items-center justify-center mx-auto">
              <Lock className="w-6 h-6" />
            </div>

            <div>
              <h3 className="text-sm font-bold text-white mb-1">
                Activate 6-Month Lock
              </h3>
              <p className="text-xs text-slate-400 leading-relaxed">
                Activate 6-month configuration lock? Human edits to prices, recipients, and roles will be strictly blocked. The app runs autonomously with the selected AI provider.
              </p>
            </div>

            <div className="pt-2 flex gap-2">
              <button
                type="button"
                onClick={() => setShowLockConfirmModal(false)}
                className="flex-1 py-2.5 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-xl text-xs font-semibold"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={executeActivateLock}
                disabled={loading}
                className="flex-1 py-2.5 bg-amber-500 hover:bg-amber-400 text-slate-950 rounded-xl text-xs font-bold disabled:opacity-50"
              >
                {loading ? '...' : 'Confirm & Lock'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Payment Provider Edit Modal (BOG, TBC Bank, Stripe) */}
      {editingProvider && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-800 rounded-3xl p-5 max-w-sm w-full max-h-[85dvh] overflow-y-auto space-y-4 shadow-2xl animate-scale-up">
            <div className="flex items-center justify-between border-b border-slate-800 pb-2.5">
              <div className="flex items-center gap-2">
                <CreditCard className="w-5 h-5 text-amber-400" />
                <div>
                  <h3 className="text-xs font-bold text-white truncate max-w-[200px]">
                    {editingProvider.name}
                  </h3>
                  <span className="text-[10px] text-slate-400">პარამეტრებისა და გასაღებების შეყვანა</span>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setEditingProvider(null)}
                disabled={checkingBog || loading}
                className="text-slate-400 hover:text-white p-1"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveProvider} className="space-y-3 text-xs">
              {providerSaveError && <p role="alert" className="rounded-xl border border-rose-500/40 bg-rose-950/30 p-2 text-rose-200">{providerSaveError}</p>}
              {editingProvider.id === 'prov-bog' && (
                <label className="block text-[10px] text-slate-400">
                  {lang === 'ka' ? 'ავტორიზაციის გარემო' : lang === 'ru' ? 'Среда авторизации' : 'Authentication environment'}
                  <select value={bogEnvironment} disabled={checkingBog || loading} onChange={event => {
                    const next = event.target.value === 'sandbox' ? 'sandbox' : 'live';
                    setBogEnvironment(next);
                    setBogVerification(null);
                    setProviderForm(form => ({ ...form, clientId: next === 'sandbox' ? '' : editingProvider.clientId || '', secretKey: '' }));
                  }} className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white">
                    <option value="live">Live</option>
                    <option value="sandbox">Sandbox</option>
                  </select>
                </label>
              )}
              <div className="space-y-1">
                <label className="text-[10px] text-slate-400" htmlFor="payment-provider-client-id">{editingProvider.id === 'prov-bog' ? 'Public Key (Client ID)' : 'Client ID / Merchant ID'}</label>
                <input
                  id="payment-provider-client-id"
                  type="text"
                  disabled={checkingBog}
                  value={providerForm.clientId}
                  onChange={(e) => { setBogVerification(null); setProviderForm({ ...providerForm, clientId: e.target.value }); }}
                  placeholder={editingProvider.id === 'prov-bog' ? 'Public Key' : 'მაგ: პროვაიდერის მიერ მოწოდებული Merchant ID'}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white font-mono text-xs focus:outline-none focus:border-amber-400"
                />
              </div>

              <div className="space-y-1">
                <div className="flex items-center justify-between">
                  <label className="text-[10px] text-slate-400" htmlFor="payment-provider-client-secret">{editingProvider.id === 'prov-bog' ? 'Secret Key (Client Secret)' : 'Secret Key / Client Secret'}</label>
                  <button
                    type="button"
                    onClick={() => setShowKeyMask(!showKeyMask)}
                    className="text-[10px] text-amber-400 flex items-center gap-1"
                  >
                    {showKeyMask ? <EyeOff className="w-3 h-3" /> : <Eye className="w-3 h-3" />}
                    <span>{showKeyMask ? 'დამალვა' : 'ჩვენება'}</span>
                  </button>
                </div>
                <input
                  id="payment-provider-client-secret"
                  type={showKeyMask ? 'text' : 'password'}
                  autoComplete="new-password"
                  disabled={checkingBog}
                  value={providerForm.secretKey}
                  onChange={(e) => { setBogVerification(null); setProviderForm({ ...providerForm, secretKey: e.target.value }); }}
                  placeholder={editingProvider.secretKeyConfigured && bogEnvironment === 'live' ? 'შეავსეთ მხოლოდ გასაახლებლად' : 'Secret Key...'}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white font-mono text-xs focus:outline-none focus:border-amber-400"
                />
                {editingProvider.id === 'prov-bog' && bogEnvironment === 'live' && (
                  <p className="text-[10px] text-slate-400">
                    {editingProvider.secretKeyConfigured
                      ? (lang === 'ka' ? 'საიდუმლო გასაღები შენახულია' : lang === 'ru' ? 'Секретный ключ сохранён' : 'Secret key is saved')
                      : (lang === 'ka' ? 'საიდუმლო გასაღები ჯერ არ არის შენახული' : lang === 'ru' ? 'Секретный ключ ещё не сохранён' : 'Secret key is not saved')}
                  </p>
                )}
              </div>

              {(editingProvider.id === 'prov-stripe' || editingProvider.id === 'prov-tbc') && (
                <>
                  <div className="space-y-1">
                    <label className="text-[10px] text-slate-400">{editingProvider.id === 'prov-tbc' ? 'TBC Developer API Key' : 'Publishable Key (pk_test_... / pk_live_...)'}</label>
                    <input
                      type="text"
                      value={providerForm.apiKey}
                      onChange={(e) => setProviderForm({ ...providerForm, apiKey: e.target.value })}
                      placeholder={editingProvider.apiKeyConfigured ? 'შეავსეთ მხოლოდ გასაახლებლად' : editingProvider.id === 'prov-tbc' ? 'TBC API Key' : 'pk_live_...'}
                      className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white font-mono text-xs focus:outline-none focus:border-amber-400"
                    />
                  </div>

                  <div className="space-y-1">
                    <label className="text-[10px] text-slate-400">Webhook Secret (whsec_...)</label>
                    <input
                      type="text"
                      value={providerForm.webhookSecret}
                      onChange={(e) => setProviderForm({ ...providerForm, webhookSecret: e.target.value })}
                      placeholder={editingProvider.webhookSecretConfigured ? 'შეავსეთ მხოლოდ გასაახლებლად' : 'whsec_...'}
                      className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white font-mono text-xs focus:outline-none focus:border-amber-400"
                    />
                  </div>
                </>
              )}

              {editingProvider.id === 'prov-bog' && (
                <div className="space-y-2">
                  <button type="button" disabled={checkingBog || loading} onClick={handleVerifyBog} className="w-full rounded-xl border border-amber-500/40 px-3 py-2 text-amber-300 disabled:opacity-50">
                    {checkingBog ? '…' : lang === 'ka' ? 'BOG ავტორიზაციის შემოწმება' : lang === 'ru' ? 'Проверить авторизацию BOG' : 'Verify BOG authentication'}
                  </button>
                  {bogVerification && <p role={bogVerification.ok ? 'status' : 'alert'} className={bogVerification.ok ? 'text-emerald-400' : 'text-rose-300'}>{bogVerification.message}</p>}
                </div>
              )}

              <div className="bg-slate-950/80 p-3 rounded-xl border border-slate-800 flex items-center justify-between">
                <div>
                  <span className="text-xs font-bold text-white block">სისტემაში გააქტიურება</span>
                  <span className="text-[10px] text-slate-400 block">{editingProvider.id === 'prov-bog' ? (lang === 'ka' ? 'შენახვის შემდეგ გააკონტროლებს ახალ BOG შეკვეთებს.' : lang === 'ru' ? 'После сохранения управляет новыми заказами BOG.' : 'Controls new BOG orders once saved.') : (lang === 'ka' ? 'პროვაიდერის კონფიგურაცია.' : lang === 'ru' ? 'Настройка провайдера.' : 'Provider configuration.')}</span>
                </div>
                <button
                  type="button"
                  onClick={() => setProviderForm({ ...providerForm, isActive: !providerForm.isActive })}
                  disabled={editingProvider.id === 'prov-stripe' || (editingProvider.id === 'prov-bog' && bogEnvironment === 'sandbox')}
                  aria-label={providerForm.isActive ? 'პროვაიდერის გამორთვა' : 'პროვაიდერის ჩართვა'}
                  aria-pressed={providerForm.isActive}
                  className={`w-11 h-6 rounded-full transition-colors relative p-0.5 ${
                    providerForm.isActive ? 'bg-emerald-500' : 'bg-slate-700'
                  }`}
                >
                  <div
                    className={`w-5 h-5 rounded-full bg-white transition-transform ${
                      providerForm.isActive ? 'translate-x-5' : 'translate-x-0'
                    }`}
                  />
                </button>
              </div>

              <div className="pt-2 flex gap-2">
                <button
                  type="button"
                  onClick={() => setEditingProvider(null)}
                  disabled={checkingBog || loading}
                  className="flex-1 py-2.5 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-xl text-xs font-semibold"
                >
                  გაუქმება
                </button>
                <button
                  type="submit"
                  disabled={loading || checkingBog || (editingProvider.id === 'prov-bog' && bogEnvironment === 'sandbox')}
                  className="flex-1 py-2.5 bg-gradient-to-r from-amber-500 to-amber-600 hover:from-amber-400 text-slate-950 rounded-xl text-xs font-bold disabled:opacity-50"
                >
                  {loading ? '...' : 'შენახვა'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Create Ad Partner Modal */}
      {showCreateAdModal && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-800 rounded-3xl p-5 max-w-sm w-full max-h-[85dvh] overflow-y-auto space-y-4 shadow-2xl animate-scale-up">
            <div className="flex items-center justify-between border-b border-slate-800 pb-2.5">
              <div className="flex items-center gap-2">
                <Megaphone className="w-5 h-5 text-amber-400" />
                <h3 className="text-xs font-bold text-white">ახალი სარეკლამო პარტნიორი</h3>
              </div>
              <button
                type="button"
                onClick={() => setShowCreateAdModal(false)}
                className="text-slate-400 hover:text-white p-1"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleCreateAd} className="space-y-3 text-xs">
              <div className="space-y-1">
                <label className="text-[10px] text-slate-400">კომპანიის იურიდიული დასახელება (სურვილისამებრ, პარტნიორსაც შეუძლია შეავსოს)</label>
                <input
                  type="text"
                  value={newAdCompany}
                  onChange={(e) => setNewAdCompany(e.target.value)}
                  placeholder="მაგ: შპს „ელიტ ელექტრონიქსი“"
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white text-xs focus:outline-none focus:border-amber-400"
                />
              </div>

              <div className="space-y-1">
                <label className="text-[10px] text-slate-400">ტელეფონის ნომერი (შესასვლელად) *</label>
                <input
                  type="tel"
                  required
                  value={newAdPhone}
                  onChange={(e) => setNewAdPhone(e.target.value)}
                  placeholder="+995599..."
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white font-mono text-xs focus:outline-none focus:border-amber-400"
                />
              </div>

              <div className="space-y-1">
                <label className="text-[10px] text-slate-400">პაროლი *</label>
                <input
                  type="password"
                  required
                  value={newAdPassword}
                  onChange={(e) => setNewAdPassword(e.target.value)}
                  placeholder="მინიმუმ 12 სიმბოლო"
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white font-mono text-xs focus:outline-none focus:border-amber-400"
                />
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div className="space-y-1">
                  <label className="text-[10px] text-slate-400">ვადა (დღეები)</label>
                  <input
                    type="number"
                    min="1"
                    value={newAdDays}
                    onChange={(e) => setNewAdDays(e.target.value)}
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white font-mono text-xs focus:outline-none focus:border-amber-400"
                  />
                </div>
                  {editingProvider.id === 'prov-stripe' && (
                <div className="space-y-1">
                  <label className="text-[10px] text-slate-400">თანხა (GEL)</label>
                  <input
                    type="number"
                    min="1"
                    step="1"
                    value={newAdPrice}
                    onChange={(e) => setNewAdPrice(e.target.value)}
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white font-mono text-xs focus:outline-none focus:border-amber-400"
                  />
                </div>
                  )}
              </div>

              <div className="pt-2 flex gap-2">
                <button
                  type="button"
                  onClick={() => setShowCreateAdModal(false)}
                  className="flex-1 py-2.5 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-xl text-xs font-semibold"
                >
                  გაუქმება
                </button>
                <button
                  type="submit"
                  disabled={loading}
                  className="flex-1 py-2.5 bg-gradient-to-r from-amber-500 to-amber-600 hover:from-amber-400 text-slate-950 rounded-xl text-xs font-bold disabled:opacity-50"
                >
                  {loading ? '...' : 'პარტნიორის შექმნა'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete & Block Ad Confirmation Modal */}
      {deleteConfirmAd && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-rose-500/40 rounded-3xl p-5 max-w-xs w-full space-y-4 shadow-2xl animate-scale-up text-center">
            <div className="w-12 h-12 rounded-2xl bg-rose-500/10 text-rose-400 border border-rose-500/30 flex items-center justify-center mx-auto">
              <Trash2 className="w-6 h-6" />
            </div>

            <div>
              <h3 className="text-sm font-bold text-white mb-1">
                ბანერის წაშლა და დაბლოკვა
              </h3>
              <p className="text-xs text-rose-300 leading-relaxed">
                ნამდვილად გსურთ <strong>{deleteConfirmAd.company_name}</strong>-ის ბანერის მყისიერი წაშლა და პარტნიორის ანგარიშის დაბლოკვა?
              </p>
              <p className="text-[10px] text-slate-400 mt-2">
                ბანერი დაუყოვნებლივ გაქრება მთავარი გვერდიდან.
              </p>
            </div>

            <div className="pt-2 flex gap-2">
              <button
                type="button"
                onClick={() => setDeleteConfirmAd(null)}
                className="flex-1 py-2.5 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-xl text-xs font-semibold"
              >
                გაუქმება
              </button>
              <button
                type="button"
                onClick={() => handleBlockAndDeleteAd(deleteConfirmAd.id)}
                disabled={loading}
                className="flex-1 py-2.5 bg-rose-600 hover:bg-rose-500 text-white rounded-xl text-xs font-bold disabled:opacity-50"
              >
                {loading ? '...' : 'წაშლა და დაბლოკვა'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  ));
};


