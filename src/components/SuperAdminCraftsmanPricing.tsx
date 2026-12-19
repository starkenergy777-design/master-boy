import React, { useEffect, useState } from 'react';
import { CreditCard } from 'lucide-react';
import { api } from '../api.js';
import { localizeTree } from '../i18n.js';
import type { Language } from '../types.js';
import { useOnPageRefresh } from '../pageRefresh.js';
import { CardColorPrice } from './CardColor.js';
import { Top15OfferPanel } from './Top15OfferPanel.js';
import { ReferralAdminPanel } from './ReferralAdminPanel.js';

export const craftsmanPricingTitles={
  listing:{ka:'ხელოსნის განცხადების ფასი',ru:'Цена размещения мастера',en:'Craftsman listing price'},
  'top15-settings':{ka:'TOP 15 — ფასები და შეთავაზებები',ru:'TOP 15 — цены и предложения',en:'TOP 15 — prices and offers'},
} as const;

type Props={lang:Language;section:keyof typeof craftsmanPricingTitles;onTop15Saved:(price:{cityId:string;professionId:string;amountMinor:number})=>void};
export function SuperAdminCraftsmanPricing({lang,section,onTop15Saved}:Props){
  // Craftsman Listing Price (§6.6, R-25)
  const [listingPrice, setListingPrice] = useState<{ amountMinor: number; currency: string } | null>(null);
  const [newListingPriceGEL, setNewListingPriceGEL] = useState('');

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
  const [loading, setLoading] = useState(section==='listing');
  const [errorMsg, setErrorMsg] = useState('');
  const [successMsg, setSuccessMsg] = useState('');
  const [configError,setConfigError]=useState(false);
  const [reload,setReload]=useState(0);
  useOnPageRefresh(()=>{if(!loading&&!top15Busy)setReload(current=>current+1);});
  useEffect(()=>{
    let live=true;
    setConfigError(false);
    void api.getConfigLock().then(value=>{if(live)setConfigLock(value);})
      .catch(()=>{if(live){setConfigLock(null);setConfigError(true);}});
    if(section==='listing'){
      void api.getListingPrice().then(value=>{
        if(!live)return;
        setListingPrice(value);
        if(reload===0)setNewListingPriceGEL((value.amountMinor/100).toFixed(2));
      }).catch(()=>{if(live)setErrorMsg('Could not load the listing price.');})
        .finally(()=>{if(live)setLoading(false);});
    }else{
      void Promise.all([api.getCities(),api.getProfessions(),api.getAdminTop15Prices()]).then(([cities,professions,prices])=>{
        if(!live)return;
        setTop15Cities(cities);setTop15Professions(professions);setTop15Prices(prices);setTop15Error('');
      }).catch(()=>{if(live)setTop15Error('Top 15-ის ფასები ვერ ჩაიტვირთა.');});
    }
    return ()=>{live=false;};
  },[section,reload]);

  // Update Listing Subscription Price (§6.6, R-25)
  const handleUpdateListingPrice = async (e: React.FormEvent) => {
    e.preventDefault();
    if(configLock?.locked!==false||!listingPrice||loading)return;
    setErrorMsg('');
    setSuccessMsg('');
    try {
      setLoading(true);
      const val = parseFloat(newListingPriceGEL);
      if (!Number.isFinite(val) || val < 0) {
        setErrorMsg('Enter a valid price of 0 GEL or more');
        return;
      }
      const res = await api.updateListingPrice(Math.round(val * 100));
      setListingPrice(res);
      setSuccessMsg(`Listing subscription price updated to ${val} GEL.`);
    } catch (err: any) {
      if (err.status === 423) {
        setErrorMsg('423 CONFIG_LOCKED: Cannot modify listing price during 6-month lock.');
      } else {
        setErrorMsg(err.message || 'Failed to update listing price');
      }
    } finally {
      setLoading(false);
    }
  };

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
      {section==='listing' ? <>
      <div className="superadmin-panel rounded-3xl p-5 @min-[640px]/superadmin:p-6 space-y-4">
        <div className="superadmin-action-row flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className="p-2 rounded-xl bg-amber-500/10 text-amber-400 border border-amber-500/30">
              <CreditCard className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-xs font-bold text-white">Craftsman Listing Price (R-25)</h3>
              <p className="text-[10px] text-slate-400">180-day subscription for "Other craftsmen" visibility</p>
            </div>
          </div>
          <span className="text-xs font-mono font-bold text-amber-400 bg-amber-500/10 px-2 py-0.5 rounded-lg border border-amber-500/30">
            {listingPrice ? (listingPrice.amountMinor / 100).toFixed(2) + ' ' + listingPrice.currency : '—'}
          </span>
        </div>

        <form onSubmit={handleUpdateListingPrice} className="space-y-2 text-xs">
          <div className="space-y-1">
            <label className="text-[10px] text-slate-400">Price in GEL (0 GEL enables free registration)</label>
            <input
              type="number"
              step="0.01"
              min="0"
              value={newListingPriceGEL}
              onChange={(e) => setNewListingPriceGEL(e.target.value)}
              className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white font-mono text-xs focus:outline-none focus:border-amber-400"
            />
          </div>

          <button
            type="submit"
            disabled={loading || !listingPrice || configLock?.locked!==false}
            className="w-full bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold py-2 rounded-xl text-xs transition-colors disabled:opacity-50"
          >
            Update Listing Subscription Price
          </button>
        </form>
      </div>


        {errorMsg&&<p role="alert" className="text-red-400">{errorMsg}</p>}
        {successMsg&&<p role="status" className="text-emerald-400">{successMsg}</p>}
      </> : <>
      <div className="superadmin-panel rounded-3xl p-5 @min-[640px]/superadmin:p-6 space-y-4">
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
        <CardColorPrice lang={lang} kind="craftsman" locked={configLock?.locked!==false}/>
        <Top15OfferPanel lang={lang} cities={top15Cities} professions={top15Professions} locked={configLock?.locked!==false} />
        <ReferralAdminPanel lang={lang} cities={top15Cities} professions={top15Professions} locked={configLock?.locked!==false} />
      </div>


      </>}
    </div>
  ));
}
