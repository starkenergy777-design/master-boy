import type { Language } from '../types.js';
import type { PortalCopy } from './portalCopy.js';

export const inputClass = 'mt-1 block w-full min-w-0 rounded-lg border border-slate-600 bg-slate-950 px-3 py-3 text-base text-slate-100';
export const buttonClass = 'min-h-11 rounded-lg border border-slate-600 px-4 py-2 text-base font-semibold whitespace-normal break-words';
export const panelClass = 'min-w-0 rounded-xl border border-slate-700 bg-slate-900 p-3 sm:p-4 space-y-3';
export const primaryClass = buttonClass + ' border-emerald-600 bg-emerald-600 text-white disabled:opacity-50';

export type CatalogCity = { id: string; name: string | Partial<Record<Language, string>>; isActive: boolean };

export function cityLabel(city: CatalogCity, lang: Language) {
  return typeof city.name === 'string' ? city.name : city.name[lang] || city.name.ka || city.id;
}

export function parseTetri(text: string): number | null {
  const value = text.trim().replace(',', '.');
  if (!/^\d{1,8}(\.\d{1,2})?$/.test(value)) return null;
  const [major, minor = ''] = value.split('.');
  const tetri = Number(major) * 100 + Number(minor.padEnd(2, '0'));
  return Number.isSafeInteger(tetri) && tetri <= 2_147_483_647 ? tetri : null;
}

export function apiError(error: unknown, t: PortalCopy): string {
  const detail = error as {status?: number; code?: string};
  if (detail?.status === 401) return t.authentication;
  if (detail?.code === 'PHONE_ALREADY_USED' || detail?.code === 'PHONE_ALREADY_ASSIGNED' || detail?.code === 'PHONE_EXISTS' || detail?.code === 'ACCOUNT_EXISTS' || detail?.code === 'RESTAURANT_OWNER_ACCOUNT_EXISTS') return t.duplicate;
  if (detail?.code === 'RESTAURANT_DISH_LIMIT' || detail?.code === 'DISH_LIMIT') return t.maxDishes;
  if(detail?.status===429)return t.rateLimit;
  switch(detail?.code){
    case 'INVALID_RESTAURANT_LOCATION': return t.invalidLocation;
    case 'INVALID_RESTAURANT_CREDENTIALS': return t.invalidCredential;
    case 'INVALID_RESTAURANT_BUSINESS_KIND': return t.invalidBusinessKind;
    case 'INVALID_RESTAURANT': return t.invalidVenue;
    case 'INVALID_RESTAURANT_DISH': return t.invalidDish;
    case 'INVALID_RESTAURANT_CITY': return t.cityInvalid;
    case 'REVIEW_REQUIRED_TO_CHANGE_RESTAURANT_CITY': return t.cityLocked;
    case 'RESTAURANT_NOT_EDITABLE': return t.notEditable;
    case 'INVALID_RESTAURANT_TOP15_PRICE': return t.invalidTariff;
    case 'INVALID_RESTAURANT_TOP15_CAMPAIGN': case 'RESTAURANT_TOP15_CAMPAIGN_LIMIT_BELOW_USED': return t.invalidCampaign;
    case 'RESTAURANT_TOP15_CITY_FULL': return t.soldOut;
    case 'RESTAURANT_REGISTRATION_EXPIRED': return t.registrationExpired;
    case 'RESTAURANT_TOP15_PRICE_CHANGED': return t.priceChanged;
    case 'RESTAURANT_TOP15_NOT_ELIGIBLE': case 'RESTAURANT_TOP15_CITY_NOT_CONFIGURED': case 'RESTAURANT_TOP15_PAID_CHECKOUT_UNAVAILABLE': return t.top15Notice;
  }
  return t.genericError;
}

export function localizedStatus(status: string, t: PortalCopy) {
  return status === 'ACTIVE' ? t.active : status === 'BLOCKED' ? t.blocked : t.draft;
}

// Managed media URLs are same-origin; raw bucket keys and arbitrary URLs are not rendered.
export function managedDishPhoto(value: unknown): string | null {
  return typeof value === 'string' && /^\/api\/v1\/photos\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value) ? value : null;
}
