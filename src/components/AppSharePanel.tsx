import { usePhoneDismiss } from '../mobileBack.js';
import React from 'react';
import {Check, Copy, Link2, Download} from 'lucide-react';
import {localizeTree, translations} from '../i18n.js';
import {Language} from '../types.js';
import {getPwaInstallState, promptPwaInstall, subscribePwaInstallState, PwaInstallState} from '../pwaInstall.js';

export const AppSharePanel: React.FC<{lang: Language; className?: string; compact?: boolean}> = ({lang, className = ''}) => {
  const t = translations[lang] || translations.ka;
  const appUrl = typeof window !== 'undefined'
    ? new URL('/', window.location.origin).toString()
    : 'https://master-boy.onrender.com/';
  const [linkCopyStatus, setLinkCopyStatus] = React.useState<'idle' | 'copied' | 'error'>('idle');
  const [installState, setInstallState] = React.useState<PwaInstallState>(getPwaInstallState);
  const [showInstallInstructions, setShowInstallInstructions] = React.useState(false);
  const [installing, setInstalling] = React.useState(false);
  const installBusy = React.useRef(false);

  usePhoneDismiss(showInstallInstructions, () => setShowInstallInstructions(false));
  React.useEffect(() => subscribePwaInstallState(state => {
    setInstallState(state);
    if (state === 'installed') setShowInstallInstructions(false);
  }), []);

  const handleInstallApp = async () => {
    if (installBusy.current || getPwaInstallState() === 'installed') return;
    installBusy.current = true;
    setInstalling(true);
    try {
      const outcome = await promptPwaInstall();
      setShowInstallInstructions(outcome === 'unavailable' && getPwaInstallState() !== 'installed');
    } catch {
      setShowInstallInstructions(getPwaInstallState() !== 'installed');
    } finally {
      installBusy.current = false;
      setInstalling(false);
    }
  };

  const handleCopyAppLink = async () => {
    let copied = false;
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(appUrl);
        copied = true;
      }
    } catch {
      // Use the selection-based fallback if clipboard permission is unavailable.
    }

    if (!copied) {
      const input = document.createElement('textarea');
      input.value = appUrl;
      input.setAttribute('readonly', '');
      input.style.position = 'fixed';
      input.style.opacity = '0';
      try {
        document.body.appendChild(input);
        input.select();
        copied = document.execCommand('copy');
      } catch {
        copied = false;
      } finally {
        input.remove();
      }
    }

    setLinkCopyStatus(copied ? 'copied' : 'error');
    window.setTimeout(() => setLinkCopyStatus('idle'), copied ? 2200 : 3500);
  };


  return localizeTree(lang, (
    <div className={`mb-share-panel ${className} bg-slate-900 border border-slate-800 rounded-3xl p-3 space-y-2`}>
        <div className="mb-share-description">
          <h3 className="font-bold text-amber-400 uppercase tracking-wider text-[11px] flex items-center gap-1.5">
            <Link2 className="w-3.5 h-3.5" />
            <span>{lang === 'ka' ? 'აპლიკაციის გაზიარება' : lang === 'ru' ? 'Поделиться приложением' : 'Share the app'}</span>
          </h3>
          <p className="text-xs text-slate-400 mt-1.5">
            {lang === 'ka'
              ? 'გაუგზავნეთ ეს ბმული ხელოსნებსა და მომხმარებლებს, რომ აპლიკაცია მეტმა ადამიანმა გამოიყენოს.'
              : lang === 'ru'
                ? 'Отправьте эту ссылку мастерам и клиентам, чтобы больше людей узнали о приложении.'
                : 'Send this link to craftsmen and customers to help more people discover the app.'}
          </p>
        </div>

        <div className="mb-share-link-row flex flex-col sm:flex-row gap-2">
          <input
            type="text"
            readOnly
            value={appUrl}
            aria-label={lang === 'ka' ? 'აპლიკაციის ბმული' : lang === 'ru' ? 'Ссылка на приложение' : 'App link'}
            onFocus={(event) => event.currentTarget.select()}
            className="min-w-0 flex-1 bg-slate-950 border border-slate-800 rounded-xl px-3 py-2.5 text-xs text-slate-200 font-mono"
          />
          <button
            type="button"
            onClick={handleCopyAppLink}
            className="shrink-0 bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold py-2.5 px-4 rounded-xl flex items-center justify-center gap-2 text-xs transition-colors"
          >
            {linkCopyStatus === 'copied' ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
            <span aria-live="polite">{linkCopyStatus === 'copied' ? t.linkCopied : t.copyLink}</span>
          </button>
        </div>

        {linkCopyStatus === 'error' && (
          <p role="status" className="text-[11px] text-rose-300">
            {lang === 'ka'
              ? 'ბმული ვერ დაკოპირდა. მონიშნეთ და დააკოპირეთ ველიდან.'
              : lang === 'ru'
                ? 'Не удалось скопировать ссылку. Выделите её в поле и скопируйте вручную.'
                : 'Could not copy the link. Select it in the field and copy it manually.'}
          </p>
        )}
        <button
          type="button"
          onClick={handleInstallApp}
          disabled={installState === 'installed' || installing}
          aria-busy={installing}
          aria-expanded={showInstallInstructions}
          className="w-full bg-slate-800 hover:bg-slate-700 disabled:bg-slate-800/60 disabled:text-slate-500 text-white font-bold py-2.5 px-4 rounded-xl border border-slate-700 flex items-center justify-center gap-2 text-xs transition-colors"
        >
          {installState === 'installed' ? <Check className="w-4 h-4 text-emerald-400" /> : <Download className="w-4 h-4 text-amber-400" />}
          <span aria-live="polite">
            {installState === 'installed'
              ? lang === 'ka' ? 'აპი უკვე დაყენებულია' : lang === 'ru' ? 'Приложение уже установлено' : 'App is already installed'
              : lang === 'ka' ? 'აპის ინსტალაცია' : lang === 'ru' ? 'Установить приложение' : 'Install app'}
          </span>
        </button>

        {showInstallInstructions && (
          <div role="status" data-share-instructions="true" className="rounded-xl border border-slate-700 bg-slate-950/70 p-3 space-y-2 text-base leading-relaxed text-slate-300">
            <button type="button" onClick={() => setShowInstallInstructions(false)} aria-label={t.close} className="mb-share-close rounded-lg border border-slate-700 px-3 py-2">×</button>
            <p>
              {lang === 'ka'
                ? 'Android / Chrome: გახსენით საიტი Chrome-ში (თუ სხვა აპშია გახსნილი), შემდეგ ⋮ მენიუ და აირჩიეთ „აპის ინსტალაცია“ ან „მთავარ ეკრანზე დამატება“.'
                : lang === 'ru'
                  ? 'Android / Chrome: откройте сайт в Chrome (если он открыт в другом приложении), затем меню ⋮ и выберите «Установить и создать ярлык» или «Добавить на главный экран».'
                  : 'Android / Chrome: open this site in Chrome if it is open inside another app, then open the ⋮ menu and choose “Install app” or “Add to Home screen”.'}
            </p>
            <p>
              {lang === 'ka'
                ? 'iPhone / iPad: Safari-ში დააჭირეთ „გაზიარებას“ → „მთავარ ეკრანზე დამატება“. თუ ბმული სხვა აპში გაიხსნა, ჯერ Safari-ში გახსენით.'
                : lang === 'ru'
                  ? 'iPhone / iPad: в Safari нажмите «Поделиться» → «На экран „Домой“». Если ссылка открылась в другом приложении, сначала откройте её в Safari.'
                  : 'iPhone / iPad: in Safari, tap “Share” → “Add to Home Screen”. If the link opened inside another app, open it in Safari first.'}
            </p>
            <p>
              {lang === 'ka'
                ? 'კომპიუტერზე: ბრაუზერის მენიუში მოძებნეთ „აპის ინსტალაცია“ ან მისამართის ველთან არსებული ინსტალაციის ხატულა.'
                : lang === 'ru'
                  ? 'На компьютере: найдите «Установить приложение» в меню браузера или нажмите значок установки рядом с адресной строкой.'
                  : 'On a computer: look for “Install app” in the browser menu or select the install icon beside the address bar.'}
            </p>
          </div>
        )}
      </div>
  ));
};
