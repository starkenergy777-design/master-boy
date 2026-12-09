import {useEffect,useRef,useState} from 'react';
import {api,type CraftsmanBlockReport} from '../api.js';
import {formatLocalizedDateTime} from '../i18n.js';
import type {Language} from '../types.js';

const copy={
  ka:{title:'დაბლოკვის ჩანაწერი',mode:'დაბლოკვის ტიპი',partial:'ნაწილობრივი',full:'სრული',loading:'ჩანაწერი იტვირთება…',close:'დახურვა',export:'JSON-ის ჩამოტვირთვა',case:'საქმის ID',account:'ანგარიშის ID',date:'დაბლოკვის დრო',by:'დამბლოკავი ადმინისტრატორის ID',phone:'ტელეფონის ნომრები',bank:'საბანკო ანგარიშები (IBAN)',connection:'დადასტურებულ შესვლებზე დაფიქსირებული IP და ბრაუზერი',none:'მონაცემი არ არის დაფიქსირებული',browser:'ბრაუზერის იდენტიფიკატორი',first:'პირველი დაფიქსირება',last:'ბოლო დაფიქსირება',profile:'დაკავშირებული პროფილები',warning:'ჩანაწერი კონფიდენციალურია. IP ან ბრაუზერი მარტო არ ადასტურებს პირის ვინაობას.',error:'ჩანაწერის მიღება ვერ მოხერხდა.'},
  ru:{title:'Запись о блокировке',mode:'Тип блокировки',partial:'Частичная',full:'Полная',loading:'Загрузка записи…',close:'Закрыть',export:'Скачать JSON',case:'ID дела',account:'ID аккаунта',date:'Время блокировки',by:'ID администратора, применившего блокировку',phone:'Телефоны',bank:'Банковские счета (IBAN)',connection:'IP и браузер подтверждённых входов',none:'Данные не зафиксированы',browser:'Идентификатор браузера',first:'Первая фиксация',last:'Последняя фиксация',profile:'Связанные профили',warning:'Конфиденциальные сведения. Один IP или браузер не удостоверяет личность.',error:'Не удалось получить запись.'},
  en:{title:'Block record',mode:'Block type',partial:'Partial',full:'Full',loading:'Loading record…',close:'Close',export:'Download JSON',case:'Case ID',account:'Account ID',date:'Blocked at',by:'Blocking administrator ID',phone:'Phone numbers',bank:'Bank accounts (IBAN)',connection:'IP and browser observed in verified sign-ins',none:'Not recorded',browser:'Browser reference',first:'First observed',last:'Last observed',profile:'Linked profiles',warning:'Confidential. An IP address or browser alone does not establish identity.',error:'Could not retrieve the record.'},
};

export function CraftsmanBlockRecord({id,lang,onClose}:{id:string;lang:Language;onClose:()=>void}) {
  const t=copy[lang];
  const [report,setReport]=useState<CraftsmanBlockReport|null>(null);
  const [error,setError]=useState('');
  const [exporting,setExporting]=useState(false);
  const dialog=useRef<HTMLDialogElement>(null);
  const mounted=useRef(false);
  useEffect(()=>{
    mounted.current=true;
    const controller=new AbortController();
    const el=dialog.current;el?.showModal();
    void api.getCraftsmanBlockReport(id,'view',controller.signal).then(r=>{
      if(!controller.signal.aborted)setReport(r);
    }).catch(()=>{if(!controller.signal.aborted)setError(copy[lang].error);});
    return ()=>{mounted.current=false;controller.abort();el?.close();};
  },[id,lang]);

  async function download() {
    setExporting(true);setError('');
    try {
      const record=await api.getCraftsmanBlockReport(id,'export');
      if(!mounted.current)return;
      const link=document.createElement('a');
      const url=URL.createObjectURL(new Blob([JSON.stringify(record,null,2)+'\n'],{type:'application/json'}));
      try{
        link.href=url;link.download='master-boy-block-'+record.caseId+'.json';
        document.body.append(link);link.click();link.remove();
      } finally {setTimeout(()=>URL.revokeObjectURL(url),1000);}
    }catch{if(mounted.current)setError(t.error);}
    finally{if(mounted.current)setExporting(false);}
  }

  const date=(value:string|null)=>value?formatLocalizedDateTime(lang,value):t.none;
  const list=(items:string[])=>items.length?<ul>{items.map(item=><li key={item} className="break-all">{item}</li>)}</ul>:t.none;
  return <dialog ref={dialog} aria-labelledby="craftsman-block-record-title"
    onCancel={event=>{event.preventDefault();onClose();}}
    className="fixed inset-0 m-0 h-full w-full max-h-none max-w-none bg-black/80 p-4 open:flex items-center justify-center">
    <section className="admin-console-modal w-full max-w-lg max-h-[85dvh] overflow-y-auto rounded-2xl border border-slate-700 bg-slate-900 p-4 text-slate-100 space-y-3">
      <h3 id="craftsman-block-record-title" className="font-bold">{t.title}</h3>
      <p className="text-sm text-amber-200">{t.warning}</p>
      {error&&<p role="alert" className="text-sm text-rose-300">{error}</p>}
      {!report&&!error&&<p role="status">{t.loading}</p>}
      {report&&<dl className="space-y-2 text-sm [&_dt]:font-semibold [&_dd]:text-slate-300">
        <div><dt>{t.case}</dt><dd className="break-all">{report.caseId}</dd></div>
        <div><dt>{t.account}</dt><dd className="break-all">{report.accountId}</dd></div>
        <div><dt>{t.mode}</dt><dd>{t[report.mode]}</dd></div>
        <div><dt>{t.date}</dt><dd>{date(report.blockedAt)}</dd></div>
        <div><dt>{t.by}</dt><dd className="break-all">{report.blockedBy||t.none}</dd></div>
        <div><dt>{t.profile}</dt><dd>{list(report.profiles.map(p=>p.name+' · '+p.id+' · '+p.cityId+' · '+p.professionId))}</dd></div>
        <div><dt>{t.phone}</dt><dd>{list(report.phones)}</dd></div>
        <div><dt>{t.bank}</dt><dd>{list(report.bankAccounts)}</dd></div>
        <div><dt>{t.connection}</dt><dd>{report.observations.length?
          <ul className="space-y-2 mt-1">{report.observations.map(o=><li key={o.browserReference+':'+o.ip} className="rounded-lg border border-slate-700 p-2 break-all">
            <p>IP: {o.ip||t.none}</p><p>{t.browser}: {o.browserReference}</p>
            <p>{t.first}: {date(o.firstSeen)}</p><p>{t.last}: {date(o.lastSeen)}</p>
          </li>)}</ul>:t.none}</dd></div>
      </dl>}
      <div className="flex flex-wrap justify-end gap-2">
        <button type="button" autoFocus onClick={onClose} className="rounded-lg border border-slate-600 px-3 py-2">{t.close}</button>
        {report&&<button type="button" onClick={()=>void download()} disabled={exporting} className="rounded-lg bg-amber-400 px-3 py-2 text-slate-950 disabled:opacity-50">{t.export}</button>}
      </div>
    </section>
  </dialog>;
}
