import React, {useEffect, useState} from 'react';
import {CreditCard} from 'lucide-react';
import {api} from '../api.js';
import type {City, Language, Profession} from '../types.js';

type Tariffs = Awaited<ReturnType<typeof api.getRegistrationTariffs>>;
const copy = {
  ka: {title:'ხელოსნის გამოწერის ფასის რეგულირება', city:'ქალაქი', profession:'პროფესია', allCities:'ყველა ქალაქი', allProfessions:'ყველა პროფესია', universalNote:'ეს ფასი ყველა ქალაქსა და პროფესიაზე გავრცელდება.', order:'ფასის რიგი: ქალაქი და პროფესია → ქალაქი → პროფესია → საერთო ფასი. ვრცელდება მხოლოდ ახალ რეგისტრაციებზე.', effective:'მოქმედი ფასი', inherited:'მემკვიდრეობით მიღებული ფასი', amount:'ფასი (GEL, 0 = უფასო)', save:'ტარიფის შენახვა', remove:'სპეციალური ფასის მოხსნა', overwrite:'დადასტურება: საერთო ფასი ჩაანაცვლებს ყველა სპეციალურ ტარიფს.',saved:'ტარიფი შენახულია.', error:'ტარიფის შენახვა ვერ მოხერხდა.', loadError:'ტარიფების ჩატვირთვა ვერ მოხერხდა.', invalid:'შეიყვანეთ არაუარყოფითი ფასი, მაქსიმუმ ორი ათწილადით.'},
  ru: {title:'Настройка цены подписки мастера', city:'Город', profession:'Профессия', allCities:'Все города', allProfessions:'Все профессии', universalNote:'Эта цена будет действовать во всех городах и профессиях.', order:'Приоритет: город и профессия → город → профессия → общая цена. Только для новых регистраций.', effective:'Действующая цена', inherited:'Унаследованная цена', amount:'Цена (GEL, 0 = бесплатно)', save:'Сохранить тариф', remove:'Удалить специальную цену', overwrite:'Подтверждаю: общая цена заменит все специальные тарифы.',saved:'Тариф сохранён.', error:'Не удалось сохранить тариф.', loadError:'Не удалось загрузить тарифы.', invalid:'Введите неотрицательную цену с точностью до двух знаков.'},
  en: {title:'Craftsman subscription price settings', city:'City', profession:'Profession', allCities:'All cities', allProfessions:'All professions', universalNote:'This price will apply to every city and profession.', order:'Priority: city and profession → city → profession → default price. New registrations only.', effective:'Effective price', inherited:'Inherited price', amount:'Price (GEL, 0 = free)', save:'Save tariff', remove:'Remove special price', overwrite:'Confirm: the universal price will replace all special rates.',saved:'Tariff saved.', error:'Could not save the tariff.', loadError:'Could not load the tariffs.', invalid:'Enter a non-negative price with up to two decimal places.'},
};

export function CraftsmanRegistrationTariffs({lang,locked,reload}:{
  lang:Language; locked:boolean; reload:number;
}) {
  const c=copy[lang];
  const [data,setData]=useState<Tariffs|null>(null);
  const [catalog,setCatalog]=useState<{cities:City[];professions:Profession[]}|null>(null);
  const [city,setCity]=useState('');
  const [profession,setProfession]=useState('');
  const [amount,setAmount]=useState(''),[editing,setEditing]=useState(true);
  const [replaceAll,setReplaceAll]=useState(false);
  const [busy,setBusy]=useState(false);
  const [loading,setLoading]=useState(true);
  const [notice,setNotice]=useState('');
  const [error,setError]=useState('');
  useEffect(()=>{
    let live=true;
    setLoading(true);
    setError('');
    Promise.all([api.getRegistrationTariffs(),api.getCities(),api.getProfessions()]).then(([pricing,cities,professions])=>{
      if(live){setData(pricing);setCatalog({cities,professions});}
    }).catch(()=>{if(live){setData(null);setError('load');}}).finally(()=>{if(live)setLoading(false);});
    return ()=>{live=false;};
  },[reload,lang]);

  const scoped=!!(city||profession);
  const find=(cityId:string|null,professionId:string|null)=>data?.overrides.find(row=>row.cityId===cityId&&row.professionId===professionId)?.amountMinor;
  const exact=scoped?find(city||null,profession||null):data?.amountMinor;
  const effective=exact ?? (city ? find(city,null) : undefined) ?? (profession ? find(null,profession) : undefined) ?? data?.amountMinor;
  useEffect(()=>{
    setAmount(exact===undefined?'':(exact/100).toFixed(2));
    setReplaceAll(false);
  },[city,profession,exact]);
  const disabled=locked||busy||loading||!data;
  async function save(remove:boolean) {
    if(disabled)return;
    setError('');setNotice('');
    const value=amount.trim();
    const minor=Math.round(Number(value)*100);
    if(!remove&&(!/^\d+(?:\.\d{1,2})?$/.test(value)||!Number.isSafeInteger(minor)||minor>2147483647)){setError('invalid');return;}
    if(remove&&(!scoped||exact===undefined))return;
    if(!scoped&&data?.overrides.length&&!replaceAll)return;
    setBusy(true);
    try{
      const saved=await api.updateRegistrationTariff(city||null,profession||null,remove?null:minor,replaceAll);
      setData(current=>current&&(!scoped&&saved.amountMinor!==null?{...current,amountMinor:saved.amountMinor,overrides:[]}:{...current,overrides:[
        ...current.overrides.filter(row=>row.cityId!==saved.cityId||row.professionId!==saved.professionId),
        ...(saved.amountMinor===null?[]:[{...saved,amountMinor:saved.amountMinor}]),
      ]}));
      setReplaceAll(false);
      setNotice(c.saved);setEditing(false);
    }catch(err:any){
      if(err.code==='REGISTRATION_TARIFF_REPLACEMENT_CONFIRMATION'){
        await api.getRegistrationTariffs().then(setData).catch(()=>{});
      }
      setError('save');
    }
    finally{setBusy(false);}
  }
  const field='w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white';
  return <div className="min-w-0 space-y-3">
    <div className="flex items-center gap-2">
      <CreditCard className="w-5 h-5 shrink-0 text-amber-400" />
      <div>
        <h3 className="text-xs font-bold text-white">{c.title}</h3>
        <p className="text-[10px] text-slate-400">{c.order}</p>
      </div>
    </div>
    <form id="craftsman-subscription-rate" className="space-y-3 text-xs" onSubmit={e=>{e.preventDefault();void save(false);}}>
        <label className="block space-y-1"><span className="text-slate-400">{c.city}</span><select className={field} value={city} disabled={loading||busy||!catalog}
          onChange={e=>{setCity(e.target.value);setEditing(true);setNotice('');setError('');}}>
          <option value="">{c.allCities}</option>
          {catalog?.cities.map(row=><option key={row.id} value={row.id}>{row.name}</option>)}
        </select></label>
        <label className="block space-y-1"><span className="text-slate-400">{c.profession}</span><select className={field} value={profession} disabled={loading||busy||!catalog}
          onChange={e=>{setProfession(e.target.value);setEditing(true);setNotice('');setError('');}}>
          <option value="">{c.allProfessions}</option>
          {catalog?.professions.map(row=><option key={row.id} value={row.id}>{row.name}</option>)}
        </select></label>
      {!scoped&&<p>{c.universalNote}</p>}
        {data&&effective!==undefined&&<p className="text-amber-300">{exact===undefined?c.inherited:c.effective}: {(effective/100).toFixed(2)} GEL</p>}
        {!editing&&<button type="button" disabled={disabled} className="min-h-11 rounded-xl bg-amber-400 p-2 font-bold text-slate-950" onClick={()=>setEditing(true)}>{lang==='ka'?'ფასის შეცვლა':lang==='ru'?'Изменить цену':'Edit price'}</button>}
        {editing&&<><label className="block space-y-1"><span className="text-slate-400">{c.amount}</span><input className={field} type="number" min="0" max="21474836.47" step="0.01"
          required value={amount} onChange={e=>setAmount(e.target.value)} disabled={disabled}/></label>
        {!scoped&&!!data?.overrides.length&&<label className="flex items-start gap-2">
          <input type="checkbox" checked={replaceAll} onChange={e=>setReplaceAll(e.target.checked)} disabled={disabled}/>
          {c.overwrite}
        </label>}
        <div className="grid gap-2 sm:grid-cols-2">
          <button type="submit" disabled={disabled||(!scoped&&!!data?.overrides.length&&!replaceAll)} className="min-h-11 rounded-xl bg-amber-400 p-2 font-bold text-slate-950 disabled:opacity-50">{c.save}</button>
          {scoped&&exact!==undefined&&<button type="button" disabled={disabled} onClick={()=>void save(true)}
            className="min-h-11 rounded-xl border border-slate-600 p-2 disabled:opacity-50">{c.remove}</button>}
        </div></>}
      {notice&&<p role="status" className="text-emerald-300">{notice}</p>}
      {error&&<p role="alert" className="text-rose-300">{error==='load'?c.loadError:error==='invalid'?c.invalid:c.error}</p>}
    </form>
  </div>;
}
