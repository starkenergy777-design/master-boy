import React from 'react';
import type { Language } from '../types.js';

export function SuperAdminCraftsmanContact({ lang, isSuperAdmin, phone, bankAccount }: {
  lang: Language; isSuperAdmin: boolean; phone?: string; bankAccount?: string;
}) {
  if (!isSuperAdmin) return null;
  const copy = lang === 'ka'
    ? { phone: 'ტელეფონი', bank: 'ბანკის ანგარიშის ნომერი', missing: 'არ არის მითითებული' }
    : lang === 'ru'
      ? { phone: 'Телефон', bank: 'Номер банковского счёта', missing: 'Не указан' }
      : { phone: 'Phone', bank: 'Bank account number', missing: 'Not provided' };
  return <dl className="mt-2 min-w-0 space-y-1 text-[11px] leading-relaxed">
    <div><dt className="text-slate-400">{copy.phone}</dt><dd className="font-mono text-slate-100 break-all">{phone || copy.missing}</dd></div>
    <div><dt className="text-slate-400">{copy.bank}</dt><dd className="font-mono text-cyan-100 break-all">{bankAccount || copy.missing}</dd></div>
  </dl>;
}
