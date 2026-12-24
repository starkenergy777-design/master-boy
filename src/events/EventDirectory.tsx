import {rentalRegions,parseRentalDetails,parseRentalSearch,rentalNights,rentalCost,type RentalDetails,type RentalSearch} from '../../server/shared/holiday-rental.js';
import {restaurantDirections} from '../restaurants/catalog.js';
import {rentalCopy,regionName} from './RentalFields.js';
import {measure} from '../growthAnalytics.js';
import {useEffect, useLayoutEffect, useRef, useState} from 'react';
import {api} from '../api.js';
import {usePageRefresh} from '../pageRefresh.js';
import type {City, Language} from '../types.js';
import './eventDirectory.css';
import {EventOrganizerLogo} from './EventOrganizerLogo.js';
import {publicOrganizerLogoUrl} from './organizerLogo.js';

export type EventListingKind = 'hall' | 'organizer';
export type EventListing = {
  id: string;
  kind: EventListingKind;
  cityIds: string[];
  businessName: string;
  title: string;
  description: string;
  phone: string;
  address?: string | null;
  capacity?: number | null;
  eventTypes: string[];
  services: string[];
  priceText?: string | null;
  photos: string[];
  logo?: string | null;
  logoUrl?: string | null;
  catering?: boolean | null;
  colorHighlighted?: boolean;
  rentalDetails: RentalDetails;
};

const copy = {
  ka: {
    back: 'უკან', title: 'ბინები დასასვენებლად', intro: 'იპოვე თავისუფალი ბინა ან დასასვენებელი სახლი საქართველოს ნებისმიერ კუთხეში.',
    category: 'მომსახურების ტიპი', hall: 'ბინები', organizer: 'დასასვენებელი სახლები და კოტეჯები',
    city: 'ქალაქი', all: 'ყველა ქალაქი', citiesLoading: 'ქალაქები იტვირთება…', citiesError: 'ქალაქების ჩატვირთვა ვერ მოხერხდა.',
    loading: 'შედეგები იტვირთება…', error: 'შედეგების ჩატვირთვა ვერ მოხერხდა.', retry: 'ხელახლა ცდა',
    emptyHall: 'ამ არჩევანით ბინა ვერ მოიძებნა.', emptyOrganizer: 'ამ არჩევანით სახლი ან კოტეჯი ვერ მოიძებნა.',
    capacity: 'ტევადობა', guest: 'სტუმარი', guests: 'სტუმარი', locations: 'მდებარეობა', address: 'მისამართი',
    catering: 'სამზარეულო ხელმისაწვდომია', price: 'ფასი', eventTypes: 'საცხოვრებლის მახასიათებლები', services: 'მომსახურება',
    call: 'დარეკვა', directions: 'რუკაზე ნახვა', country: 'საქართველო', register: 'საცხოვრებლის დამატება', cabinet: 'გამქირავებლის კაბინეტი',
    more: 'მეტის ნახვა', previousPhoto: 'წინა ფოტო', nextPhoto: 'შემდეგი ფოტო',
    photoPosition: (position: number, total: number) => 'ფოტო ' + position + ', სულ ' + total,
  },
  ru: {
    back: 'Назад', title: 'Жильё для отдыха', intro: 'Найдите свободные квартиры и дома для отдыха в Грузии.',
    category: 'Тип услуги', hall: 'Квартиры', organizer: 'Дома и коттеджи для отдыха',
    city: 'Город', all: 'Все города', citiesLoading: 'Загружаем города…', citiesError: 'Не удалось загрузить города.',
    loading: 'Загружаем результаты…', error: 'Не удалось загрузить результаты.', retry: 'Повторить',
    emptyHall: 'По выбранным условиям квартир нет.', emptyOrganizer: 'По выбранным условиям домов нет.',
    capacity: 'Вместимость', guest: 'чел.', guests: 'чел.', locations: 'Местоположение', address: 'Адрес',
    catering: 'Есть кухня', price: 'Цена', eventTypes: 'Характеристики жилья', services: 'Услуги',
    call: 'Позвонить', directions: 'На карте', country: 'Грузия', register: 'Добавить жильё', cabinet: 'Кабинет арендодателя',
    more: 'Показать ещё', previousPhoto: 'Предыдущее фото', nextPhoto: 'Следующее фото',
    photoPosition: (position: number, total: number) => 'Фото ' + position + ' из ' + total,
  },
  en: {
    back: 'Back', title: 'Holiday rentals', intro: 'Find available apartments and holiday homes across Georgia.',
    category: 'Service type', hall: 'Apartments', organizer: 'Holiday homes and cottages',
    city: 'City', all: 'All cities', citiesLoading: 'Loading cities…', citiesError: 'Could not load cities.',
    loading: 'Loading results…', error: 'Could not load results.', retry: 'Retry',
    emptyHall: 'No apartments match your selection.', emptyOrganizer: 'No holiday homes match your selection.',
    capacity: 'Capacity', guest: 'guest', guests: 'guests', locations: 'Location', address: 'Address',
    catering: 'Kitchen available', price: 'Price', eventTypes: 'Property features', services: 'Services',
    call: 'Call', directions: 'View on map', country: 'Georgia', register: 'List your property', cabinet: 'Host dashboard',
    more: 'Show more', previousPhoto: 'Previous photo', nextPhoto: 'Next photo',
    photoPosition: (position: number, total: number) => 'Photo ' + position + ' of ' + total,
  },
} as const;
type Label = typeof copy[Language];
type EventCity = Pick<City, 'id' | 'name' | 'isActive'>;

function photoUrl(value: string): string | null {
  if (/^\/api\/v1\/events\/listings\/[\da-f-]{36}\/gallery\/\d{1,10}\/[1-8]$/i.test(value)) return value;
  if (/^\/api\/v1\/photos\/[\da-f-]{36}$/i.test(value)) return value;
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && !url.username && !url.password ? url.href : null;
  } catch {
    return null;
  }
}

function dialUrl(value: string): string | null {
  if (!/^[+\d() .-]+$/.test(value)) return null;
  const digits = value.replace(/\D/g, '');
  return digits.length >= 7 && digits.length <= 15 ? 'tel:' + (value.startsWith('+') ? '+' : '') + digits : null;
}

function EventCard({item, cities, labels,cityId,lang,search}: {item: EventListing; cities: EventCity[]; labels: Label;cityId:string;lang:Language;search:RentalSearch}) {
  const [photoIndex, setPhotoIndex] = useState(0);
  const [failedPhotos, setFailedPhotos] = useState<string[]>([]);
  const cardHeading = useRef<HTMLHeadingElement>(null);
  const gallery = useRef<HTMLDivElement>(null);
  const sources = [...new Set(item.photos.map(photoUrl).filter((src): src is string => !!src))];
  const photos = sources.filter(src => !failedPhotos.includes(src));
  const index = Math.min(photoIndex, photos.length - 1), src = photos[index];
  const phone = dialUrl(item.phone);
  const cityNames = item.cityIds.map(id => cities.find(city => city.id === id)?.name).filter(Boolean);
  // An address alone can match the wrong city; keep the listing/contact
  // available during a city lookup problem, but wait to offer directions.
  const d=item.rentalDetails;
  const rt=rentalCopy[lang];
  const nights=search.from&&search.until?rentalNights(search.from,search.until):0;
  const cost=d&&nights>0?rentalCost(d,nights):null;
  const mapQuery=d?restaurantDirections(d):null;
  const photoPosition = src ? labels.photoPosition(index + 1, photos.length) : '';

  const headingId = 'event-listing-' + item.id;
  return <article className="mb-event-card" aria-labelledby={headingId} data-top15-color={item.colorHighlighted ? "on" : undefined}>
    {src && <div className="mb-event-photos" ref={gallery}>
      <img src={src} alt={item.title + ' · ' + photoPosition} loading="lazy" decoding="async" referrerPolicy="no-referrer"
        onError={() => {
          if (photos.length === 1 && gallery.current?.contains(document.activeElement)) cardHeading.current?.focus();
          setFailedPhotos(list => list.includes(src) ? list : [...list, src]);
        }}/>
      {sources.length > 1 && <div className="mb-event-photo-navigation">
        <button type="button" aria-label={labels.previousPhoto} aria-disabled={photos.length < 2} onClick={() => { if (photos.length > 1) setPhotoIndex((index + photos.length - 1) % photos.length); }}>‹</button>
        <span className="mb-event-photo-count" aria-hidden="true">{index + 1} / {photos.length}</span>
        <span className="sr-only" role="status" aria-atomic="true">{photoPosition}</span>
        <button type="button" aria-label={labels.nextPhoto} aria-disabled={photos.length < 2} onClick={() => { if (photos.length > 1) setPhotoIndex((index + 1) % photos.length); }}>›</button>
      </div>}
    </div>}
    <div className="mb-event-card-content">
      {item.logoUrl?<div className="mb-event-organizer-heading">
        <EventOrganizerLogo logo={item.logoUrl} publicListingId={item.id}/>
        <h2 id={headingId} ref={cardHeading} tabIndex={-1}>{item.title}</h2>
      </div>:<h2 id={headingId} ref={cardHeading} tabIndex={-1}>{item.title}</h2>}
      {item.businessName && item.businessName !== item.title && <p className="mb-event-business">{item.businessName}</p>}
      <p className="mb-event-description">{item.description}</p>
      <dl>
        {d&&<div><dt>{rt.region}</dt><dd>{regionName(d.region,lang)} · {d.settlement}</dd></div>}
        {item.address && <div><dt>{labels.address}</dt><dd>{item.address}</dd></div>}
        {typeof item.capacity === 'number' && item.capacity > 0 && <div><dt>{labels.capacity}</dt><dd>{item.capacity} {item.capacity === 1 ? labels.guest : labels.guests}</dd></div>}
        {item.eventTypes.length > 0 && <div><dt>{labels.eventTypes}</dt><dd>{item.eventTypes.join(', ')}</dd></div>}
        {item.services.length > 0 && <div><dt>{labels.services}</dt><dd>{item.services.join(', ')}</dd></div>}
        {d&&<><div><dt>{rt.nightly}</dt><dd>{(d.nightlyMinor/100).toFixed(2)} ₾</dd></div>{!!d.oneTimeFeeMinor&&<div><dt>{rt.oneTimeFee}</dt><dd>{(d.oneTimeFeeMinor/100).toFixed(2)} ₾</dd></div>}{!!d.depositMinor&&<div><dt>{rt.deposit}</dt><dd>{(d.depositMinor/100).toFixed(2)} ₾</dd></div>}{cost&&<><div><dt>{rt.total}</dt><dd>{(cost.lodgingMinor/100).toFixed(2)} ₾</dd></div>{cost.depositMinor>0&&<div><dt>{rt.due}</dt><dd>{(cost.dueMinor/100).toFixed(2)} ₾</dd></div>}</>}<div><dt>{rt.from}</dt><dd>{d.openFrom} – {d.openUntil}</dd></div></>}
      </dl>
      {item.catering === true && <p className="mb-event-tag">{labels.catering}</p>}
      <p className="text-xs">{rt.confirm}</p>
      <div className="mb-event-actions">
        {phone && <a href={phone} onClick={()=>measure(item.kind==='hall'?'apartment_call':'holiday_home_call',{city:cityId})} className="mb-event-primary" aria-label={labels.call + ': ' + item.title}>{labels.call}</a>}
        {mapQuery && <a href={mapQuery}
          onClick={()=>measure(item.kind==='hall'?'apartment_directions':'holiday_home_directions',{city:cityId})} aria-label={labels.directions + ': ' + item.title}
          target="_blank" rel="noopener noreferrer">{labels.directions}</a>}
      </div>
    </div>
  </article>;
}

type Results = {
  key: string;
  status: 'loading' | 'ready' | 'error';
  listings: EventListing[];
  promoted: EventListing[];
  loadedCount: number;
  continuation: PagePosition | null;
  pageStatus?: 'loading' | 'error';
};
const asRecord = (value: unknown): Record<string, unknown> | undefined =>
  typeof value === 'object' && value !== null && !Array.isArray(value) ? value as Record<string, unknown> : undefined;
const stringList = (value: unknown) => Array.isArray(value)
  ? [...new Set(value.filter((item): item is string => typeof item === 'string' && !!item.trim()))]
  : [];
const stringValue = (value: unknown) => typeof value === 'string' ? value : '';

function readListing(value: unknown, kind: EventListingKind): EventListing | null {
  const row = asRecord(value);
  const rentalDetails=parseRentalDetails(row?.rentalDetails);
  if (!rentalDetails||!row || row.kind !== kind || typeof row.id !== 'string' || !/^[a-z0-9_-]{1,64}$/i.test(row.id) ||
      typeof row.title !== 'string' || !row.title.trim()) return null;
  return {
    id: row.id, kind, rentalDetails, title: row.title, cityIds: stringList(row.cityIds), businessName: stringValue(row.businessName),
    description: stringValue(row.description), phone: stringValue(row.phone), address: stringValue(row.address),
    capacity: typeof row.capacity === 'number' && Number.isInteger(row.capacity) ? row.capacity : undefined,
    eventTypes: stringList(row.eventTypes), services: stringList(row.services), priceText: stringValue(row.priceText),
    photos: stringList(row.photos), logoUrl:publicOrganizerLogoUrl(row.logoUrl,row.id), catering: row.catering === true, colorHighlighted: row.colorHighlighted === true,
  };
}
function parseCityPage(value: unknown): EventCity[] {
  if (!Array.isArray(value)) throw new Error('Invalid city response');
  const cities = value.filter((item): item is EventCity => {
    const row = asRecord(item);
    return !!row && typeof row.id === 'string' && row.id.length > 0 && typeof row.name === 'string' &&
      row.name.trim().length > 0 && typeof row.isActive === 'boolean';
  });
  if (value.length > 0 && cities.length === 0) throw new Error('Invalid city records');
  return [...new Map(cities.map(city => [city.id, city])).values()];
}

type PagePosition = {after: string} | {offset: number};
const noResults: Results = {key: '', status: 'loading', listings: [], promoted: [], loadedCount: 0, continuation: null};

async function getPage(kind: EventListingKind, cityId: string, position: PagePosition | null, signal: AbortSignal, search:RentalSearch) {
  const query = new URLSearchParams({kind});
  for(const [key,value] of Object.entries(search))if(value!==undefined&&value!=='')query.set(key,String(value));
  if (cityId) query.set('cityId', cityId);
  if (position && 'after' in position) query.set('after', position.after);
  else if (position?.offset) query.set('offset', String(position.offset));
  const data = asRecord(await api.request<unknown>('/events/listings?' + query, {signal}));
  if (!data || !Array.isArray(data.listings) || typeof data.hasMore !== 'boolean') throw new Error('Invalid events response');
  const records = data.listings.map(value => readListing(value, kind)).filter((row): row is EventListing => row !== null);
  if (data.listings.length > 0 && records.length === 0) throw new Error('Invalid event records');
  const count = data.listings.length;
  let continuation: PagePosition | null = null;
  if (Object.hasOwn(data, 'nextCursor')) {
    const next = data.nextCursor;
    if ((next !== null && (typeof next !== 'string' || !next || next.length > 4096)) ||
        data.hasMore !== (next !== null) || (data.hasMore && count === 0) ||
        (position && 'after' in position && next === position.after)) {
      throw new Error('Invalid events cursor');
    }
    if (typeof next === 'string') continuation = {after: next};
  } else {
    // Apply the old offset contract only to older callers/fixtures from the
    // first page onward; never switch back to offsets mid-cursor sequence.
    if (position && 'after' in position) throw new Error('Missing events cursor');
    if (data.hasMore && count > 0) continuation = {offset: (position?.offset ?? 0) + count};
  }
  const promoted = cityId && !position && Array.isArray(data.promoted)
    ? data.promoted.map(value => readListing(value,kind)).filter((row): row is EventListing => row !== null)
      .filter(row => row.cityIds.includes(cityId)) : [];
  return {listings: [...new Map(records.map(row => [row.id, row])).values()],
    promoted: [...new Map(promoted.map(row => [row.id, row])).values()].slice(0,15), continuation, count};
}


type SavedView = {search:RentalSearch;kind: EventListingKind; cityId: string; scrollTop: number; loadedCount: number};
const visitedViews = new Map<string, SavedView>();
const MAX_SAVED_VIEWS = 24;
const MAX_RESTORED_PAGES = 12;
const saveView = (entryId: string, view: SavedView) => {
  visitedViews.delete(entryId);
  visitedViews.set(entryId, view);
  if (visitedViews.size > MAX_SAVED_VIEWS) {
    const oldest = visitedViews.keys().next().value;
    if (oldest) visitedViews.delete(oldest);
  }
};

type Props = {lang: Language; onBack: () => void; cities?: EventCity[]; onRegister?: () => void; onCabinet?: () => void; navigationEntryId?: string};

export function EventDirectory({lang, onBack, cities: suppliedCities, onRegister, onCabinet, navigationEntryId}: Props) {
  const t = copy[lang];
  const refreshVersion = usePageRefresh();
  // Session-only state is isolated by the App's history entry: Forward restores
  // the old visit; reopening Events from the homepage is a clean search.
  const [savedView] = useState(() => navigationEntryId ? visitedViews.get(navigationEntryId) : undefined);
  const restore = useRef(savedView);
  const [kind, setKind] = useState<EventListingKind>(() => savedView?.kind ?? 'hall');
  const [search,setSearch]=useState<RentalSearch>(savedView?.search??{});
  const [filter,setFilter]=useState({region:search.region??'',settlement:search.settlement??'',max:search.maxMinor?String(search.maxMinor/100):'',guests:search.guests?String(search.guests):'',from:search.from??'',until:search.until??''});
  const [filterError,setFilterError]=useState(false);
  const rt=rentalCopy[lang];
  const [cityId, setCityId] = useState(() => savedView?.cityId ?? '');
  const directory = useRef<HTMLElement>(null);
  const [results, setResults] = useState<Results>(noResults);
  const paging = useRef<AbortController | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const citySelect = useRef<HTMLSelectElement>(null);
  const paginationButton = useRef<HTMLButtonElement>(null);
  const focusNewCard = useRef<string | null>(null);
  const [queryRevision, setQueryRevision] = useState(0);
  const [loadedCities, setLoadedCities] = useState<EventCity[]>([]);
  const [cityState, setCityState] = useState<'loading' | 'ready' | 'error'>('loading');
  const [cityRetry, setCityRetry] = useState(0);
  const [retry, setRetry] = useState(0);
  const cities = (suppliedCities ?? loadedCities).filter(city => city.isActive);
  const queryKey = [kind, cityId, JSON.stringify(search), retry, refreshVersion, queryRevision].join(':');
  const display = results.key === queryKey ? results : noResults;
  const promotedIds = new Set(display.promoted.map(row=>row.id));
  const regularRows = display.listings.filter(row=>!promotedIds.has(row.id));

  useEffect(() => {
    heading.current?.focus({preventScroll: true});
  }, []);

  useLayoutEffect(() => {
    const viewport = directory.current?.closest<HTMLElement>('.mb-screen-viewport');
    if (!navigationEntryId || !viewport) return;
    const pending = restore.current;
    // Wait for the correct result set and the original pagination depth before
    // scrolling, rather than letting the temporary loading panel clamp it.
    if (pending && display.status !== 'ready') return;
    if (pending) {
      restore.current = undefined;
      viewport.scrollTop = pending.scrollTop;
    }
    const remember = () => saveView(navigationEntryId, {kind, cityId,search, scrollTop: viewport.scrollTop,
      loadedCount: display.loadedCount});
    remember();
    viewport.addEventListener('scroll', remember, {passive: true});
    return () => viewport.removeEventListener('scroll', remember);
  }, [navigationEntryId, kind, cityId, search, display.status, display.loadedCount]);

  useEffect(() => {
    const target = focusNewCard.current;
    if (!target) return;
    focusNewCard.current = null;
    if (document.activeElement === paginationButton.current || document.activeElement === document.body) {
      document.getElementById('event-listing-' + target)?.focus();
    }
  }, [results]);

  useEffect(() => {
    if (suppliedCities !== undefined) return;
    const request = new AbortController();
    setCityState('loading');
    void api.request<unknown>('/cities', {signal: request.signal})
      .then(parseCityPage)
      .then(data => {
        if (request.signal.aborted) return;
        setLoadedCities(data);
        setCityId(current => current && !data.some(city => city.id === current && city.isActive) ? '' : current);
        setCityState('ready');
      }).catch(() => { if (!request.signal.aborted) setCityState('error'); });
    return () => request.abort();
  }, [lang, suppliedCities, cityRetry, refreshVersion]);

  useEffect(() => {
    const request = new AbortController();
    const restoreCount = restore.current?.kind === kind && restore.current.cityId === cityId
      ? restore.current.loadedCount : 0;
    void getPage(kind, cityId, null, request.signal,search)
      .then(async first => {
        const listings = new Map(first.listings.map(row => [row.id, row]));
        let loadedCount = first.count, continuation = first.continuation;
        // Entries never cache public record content; load fresh listing
        // statuses, also restoring pagination without an unbounded request loop.
        for (let page = 1; page < MAX_RESTORED_PAGES && continuation && loadedCount < restoreCount && !request.signal.aborted; page++) {
          try {
            const data = await getPage(kind, cityId, continuation, request.signal,search);
            for (const row of data.listings) if (!listings.has(row.id)) listings.set(row.id, row);
            loadedCount += data.count;
            continuation = data.continuation;
          } catch { break; }
        }
        if (!request.signal.aborted) {
          measure(kind==='hall'?'apartment_search':'holiday_home_search',{city:cityId});
          if(!first.listings.length&&!first.promoted.length)measure(kind==='hall'?'apartment_empty':'holiday_home_empty',{city:cityId});
          setResults({
          key: queryKey, status: 'ready', listings: [...listings.values()], promoted:first.promoted, loadedCount, continuation,
        });}
      }).catch(() => {
        if (!request.signal.aborted){measure(kind==='hall'?'apartment_search_error':'holiday_home_search_error',{city:cityId});setResults({...noResults, key: queryKey, status: 'error'});}
      });
    return () => {
      request.abort();
      paging.current?.abort();
      paging.current = null;
      focusNewCard.current = null;
    };
  }, [kind, cityId, queryKey]);

  function loadMore() {
    if (display.status !== 'ready' || !display.continuation || display.pageStatus === 'loading' || paging.current) return;
    const request = new AbortController();
    paging.current = request;
    setResults(previous => previous.key === queryKey ? {...previous, pageStatus: 'loading'} : previous);
    void getPage(kind, cityId, display.continuation, request.signal,search)
      .then(data => {
        if (request.signal.aborted) return;
        if (document.activeElement === paginationButton.current) {
          const newCard = data.listings.find(row => !promotedIds.has(row.id) && !display.listings.some(known => known.id === row.id));
          focusNewCard.current = newCard?.id ?? null;
          if (!newCard && !data.continuation) heading.current?.focus({preventScroll: true});
        }
        setResults(previous => {
          if (previous.key !== queryKey) return previous;
          const rows = new Map(previous.listings.map(row => [row.id, row]));
          for (const row of data.listings) if (!rows.has(row.id)) rows.set(row.id, row);
          return {...previous, listings: [...rows.values()], loadedCount: previous.loadedCount + data.count,
            continuation: data.continuation, pageStatus: undefined};
        });
      }).catch(() => {
        if (!request.signal.aborted) setResults(previous => previous.key === queryKey ? {...previous, pageStatus: 'error'} : previous);
      }).finally(() => { if (paging.current === request) paging.current = null; });
  }

  return <section className="mb-event-directory" ref={directory} aria-labelledby="mb-event-directory-title">
    <header className="mb-event-header">
      <div className="mb-event-header-nav">
        <button type="button" onClick={onBack}>{t.back}</button>
        {onRegister && <button className="mb-event-register" type="button" onClick={onRegister}>{t.register}</button>}
        {onCabinet && <button type="button" onClick={onCabinet}>{t.cabinet}</button>}
      </div>
      <h1 id="mb-event-directory-title" ref={heading} tabIndex={-1}>{t.title}</h1>
      <p>{t.intro}</p>
    </header>
    <div className="mb-event-filters">
      <div className="mb-event-kinds" role="group" aria-label={t.category}>
        {(['hall', 'organizer'] as const).map(option => <button key={option} type="button"
          aria-pressed={kind === option} onClick={() => { if (kind !== option) { restore.current = undefined; setKind(option); setQueryRevision(value => value + 1); } }}>{t[option]}</button>)}
      </div>
      <form className="grid gap-2 sm:grid-cols-2" onSubmit={e=>{
        e.preventDefault();
        const parsed=parseRentalSearch({...filter.region?{region:filter.region}:{},...filter.settlement?{settlement:filter.settlement}:{},...filter.max?{maxMinor:String(Math.round(Number(filter.max)*100))}:{},...filter.guests?{guests:filter.guests}:{},...filter.from||filter.until?{from:filter.from,until:filter.until}:{}});
        if(!parsed){setFilterError(true);return;}setFilterError(false);restore.current=undefined;setSearch(parsed);
      }}>
        <label>{rt.region}<select value={filter.region} onChange={e=>setFilter(v=>({...v,region:e.target.value}))}><option value="">{t.all}</option>{rentalRegions.map(r=><option key={r[0]} value={r[0]}>{regionName(r[0],lang)}</option>)}</select></label>
        <label>{rt.settlement}<input value={filter.settlement} maxLength={120} onChange={e=>setFilter(v=>({...v,settlement:e.target.value}))}/></label>
        <label>{rt.arrival}<input type="date" value={filter.from} onChange={e=>setFilter(v=>({...v,from:e.target.value}))}/></label>
        <label>{rt.departure}<input type="date" value={filter.until} onChange={e=>setFilter(v=>({...v,until:e.target.value}))}/></label>
        <label>{rt.guests}<input type="number" min="1" max="100" value={filter.guests} onChange={e=>setFilter(v=>({...v,guests:e.target.value}))}/></label>
        <label>{rt.max}<input type="number" min="0.01" max="100000" step="0.01" value={filter.max} onChange={e=>setFilter(v=>({...v,max:e.target.value}))}/></label>
        <button type="submit" className="mb-event-primary">{lang==='ka'?'მოძებნე':lang==='ru'?'Найти':'Search'}</button>
        <button type="button" onClick={()=>{setSearch({});setFilter({region:'',settlement:'',max:'',guests:'',from:'',until:''});setFilterError(false);}}>{lang==='ka'?'ფილტრების გასუფთავება':lang==='ru'?'Сбросить фильтры':'Clear filters'}</button>
        {filterError&&<p role="alert">{rt.invalid}</p>}
      </form>
      <label className="mb-event-city">{rt.anchor}
        <select ref={citySelect} value={cityId} onChange={event => {
          if (cityId !== event.target.value) { restore.current = undefined; setCityId(event.target.value); setQueryRevision(value => value + 1); }
        }}>
          <option value="">{t.all}</option>
          {cities.map(city => <option key={city.id} value={city.id}>{city.name}</option>)}
        </select>
      </label>
      {suppliedCities === undefined && cityState === 'loading' && <p role="status">{t.citiesLoading}</p>}
      {suppliedCities === undefined && cityState === 'error' && <div className="mb-event-status" role="alert">
        <p>{t.citiesError}</p><button type="button" onClick={() => { citySelect.current?.focus({preventScroll: true}); setCityRetry(value => value + 1); }}>{t.retry}</button>
      </div>}
    </div>
    {display.status === 'loading' && <p className="mb-event-status" role="status">{t.loading}</p>}
    {display.status === 'error' && <div className="mb-event-status" role="alert">
      <p>{t.error}</p><button type="button" onClick={() => { heading.current?.focus({preventScroll: true}); setRetry(value => value + 1); }}>{t.retry}</button>
    </div>}
    {display.status === 'ready' && display.promoted.length > 0 && <section aria-label="TOP 15" className="mb-event-promoted">
      <h2>TOP 15</h2>
      <div className="mb-event-grid">{display.promoted.map(item => <EventCard key={item.id} item={item} cities={cities} labels={t} cityId={cityId} lang={lang} search={search}/>)}</div>
    </section>}
    {display.status === 'ready' && (regularRows.length
      ? <div className="mb-event-grid">{regularRows.map(item => <EventCard key={item.id} item={item} cities={cities} labels={t} cityId={cityId} lang={lang} search={search}/>)}</div>
      : !display.promoted.length && <p className="mb-event-status" role="status">{kind === 'hall' ? t.emptyHall : t.emptyOrganizer}</p>)}
    {display.status === 'ready' && display.continuation && <div className="mb-event-actions mb-event-pagination">
      {display.pageStatus === 'error' && <p role="alert">{t.error}</p>}
      <button type="button" ref={paginationButton} aria-disabled={display.pageStatus === 'loading'} onClick={loadMore}>
        {display.pageStatus === 'error' ? t.retry : t.more}
      </button>
      <span role="status" aria-atomic="true">{display.pageStatus === 'loading' ? t.loading : ''}</span>
    </div>}
  </section>;
}
