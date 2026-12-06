import type {DollarRate} from '../server/public-tools-types.js';
export type {ToolCity, ForecastDay, WeatherForecast, DollarRate} from '../server/public-tools-types.js';

const georgianMonths = ['იან', 'თებ', 'მარ', 'აპრ', 'მაი', 'ივნ', 'ივლ', 'აგვ', 'სექ', 'ოქტ', 'ნოე', 'დეკ'];
const georgianDays = ['კვი', 'ორშ', 'სამ', 'ოთხ', 'ხუთ', 'პარ', 'შაბ'];
// Some browser builds lack Georgian ICU data and silently fall back to another language.
export function toolDate(value: string, lang: 'ka' | 'ru' | 'en', withTime = false): string {
  const date = new Date(value);
  if (lang !== 'ka') return withTime
    ? date.toLocaleString(lang === 'ru' ? 'ru-RU' : 'en-GB', {timeZone: 'Asia/Tbilisi', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit'})
    : date.toLocaleDateString(lang === 'ru' ? 'ru-RU' : 'en-GB', {timeZone: 'Asia/Tbilisi', weekday: 'short', day: 'numeric', month: 'short'});
  const local = new Date(date.getTime() + 4 * 3_600_000);
  const day = `${local.getUTCDate()} ${georgianMonths[local.getUTCMonth()]}`;
  return withTime ? `${day}, ${String(local.getUTCHours()).padStart(2, '0')}:${String(local.getUTCMinutes()).padStart(2, '0')}` : `${georgianDays[local.getUTCDay()]}, ${day}`;
}

// No eval or Function: only numbers, parentheses and the four arithmetic operators.
export function calculateExpression(expression: string): number {
  if (!expression.trim() || expression.length > 120 || !/^[\d\s.,+\-*/()×÷−]+$/.test(expression)) throw new Error('INVALID');
  const text = expression.replace(/,/g, '.').replace(/×/g, '*').replace(/÷/g, '/').replace(/−/g, '-').replace(/\s+/g, '');
  let at = 0;
  const factor = (): number => {
    if (text[at] === '+' || text[at] === '-') { const sign = text[at++]; return (sign === '-' ? -1 : 1) * factor(); }
    if (text[at] === '(') { at++; const value = sum(); if (text[at++] !== ')') throw new Error('INVALID'); return value; }
    const match = /^(?:\d+(?:\.\d*)?|\.\d+)/.exec(text.slice(at));
    if (!match) throw new Error('INVALID');
    at += match[0].length;
    return Number(match[0]);
  };
  const product = (): number => {
    let value = factor();
    while (text[at] === '*' || text[at] === '/') {
      const op = text[at++], right = factor();
      if (op === '/' && right === 0) throw new Error('ZERO');
      value = op === '*' ? value * right : value / right;
    }
    return value;
  };
  const sum = (): number => {
    let value = product();
    while (text[at] === '+' || text[at] === '-') { const op = text[at++], right = product(); value = op === '+' ? value + right : value - right; }
    return value;
  };
  const value = sum();
  if (at !== text.length || !Number.isFinite(value) || Math.abs(value) > 1e15) throw new Error('INVALID');
  return Number(value.toPrecision(12));
}

export function convertDollars(amount: string, direction: 'USD' | 'GEL', rate: DollarRate): number | null {
  const normalized = amount.trim().replace(',', '.');
  if (!/^\d+(?:\.\d{0,2})?$/.test(normalized)) return null;
  const value = Number(normalized);
  if (!Number.isFinite(value) || value > 1e12 || !(rate.buy > 0) || !(rate.sell > 0)) return null;
  return direction === 'USD' ? value * rate.buy : value / rate.sell;
}
