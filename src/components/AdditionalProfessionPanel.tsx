import { ServicePolicyLinks } from './ServicePolicyLinks.js';
import { useEffect, useRef, useState } from 'react';
import { api } from '../api.js';
import { redirectToBog } from '../bogCheckout.js';
import { FINANCIAL_TERMS_VERSION } from '../financialTerms.js';
import { usePhoneDismiss } from '../mobileBack.js';
import { formatLocalizedDate } from '../i18n.js';
import type { Language } from '../types.js';
import type { CraftsmanListing } from '../../server/types.js';

export function AdditionalProfessionPanel({lang,craftsman,listings,onTop15,onTerms}: {
  lang:Language; craftsman:{professionId:string;bankAccount?:string|null}; listings:CraftsmanListing[];
  onTop15:(professionId:string)=>void; onTerms:()=>void;
}) {
  const copy=(ka:string,ru:string,en:string)=>lang==='ka'?ka:lang==='ru'?ru:en;
  const [open,setOpen]=useState(false),[professions,setProfessions]=useState<Array<{id:string;name:string}>>([]);
  const [professionId,setProfessionId]=useState(''),[bankAccount,setBankAccount]=useState(craftsman.bankAccount || '');
  const [accepted,setAccepted]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState('');
  const [order,setOrder]=useState<string|null>(null);
  const key=useRef({professionId:'',value:''});
  const submitting=useRef(false);
  useEffect(()=>{let current=true;if(listings.length)void api.getProfessions().then(rows=>{if(current)setProfessions(rows);}).catch(()=>{});return()=>{current=false;};},[lang,listings.length]);
  usePhoneDismiss(open,()=>{if(busy)return false;setOpen(false);});
  const start=async(id='')=>{
    if(busy)return;
    setOpen(true);setError('');setProfessionId(id);setAccepted(false);setOrder(null);setBusy(true);
    try {setProfessions(await api.getProfessions());}
    catch {setError(copy('პროფესიები ვერ ჩაიტვირთა. სცადეთ ხელახლა.','Не удалось загрузить профессии. Повторите попытку.','Could not load professions. Please retry.'));}
    finally {setBusy(false);}
  };
  const pay=async()=>{
    if(busy||submitting.current||!accepted||!professionId)return;
    submitting.current=true;
    setBusy(true);setError('');
    if(key.current.professionId!==professionId)key.current={professionId,value:crypto.randomUUID()};
    try {
      const result=await api.payAdditionalProfession({professionId,bankAccount,financialTermsAccepted:true,financialTermsVersion:FINANCIAL_TERMS_VERSION},key.current.value);
      setOrder(result.id);
      if(!redirectToBog(result))setError(copy('შეამოწმეთ გადახდის მდგომარეობა.','Проверьте статус оплаты.','Check the payment status.'));
    } catch(err:any) {
      setError(err.code==='BANK_ACCOUNT_REQUIRED'?copy('მიუთითეთ საქართველოში მოქმედი ბანკის სწორი IBAN.','Укажите корректный IBAN банка, действующего в Грузии.','Enter a valid IBAN from a bank operating in Georgia.'):
        err.code==='BOG_CHECKOUT_PENDING'?copy('ჯერ დაასრულეთ მიმდინარე გადახდა.','Сначала завершите текущую оплату.','Complete the pending payment first.'):
        copy('გადახდა ვერ დაიწყო. სცადეთ ხელახლა ან შეამოწმეთ მიმდინარე გადახდა კაბინეტში.','Не удалось начать оплату. Повторите попытку или проверьте текущую оплату в кабинете.','Could not start payment. Retry or check pending payments in your account.'));
    } finally {submitting.current=false;setBusy(false);}
  };
  const button='rounded-xl border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-sm font-bold text-amber-300 disabled:opacity-50';
  return <section data-additional-professions className="rounded-3xl border border-slate-800 bg-slate-900 p-4 space-y-3" aria-label={copy('დამატებითი პროფესიები','Дополнительные профессии','Additional professions')}>
    <button type="button" className={button+' w-full'} disabled={busy} onClick={()=>void start()}>{copy('პროფესიის დამატება','Добавить профессию','Add a profession')} · 10 GEL / 180 {copy('დღე','дней','days')}</button>
    {listings.map(listing=>{
      const active=listing.status==='ACTIVE'&&Date.parse(listing.expiresAt||'')>Date.now();
      return <div key={listing.id} className="rounded-xl border border-slate-700 p-3 space-y-2">
        <p className="text-sm font-bold text-slate-100">{professions.find(p=>p.id===listing.professionId)?.name || (listing as CraftsmanListing&{professionName?:string}).professionName || listing.professionId}</p>
        <p className="text-xs text-slate-300">{active?copy('მოქმედებს','Действует до','Active until'):copy('ვადა გასულია','Срок истёк','Expired')} {listing.expiresAt&&formatLocalizedDate(lang,listing.expiresAt)}</p>
        <div className="flex flex-wrap gap-2">
          {active&&<button type="button" className={button} onClick={()=>onTop15(listing.professionId)}>{copy('TOP 15-ის ყიდვა','Купить TOP 15','Buy TOP 15')}</button>}
          <button type="button" className={button} disabled={busy} onClick={()=>void start(listing.professionId)}>{copy('განახლება','Продлить','Renew')} · 10 GEL / 180 {copy('დღე','дней','days')}</button>
        </div>
      </div>;
    })}
    {open&&<form className="space-y-3" onSubmit={event=>{event.preventDefault();void pay();}}>
      <label className="block text-sm text-slate-200">{copy('დამატებითი პროფესია','Дополнительная профессия','Additional profession')}
        <select name="professionId" className="mt-1 w-full rounded-xl border border-slate-600 bg-slate-950 p-3 text-slate-100" required disabled={busy} value={professionId} onChange={event=>{setProfessionId(event.target.value);setOrder(null);}}>
          <option value="">{copy('აირჩიეთ პროფესია','Выберите профессию','Choose a profession')}</option>
          {professions.filter(p=>p.id!==craftsman.professionId).map(p=><option key={p.id} value={p.id}>{p.name}</option>)}
        </select>
      </label>
      <label className="block text-sm text-slate-200">{copy('საბანკო ანგარიშის ნომერი (IBAN)','Номер банковского счёта (IBAN)','Bank account number (IBAN)')}
        <input name="bankAccount" required value={bankAccount} onChange={event=>setBankAccount(event.target.value)} disabled={busy} maxLength={32} autoCapitalize="characters" autoComplete="off" spellCheck={false} placeholder="GE…" className="mt-1 w-full rounded-xl border border-slate-600 bg-slate-950 p-3 text-slate-100"/>
      </label>
      <p className="text-xs text-slate-300">{copy('შეგიძლიათ მიუთითოთ საქართველოში მოქმედი ნებისმიერი ბანკის ანგარიში. ნომერი კლიენტებს არ უჩანთ.','Подойдёт счёт любого банка, действующего в Грузии. Клиенты не видят этот номер.','Use an account at any bank operating in Georgia. Customers cannot see this number.')}</p>
      <p className="text-sm font-bold text-slate-100">10 GEL / 180 {copy('დღე','дней','days')}</p>
      <p className="text-xs text-slate-300">{copy('დამატებითი პროფესია და მისი TOP 15 ყოველთვის ფასიანია. აქციები არ მოქმედებს. TOP 15 შეიძინება ცალკე, მოქმედი ფასითა და წესებით.','Дополнительная профессия и её TOP 15 всегда платные. Акции не действуют. TOP 15 приобретается отдельно по действующим тарифам и правилам.','The additional profession and its TOP 15 are always paid. Promotions do not apply. TOP 15 is purchased separately at the current price and rules.')}</p>
      <label className="flex items-start gap-2 text-xs text-slate-200"><input type="checkbox" checked={accepted} disabled={busy} onChange={event=>setAccepted(event.target.checked)}/>{copy('ვეთანხმები გადახდის, დაბრუნებისა და დავის წესებს','Принимаю правила оплаты, возврата и споров','I accept the payment, refund and dispute terms')}</label>
      <ServicePolicyLinks lang={lang} topics={['craftsmen']} />
      <button type="button" className="text-xs text-amber-300 underline" onClick={onTerms}>{copy('წესების ნახვა','Посмотреть правила','View terms')}</button>
      {error&&<p role="alert" className="text-sm text-rose-300">{error}</p>}
      {order&&<a className="block text-sm text-amber-300 underline" href={`/?bog_order=${encodeURIComponent(order)}`}>{copy('გადახდის შემოწმება','Проверить оплату','Check payment')}</a>}
      <div className="flex gap-2"><button type="submit" className={button+' flex-1'} disabled={busy||!accepted||!professionId}>{busy?'…':copy('გადახდა — 10 ლარი','Оплатить — 10 GEL','Pay — 10 GEL')}</button>
        <button type="button" className={button} disabled={busy} onClick={()=>setOpen(false)}>{copy('დახურვა','Закрыть','Close')}</button></div>
    </form>}
  </section>;
}
