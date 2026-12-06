import {Router} from 'express';
import type {ToolCity, WeatherForecast, DollarRate, ForecastDay} from './public-tools-types.js';

const HOUR = 3_600_000;
const WEATHER_URL = 'https://api.met.no/weatherapi/locationforecast/2.0/compact';
const RATE_URL = 'https://bankofgeorgia.ge/api/currencies/100/1';
const USER_AGENT = 'MasterBoy/1.0 (https://master-boy.onrender.com; https://github.com/starkenergy777-design/master-boy)';
const dateInGeorgia = (value: number) => new Date(value + 4 * HOUR).toISOString().slice(0, 10);
const round = (n: number) => Math.round(n * 10) / 10;
const validNumber = (n: unknown, min: number, max: number): n is number => typeof n === 'number' && Number.isFinite(n) && n >= min && n <= max;
type Period = {summary?: {symbol_code?: string}; details?: {precipitation_amount?: number}};
type Point = {time: string; data: {instant: {details: {air_temperature: number; wind_speed: number}}; next_1_hours?: Period; next_6_hours?: Period; next_12_hours?: Period}};
export type MetForecast = {properties: {meta: {updated_at: string}; timeseries: Point[]}};

export function summarizeForecast(raw: MetForecast, cityId: string, now: number): Omit<WeatherForecast, 'checkedAt' | 'stale'> {
  const updated = Date.parse(raw?.properties?.meta?.updated_at);
  const series = raw?.properties?.timeseries;
  if (!Number.isFinite(updated) || updated > now + HOUR || now - updated > 24 * HOUR || !Array.isArray(series) || series.length > 300) throw new Error('INVALID_WEATHER');
  const days = Array.from({length: 7}, (_, i) => {
    const date = dateInGeorgia(now + i * 24 * HOUR);
    const points = series.filter(p => Number.isFinite(Date.parse(p.time)) && dateInGeorgia(Date.parse(p.time)) === date);
    const temperatures = points.map(p => p.data?.instant?.details?.air_temperature).filter(n => validNumber(n, -90, 65));
    const winds = points.map(p => p.data?.instant?.details?.wind_speed).filter(n => validNumber(n, 0, 150));
    if (!temperatures.length || !winds.length) throw new Error('INCOMPLETE_WEATHER');
    const noon = Date.parse(`${date}T12:00:00+04:00`);
    const symbolPoint = points.slice().sort((a, b) => Math.abs(Date.parse(a.time) - noon) - Math.abs(Date.parse(b.time) - noon)).find(p => p.data?.next_1_hours?.summary?.symbol_code || p.data?.next_6_hours?.summary?.symbol_code || p.data?.next_12_hours?.summary?.symbol_code);
    const symbol = symbolPoint?.data?.next_1_hours?.summary?.symbol_code || symbolPoint?.data?.next_6_hours?.summary?.symbol_code || symbolPoint?.data?.next_12_hours?.summary?.symbol_code || 'unknown';
    return {date, min: round(Math.min(...temperatures)), max: round(Math.max(...temperatures)), wind: round(Math.max(...winds) * 3.6), precipitation: null, symbol: /^[a-z_]{1,60}$/.test(symbol) ? symbol : 'unknown'} as ForecastDay;
  });
  // Pick the shortest available period; never count overlapping 1/6/12-hour totals twice.
  // Split a period crossing Georgian midnight proportionally (daily totals are estimates).
  let coveredUntil = -Infinity;
  for (const point of series.slice().sort((a, b) => Date.parse(a.time) - Date.parse(b.time))) {
    const start = Date.parse(point.time);
    if (!Number.isFinite(start) || start < coveredUntil) continue;
    const hours = ([1, 6, 12] as const).find(h => validNumber(point.data?.[`next_${h}_hours`]?.details?.precipitation_amount, 0, 5000));
    if (!hours) continue;
    const end = start + hours * HOUR;
    coveredUntil = end;
    const amount = point.data[`next_${hours}_hours`]!.details!.precipitation_amount!;
    for (const day of days) {
      const dayStart = Date.parse(`${day.date}T00:00:00+04:00`);
      const overlap = Math.max(0, Math.min(end, dayStart + 24 * HOUR) - Math.max(start, dayStart));
      if (overlap) day.precipitation = (day.precipitation ?? 0) + amount * overlap / (hours * HOUR);
    }
  }
  for (const day of days) if (day.precipitation !== null) day.precipitation = round(day.precipitation);
  return {cityId, updatedAt: new Date(updated).toISOString(), days};
}

export function parseDollarRate(raw: any): Pick<DollarRate, 'buy' | 'sell'> {
  const usd = Array.isArray(raw?.data) ? raw.data.find((r: any) => r?.ccy === 'USD') : null;
  if (usd?.rateWeight !== 1 || !validNumber(usd?.buyRate, 0.1, 100) || !validNumber(usd?.sellRate, 0.1, 100) || usd.buyRate > usd.sellRate) throw new Error('INVALID_RATE');
  return {buy: usd.buyRate, sell: usd.sellRate};
}

type CacheEntry<T> = {value?: T; checkedAt: number; nextAt: number; pending?: Promise<void>};
export function createPublicToolsService(fetcher: typeof fetch = fetch, now = Date.now) {
  const weather = new Map<string, CacheEntry<MetForecast>>();
  const rate: CacheEntry<Pick<DollarRate, 'buy' | 'sell'>> = {checkedAt: 0, nextAt: 0};
  let inFlight = 0;
  let nextWeatherAt = 0;
  let waitingWeather = 0;
  async function readJson(url: string) {
    if (inFlight >= 3) throw new Error('BUSY');
    inFlight++;
    try {
      const response = await fetcher(url, {headers: {'User-Agent': USER_AGENT, Accept: 'application/json'}, redirect: 'error', signal: AbortSignal.timeout(8_000)});
      if (!response.ok || !response.headers.get('content-type')?.includes('json')) throw new Error('SOURCE_UNAVAILABLE');
      const reader = response.body?.getReader();
      if (!reader) throw new Error('EMPTY');
      const chunks: Uint8Array[] = []; let size = 0;
      try {
        while (true) { const {done, value} = await reader.read(); if (done) break; size += value.length; if (size > 1_000_000) throw new Error('TOO_LARGE'); chunks.push(value); }
      } finally { await reader.cancel().catch(() => {}); }
      return {body: JSON.parse(Buffer.concat(chunks).toString('utf8')), expires: Date.parse(response.headers.get('expires') || '')};
    } finally { inFlight--; }
  }
  async function refresh<T>(entry: CacheEntry<T>, ttl: number, get: () => Promise<{value: T; expires?: number}>) {
    if (entry.pending) return entry.pending;
    if (entry.nextAt > now()) return;
    entry.pending = (async () => {
      entry.nextAt = now() + 60_000; // Back off failures; retry buttons never hammer a source.
      try {
        const result = await get(); entry.value = result.value; entry.checkedAt = now();
        entry.nextAt = Math.max(now() + ttl, result.expires || 0);
      } catch { /* Return bounded cached data, or the route's neutral unavailable state. */ }
    })();
    try { await entry.pending; } finally { entry.pending = undefined; }
  }
  return {
    async weather(city: ToolCity): Promise<WeatherForecast> {
      if (!validNumber(city.lat, 40, 44) || !validNumber(city.lng, 39, 47.5)) throw new Error('INVALID_CITY');
      const key = `${city.lat.toFixed(4)},${city.lng.toFixed(4)}`;
      let entry = weather.get(key);
      if (!entry) { if (weather.size >= 100) throw new Error('BUSY'); entry = {checkedAt: 0, nextAt: 0}; weather.set(key, entry); }
      await refresh(entry, 3 * HOUR, async () => {
        // Pace distinct-city misses; a quick selection change must not poison that city's cache.
        if (waitingWeather >= 6) throw new Error('BUSY');
        waitingWeather++;
        let result: Awaited<ReturnType<typeof readJson>>;
        try {
          const wait = Math.max(0, nextWeatherAt - Date.now());
          nextWeatherAt = Date.now() + wait + 500;
          if (wait) await new Promise(resolve => setTimeout(resolve, wait));
          result = await readJson(`${WEATHER_URL}?lat=${city.lat.toFixed(4)}&lon=${city.lng.toFixed(4)}`);
        } finally { waitingWeather--; }
        summarizeForecast(result.body, city.id, now());
        return {value: result.body as MetForecast, expires: result.expires};
      });
      if (!entry.value || now() - entry.checkedAt > 12 * HOUR) throw new Error('WEATHER_UNAVAILABLE');
      return {...summarizeForecast(entry.value, city.id, now()), checkedAt: new Date(entry.checkedAt).toISOString(), stale: now() - entry.checkedAt >= 3 * HOUR};
    },
    async rate(): Promise<DollarRate> {
      await refresh(rate, 10 * 60_000, async () => ({value: parseDollarRate((await readJson(RATE_URL)).body)}));
      if (!rate.value || now() - rate.checkedAt > HOUR) throw new Error('RATE_UNAVAILABLE');
      return {...rate.value, checkedAt: new Date(rate.checkedAt).toISOString(), stale: now() - rate.checkedAt >= 10 * 60_000};
    },
  };
}

export function publicToolsRouter(cities: () => ToolCity[], service = createPublicToolsService()) {
  const router = Router();
  router.use((_req, res, next) => { res.locals.runtimeSnapshotHandled = true; res.set('Cache-Control', 'no-store'); next(); });
  router.get('/cities', (_req, res) => res.json(cities().map(({id, name}) => ({id, name}))));
  router.get('/weather', async (req, res) => {
    const city = typeof req.query.cityId === 'string' && cities().find(c => c.id === req.query.cityId);
    if (!city) { res.status(400).json({code: 'INVALID_CITY'}); return; }
    try { res.json(await service.weather(city)); } catch { res.status(503).json({code: 'WEATHER_UNAVAILABLE'}); }
  });
  router.get('/exchange-rate', async (_req, res) => {
    try { res.json(await service.rate()); } catch { res.status(503).json({code: 'RATE_UNAVAILABLE'}); }
  });
  return router;
}
