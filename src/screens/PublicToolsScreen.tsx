import { usePageRefresh } from '../pageRefresh.js';
import { usePhoneView } from '../mobileBack.js';
import React, {useEffect, useState} from 'react';
import {Cloud, CloudFog, CloudLightning, CloudRain, CloudSnow, CloudSun, Sun, Wind, Droplets, RefreshCw} from 'lucide-react';
import type {Language} from '../types.js';
import {calculateExpression, convertDollars, toolDate} from '../publicTools.js';
import type {ToolCity, WeatherForecast, DollarRate} from '../publicTools.js';
import {publicToolsCopy} from '../publicToolsCopy.js';
import './public-tools.css';

// Independent public, read-only requests: no account token and no automatic retries.
async function getTool<T>(path: string, signal: AbortSignal): Promise<T> {
  const response = await fetch(`/api/v1/public/tools/${path}`, {signal, cache: 'no-store', credentials: 'omit'});
  if (!response.ok) throw new Error('UNAVAILABLE');
  return response.json();
}
function condition(symbol: string): keyof typeof publicToolsCopy.en.conditions {
  if (symbol.includes('thunder')) return 'thunder';
  if (symbol.includes('sleet')) return 'sleet';
  if (symbol.includes('snow')) return 'snow';
  if (symbol.includes('rain')) return 'rain';
  if (symbol.includes('fog')) return 'fog';
  if (symbol.includes('partlycloudy')) return 'partlycloudy';
  if (symbol.includes('cloudy')) return 'cloudy';
  if (symbol.includes('clearsky')) return 'sun';
  if (symbol.includes('fair')) return 'fair';
  return 'unknown';
}
const icons = {sun: Sun, fair: CloudSun, partlycloudy: CloudSun, cloudy: Cloud, fog: CloudFog, rain: CloudRain, snow: CloudSnow, sleet: CloudSnow, thunder: CloudLightning, unknown: Cloud};
const localeFor = (lang: Language) => lang === 'ka' ? 'ka-GE' : lang === 'ru' ? 'ru-RU' : 'en-GB';

export default function PublicToolsScreen({lang}: {lang: Language}) {
  const t = publicToolsCopy[lang];
  const refreshVersion = usePageRefresh();
  const [tab, setTab] = usePhoneView<'weather' | 'currency' | 'calculator'>('public-tools-tab', 'weather');
  const [cities, setCities] = useState<Pick<ToolCity, 'id' | 'name'>[]>([]);
  const [cityId, setCityId] = useState('city-tbilisi');
  const [forecast, setForecast] = useState<WeatherForecast | null>(null);
  const [rate, setRate] = useState<DollarRate | null>(null);
  const [cityError, setCityError] = useState(false);
  const [weatherError, setWeatherError] = useState(false);
  const [rateError, setRateError] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [amount, setAmount] = useState('100');
  const [direction, setDirection] = useState<'USD' | 'GEL'>('USD');
  const [expression, setExpression] = useState('');
  const [answer, setAnswer] = useState<number | null>(null);
  const [calcError, setCalcError] = useState(false);
  const locale = localeFor(lang);
  const time = (value: string) => toolDate(value, lang, true);

  useEffect(() => {
    if (tab === 'calculator') return;
    let last = Date.now();
    const update = () => {
      if (document.visibilityState !== 'visible' || Date.now() - last < 60_000) return;
      last = Date.now(); setAttempt(value => value + 1);
    };
    const interval = setInterval(update, 10 * 60_000);
    window.addEventListener('focus', update);
    document.addEventListener('visibilitychange', update);
    return () => { clearInterval(interval); window.removeEventListener('focus', update); document.removeEventListener('visibilitychange', update); };
  }, [tab]);

  useEffect(() => {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 12_000);
    let current = true;
    setCityError(false);
    getTool<Pick<ToolCity, 'id' | 'name'>[]>('cities', controller.signal)
      .then(data => { if (current) { setCities(data); if (!data.some(c => c.id === cityId) && data[0]) setCityId(data[0].id); } })
      .catch(() => { if (current) setCityError(true); });
    return () => { current = false; clearTimeout(timeout); controller.abort(); };
  }, [attempt, refreshVersion]);

  useEffect(() => {
    if (tab !== 'weather') return;
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 12_000);
    let current = true;
    setForecast(null); setWeatherError(false);
    getTool<WeatherForecast>(`weather?cityId=${encodeURIComponent(cityId)}`, controller.signal)
      .then(data => { if (current) setForecast(data); }).catch(() => { if (current) setWeatherError(true); });
    return () => { current = false; clearTimeout(timeout); controller.abort(); };
  }, [cityId, tab, attempt, refreshVersion]);

  useEffect(() => {
    if (tab !== 'currency') return;
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 12_000);
    let current = true;
    setRate(null); setRateError(false);
    getTool<DollarRate>('exchange-rate', controller.signal).then(data => { if (current) setRate(data); })
      .catch(() => { if (current) setRateError(true); });
    return () => { current = false; clearTimeout(timeout); controller.abort(); };
  }, [tab, attempt, refreshVersion]);

  const retry = () => setAttempt(a => a + 1);
  const unavailable = (error: boolean) => <div className="mb-tools-state" role={error ? 'alert' : 'status'}>{error ? <><p>{t.error}</p><button type="button" onClick={retry}><RefreshCw aria-hidden="true" size={16} />{t.retry}</button></> : t.loading}</div>;
  const calculate = () => { try { setAnswer(calculateExpression(expression)); setCalcError(false); } catch { setAnswer(null); setCalcError(true); } };
  const converted = rate ? convertDollars(amount, direction, rate) : null;
  return <main className="mb-tools">
    <header><h1>{t.title}</h1><p>{t.subtitle}</p></header>
    <div className="mb-tools-tabs" role="tablist" aria-label={t.title}>
      {(['weather', 'currency', 'calculator'] as const).map((name, index, tabs) => <button key={name} type="button" role="tab" id={`tool-tab-${name}`} aria-selected={tab === name} aria-controls={`tool-panel-${name}`} tabIndex={tab === name ? 0 : -1} onClick={() => setTab(name)} onKeyDown={event => {
        let next: typeof tab | undefined;
        if (event.key === 'ArrowRight') next = tabs[(index + 1) % tabs.length];
        if (event.key === 'ArrowLeft') next = tabs[(index + tabs.length - 1) % tabs.length];
        if (event.key === 'Home') next = tabs[0]; if (event.key === 'End') next = tabs[2];
        if (next) { event.preventDefault(); setTab(next); document.getElementById(`tool-tab-${next}`)?.focus(); }
      }}>{t[name]}</button>)}
    </div>

    {tab === 'weather' && <section className="mb-tools-panel" role="tabpanel" id="tool-panel-weather" aria-labelledby="tool-tab-weather" tabIndex={0}>
      <div className="mb-tools-weather-heading"><h2>{t.week}</h2><label>{t.city}<select value={cityId} onChange={e => setCityId(e.target.value)} disabled={!cities.length}>{cities.map(c => <option key={c.id} value={c.id}>{c.name[lang]}</option>)}</select></label></div>
      {cityError && unavailable(true)}
      {forecast ? <><p className="mb-tools-timestamp">{t.updated}: {time(forecast.updatedAt)}</p>{forecast.stale && <p role="status" className="mb-tools-warning">{t.stale}</p>}
        <div className="mb-tools-days">{forecast.days.map(day => {
          const kind = condition(day.symbol), Icon = icons[kind];
          return <article className="mb-tools-day" key={day.date}>
            <h3>{toolDate(`${day.date}T12:00:00+04:00`, lang)}</h3>
            <Icon aria-hidden="true" className="mb-tools-weather-icon" />
            <p className="mb-tools-condition">{t.conditions[kind]}</p>
            <p className="mb-tools-temperature"><strong title={t.max}>{day.max}°</strong><span title={t.min}>{day.min}°</span></p>
            <p><Wind aria-hidden="true" size={14} /><span>{t.wind}: {day.wind} {t.kmh}</span></p>
            <p><Droplets aria-hidden="true" size={14} /><span>{t.rain}: {day.precipitation === null ? '—' : `${day.precipitation} ${t.mm}`}</span></p>
          </article>;
        })}</div>
      </> : unavailable(weatherError)}
      <footer className="mb-tools-source"><p>{t.source}: <a href="https://www.met.no/en" target="_blank" rel="noopener noreferrer">{t.weatherSource}</a> · <a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noopener noreferrer">CC BY 4.0</a></p><p>{t.weatherNote}</p></footer>
    </section>}

    {tab === 'currency' && <section className="mb-tools-panel" role="tabpanel" id="tool-panel-currency" aria-labelledby="tool-tab-currency" tabIndex={0}>
      <h2>{t.bank} · USD / GEL</h2>
      {rate ? <><p className="mb-tools-timestamp">{t.checked}: {time(rate.checkedAt)}</p>{rate.stale && <p role="status" className="mb-tools-warning">{t.stale}</p>}
        <div className="mb-tools-currency-grid"><div><div className="mb-tools-rates">{(['buy', 'sell'] as const).map(key => <article key={key}><h3>{t[key]}</h3><p>{t.unit}</p><strong>{rate[key].toFixed(4)} ₾</strong></article>)}</div><p className="mb-tools-note">{t.rateNote}</p></div>
        <div className="mb-tools-converter"><h3>{t.converter}</h3><label>{t.direction}<select value={direction} onChange={e => setDirection(e.target.value as 'USD' | 'GEL')}><option value="USD">{t.usd}</option><option value="GEL">{t.gel}</option></select></label>
          <label>{t.amount} ({direction})<input inputMode="decimal" value={amount} maxLength={18} onChange={e => setAmount(e.target.value)} /></label>
          <output aria-live="polite">{t.result}: {converted === null ? '—' : `${converted.toLocaleString(locale, {minimumFractionDigits: 2, maximumFractionDigits: 2})} ${direction === 'USD' ? 'GEL' : 'USD'}`}</output>
          {amount && converted === null && <p className="mb-tools-warning">{t.invalidAmount}</p>}<p className="mb-tools-note">{t.estimate}</p>
        </div></div>
      </> : unavailable(rateError)}
      <footer className="mb-tools-source">{t.source}: <a href="https://bankofgeorgia.ge/ka/valutis-kursi" target="_blank" rel="noopener noreferrer">{t.bank}</a></footer>
    </section>}

    {tab === 'calculator' && <section className="mb-tools-panel" role="tabpanel" id="tool-panel-calculator" aria-labelledby="tool-tab-calculator" tabIndex={0}>
      <div className="mb-tools-calculator"><h2>{t.calculator}</h2><p className="mb-tools-note">{t.calcNote}</p>
        <form onSubmit={e => { e.preventDefault(); calculate(); }}><label>{t.expression}<input autoComplete="off" inputMode="text" maxLength={120} value={expression} onChange={e => { setExpression(e.target.value); setAnswer(null); setCalcError(false); }} placeholder="(125 + 75) × 2" /></label>
          <output aria-live="polite">{t.result}: {answer === null ? '—' : answer.toLocaleString(locale, {maximumSignificantDigits: 12})}</output>
          {calcError && <p className="mb-tools-warning" role="alert">{t.invalid}</p>}
          <div className="mb-tools-keypad">{['(', ')', 'C', '⌫', '7', '8', '9', '÷', '4', '5', '6', '×', '1', '2', '3', '−', '0', '.', '=', '+'].map(key => <button key={key} type={key === '=' ? 'submit' : 'button'} aria-label={key === 'C' ? t.clear : key === '⌫' ? t.erase : key === '=' ? t.calculate : key} onClick={() => {
            if (key === '=') return;
            setExpression(value => key === 'C' ? '' : key === '⌫' ? value.slice(0, -1) : (value + key).slice(0, 120)); setAnswer(null); setCalcError(false);
          }}>{key}</button>)}</div>
        </form>
      </div>
    </section>}
  </main>;
}
