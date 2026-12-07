import React, { useEffect, useState } from 'react';
import type { Language } from '../types.js';
import { api } from '../api.js';

interface Counts { total: number; mobile: number; desktop: number }
const copy = {
  ka: { title: 'აქტიური სესიები საიტზე', total: 'სულ', mobile: 'ტელეფონი / პლანშეტი', desktop: 'კომპიუტერი', hint: 'სესიები, რომლებიც ბოლო 60 წამში ეკრანზე ხილული იყო', unavailable: 'მონაცემები დროებით მიუწვდომელია' },
  ru: { title: 'Активные сессии на сайте', total: 'Всего', mobile: 'Телефон / планшет', desktop: 'Компьютер', hint: 'Сессии с открытой и видимой страницей за последние 60 секунд', unavailable: 'Данные временно недоступны' },
  en: { title: 'Active site sessions', total: 'Total', mobile: 'Phone / tablet', desktop: 'Computer', hint: 'Sessions with a visible page in the past 60 seconds', unavailable: 'Data temporarily unavailable' },
} as const;

export function SuperAdminLiveSessions({ lang }: { lang: Language }) {
  const [counts, setCounts] = useState<Counts | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    let timer: number;
    const refresh = async () => {
      if (controller.signal.aborted) return;
      if (document.visibilityState === 'visible') {
        try {
          const result = await api.request<Counts>('/admin/site-presence', {
            signal: AbortSignal.any([controller.signal, AbortSignal.timeout(8000)]),
          });
          if (!controller.signal.aborted) { setCounts(result); setFailed(false); }
        } catch {
          if (!controller.signal.aborted) { setCounts(null); setFailed(true); }
        }
      }
      if (!controller.signal.aborted) timer = window.setTimeout(refresh, 10_000);
    };
    void refresh();
    return () => { controller.abort(); window.clearTimeout(timer); };
  }, []);

  const t = copy[lang];
  return <section aria-labelledby="site-sessions-title" className="min-w-0 rounded-3xl border border-cyan-400/20 bg-slate-900/80 p-5">
    <h3 id="site-sessions-title" className="font-bold text-slate-100">{t.title}</h3>
    <dl className="mt-3 grid grid-cols-3 gap-2 text-sm text-slate-300">
      {(['total', 'mobile', 'desktop'] as const).map(key => <div className="min-w-0 break-words" key={key}>
        <dt>{t[key]}</dt>
        <dd className="text-xl font-bold tabular-nums text-cyan-200">{counts?.[key] ?? '—'}</dd>
      </div>)}
    </dl>
    <p className="mt-2 text-xs text-slate-400">{failed ? t.unavailable : t.hint}</p>
  </section>;
}
