import { localizeTree } from '../i18n.js';
import React from 'react';
import { Globe, Shield, LogOut, Check, Phone, Mail, Store } from 'lucide-react';
import { translations } from '../i18n.js';
import { Language, User } from '../types.js';
import { AppSharePanel } from '../components/AppSharePanel.js';

interface SettingsScreenProps {
  lang: Language;
  onOpenFinancialTerms: () => void;
  onLanguageChange: (lang: Language) => void;
  currentUser: User | null;
  onLogout: () => void;
  onBack?: () => void;
}

export const SettingsScreen: React.FC<SettingsScreenProps> = ({
  lang,
  onOpenFinancialTerms,
  onLanguageChange,
  currentUser,
  onLogout,
  onBack,
}) => {
  const t = translations[lang] || translations.ka;
  const languages: { code: Language; label: string; flag: string }[] = [
    { code: 'ka', label: 'ქართული', flag: '🇬🇪' },
    { code: 'ru', label: 'Русский', flag: '🇷🇺' },
    { code: 'en', label: 'English', flag: '🇬🇧' },
  ];

  return localizeTree(lang, (
    <div className="flex-1 flex flex-col p-3 pb-20 space-y-3 animate-fade-in text-slate-100">
      <div className="flex items-center gap-2">
        <h2 className="text-base font-bold text-white flex items-center gap-2">
          <Globe className="w-5 h-5 text-amber-400" />
          <span>{t.settings}</span>
        </h2>
      </div>

      {/* Language Selector (§8: 3 languages only: ka, ru, en) */}
      <div className="bg-slate-900 border border-slate-800 rounded-3xl p-3 space-y-2">
        <h3 className="text-xs font-bold text-slate-300 uppercase tracking-wider">
          {t.language}
        </h3>

        <div className="grid grid-cols-1 gap-1.5">
          {languages.map((l) => (
            <button
              key={l.code}
              onClick={() => onLanguageChange(l.code)}
              className={`flex items-center justify-between py-2.5 px-3 rounded-2xl border text-xs font-semibold transition-all ${
                lang === l.code
                  ? 'bg-amber-500/10 border-amber-500 text-white'
                  : 'bg-slate-950/60 border-slate-800/80 text-slate-400 hover:border-slate-700'
              }`}
            >
              <span className="flex items-center gap-2.5">
                <span className="text-base">
                  {l.code === 'en' ? (
                    <>
                      <span className="hidden pointer-coarse:inline" aria-hidden="true">{l.flag}</span>
                      <span className="pointer-coarse:hidden" aria-hidden="true">EN</span>
                    </>
                  ) : l.flag}
                </span>
                <span lang={l.code} translate="no">{l.label}</span>
              </span>
              {lang === l.code && <Check className="w-4 h-4 text-amber-400" />}
            </button>
          ))}
        </div>
      </div>

      <AppSharePanel lang={lang} className="mb-settings-share" />

      <button type="button" onClick={onOpenFinancialTerms} className="w-full rounded-2xl border border-amber-500/30 bg-slate-900 p-3 text-left text-xs font-semibold text-amber-300">
        {lang === 'ka' ? 'ხელოსნის გადახდის, დაბრუნებისა და დავის წესები' : lang === 'ru' ? 'Правила оплаты, возврата и жалоб для мастеров' : 'Craftsman payment, refund and complaint terms'} →
      </button>

      {/* Platform Info */}
      <div className="bg-slate-900 border border-slate-800 rounded-3xl p-3 space-y-2 text-xs">
        <h3 className="font-bold text-amber-400 uppercase tracking-wider text-[11px] flex items-center gap-1.5">
          <Shield className="w-3.5 h-3.5 text-amber-400" />
          <span>
            {lang === 'ka'
              ? 'პლატფორმის შესახებ'
              : lang === 'ru'
                ? 'О платформе'
                : 'About the platform'}
          </span>
        </h3>
        <ul className="space-y-1.5 text-slate-300 text-xs">
          <li className="flex items-center gap-2">
            <span className="w-1.5 h-1.5 rounded-full bg-amber-400 shrink-0" />
            <span>{lang === 'ka' ? 'საქართველოს მასშტაბით ხელოსნებთან პირდაპირი დაკავშირება' : lang === 'ru' ? 'Прямой контакт с мастерами по всей Грузии' : 'Direct contact with craftsmen across Georgia'}</span>
          </li>
          <li className="flex items-center gap-2">
            <span className="w-1.5 h-1.5 rounded-full bg-amber-400 shrink-0" />
            <span>{lang === 'ka' ? 'Top 15 პრიორიტეტული და შემოწმებული პროფესიონალები' : lang === 'ru' ? 'Проверенные специалисты в приоритетном списке ТОП-15' : 'Top 15 premier verified professionals'}</span>
          </li>
          <li className="flex items-center gap-2">
            <span className="w-1.5 h-1.5 rounded-full bg-amber-400 shrink-0" />
            <span>{lang === 'ka' ? 'მომხმარებელთა კონფიდენციალურობა და უსაფრთხოება' : lang === 'ru' ? 'Конфиденциальность и безопасность пользователей' : 'User privacy and data security'}</span>
          </li>
        </ul>
      </div>



      {/* Public business contact information */}
      <div className="bg-slate-900 border border-slate-800 rounded-3xl p-3 space-y-2 text-xs">
        <h3 className="font-bold text-amber-400 uppercase tracking-wider text-[11px] flex items-center gap-1.5">
          <Phone className="w-3.5 h-3.5" />
          <span>{lang === 'ka' ? 'საკონტაქტო ინფორმაცია' : lang === 'ru' ? 'Контактная информация' : 'Contact information'}</span>
        </h3>
        <div className="flex items-center gap-2 rounded-xl border border-slate-700 bg-slate-800/60 px-3 py-2.5 text-slate-100">
          <Store className="w-4 h-4 shrink-0 text-amber-400" />
          <span className="font-semibold">{lang === 'ka' ? 'მასტერ ბოი' : 'Master Boy'}</span>
        </div>
        <a href="tel:+995574777060" className="flex items-center gap-2 rounded-xl border border-slate-700 bg-slate-800/60 px-3 py-2.5 text-sky-400 hover:bg-slate-800">
          <Phone className="w-4 h-4 shrink-0 text-amber-400" />
          <span className="font-semibold">+995 574 777 060</span>
        </a>
        <a href="mailto:starkenergy777@gmail.com" className="flex items-center gap-2 rounded-xl border border-slate-700 bg-slate-800/60 px-3 py-2.5 text-sky-400 hover:bg-slate-800 break-all">
          <Mail className="w-4 h-4 shrink-0 text-amber-400" />
          <span className="font-semibold">starkenergy777@gmail.com</span>
        </a>
      </div>

      {currentUser && (
        <div className="bg-slate-900 border border-slate-800 rounded-3xl p-3 space-y-2 text-xs">
          <h3 className="font-bold text-slate-300 uppercase tracking-wider text-[11px]">
            Active Session
          </h3>
          <div className="space-y-1 text-slate-400 text-[11px]">
            <p>Phone: <strong className="text-white font-mono">{currentUser.phone}</strong></p>
            <p>Roles: <strong className="text-amber-400">{currentUser.roles.join(', ')}</strong></p>
          </div>

          <button
            onClick={onLogout}
            className="w-full mt-2 bg-rose-950/60 hover:bg-rose-900 text-rose-300 font-bold py-2.5 px-3 rounded-xl border border-rose-800/80 flex items-center justify-center gap-2 text-xs transition-colors"
          >
            <LogOut className="w-4 h-4" />
            <span>{t.logout}</span>
          </button>
        </div>
      )}

      <div className="text-center pt-4 text-[11px] text-slate-500">
        MASTER_BOY • {new Date().getFullYear()}
      </div>
    </div>
  ));
};
