import React from 'react';
import {LogIn, UserPlus, Wrench, X, LogOut} from 'lucide-react';
import {Language} from '../types.js';
import {localizeTree, translations} from '../i18n.js';

interface HomeAccountPanelProps {
  lang: Language;
  mode: 'login' | 'register' | null;
  signedIn: boolean;
  onLogin: () => void;
  onRegister: () => void;
  onCabinet: () => void;
  onLogout: () => void;
  onClose: () => void;
  children?: React.ReactNode;
}

export const HomeAccountPanel: React.FC<HomeAccountPanelProps> = ({lang, mode, signedIn, onLogin, onRegister, onCabinet, onLogout, onClose, children}) => {
  const t = translations[lang] || translations.ka;
  const registerLabel = lang === 'ka' ? 'ხელოსნის რეგისტრაცია' : lang === 'ru' ? 'Регистрация мастера' : 'Craftsman registration';
  return localizeTree(lang, (
    <section className="mb-home-account rounded-xl border border-slate-700 bg-slate-900 p-3" aria-label={t.dashboard}>
      <div className={`mb-home-account-actions flex items-center gap-2 ${mode === 'register' ? 'justify-end' : ''}`}>
        {signedIn && !mode ? (
          <>
          <button type="button" onClick={onCabinet} className="mb-home-account-trigger flex flex-1 items-center justify-center gap-2 rounded-lg border border-amber-500/40 bg-slate-950 px-3 py-2.5 text-sm font-bold text-amber-300">
            <Wrench className="h-4 w-4" />{t.dashboard}
          </button>
          <button type="button" onClick={onLogout} className="mb-home-logout flex items-center justify-center gap-2 rounded-lg border border-rose-800/80 bg-rose-950/60 px-3 py-2.5 text-xs font-bold text-rose-300 hover:bg-rose-900">
            <LogOut className="h-4 w-4" />{t.logout}
          </button>
          </>
        ) : mode !== 'register' ? (
          <>
            <button type="button" onClick={onLogin} aria-expanded={mode === 'login'} aria-controls={mode === 'login' ? 'home-account-form' : undefined} className="mb-home-login-trigger mb-home-account-trigger flex flex-1 items-center justify-center gap-2 rounded-lg border border-amber-500/40 bg-slate-950 px-3 py-2.5 text-sm font-bold text-amber-300">
              <LogIn className="h-4 w-4" /><span className="mb-mobile-account-label">{t.craftsmanLogin}</span>
            </button>
            <button type="button" onClick={onRegister} aria-expanded={false} className="mb-home-register-trigger mb-home-account-trigger flex flex-1 items-center justify-center gap-2 rounded-lg border border-amber-500/40 bg-slate-950 px-3 py-2.5 text-sm font-bold text-amber-300">
              <UserPlus className="h-4 w-4" /><span className="mb-mobile-account-label">{registerLabel}</span>
            </button>
          </>
        ) : null}
        {mode && <button type="button" onClick={onClose} aria-label={t.close} className="shrink-0 rounded-lg border border-slate-700 p-2.5 text-slate-300"><X className="h-4 w-4" /></button>}
      </div>
      {mode && <div id="home-account-form" className={`mb-home-account-body mb-home-account-${mode} mt-3`} role="region" aria-label={mode === 'login' ? t.craftsmanLogin : registerLabel}>{children}</div>}
    </section>
  ));
};
