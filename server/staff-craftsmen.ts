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

type View = {scope:'all'|'outside'|'inside'|'compare'; status:'all'|'active'|'blocked'; words:string[]; countOnly:boolean};
type Intent = View | 'unsupported';

// These request and roster words are not part of a person’s name.
const ignorable = new Set((
  'ჯარვის ჯარვი ჯარ jarvis jar მითხარი ჩამომითვალე ჩამომიწერე ჩამოწერე მაჩვენე გვაჩვენე მომწერე მოგვწერე მომაწოდე მოგვაწოდე მიამბე ინფორმაცია და გთხოვ ახლა ამჟამად მიმდინარე მდგომარეობა ბაზა განაახლე გადაამოწმე მიპასუხე '+
  'ვინ რომელი რომელია რამდენი რამდენია ყველა სია სიაში ხელოსანი ხელოსნები ხელოსნებს ხელოსნებზე ხელოსნების შესახებ ხელოსანს ხელოსანია ხეოსანი რეგისტრირებული რეგისტრირებულია დარეგისტრირებული '+
  'აქტიური აქტიურია დაბლოკილი დაბლოკილია დაბლოკილიც დაბლოკილები სტატუსი აქვს არის არიან არ ზის სხედან იმყოფება იმყოფებიან შეხვდა მოხვდა შედის წევრი წევრები წევრობა წევრობაა გარეთ გარეშე მყოფი მყოფები მყოფნი აგრეთვე ტოპ როპ top топ 15 ის ში CRM ცრმ '+
  'who which how many all list show me tell please now current number of craftsmen craftsman registered active blocked status is are was do does not outside inside in the out without and on included members membership for '+
  'кто какие какой сколько все список покажи скажи мне пожалуйста сейчас мастера мастеров мастер зарегистрировано активных активный заблокированные заблокирован статус не в входят вне без топ'
).toLowerCase().split(/\s+/u));
const topMarker = /(?:^|[^\p{L}\p{N}_])(?:ტოპ|როპ|top|топ)[\s-]*15(?!\d)/iu;
const craftReferent = /ხელოსან|crafts(?:man|men)|мастер/iu;
const entityQuestion = /(?:ვინ|რომელ|რამდენ|სია|ჩამო|სტატუს|მაჩვენე|მითხარი|who|which|how many|list|show|count|status|кто|каки|сколько|список|статус)/iu;
const nonRoster = /(?:გადახდ|საფასურ|ფას[იე]|აქცი|ყიდვ|შეძენ|გააქტიურ|აქტივაცი|რეგისტრაციის წეს|payment|pricing|price|promo|purchase|activate|how to register|оплат|цен[аыу]|акци|покуп|активац)/iu;
const unrelated = /(?:რესტორ|restaurant|ресторан)/iu;
const outside = /(?:გარეთ|გარეშე|\boutside\b|\bwithout\b|\bout of\b|\bnot\s+(?:in|included)\b|არ\s+(?:ზის|სხედან|არის|არიან|იმყოფებ\p{L}*|შედის|მოხვდა)|(?:^|\s)(?:не\s+в|не\s+входят|вне|без)(?:\s|$))/iu;

export function staffCraftsmanFactIntent(question:string):Intent|null {
  const s=question.normalize('NFKC').toLocaleLowerCase().replace(/(?:^|[^\p{L}])(?:ტოპ|როპ|top|топ)[\s-]*15/iu,' top 15');
  const top=topMarker.test(s);
  const craft=craftReferent.test(s);
  if(unrelated.test(s)||(!top&&!craft)||nonRoster.test(s))return null;
  // Don't guess at membership or names when the request is underspecified.
  if(!top&&!entityQuestion.test(s))return null;
  const countOnly=/(?:რამდენ|how many|count|сколько)/iu.test(s);
  const words=[...new Set(s.match(/[\p{L}\p{N}]+/gu)??[])].filter(word=>word.length>=2&&!ignorable.has(word)&&!/^15$/u.test(word));
  if(words.length>4||words.some(word=>/^\d+$/u.test(word)))return 'unsupported';
  const includeBlocked=/დაბლოკილიც|ბლოკირებულიც|including blocked|включая заблокированных/iu.test(s);
  const status=includeBlocked?'all':/დაბლოკილ|\bblocked\b|заблокирован/iu.test(s)?'blocked'
    :/აქტიურ|\bactive\b|активн/iu.test(s)?'active':'all';
  const asksMembership=top&&words.length>0&&!countOnly
    && /(?:\?|\b(?:is|are)\b|არის|ზის|შედის|состоит)/iu.test(s);
  return {scope:top?(asksMembership?'compare':outside.test(s)?'outside':'inside'):'all',status,words,countOnly};
}

const text = {
  ka:{all:'რეგისტრირებული ხელოსნები',outside:'ხელოსნები TOP 15-ის გარეშე',inside:'ხელოსნები აქტიურ TOP 15-ში',compare:'ხელოსნის TOP 15 სტატუსი',active:'აქტიური',blocked:'დაბლოკილი',expired:'ვადაგასული',draft:'დაუსრულებელი რეგისტრაცია',in:'TOP 15-შია',out:'TOP 15-ის გარეთაა',none:'მიმდინარე ბაზაში ამ პირობებით ხელოსანი ვერ მოიძებნა.',unknown:'მოთხოვნილ მონაცემს ზუსტად ვერ დავადასტურებ. სტატუსი გადაამოწმეთ „ხელოსნები (CRM)“-ში.',more:'სრული სია ნახეთ „ხელოსნები (CRM)“-ში.'},
  ru:{all:'Зарегистрированные мастера',outside:'Мастера вне TOP 15',inside:'Мастера в действующем TOP 15',compare:'Статус TOP 15 мастера',active:'активный',blocked:'заблокирован',expired:'срок истёк',draft:'регистрация не завершена',in:'в TOP 15',out:'вне TOP 15',none:'В текущей базе по этим условиям мастера не найдены.',unknown:'Не удалось точно подтвердить запрошенные данные. Проверьте статус в CRM.',more:'Полный список доступен в CRM.'},
  en:{all:'Registered craftsmen',outside:'Craftsmen outside TOP 15',inside:'Craftsmen with active TOP 15',compare:'Craftsman TOP 15 status',active:'active',blocked:'blocked',expired:'expired',draft:'registration incomplete',in:'in TOP 15',out:'outside TOP 15',none:'No craftsmen match these conditions in the current database.',unknown:'I cannot verify the requested records exactly. Check the Craftsmen CRM for current status.',more:'See the full list in the Craftsmen CRM.'},
};
const titleCaseGeorgian=Array.from({length:46},(_,i)=>String.fromCodePoint(0x1c90+i)).join('');
const lowerGeorgian=Array.from({length:46},(_,i)=>String.fromCodePoint(0x10d0+i)).join('');

export async function readStaffCraftsmanFacts(pool: Pick<Pool,'query'>, question:string, lang:Language):Promise<string|null> {
  const request=staffCraftsmanFactIntent(question);
  if(!request)return null;
  const t=text[lang];
  if(request==='unsupported')return t.unknown;
  const {rows}=await pool.query<{name:string; total:number; top:boolean; status:string}>(`
    WITH roster AS (
      SELECT c.id, c.name, lower(translate(c.name,$6,$7)) AS search_name,
        CASE WHEN u.status='BLOCKED' OR c.status='BLOCKED' THEN 'blocked'
          WHEN u.status='ACTIVE' AND c.status='ACTIVE' THEN 'active'
          WHEN c.status='EXPIRED' THEN 'expired' ELSE 'draft' END AS status,
        EXISTS (SELECT 1 FROM public.top15_memberships m WHERE m.craftsman_id=c.id
          AND m.city_id=c.city_id AND m.profession_id=c.profession_id
          AND m.status='ACTIVE' AND m.expires_at>now() AND c.status IN ('ACTIVE','EXPIRED') AND u.status='ACTIVE') AS top
      FROM public.craftsmen c JOIN public.users u ON u.id=c.user_id
      WHERE c.status<>'DELETED' AND u.status<>'DELETED' AND 'CRAFTSMAN'=ANY(u.roles)
        AND c.id<>$1 AND md5(right(regexp_replace(c.phone,'[^0-9]','','g'),9))<>$2
        AND md5(right(regexp_replace(u.phone,'[^0-9]','','g'),9))<>$2
    )
    SELECT name, status, top, count(*) OVER ()::int AS total FROM roster
      WHERE ($3='all' OR status=$3)
        AND ($4 IN ('all','compare') OR top=($4='inside'))
        AND NOT EXISTS (SELECT 1 FROM unnest($5::text[]) AS needle(word)
          WHERE NOT EXISTS (SELECT 1 FROM regexp_split_to_table(search_name,'[[:space:][:punct:]]+') AS part(token)
            WHERE left(part.token,length(needle.word))=needle.word))
      ORDER BY name,id LIMIT 20`,
    [fixtureId,adminContactFingerprint,request.status,request.scope,request.words,titleCaseGeorgian,lowerGeorgian]);
  const total=rows[0]?.total??0;
  const head=`${t[request.scope]}${request.status==='all'?'':` (${t[request.status]})`}: ${total}`;
  if(!total)return request.words.length?t.unknown:`${head}. ${t.none}`;
  if(request.countOnly)return head;
  const names:string[]=[];let length=head.length;
  for(const row of rows) {
    const name=hideStaffFixtureContact(row.name).replace(/[\x00-\x1f\x7f]/g,' ').trim().slice(0,100);
    const status=row.status==='active'||row.status==='blocked'||row.status==='expired'?t[row.status]:t.draft;
    const item=`• ${name} (${status}; ${row.top?t.in:t.out})`;
    if(!name||length+item.length+1>1600)break;
    names.push(item);length+=item.length+1;
  }
  return [head,...names,...(total>names.length?[t.more]:[])].join('\n');
}
