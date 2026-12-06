import assert from 'node:assert/strict';
import {test} from 'node:test';
import {once} from 'node:events';
import express from 'express';
import {createPublicToolsService, summarizeForecast, parseDollarRate, publicToolsRouter, type MetForecast} from './public-tools.js';
import {calculateExpression, convertDollars, toolDate} from '../src/publicTools.js';

const HOUR = 3_600_000;
const start = Date.parse('2026-12-06T00:00:00+04:00');
const city = {id: 'city-tbilisi', name: {ka: 'თბილისი', ru: 'Тбилиси', en: 'Tbilisi'}, lat: 41.7151, lng: 44.8271};
function met(now = start): MetForecast {
  return {properties: {meta: {updated_at: new Date(now).toISOString()}, timeseries: Array.from({length: 240}, (_, i) => ({
    time: new Date(now + i * HOUR).toISOString(),
    data: {instant: {details: {air_temperature: i % 24, wind_speed: 2}}, next_1_hours: {summary: {symbol_code: 'partlycloudy_day'}, details: {precipitation_amount: 1}}, next_6_hours: {summary: {symbol_code: 'rain'}, details: {precipitation_amount: 6}}},
  }))}};
}
const rateData = {data: [{ccy: 'USD', rateWeight: 1, buyRate: 2.55, sellRate: 2.65, dgtlBuyRate: 2.57, dgtlSellRate: 2.63}]};
const json = (body: unknown) => new Response(JSON.stringify(body), {headers: {'Content-Type': 'application/json'}});

test('seven Georgian calendar days; no overlapping precipitation double-count; wind in km/h', () => {
  const result = summarizeForecast(met(), city.id, start);
  assert.equal(result.days.length, 7);
  assert.equal(result.days[0].date, '2026-12-06');
  assert.equal(result.days[6].date, '2026-12-12');
  assert.deepEqual(result.days[0], {date: '2026-12-06', min: 0, max: 23, wind: 7.2, precipitation: 24, symbol: 'partlycloudy_day'});
});
test('six-hour rainfall crossing Georgian midnight is split; missing precipitation is not shown as zero', () => {
  const raw = met();
  for (const p of raw.properties.timeseries) { delete p.data.next_1_hours; delete p.data.next_6_hours; }
  raw.properties.timeseries[22].data.next_6_hours = {details: {precipitation_amount: 12}};
  const result = summarizeForecast(raw, city.id, start);
  assert.equal(result.days[0].precipitation, 4);
  assert.equal(result.days[1].precipitation, 8);
  assert.equal(result.days[2].precipitation, null);
});
test('incomplete, old and invalid weather never becomes a fabricated seven-day forecast', () => {
  assert.throws(() => summarizeForecast(met(), city.id, start + 25 * HOUR));
  const missing = met(); missing.properties.timeseries.length = 10;
  assert.throws(() => summarizeForecast(missing, city.id, start));
  const bad = met(); for (const p of bad.properties.timeseries) p.data.instant.details.air_temperature = 1000;
  assert.throws(() => summarizeForecast(bad, city.id, start));
});
test('BOG commercial buy/sell are selected, never digital or national-bank values', () => {
  assert.deepEqual(parseDollarRate(rateData), {buy: 2.55, sell: 2.65});
  for (const data of [null, {data: []}, {data: [{ccy: 'USD', rateWeight: 100, buyRate: 2, sellRate: 3}]}, {data: [{ccy: 'USD', rateWeight: 1, buyRate: 3, sellRate: 2}]}]) assert.throws(() => parseDollarRate(data));
});
test('single-flight cache, MET 3-hour minimum, fixed source hosts and identifiable User-Agent', async () => {
  let now = start, calls = 0;
  const fetcher: typeof fetch = async (url, options) => {
    calls++; const parsed = new URL(String(url));
    assert.equal(parsed.hostname, 'api.met.no');
    assert.equal(parsed.searchParams.get('lat'), '41.7151');
    assert.equal(parsed.searchParams.get('lon'), '44.8271');
    assert.match(String((options!.headers as any)['User-Agent']), /master-boy.onrender.com/);
    assert.equal(options!.redirect, 'error'); assert.ok(options!.signal);
    return json(met(now));
  };
  const service = createPublicToolsService(fetcher, () => now);
  const replies = await Promise.all(Array.from({length: 12}, () => service.weather(city)));
  assert.equal(calls, 1); assert.equal(replies.length, 12);
  now += 3 * HOUR - 1; await service.weather(city); assert.equal(calls, 1);
  now++; await service.weather(city); assert.equal(calls, 2);
  await assert.rejects(service.weather({...city, lat: 0})); assert.equal(calls, 2);
});
test('source expiry headers are respected', async () => {
  let now = start, calls = 0;
  const service = createPublicToolsService(async () => { calls++; const response = json(met(now)); response.headers.set('Expires', new Date(start + 4 * HOUR).toUTCString()); return response; }, () => now);
  await service.weather(city); now += 3 * HOUR; await service.weather(city); assert.equal(calls, 1);
  now += HOUR; await service.weather(city); assert.equal(calls, 2);
});
test('rate source failure backs off, stale data is marked, expires within one hour, later recovers', async () => {
  let now = start, calls = 0, failed = false;
  const service = createPublicToolsService(async (url) => { assert.equal(String(url), 'https://bankofgeorgia.ge/api/currencies/100/1'); calls++; return failed ? new Response('', {status: 503}) : json(rateData); }, () => now);
  const first = await service.rate(); assert.equal(first.stale, false);
  now += 9 * 60_000; await service.rate(); assert.equal(calls, 1);
  failed = true; now += 60_000;
  const stale = await service.rate(); assert.equal(stale.stale, true); assert.equal(stale.checkedAt, first.checkedAt);
  await service.rate(); assert.equal(calls, 2);
  now += HOUR; await assert.rejects(service.rate());
  now += 60_000; failed = false; assert.equal((await service.rate()).stale, false);
});
test('malformed, oversized or non-JSON sources fail without invented data', async () => {
  for (const response of [new Response('<html>error</html>'), json({data: []}), new Response('x'.repeat(1_000_001), {headers: {'Content-Type': 'application/json'}})]) {
    const service = createPublicToolsService(async () => response, () => start);
    await assert.rejects(service.rate());
  }
});
test('public routes accept only catalog city IDs and return no private fields', async () => {
  const app = express(); let called = 0;
  const service = createPublicToolsService(async url => { called++; return json(String(url).includes('met.no') ? met() : rateData); }, () => start);
  app.use('/api/v1/public/tools', publicToolsRouter(() => [{...city, secret: 'NEVER_EXPOSE'} as any], service));
  const server = app.listen(0, '127.0.0.1'); await once(server, 'listening');
  const base = `http://127.0.0.1:${(server.address() as any).port}/api/v1/public/tools`;
  try {
    const cities = await fetch(`${base}/cities`); const body = await cities.text(); assert.equal(cities.headers.get('cache-control'), 'no-store'); assert.doesNotMatch(body, /NEVER_EXPOSE|lat|lng/);
    for (const suffix of ['?cityId=http://127.0.0.1', '?cityId[]=city-tbilisi', '?cityId=missing', '']) assert.equal((await fetch(`${base}/weather${suffix}`)).status, 400);
    assert.equal(called, 0);
    assert.equal((await fetch(`${base}/weather?cityId=city-tbilisi`)).status, 200);
    assert.equal((await fetch(`${base}/exchange-rate`)).status, 200);
    assert.equal((await fetch(`${base}/exchange-rate`, {method: 'POST'})).status, 404);
  } finally { await new Promise<void>(resolve => server.close(() => resolve())); }
});
test('calculator precedence, parentheses, decimal comma and negative values; rejects code and division by zero', () => {
  assert.equal(calculateExpression('2 + 3 × 4'), 14);
  assert.equal(calculateExpression('(125 + 75) × 2'), 400);
  assert.equal(calculateExpression('0,1 + 0,2'), 0.3);
  assert.equal(calculateExpression('−5 × (2 − 4)'), 10);
  for (const invalid of ['1/0', 'process.exit()', '1;2', '2**3', '(2+3', '1e3', '', '9'.repeat(121)]) assert.throws(() => calculateExpression(invalid));
});
test('currency conversion correctly uses buy for USD→GEL and sell for GEL→USD', () => {
  const rate = {buy: 2.5, sell: 2.6, checkedAt: '', stale: false};
  assert.equal(convertDollars('100', 'USD', rate), 250);
  assert.equal(convertDollars('260', 'GEL', rate), 100);
  assert.equal(convertDollars('2,50', 'USD', rate), 6.25);
  for (const invalid of ['-1', '1.234', 'Infinity', '', '1000000000001']) assert.equal(convertDollars(invalid, 'USD', rate), null);
});
test('Georgian dates never depend on browser locale fallback and honor Georgian midnight', () => {
  assert.equal(toolDate('2026-12-06T20:30:00Z', 'ka'), 'ორშ, 7 დეკ');
  assert.equal(toolDate('2026-12-06T20:30:00Z', 'ka', true), '7 დეკ, 00:30');
});
