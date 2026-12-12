import {agentRole} from './agent-rules.js';
import {db} from './db.js';
import type {Language,User} from './types.js';

const contact=/(ტელეფონ\p{L}*|საკონტაქტო ნომ\p{L}*|\bphone(?: number)?s?\b|телефон\p{L}*)/iu;
const bank=/(საბანკო ანგარიშ\p{L}*|იბან\p{L}*|\bIBANs?\b|\bbank accounts?\b|банковск\p{L}* сч[её]т\p{L}*)/iu;
const reveal=/(^\s*\/contact\b|მაჩვენე|მომაწოდე|მომწერე|ჩამომიწერე|მომეცი|\b(?:show|give|list)\b|покажи|пришли|выведи)/iu;
const operationalQuestion=/(რეგისტრაციისას|რატომ|რისთვის|\b(?:why|how|when)\b|зачем|почему|при регистрации)/iu;

const copy={
  ka:{phone:'ტელეფონი',bank:'საბანკო ანგარიში',empty:'არ არის მითითებული',none:'ხელოსნის ჩანაწერი არ მოიძებნა.',more:'დანარჩენისთვის მიუთითე ხელოსნის ზუსტი სახელი ან ნომერი. სრული სიაა „ხელოსნები CRM“-ში.'},
  ru:{phone:'Телефон',bank:'Банковский счёт',empty:'не указан',none:'Запись мастера не найдена.',more:'Уточните имя или номер мастера. Полный список доступен в CRM мастеров.'},
  en:{phone:'Phone',bank:'Bank account',empty:'not set',none:'No craftsman record was found.',more:'Specify a craftsman by exact name or phone. The full list is in Craftsmen CRM.'},
};

export function localCraftsmanContactReply(actor:User,question:string,language:Language):string|null {
  // This helper is only called from the private, server-authorized cabinet.
  if(actor.status!=='ACTIVE'||agentRole(actor)!=='SUPER_ADMIN'||!reveal.test(question)||operationalQuestion.test(question))return null;
  const explicit=/^\s*\/contact\b/iu.test(question);
  const craftsman=/(ხელოს\p{L}*|\b(?:craftsm[ae]n|handym[ae]n)\b|мастер\p{L}*)/iu.test(question);
  const showPhone=explicit||contact.test(question),showBank=explicit||bank.test(question);
  if((!explicit&&!craftsman)||(!showPhone&&!showBank))return null;

  const all=[...db.craftsmen.values()].filter(row=>row.status!=='DELETED');
  const selector=explicit ? question.replace(/^\s*\/contact\b/iu,'').trim() : question;
  const digits=selector.replace(/\D/g,'');
  const q=selector.toLocaleLowerCase();
  const match=all.filter(row=>q.includes(row.id.toLocaleLowerCase())||
    (digits.length>=9&&digits.slice(-9)===row.phone.replace(/\D/g,'').slice(-9))||
    (row.name.trim().length>=3&&q.includes(row.name.trim().toLocaleLowerCase())));
  const groupRequest=!explicit&&/(ხელოსნების|\b(?:all craftsmen|craftsmen['’]s)\b|мастеров)/iu.test(question);
  const rows=match.length?match:groupRequest?all:[];
  const t=copy[language];
  if(!rows.length)return t.none;
  const list=rows.slice(0,16).map(row=>[
    row.name,
    showPhone&&t.phone+': '+(row.phone||t.empty),
    showBank&&t.bank+': '+(row.bankAccount||t.empty),
  ].filter(Boolean).join(' · '));
  if(rows.length>list.length)list.push(t.more);
  return list.join('\n').slice(0,4000);
}
