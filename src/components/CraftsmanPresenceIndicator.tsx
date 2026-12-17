import React from 'react';
import {formatLocalizedDateTime} from '../i18n.js';
import type {Language} from '../types.js';
import type {CraftsmanPresence} from '../craftsmanSitePresence.js';
const labels={
  ka:{online:'ონლაინ',last:'ბოლო ვიზიტი',unknown:'ჯერ არ დაფიქსირებულა',unavailable:'ვიზიტის სტატუსი მიუწვდომელია'},
  ru:{online:'В сети',last:'Последний визит',unknown:'Ещё не зафиксирован',unavailable:'Статус посещения недоступен'},
  en:{online:'Online',last:'Last visit',unknown:'Not recorded yet',unavailable:'Visit status unavailable'},
};
export function CraftsmanPresenceIndicator({lang,presence}:{lang:Language;presence?:CraftsmanPresence}){
  const label=labels[lang];
  if(presence?.online)return <p data-craftsman-presence="online" className="mt-1 flex items-center gap-2 text-xs font-semibold text-emerald-400">
    <span aria-hidden="true" className="inline-block h-3 w-3 shrink-0 rounded-full bg-emerald-400 shadow-[0_0_8px_#34d399]"/>{label.online}
  </p>;
  return <p data-craftsman-presence={presence?'offline':'unknown'} className="mt-1 break-words text-xs text-slate-300">
    {!presence?label.unavailable:<>{label.last}: {presence.lastSeenAt?
      <time dateTime={presence.lastSeenAt}>{formatLocalizedDateTime(lang,presence.lastSeenAt,{timeZone:'Asia/Tbilisi',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hour12:false})}</time>
      :label.unknown}</>}
  </p>;
}
