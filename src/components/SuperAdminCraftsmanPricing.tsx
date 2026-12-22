import React, { useEffect, useState } from 'react';
import { CraftsmanRegistrationTariffs } from './CraftsmanRegistrationTariffs.js';
import { CreditCard } from 'lucide-react';
import { api } from '../api.js';
import { localizeTree } from '../i18n.js';
import type { Language } from '../types.js';
import { useOnPageRefresh } from '../pageRefresh.js';
import { CardColorPrice } from './CardColor.js';
import { Top15OfferPanel } from './Top15OfferPanel.js';
import { ReferralAdminPanel } from './ReferralAdminPanel.js';

export const craftsmanPricingTitles={
  'craft-color-price':{ka:'ხელოსნის ბარათის ფერი',ru:'Цвет карточки мастера',en:'Craftsman card color'},
  'craft-top15-offers':{ka:'TOP 15-ის აქციები',ru:'Акции TOP 15',en:'TOP 15 offers'},
  'craft-referral':{ka:'მოწვევის აქცია',ru:'Реферальная акция',en:'Referral campaign'},
} as const;

export const craftsmanPricingSections = Object.keys(craftsmanPricingTitles) as Array<keyof typeof craftsmanPricingTitles>;

type Price={cityId:string;professionId:string;amountMinor:number};
type Props={lang:Language;section:'tariffs'|keyof typeof craftsmanPricingTitles;onTop15Saved:(prices:Price[])=>void};

const top15Copy={
  ka:{title:'TOP 15-ის ფასის რეგულირება',subtitle:'საბაზო ფასი ქალაქისა და პროფესიის მიხედვით. აქციები ცალკე მოქმედებს.',city:'ქალაქი',profession:'პროფესია',allCities:'ყველა ქალაქი',allProfessions:'ყველა პროფესია',current:'მოქმედი ფასი',details:'მოქმედი ფასები პროფესიების მიხედვით',missing:'ფასი არ არის მითითებული',partlyMissing:'ზოგ კატეგორიაში ფასი არ არის მითითებული',amount:'TOP 15-ის ფასი (GEL)',save:'TOP 15-ის ფასის შენახვა',saved:'ფასი შენახულია',saving:'ინახება…',loadError:'TOP 15-ის ფასები ვერ ჩაიტვირთა.',invalid:'შეიყვანეთ დადებითი ფასი, მაქსიმუმ ორი ათწილადით. უფასო ტარიფი აქციებიდან იმართება.',confirm:(n:number)=>`ვამტკიცებ: ახალი ფასი ჩაანაცვლებს შერჩეული ${n} კატეგორიის საბაზო ფასს.`,locked:'ფასის შეცვლა დაბლოკილია კონფიგურაციის საკეტით.',changed:'ქალაქების ან პროფესიების სია შეიცვალა. გადაამოწმეთ და ხელახლა შეინახეთ.',failed:'TOP 15-ის ფასი ვერ შეინახა.'},
  ru:{title:'Настройка цены TOP 15',subtitle:'Базовая цена по городу и профессии. Акции действуют отдельно.',city:'Город',profession:'Профессия',allCities:'Все города',allProfessions:'Все профессии',current:'Действующая цена',details:'Действующие цены по профессиям',missing:'Цена не задана',partlyMissing:'В некоторых категориях цена не задана',amount:'Цена TOP 15 (GEL)',save:'Сохранить цену TOP 15',saved:'Цена сохранена',saving:'Сохранение…',loadError:'Не удалось загрузить цены TOP 15.',invalid:'Введите положительную цену с точностью до двух знаков. Бесплатные тарифы задаются в акциях.',confirm:(n:number)=>`Подтверждаю: новая цена заменит базовую цену в выбранных категориях (${n}).`,locked:'Изменения заблокированы настройками.',changed:'Список городов или профессий изменился. Проверьте его и повторите сохранение.',failed:'Не удалось сохранить цену TOP 15.'},
  en:{title:'TOP 15 price settings',subtitle:'Base price by city and profession. Promotions apply separately.',city:'City',profession:'Profession',allCities:'All cities',allProfessions:'All professions',current:'Current price',details:'Current prices by profession',missing:'Price not set',partlyMissing:'Some categories have no price',amount:'TOP 15 price (GEL)',save:'Save TOP 15 price',saved:'Price saved',saving:'Saving…',loadError:'Could not load TOP 15 prices.',invalid:'Enter a positive price with up to two decimals. Free rates are managed under offers.',confirm:(n:number)=>`Confirm: the new price replaces the base price in the selected categories (${n}).`,locked:'Price changes are blocked by the configuration lock.',changed:'The city or profession list changed. Review the selection and save again.',failed:'Could not save the TOP 15 price.'},
};
const gel=(value:number)=>(value/100).toFixed(2);
function shownPrice(values:number[],count:number,copy:typeof top15Copy[Language]){
  if(!values.length)return copy.missing;
  const min=Math.min(...values),max=Math.max(...values);
  return (min===max?gel(min):`${gel(min)}–${gel(max)}`)+` GEL${values.length<count?' · '+copy.partlyMissing:''}`;
}

export function SuperAdminCraftsmanPricing({lang,section,onTop15Saved}:Props){
  const [top15Cities, setTop15Cities] = useState<Array<{id:string;name:string}>>([]);
  const [top15Professions, setTop15Professions] = useState<Array<{id:string;name:string}>>([]);
  const [top15Prices, setTop15Prices] = useState<Array<{cityId:string;professionId:string;amountMinor:number}>>([]);
  const [top15CityId, setTop15CityId] = useState('');
  const [top15ProfessionId, setTop15ProfessionId] = useState('');
  const [top15PriceGEL, setTop15PriceGEL] = useState('');
  const [top15Busy, setTop15Busy] = useState(false);
  const [top15Error, setTop15Error] = useState('');
  const [saved, setSaved] = useState(false),[editing,setEditing]=useState(true);
  const [bulkConfirmed, setBulkConfirmed] = useState(false);
  const [top15Ready, setTop15Ready] = useState(false);
  const copy=top15Copy[lang];
  const [configLock, setConfigLock] = useState<{locked:boolean} | null>(null);
  const [configError,setConfigError]=useState(false);
  const [reload,setReload]=useState(0);
  useOnPageRefresh(()=>{if(!top15Busy)setReload(current=>current+1);});
  useEffect(()=>{
    let live=true;
    setConfigError(false);
    void api.getConfigLock().then(value=>{if(live)setConfigLock(value);})
      .catch(()=>{if(live){setConfigLock(null);setConfigError(true);}});
    if(section==='tariffs'||section==='craft-top15-offers'||section==='craft-referral'){
      setTop15Ready(false);
      void Promise.all([api.getCities(),api.getProfessions(),section==='tariffs'?api.getAdminTop15Prices():[]]).then(([cities,professions,prices])=>{
        if(!live)return;
        setTop15Cities(section==='tariffs'?cities.filter((city:{isActive?:boolean})=>city.isActive!==false):cities);setTop15Professions(professions);setTop15Prices(prices);setTop15Ready(true);setTop15Error(err=>err==='loadError'?'':err);
      }).catch(()=>{if(live)setTop15Error('loadError');});
    }
    return ()=>{live=false;};
  },[section,reload]);

  const scopedCities=top15Cities.filter(c=>!top15CityId||c.id===top15CityId);
  const scopedProfessions=top15Professions.filter(p=>!top15ProfessionId||p.id===top15ProfessionId);
  const categoryCount=scopedCities.length*scopedProfessions.length;
  const bulk=!top15CityId||!top15ProfessionId;
  const cityIds=new Set(scopedCities.map(c=>c.id));
  const professionIds=new Set(scopedProfessions.map(p=>p.id));
  const priceScope=top15Prices.filter(p=>cityIds.has(p.cityId)&&professionIds.has(p.professionId));
  const amounts=priceScope.map(p=>p.amountMinor);
  const uniform=amounts.length>0&&amounts.length===categoryCount&&amounts.every(a=>a===amounts[0])?amounts[0]:null;
  useEffect(() => {
    setTop15PriceGEL(uniform===null?'':gel(uniform));
    setBulkConfirmed(false);
  }, [top15CityId,top15ProfessionId,uniform]);
  useEffect(()=>{
    if(!saved)return;
    const hide=window.setTimeout(()=>{setSaved(false);setEditing(false);},1800);
    return ()=>window.clearTimeout(hide);
  },[saved]);

  const handleUpdateTop15Price = async (e: React.FormEvent) => {
    e.preventDefault();
    if(configLock?.locked!==false||top15Busy||!top15Ready||!categoryCount||(bulk&&!bulkConfirmed))return;
    setTop15Error('');setSaved(false);
    const input=top15PriceGEL.trim().replace(',','.');
    const amountMinor=Math.round(Number(input)*100);
    if (!/^\d+(?:\.\d{1,2})?$/.test(input)||!Number.isSafeInteger(amountMinor)||amountMinor<=0||amountMinor>2147483647) {
      setTop15Error('invalid');return;
    }
    try {
      setTop15Busy(true);
      const rows=bulk
        ? (await api.updateBulkTop15Prices(top15CityId||null,top15ProfessionId||null,amountMinor,categoryCount)).prices
        : [await api.updateTop15Price(top15CityId,top15ProfessionId,amountMinor)];
      const keys=new Set(rows.map(row=>`${row.cityId}:${row.professionId}`));
      setTop15Prices(current=>[...current.filter(p=>!keys.has(`${p.cityId}:${p.professionId}`)),...rows]);
      onTop15Saved(rows);setBulkConfirmed(false);setSaved(true);
    } catch (err:any) {
      setTop15Error(err.status===423?'locked':err.code==='PRICE_SCOPE_CHANGED'?'changed':'failed');
      if(err.code==='PRICE_SCOPE_CHANGED'){setBulkConfirmed(false);setReload(v=>v+1);}
    } finally {setTop15Busy(false);}
  };

  return localizeTree(lang,(
    <div className="min-w-0 space-y-3">
      {configError&&<p role="alert">{lang==='ka'?'კონფიგურაციის სტატუსი ვერ ჩაიტვირთა. განაახლეთ გვერდი.':lang==='ru'?'Не удалось загрузить состояние настроек. Обновите страницу.':'Could not load the configuration status. Refresh the page.'}</p>}
      {section==='craft-color-price' && <div className="superadmin-panel rounded-3xl p-5">
        <CardColorPrice lang={lang} kind="craftsman" locked={configLock?.locked!==false}/>
      </div>}
      {section==='craft-top15-offers' && <div className="superadmin-panel rounded-3xl p-5">
        <Top15OfferPanel lang={lang} cities={top15Cities} professions={top15Professions} locked={configLock?.locked!==false}/>
      </div>}
      {section==='craft-referral' && <div className="superadmin-panel rounded-3xl p-5">
        <ReferralAdminPanel lang={lang} cities={top15Cities} professions={top15Professions} locked={configLock?.locked!==false}/>
      </div>}
      {section==='tariffs' &&
      <section id="craftsmen-rate-card" className="superadmin-panel rounded-3xl p-5 @min-[640px]/superadmin:p-6 space-y-5" aria-labelledby="craftsmen-rate-card-title">
        <h2 id="craftsmen-rate-card-title" className="text-lg font-bold">{lang==='ka'?'ფასების რეგულირება':lang==='ru'?'Настройка цен':'Price settings'}</h2>
        <CraftsmanRegistrationTariffs lang={lang} locked={configLock?.locked!==false} reload={reload}/>
        <div className="min-w-0 border-t border-slate-600/35 pt-5 space-y-3">
        <div className="flex items-center gap-2">
          <CreditCard className="w-5 h-5 text-amber-400" />
          <div>
            <h3 className="text-xs font-bold text-white">{copy.title}</h3>
            <p className="text-[10px] text-slate-400">{copy.subtitle}</p>
          </div>
        </div>
        <form id="top15-standard-rate" onSubmit={handleUpdateTop15Price} className="space-y-3 text-xs">
          <label className="block space-y-1">
            <span className="text-slate-400">{copy.city}</span>
            <select value={top15CityId} disabled={top15Busy||!top15Ready} onChange={e=>{setSaved(false);setTop15Error('');setEditing(true);setTop15CityId(e.target.value);}} className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white">
              <option value="">{copy.allCities}</option>
              {top15Cities.map(city => <option key={city.id} value={city.id}>{city.name}</option>)}
            </select>
          </label>
          <label className="block space-y-1">
            <span className="text-slate-400">{copy.profession}</span>
            <select value={top15ProfessionId} disabled={top15Busy||!top15Ready} onChange={e=>{setSaved(false);setTop15Error('');setEditing(true);setTop15ProfessionId(e.target.value);}} className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white">
              <option value="">{copy.allProfessions}</option>
              {top15Professions.map(prof => <option key={prof.id} value={prof.id}>{prof.name}</option>)}
            </select>
          </label>
          <p id="top15-current-price" className="text-amber-400">{copy.current}: {top15Ready?shownPrice(amounts,categoryCount,copy):'—'}</p>
          {top15Ready&&!top15ProfessionId&&<details className="min-w-0 space-y-2">
            <summary className="cursor-pointer py-2 font-bold">{copy.details}</summary>
            <dl className="max-h-64 overflow-y-auto space-y-1">
              {scopedProfessions.map(p=><div key={p.id} className="flex flex-wrap justify-between gap-x-2 border-b border-slate-600/30 py-1">
                <dt>{p.name}</dt>
                <dd>{shownPrice(priceScope.filter(row=>row.professionId===p.id).map(row=>row.amountMinor),scopedCities.length,copy)}</dd>
              </div>)}
            </dl>
          </details>}
          {!editing&&<button type="button" disabled={top15Busy||configLock?.locked!==false} className="w-full min-h-11 rounded-xl bg-amber-500 text-slate-950 font-bold" onClick={()=>setEditing(true)}>{lang==="ka"?"ფასის შეცვლა":lang==="ru"?"Изменить цену":"Edit price"}</button>}
          {editing&&<><label className="block space-y-1">
            <span className="text-slate-400">{copy.amount}</span>
            <input type="number" required min="0.01" max="21474836.47" step="0.01" value={top15PriceGEL} disabled={top15Busy||!top15Ready} onChange={e=>{setSaved(false);setTop15PriceGEL(e.target.value);}} className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white font-mono" />
          </label>
          {bulk&&top15Ready&&categoryCount>0&&<label className="flex items-start gap-2">
            <input type="checkbox" checked={bulkConfirmed} disabled={top15Busy||configLock?.locked!==false} onChange={e=>setBulkConfirmed(e.target.checked)}/>
            {copy.confirm(categoryCount)}
          </label>}
          {top15Error&&<p role="alert" className="text-red-400">{copy[top15Error as 'loadError'|'invalid'|'locked'|'changed'|'failed']}</p>}
          <button id="top15-rate-save" type="submit" data-saved={saved?'true':undefined} aria-busy={top15Busy}
            disabled={top15Busy||configLock?.locked!==false||!top15Ready||!categoryCount||saved||(bulk&&!bulkConfirmed)}
            className="w-full min-h-11 bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold py-2 rounded-xl text-xs disabled:opacity-50">
            {top15Busy?copy.saving:copy.save}
          </button>
          {saved&&<p id="top15-rate-saved" role="status" className="text-emerald-700 dark:text-emerald-400">{copy.saved}</p>}</>}
        </form>
        </div>
      </section>}
    </div>
  ));
}
