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

type Props={lang:Language;section:'tariffs'|keyof typeof craftsmanPricingTitles;onTop15Saved:(price:{cityId:string;professionId:string;amountMinor:number})=>void};
export function SuperAdminCraftsmanPricing({lang,section,onTop15Saved}:Props){
  const [top15Cities, setTop15Cities] = useState<Array<{id:string;name:string}>>([]);
  const [top15Professions, setTop15Professions] = useState<Array<{id:string;name:string}>>([]);
  const [top15Prices, setTop15Prices] = useState<Array<{cityId:string;professionId:string;amountMinor:number}>>([]);
  const [top15CityId, setTop15CityId] = useState('');
  const [top15ProfessionId, setTop15ProfessionId] = useState('');
  const [top15PriceGEL, setTop15PriceGEL] = useState('');
  const [top15Busy, setTop15Busy] = useState(false);
  const [top15Error, setTop15Error] = useState('');
  const [top15Notice, setTop15Notice] = useState('');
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
      void Promise.all([api.getCities(),api.getProfessions(),section==='tariffs'?api.getAdminTop15Prices():[]]).then(([cities,professions,prices])=>{
        if(!live)return;
        setTop15Cities(cities);setTop15Professions(professions);setTop15Prices(prices);setTop15Error('');
      }).catch(()=>{if(live)setTop15Error('Top 15-ის ფასები ვერ ჩაიტვირთა.');});
    }
    return ()=>{live=false;};
  },[section,reload]);

  const selectedTop15Price = top15Prices.find(p => p.cityId === top15CityId && p.professionId === top15ProfessionId);
  useEffect(() => {
    setTop15PriceGEL(selectedTop15Price ? (selectedTop15Price.amountMinor / 100).toFixed(2) : '');
  }, [top15CityId, top15ProfessionId, selectedTop15Price?.amountMinor]);

  const handleUpdateTop15Price = async (e: React.FormEvent) => {
    e.preventDefault();
    if(configLock?.locked!==false||top15Busy)return;
    setTop15Error(''); setTop15Notice('');
    const amount = Number(top15PriceGEL);
    if (!top15CityId || !top15ProfessionId || !top15PriceGEL.trim() || !Number.isFinite(amount) || amount <= 0 || !/^\d+(?:\.\d{1,2})?$/.test(top15PriceGEL.trim())) {
      setTop15Error('აირჩიე ქალაქი, პროფესია და დადებითი ფასი, მაქსიმუმ ორი ათწილადით.'); return;
    }
    try {
      setTop15Busy(true);
      const result = await api.updateTop15Price(top15CityId, top15ProfessionId, Math.round(amount * 100));
      setTop15Prices(current => [...current.filter(p => !(p.cityId === top15CityId && p.professionId === top15ProfessionId)), result]);
      onTop15Saved(result);
      setTop15Notice('Top 15-ის ფასი შენახულია.');
    } catch (err: any) {
      setTop15Error(err.status === 423 ? 'ფასის შეცვლა დაბლოკილია კონფიგურაციის საკეტით.' : (err.message || 'Top 15-ის ფასი ვერ შეიცვალა.'));
    } finally { setTop15Busy(false); }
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
            <h3 className="text-xs font-bold text-white">Top 15-ის ფასის რეგულირება</h3>
            <p className="text-[10px] text-slate-400">ცალკე ფასი თითოეული ქალაქისა და პროფესიისთვის</p>
          </div>
        </div>
        <form onSubmit={handleUpdateTop15Price} className="space-y-3 text-xs">
          <label className="block space-y-1">
            <span className="text-slate-400">ქალაქი / City</span>
            <select required value={top15CityId} onChange={e => setTop15CityId(e.target.value)} className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white">
              <option value="">აირჩიე ქალაქი</option>
              {top15Cities.map(city => <option key={city.id} value={city.id}>{city.name}</option>)}
            </select>
          </label>
          <label className="block space-y-1">
            <span className="text-slate-400">პროფესია / Profession</span>
            <select required value={top15ProfessionId} onChange={e => setTop15ProfessionId(e.target.value)} className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white">
              <option value="">აირჩიე პროფესია</option>
              {top15Professions.map(prof => <option key={prof.id} value={prof.id}>{prof.name}</option>)}
            </select>
          </label>
          {top15CityId && top15ProfessionId && <p className="text-amber-400">მიმდინარე ფასი: {selectedTop15Price ? (selectedTop15Price.amountMinor / 100).toFixed(2) + ' GEL' : '—'}</p>}
          <label className="block space-y-1">
            <span className="text-slate-400">Top 15-ის ფასი (GEL)</span>
            <input type="number" required min="0.01" step="0.01" value={top15PriceGEL} onChange={e => setTop15PriceGEL(e.target.value)} className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white font-mono" />
          </label>
          {top15Error && <p role="alert" className="text-red-400">{top15Error}</p>}
          {top15Notice && <p role="status" className="text-emerald-400">{top15Notice}</p>}
          <button type="submit" disabled={top15Busy || configLock?.locked!==false || !top15CityId || !top15ProfessionId} className="w-full bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold py-2 rounded-xl text-xs disabled:opacity-50">
            {top15Busy ? '...' : 'Top 15-ის ფასის შენახვა'}
          </button>
        </form>
        </div>
      </section>}
    </div>
  ));
}
