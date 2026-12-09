import { createHash } from 'node:crypto';
import type { Pool } from 'pg';
import { db } from './db.js';
import type { Craftsman, Language } from './types.js';

// Stable internal test profile and normalized contact fingerprint. Do not
// publish the administrative contact or remove the test account from the app.
const fixtureId = 'cm-1795714249340-33ec7511';
const adminContactFingerprint = 'e7e1e78ab5c1a9bf69a61e24ea41e0c5';
const md5 = (value: string) => createHash('md5').update(value).digest('hex');
const isAdminContact = (value: string) => md5(value.replace(/\D/g, '').slice(-9)) === adminContactFingerprint;

export const includeStaffCraftsman = (c: Craftsman) =>
  c.id !== fixtureId && !isAdminContact(c.phone) && !isAdminContact(db.users.get(c.userId)?.phone ?? '');

export const staffCraftsmanView = {
  include: includeStaffCraftsman,
  ignoreNameWords: new Set(['ხელოსანი', 'ხელოსნები', 'ხელოსნის', 'ხელოსნების', 'craftsman', 'craftsmen', 'master', 'fixture', 'мастер', 'мастера', 'мастеров']),
};

export function hideStaffFixtureContact(text: string) {
  return text.replace(/(?:\+?995[\s().-]*)?5(?:[\s().-]*\d){8}(?!\d)/g,
    phone => isAdminContact(phone) ? '[hidden]' : phone)
    .replace(/საიტის\s+სატესტო\s+ხელოსანი/giu, '[internal test profile]');
}

// Match general, unqualified list/count questions only. Named users, places,
// professions, dates and other questions continue through the regular scoped path.
export function asksForCraftsmenOutsideTop15(question: string) {
  const text = question.normalize('NFKC').toLowerCase()
    .replace(/^(?:[@\s]*)(?:ჯარვის|jarvis|ჯარვი|ჯარ|jar)[\s,.:!?-]*/u,'')
    .replace(/\s*[,.;!?]\s*(?:განაახლე ბაზა და მიპასუხე|გადაამოწმე და მიპასუხე)[.!?\s]*$/u,'')
    .replace(/[.!?\s]+$/u,'');
  return /^(?:რომელი|ვინ|რამდენი)\s+(?:აქტიური\s+)?ხელოსან(?:ი|ები)\s+არ\s+(?:ზის|სხედან|არის|არიან|იმყოფება|იმყოფებიან)\s+(?:ტოპ|top)\s*15(?:[-\s]*ში)?$/u.test(text)
    || /^(?:which|how many) (?:active )?craftsmen are (?:not in|outside) (?:the )?top\s*15$/u.test(text)
    || /^(?:какие|сколько) (?:активных )?мастер(?:а|ов|ы) не (?:в|входят в) топ\s*15$/u.test(text);
}

export async function readStaffCraftsmenOutsideTop15(pool: Pick<Pool, 'query'>, lang: Language) {
  const {rows}=await pool.query<{name:string; total:number}>(`
    SELECT c.name, count(*) OVER ()::int AS total
    FROM public.craftsmen c
    JOIN public.users u ON u.id = c.user_id
    WHERE c.status = 'ACTIVE' AND u.status = 'ACTIVE' AND 'CRAFTSMAN' = ANY(u.roles)
      AND c.id <> $1
      AND md5(right(regexp_replace(c.phone, '[^0-9]', '', 'g'), 9)) <> $2
      AND md5(right(regexp_replace(u.phone, '[^0-9]', '', 'g'), 9)) <> $2
      AND NOT EXISTS (
        SELECT 1 FROM public.top15_memberships m
        WHERE m.craftsman_id = c.id AND m.city_id = c.city_id AND m.profession_id = c.profession_id
          AND m.status = 'ACTIVE' AND m.expires_at > now()
      )
    ORDER BY c.name, c.id LIMIT 20`, [fixtureId, adminContactFingerprint]);
  const total=rows[0]?.total ?? 0;
  const t={
    ka:{head:'აქტიური ხელოსნები TOP 15-ის გარეშე',more:'სრული სია ნახეთ „ხელოსნები (CRM)“ → „TOP 15-ის გარეშე“.',none:'ამჟამად TOP 15-ის გარეშე აქტიური ხელოსანი არ არის.'},
    ru:{head:'Активные мастера вне TOP 15',more:'Полный список: «Мастера (CRM)» → «Без TOP 15».',none:'Сейчас нет активных мастеров вне TOP 15.'},
    en:{head:'Active craftsmen outside TOP 15',more:'For the full list, open Craftsmen (CRM) → Not in TOP 15.',none:'There are currently no active craftsmen outside TOP 15.'},
  }[lang];
  if(!total)return t.none;
  const names:string[]=[];
  let length=t.head.length+20;
  for(const row of rows){
    const name=hideStaffFixtureContact(row.name).replace(/[\x00-\x1f\x7f]/g,' ').trim().slice(0,100);
    if(!name||length+name.length+3>1600)break;
    names.push('• '+name);length+=name.length+3;
  }
  return [`${t.head}: ${total}`,...names,...(total>names.length?[t.more]:[])].join('\n');
}
