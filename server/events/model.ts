import {parseRentalDetails,type RentalDetails} from '../../shared/holiday-rental.js';
import {inspectWebP} from '../photos/webp.js';

// Stable internal payment/SMS scopes: hall = holiday apartment; organizer = holiday house/cottage.
export type EventKind = 'hall' | 'organizer';
export type EventStatus = 'DRAFT' | 'APPROVED' | 'BLOCKED';
export type EventListing = {
  id: string;
  kind: EventKind;
  cityIds: string[];
  businessName: string;
  title: string;
  description: string;
  phone: string;
  address?: string;
  capacity?: number;
  eventTypes: string[];
  services: string[];
  priceText?: string;
  photos: string[];
  logo?: string | null;
  logoUrl?: string;
  catering: boolean;
  rentalDetails: RentalDetails;
};
export type StaffEventListing = EventListing & {businessId: string; status: EventStatus; revision: number; ownerHidden?:boolean; photoCount?:number; publiclyVisible?:boolean; publicationConsentedAt?:string|null};
export type EventInput = Omit<EventListing, 'id'|'logoUrl'> & {id?: string; businessId?: string; revision?: number; idempotencyKey?: string};

export class EventDirectoryError extends Error {
  constructor(public status: number, public code: string) { super(code); }
}

const invalid = (): never => { throw new EventDirectoryError(400, 'EVENT_INVALID_INPUT'); };
export const isEventCityKey = (input: unknown): input is string =>
  typeof input === 'string' && /^[a-z0-9_-]{1,64}$/i.test(input);
export const isEventId = (input: unknown): input is string =>
  typeof input === 'string' && /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(input);
export const isEventKind = (input: unknown): input is EventKind => input === 'hall' || input === 'organizer';
export const isEventStatus = (input: unknown): input is EventStatus =>
  input === 'APPROVED' || input === 'DRAFT' || input === 'BLOCKED';
export const isEventRevision = (input: unknown): input is number =>
  typeof input === 'number' && Number.isInteger(input) && input >= 1 && input <= 2147483647;
const noControls = (s: string) => !/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/u.test(s);
const str = (input: unknown, max: number, required = false): string => {
  const value = typeof input === 'string' ? input.trim() : input == null ? '' : invalid();
  if (value.length > max || !noControls(value) || (required && !value)) return invalid();
  return value;
};
const companyName = (name: string) => name.normalize('NFKC').replace(/\s+/gu, ' ').trim();
export const businessKey = (name: string) => companyName(name).toLowerCase();
const list = (input: unknown, max: number, parse: (value: unknown) => string): string[] => {
  if (input == null) return [];
  if (!Array.isArray(input) || input.length > max) return invalid();
  return [...new Set(input.map(parse))];
};
export const normalizeEventPhone = (input: unknown) => {
  const raw = str(input, 32, true);
  if (!/^\+?[0-9 ()-]+$/.test(raw)) return invalid();
  const digits = raw.replace(/\D/g, '');
  const local = digits.length === 12 && digits.startsWith('995') ? digits.slice(3) : digits;
  if (!/^[345]\d{8}$/.test(local)) return invalid();
  return '+995' + local;
};
const photoUrl = (input: unknown) => {
  const value = str(input, 2048, true);
  let url: URL;
  try { url = new URL(value); } catch { return invalid(); }
  if (url.protocol !== 'https:' || url.username || url.password || url.port ||
      !url.hostname.includes('.') || url.hostname.endsWith('.') ||
      /(?:^|\.)(?:localhost|local|internal|test|invalid)$|^\d+(?:\.\d+){3}$/i.test(url.hostname) ||
      url.href.length > 2048) return invalid();
  return url.href;
};


const logoPrefix = 'data:image/webp;base64,';
const maxLogoBytes = 24 * 1024;
export function eventGalleryImage(value: string | null | undefined): Buffer | null {
  if (!value?.startsWith(logoPrefix) || value.length > logoPrefix.length + 133336) return null;
  const encoded = value.slice(logoPrefix.length), bytes = Buffer.from(encoded, 'base64');
  if (bytes.toString('base64') !== encoded) return null;
  try { inspectWebP(bytes); return bytes; } catch { return null; }
}

function organizerLogo(kind: EventKind,value: unknown): string | null | undefined {
  if(value === undefined) return undefined;
  if(value === null) return null;
  if(typeof value !== 'string' || !value.startsWith(logoPrefix) ||
    value.length > logoPrefix.length + 4 * Math.ceil(maxLogoBytes / 3)) return invalid();
  const encoded=value.slice(logoPrefix.length);
  const bytes=Buffer.from(encoded,'base64');
  if(bytes.length > maxLogoBytes || bytes.toString('base64') !== encoded) return invalid();
  try {
    const {width,height}=inspectWebP(bytes);
    if(width !== 256 || height !== 256) return invalid();
  } catch { return invalid(); }
  return value;
}

export function normalizeEventBusinessName(value:unknown):string {
 const name=companyName(str(value,120,true));if(!name||name.length>120||businessKey(name).length>160)return invalid();return name;
}
export function parseEventInput(input: unknown): EventInput {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return invalid();
  const row = input as Record<string, unknown>;
  const {kind, id, businessId, revision, idempotencyKey} = row;
  if (!isEventKind(kind) || (id != null && !isEventId(id)) ||
      (businessId != null && !isEventId(businessId)) ||
      (id != null ? (!isEventRevision(revision) || idempotencyKey !== undefined) :
        (revision !== undefined || !isEventId(idempotencyKey)))) return invalid();
  const cityIds = list(row.cityIds, 64, value => isEventCityKey(value) ? value : invalid());
  if (cityIds.length !== 1) return invalid();
  const capacity = row.capacity;
  if ((typeof capacity !== 'number' || !Number.isInteger(capacity) ||
      capacity < 1 || capacity > 100)) return invalid();
  if (row.catering != null && typeof row.catering !== 'boolean') return invalid();
  const rentalDetails = parseRentalDetails(row.rentalDetails);
  if (!rentalDetails) return invalid();
  const name = normalizeEventBusinessName(row.businessName);
  return {
    id: isEventId(id) ? id.toLowerCase() : undefined,
    businessId: isEventId(businessId) ? businessId.toLowerCase() : undefined,
    revision: isEventRevision(revision) ? revision : undefined,
    idempotencyKey: isEventId(idempotencyKey) ? idempotencyKey.toLowerCase() : undefined,
    kind, cityIds, businessName: name, title: str(row.title, 120, true),
    description: str(row.description, 2500, true), phone: normalizeEventPhone(row.phone),
    address: str(row.address, 240, true),
    capacity: typeof capacity === 'number' ? capacity : undefined,
    eventTypes: list(row.eventTypes, 12, value => str(value, 120, true)),
    services: list(row.services, 12, value => str(value, 120, true)),
    priceText: String(rentalDetails.nightlyMinor/100),
    rentalDetails,
    photos: list(row.photos, 8, value => {
      if (typeof value === 'string' && value.startsWith(logoPrefix)) {
        if (!eventGalleryImage(value)) return invalid();
        return value;
      }
      return photoUrl(value);
    }),
    logo: organizerLogo(kind,row.logo),
    catering: row.catering === true,
  };
}

export type EventCursor = {title: string; id: string};

export function serializeEventCursor({title,id}: EventCursor): string {
  return Buffer.from(JSON.stringify([title,id]),'utf8').toString('base64url');
}

export function parseEventCursor(input: unknown): EventCursor | undefined {
  if (typeof input !== 'string' || !/^[A-Za-z0-9_-]{1,1024}$/.test(input)) return undefined;
  try {
    const encoded=Buffer.from(input,'base64url');
    const value: unknown=JSON.parse(encoded.toString('utf8'));
    if (!Array.isArray(value) || value.length !== 2 || typeof value[0] !== 'string' ||
        !value[0].trim() || value[0].length > 120 || !noControls(value[0]) ||
        !isEventId(value[1])) return undefined;
    const cursor={title:value[0],id:value[1]};
    return serializeEventCursor(cursor) === input ? cursor : undefined;
  } catch { return undefined; }
}

export type StaffEventCursor = {createdAt: string; id: string};

export function serializeStaffEventCursor({createdAt,id}: StaffEventCursor): string {
  return Buffer.from(JSON.stringify([createdAt,id]),'utf8').toString('base64url');
}

export function parseStaffEventCursor(input: unknown): StaffEventCursor | undefined {
  if(typeof input!=='string'||input.length<1||input.length>160||!/^[A-Za-z0-9_-]+$/.test(input))return;
  try {
    const row:unknown=JSON.parse(Buffer.from(input,'base64url').toString('utf8'));
    if(!Array.isArray(row)||row.length!==2)return;
    const [createdAt,id]=row;
    if(typeof createdAt!=='string'||!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{6}Z$/.test(createdAt)||
      !isEventId(id))return;
    // Validate calendar values without losing fractional seconds sent to PostgreSQL.
    const millis=createdAt.slice(0,23)+'Z';
    if(new Date(millis).toISOString()!==millis||createdAt.startsWith('0000-'))return;
    const cursor={createdAt,id:id.toLowerCase()};
    return serializeStaffEventCursor(cursor)===input?cursor:undefined;
  } catch { return; }
}
