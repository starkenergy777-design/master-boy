import React, { useEffect, useState } from 'react';
import type { City, Language } from '../types.js';
import { getRestaurants, getRestaurantDishes, restaurantDirections } from './catalog.js';
import type { Restaurant, RestaurantDish } from './catalog.js';

const labels = {
  ka: { city: 'აირჩიეთ ქალაქი', menu: 'ჩვენი კერძები', back: 'უკან', directions: 'მისასვლელი მარშრუტი', more: 'მეტის ნახვა', empty: 'ჩანაწერები არ მოიძებნა', error: 'მონაცემების ჩატვირთვა ვერ მოხერხდა', loading: 'იტვირთება…' },
  ru: { city: 'Выберите город', menu: 'Наши блюда', back: 'Назад', directions: 'Маршрут', more: 'Показать ещё', empty: 'Нет результатов', error: 'Не удалось загрузить данные', loading: 'Загрузка…' },
  en: { city: 'Select city', menu: 'Our dishes', back: 'Back', directions: 'Directions', more: 'Show more', empty: 'No results', error: 'Could not load data', loading: 'Loading…' },
};

export function RestaurantSearch({ cities, lang, onBack }: { cities: City[]; lang: Language; onBack: () => void }) {
  const t = labels[lang] || labels.ka;
  const [city, setCity] = useState('');
  const [offset, setOffset] = useState(0);
  const [rows, setRows] = useState<Restaurant[]>([]);
  const [more, setMore] = useState(false);
  const [selected, setSelected] = useState<Restaurant | null>(null);
  const [dishes, setDishes] = useState<RestaurantDish[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(false);
  useEffect(() => {
    if (!city || selected) return;
    let active = true;
    setLoading(true); setError(false);
    getRestaurants(city, offset).then(page => {
      if (!active) return;
      setRows(previous => offset === 0 ? page.restaurants : [...previous, ...page.restaurants.filter(r => !previous.some(p => p.id === r.id))]);
      setMore(page.hasMore);
    }).catch(() => { if (active) setError(true); }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [city, offset, selected]);
  useEffect(() => {
    if (!selected) return;
    let active = true;
    setDishes([]); setLoading(true); setError(false);
    getRestaurantDishes(selected.id).then(data => { if (active) setDishes(data); })
      .catch(() => { if (active) setError(true); }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [selected]);
  return <section className="w-full min-w-0 space-y-4 p-3 text-slate-100">
    <button type="button" className="rounded-lg border border-slate-500 px-4 py-3 text-base" onClick={() => selected ? setSelected(null) : onBack()}>{t.back}</button>
    {!selected && <label className="block text-base">{t.city}
      <select className="mt-2 block w-full rounded-lg bg-slate-900 border border-slate-500 p-3 text-base" value={city} onChange={e => { setRows([]); setMore(false); setOffset(0); setCity(e.target.value); setError(false); }}>
        <option value="">{t.city}</option>
        {cities.filter(c => c.isActive).map(c => <option key={c.id} value={c.id}>{c.name[lang]}</option>)}
      </select>
    </label>}
    {selected ? <><h2 className="text-xl font-bold break-words">{selected.name} — {t.menu}</h2>
      {dishes.map(d => <article key={d.id} className="rounded-xl border border-slate-700 p-4 break-words">
        <h3 className="text-lg font-semibold">{d.name}</h3><p>{d.description}</p><p className="font-bold">{(d.priceTetri / 100).toFixed(2)} GEL</p>
      </article>)}</> : rows.map(r => {
        const directions = restaurantDirections(r);
        return <article key={r.id} className="rounded-xl border border-slate-700 bg-slate-900 p-4 space-y-2 break-words">
          <h2 className="text-xl font-bold">{r.name}</h2><p>{r.address}</p><p>{r.description}</p>
          <a className="block underline" href={'tel:' + r.phone.replace(/[^+0-9]/g, '')}>{r.phone}</a>
          {directions && <a className="block rounded-lg border border-slate-500 p-3 text-center" href={directions} target="_blank" rel="noopener noreferrer">{t.directions}</a>}
          <button type="button" className="w-full rounded-lg bg-emerald-700 p-3 text-white font-semibold" onClick={() => setSelected(r)}>{t.menu}</button>
        </article>;
      })}
    {loading && <p role="status">{t.loading}</p>}
    {error && <p role="alert">{t.error}</p>}
    {!loading && !error && city && (selected ? dishes.length === 0 : rows.length === 0) && <p>{t.empty}</p>}
    {!selected && more && !loading && !error && <button type="button" className="w-full rounded-lg border p-3" onClick={() => setOffset(n => n + 50)}>{t.more}</button>}
  </section>;
}
