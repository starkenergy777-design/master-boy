import React, {useEffect, useState} from 'react';
import {api} from '../api.js';
import type {Language} from '../types.js';
import type {AgentRuleRole, AgentRoleRules} from '../../server/agent-rules.js';

const copy = {
  ka:{publicHint:'საჯარო ჩატს მხოლოდ საჯარო მონაცემებზე აქვს წვდომა. წესები ვერ გააუქმებს კონფიდენციალურობისა და უსაფრთხოების მუდმივ შეზღუდვებს.',roles:['სუპერ ადმინისტრატორის წესები','ადმინისტრატორების წესები','ხელოსნების წესები','რესტორნის მეპატრონეების წესები','საჯარო ჯარვისის წესები'],save:'წესების შენახვა',saved:'წესები შენახულია.',cancel:'შენახულის აღდგენა',clear:'წესების წაშლა',confirm:'წაიშალოს ამ როლის შენახული წესები?',hint:'დაშვებას სერვერი განსაზღვრავს ანგარიშის როლით. წესებში არ ჩაწეროთ პაროლები და API გასაღებები.',loading:'იტვირთება…',error:'წესების ჩატვირთვა ან შენახვა ვერ მოხერხდა. სცადეთ ხელახლა.'},
  ru:{publicHint:'Публичному чату доступны только публичные данные. Правила не могут отменить постоянные ограничения конфиденциальности и безопасности.',roles:['Правила суперадминистратора','Правила администраторов','Правила мастеров','Правила владельцев ресторанов','Правила публичного Jarvis'],save:'Сохранить правила',saved:'Правила сохранены.',cancel:'Восстановить сохранённые',clear:'Удалить правила',confirm:'Удалить правила этой роли?',hint:'Доступ определяется сервером по роли аккаунта. Не вводите пароли и API-ключи.',loading:'Загрузка…',error:'Не удалось загрузить или сохранить правила. Повторите попытку.'},
  en:{publicHint:'Public chat can access only public data. Saved rules cannot disable the fixed privacy and safety protections.',roles:['Super administrator rules','Administrator rules','Craftsman rules','Restaurant owner rules','Public Jarvis rules'],save:'Save rules',saved:'Rules saved.',cancel:'Restore saved rules',clear:'Delete rules',confirm:'Delete the saved rules for this role?',hint:'The server determines access from the account role. Do not enter passwords or API keys.',loading:'Loading…',error:'Could not load or save rules. Please retry.'},
};
const roles:AgentRuleRole[]=['SUPER_ADMIN','ADMIN','CRAFTSMAN','RESTAURANT_OWNER','PUBLIC'];
export const AgentRulesPanel:React.FC<{lang:Language;open:boolean}>=({lang,open})=>{
  const t=copy[lang];
  const [saved,setSaved]=useState<AgentRoleRules|null>(null);
  const [draft,setDraft]=useState<AgentRoleRules|null>(null);
  const [role,setRole]=useState<AgentRuleRole>('SUPER_ADMIN');
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const [notice,setNotice]=useState('');
  useEffect(()=>{
    if(!open||saved)return;
    let current=true;
    setBusy(true);
    api.getAgentRoleRules().then(result=>{if(current){setSaved(result.rules);setDraft({...result.rules,PUBLIC:result.rules.PUBLIC||''});setError('');}})
      .catch(()=>{if(current)setError(t.error);}).finally(()=>{if(current)setBusy(false);});
    return()=>{current=false;};
  },[open,saved,t.error]);
  const save=async(value:string)=>{
    setBusy(true);setError('');setNotice('');
    try{const result=await api.saveAgentRoleRule(role,value);setSaved(result.rules);setDraft(result.rules);setNotice(t.saved);}
    catch{setError(t.error);}finally{setBusy(false);}
  };
  return <section className="superadmin-panel rounded-3xl p-5 space-y-4" data-agent-rules="true">
    <div className="flex flex-wrap gap-2">{roles.map((value,index)=><button key={value} type="button" aria-pressed={role===value} disabled={busy} onClick={()=>{setRole(value);setNotice('');}} className="rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs font-bold text-slate-200">{t.roles[index]}</button>)}</div>
    <p className="text-xs text-slate-400">{role==='PUBLIC'?t.publicHint:t.hint}</p>
    {draft&&<form onSubmit={event=>{event.preventDefault();void save(draft[role]);}} className="space-y-3">
      <label htmlFor="agent-role-rules" className="block text-sm font-bold text-slate-100">{t.roles[roles.indexOf(role)]}</label>
      <textarea id="agent-role-rules" data-agent-role={role} value={draft[role]} onChange={event=>setDraft({...draft,[role]:event.target.value})} maxLength={6000} rows={10} disabled={busy} className="w-full resize-y rounded-xl border border-slate-700 bg-slate-950 p-3 text-xs leading-relaxed text-slate-100" />
      <div className="flex flex-wrap gap-2">
        <button type="submit" disabled={busy} className="rounded-xl bg-indigo-600 px-4 py-2 text-xs font-bold text-white disabled:opacity-50">{busy?t.loading:t.save}</button>
        <button type="button" disabled={busy} onClick={()=>{setDraft(saved);setNotice('');}} className="rounded-xl border border-slate-700 px-4 py-2 text-xs text-slate-200">{t.cancel}</button>
        <button data-destructive="true" type="button" disabled={busy} onClick={()=>{if(window.confirm(t.confirm))void save('');}} className="rounded-xl border border-rose-800 px-4 py-2 text-xs text-rose-300">{t.clear}</button>
      </div>
    </form>}
    {busy&&!draft&&<p role="status" className="text-xs text-slate-400">{t.loading}</p>}
    {error&&<p role="alert" className="text-xs text-rose-300">{error}</p>}
    {notice&&<p role="status" className="text-xs text-emerald-300">{notice}</p>}
  </section>;
};
