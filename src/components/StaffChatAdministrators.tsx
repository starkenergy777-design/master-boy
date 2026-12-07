import React from 'react';
import { PhoneCall } from 'lucide-react';
import { Language } from '../types.js';

export interface StaffChatAdministrator { code: string; phone: string; online: boolean; lastCabinetAt: string | null }
const copy = {
  ka: { title: 'ადმინისტრატორები', lastCabinet: 'ბოლოს კაბინეტში იყო', notRecorded: 'არ დაფიქსირებულა', call: 'დარეკვა', online: 'კაბინეტში აქტიურია', offline: 'კაბინეტში არ არის აქტიური' },
  ru: { title: 'Администраторы', lastCabinet: 'Последняя активность в кабинете', notRecorded: 'нет записи', call: 'Позвонить', online: 'Активен в кабинете', offline: 'Не активен в кабинете' },
  en: { title: 'Administrators', lastCabinet: 'Last active in cabinet', notRecorded: 'Not recorded', call: 'Call', online: 'Active in cabinet', offline: 'Not active in cabinet' },
} as const;

export function StaffChatAdministratorContact({ administrator, lang }: { administrator: StaffChatAdministrator; lang: Language }) {
  const t = copy[lang];
  const status = administrator.online ? t.online : t.offline;
  return <div className="mt-2 flex min-w-0 flex-wrap items-center gap-2">
    <span role="status" aria-label={status} title={status} className="inline-flex shrink-0 items-center gap-1.5">
      <span aria-hidden="true" className={`h-2.5 w-2.5 rounded-full ${administrator.online ? 'bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.85)]' : 'bg-slate-600'}`} />
    </span>
    <span dir="ltr" className="min-w-0 break-all text-sm font-semibold text-slate-100">{administrator.phone}</span>
    <a href={`tel:${administrator.phone}`} aria-label={`${t.call}: ${administrator.phone}`}
      className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-emerald-700 bg-emerald-950 px-3 py-2 text-xs font-semibold text-emerald-200 hover:bg-emerald-900">
      <PhoneCall aria-hidden="true" className="h-3.5 w-3.5 shrink-0" />{t.call}
    </a>
  </div>;
}

export function StaffChatAdministrators({ administrators, lang }: { administrators: StaffChatAdministrator[]; lang: Language }) {
  const t = copy[lang];
  const loginDate = new Intl.DateTimeFormat({ ka: 'ka-GE', ru: 'ru-RU', en: 'en-GB' }[lang], {
    dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Tbilisi', hourCycle: 'h23',
  });
  return <section aria-labelledby="staff-chat-administrators-title" className="min-w-0 space-y-2 border-t border-slate-700 pt-4">
    <h3 id="staff-chat-administrators-title" className="text-sm font-bold text-slate-100">{copy[lang].title} ({administrators.length})</h3>
    <div className="grid min-w-0 grid-cols-1 gap-2 sm:grid-cols-2">
      {administrators.map(administrator => <article key={administrator.code} className="min-w-0 rounded-xl border border-slate-700 bg-slate-950 p-3">
        <strong className="text-sm text-emerald-200">{administrator.code}</strong>
        <StaffChatAdministratorContact administrator={administrator} lang={lang} />
        <p className="mt-2 break-words text-xs text-slate-300">{t.lastCabinet}: {administrator.lastCabinetAt
          ? <time dateTime={administrator.lastCabinetAt}>{loginDate.format(new Date(administrator.lastCabinetAt))} (UTC+4)</time>
          : t.notRecorded}</p>
      </article>)}
    </div>
  </section>;
}
