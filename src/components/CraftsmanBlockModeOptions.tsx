import type {AccessBlockMode} from '../api.js';
import type {Language} from '../types.js';

const copy={
  ka:{title:'დაბლოკვის ტიპი',partial:'ნაწილობრივი დაბლოკვა',full:'სრული დაბლოკვა',
    summary:'იბლოკება ანგარიში, ნომერი, მითითებული IBAN და დაფიქსირებული ბრაუზერი.',
    partialDescription:'IP მხოლოდ დამთხვევის გასაფრთხილებლად გამოიყენება და სხვას წვდომას არ შეუზღუდავს.',
    fullDescription:'დამატებით იბლოკება დაფიქსირებული IP. იმავე IP-ით მოსარგებლე სხვა ადამიანებიც ვერ შემოვლენ.'},
  ru:{title:'Тип блокировки',partial:'Частичная блокировка',full:'Полная блокировка',
    summary:'Блокируются аккаунт, телефон, указанный IBAN и зафиксированный браузер.',
    partialDescription:'Совпадение IP только отмечается и не ограничивает других пользователей.',
    fullDescription:'Также блокируется зафиксированный IP. Другие пользователи с тем же IP потеряют доступ.'},
  en:{title:'Block type',partial:'Partial block',full:'Full block',
    summary:'Blocks the account, phone, provided IBAN and recorded browser.',
    partialDescription:'An IP match is only flagged and does not restrict other visitors.',
    fullDescription:'Also blocks the recorded IP address. Other visitors sharing it will lose access.'},
};

export function CraftsmanBlockModeOptions({lang,mode,onChange,disabled}:{
  lang:Language;mode:AccessBlockMode;onChange:(mode:AccessBlockMode)=>void;disabled?:boolean
}) {
  const t=copy[lang];
  return <fieldset disabled={disabled} className="space-y-2 text-left">
    <legend className="text-sm font-semibold text-slate-200">{t.title}</legend>
    <div className="grid gap-1.5">
      {(['partial','full'] as const).map(value=><button key={value} type="button" aria-pressed={mode===value}
        onClick={()=>onChange(value)}
        className={`rounded-xl border px-2 py-2 text-sm ${mode===value
          ?value==='full'?'border-rose-400 bg-rose-950 text-rose-100':'border-emerald-400 bg-emerald-950 text-emerald-100'
          :'border-slate-700 text-slate-300'}`}>
        {t[value]}
      </button>)}
    </div>
    <p className="text-xs text-slate-300">{t.summary}</p>
    <p className={mode==='full'?'text-xs font-semibold text-rose-200':'text-xs text-slate-300'} aria-live="polite">
      {mode==='full'?t.fullDescription:t.partialDescription}
    </p>
  </fieldset>;
}
