import {agentRole} from './agent-rules.js';
import {db} from './db.js';
import type {Language,User} from './types.js';


const copy={
  ka:{phone:'ტელეფონი',bank:'საბანკო ანგარიში',empty:'არ არის მითითებული',none:'ხელოსნის ჩანაწერი არ მოიძებნა.',more:'დანარჩენისთვის მიუთითე ხელოსნის ზუსტი სახელი ან ნომერი. სრული სიაა „ხელოსნები CRM“-ში.'},
  ru:{phone:'Телефон',bank:'Банковский счёт',empty:'не указан',none:'Запись мастера не найдена.',more:'Уточните имя или номер мастера. Полный список доступен в CRM мастеров.'},
  en:{phone:'Phone',bank:'Bank account',empty:'not set',none:'No craftsman record was found.',more:'Specify a craftsman by exact name or phone. The full list is in Craftsmen CRM.'},
};

export function localCraftsmanContactReply(actor:User,question:string,language:Language):string|null {
  // An explicit local command is optional; ordinary natural language is interpreted by the private AI.
  if(actor.status!=='ACTIVE'||agentRole(actor)!=='SUPER_ADMIN'||!/^\s*\/contact\b/iu.test(question))return null;
  return localCraftsmanContactSelection(actor,{scope:'match',fields:['phone','bankAccount']},question.replace(/^\s*\/contact\b/iu,'').trim(),language);
}
export function localCraftsmanContactSelection(actor:User,plan:unknown,selector:string,language:Language):string|null {
  if(actor.status!=='ACTIVE'||agentRole(actor)!=='SUPER_ADMIN'||!plan||typeof plan!=='object')return null;
  const p=plan as {scope?:unknown;fields?:unknown;craftsmanIds?:unknown};
  if((p.scope!=='all'&&p.scope!=='match')||!Array.isArray(p.fields)||!p.fields.length||p.fields.some(f=>f!=='phone'&&f!=='bankAccount'))return null;
  if(p.craftsmanIds!==undefined&&(!Array.isArray(p.craftsmanIds)||p.craftsmanIds.length>100||p.craftsmanIds.some(id=>typeof id!=='string'||id.length>128)))return null;
  const selectedIds=new Set(Array.isArray(p.craftsmanIds)?p.craftsmanIds:[]);
  const showPhone=p.fields.includes('phone'),showBank=p.fields.includes('bankAccount');
  const all=[...db.craftsmen.values()].filter(row=>row.status!=='DELETED');

  const digits=selector.replace(/\D/g,'');
  const q=selector.toLocaleLowerCase();
  const match=all.filter(row=>selectedIds.has(row.id)||q.includes(row.id.toLocaleLowerCase())||
    (digits.length>=9&&digits.slice(-9)===row.phone.replace(/\D/g,'').slice(-9))||
    (row.name.trim().length>=3&&q.includes(row.name.trim().toLocaleLowerCase())));
  const rows=p.scope==='all'?all:match;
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
