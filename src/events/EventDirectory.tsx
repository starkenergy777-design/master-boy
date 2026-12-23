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
};

const copy = {
  ka: {
    back: 'უკან', title: 'ღონისძიებები', intro: 'იპოვე დარბაზი ან გუნდი, რომელიც ღონისძიებას დაგიგეგმავს.',
    category: 'მომსახურების ტიპი', hall: 'დარბაზები', organizer: 'ღონისძიების ორგანიზატორები',
    city: 'ქალაქი', all: 'ყველა ქალაქი', citiesLoading: 'ქალაქები იტვირთება…', citiesError: 'ქალაქების ჩატვირთვა ვერ მოხერხდა.',
    loading: 'შედეგები იტვირთება…', error: 'შედეგების ჩატვირთვა ვერ მოხერხდა.', retry: 'ხელახლა ცდა',
    emptyHall: 'ამ არჩევანით დარბაზი ვერ მოიძებნა.', emptyOrganizer: 'ამ არჩევანით ორგანიზატორი ვერ მოიძებნა.',
    capacity: 'ტევადობა', guest: 'სტუმარი', guests: 'სტუმარი', locations: 'მომსახურების ქალაქები', address: 'მისამართი',
    catering: 'კვება ხელმისაწვდომია', price: 'ფასი', eventTypes: 'ღონისძიების ტიპები', services: 'მომსახურება',
    call: 'დარეკვა', directions: 'რუკაზე ნახვა', country: 'საქართველო', register: 'ბიზნესის დამატება', cabinet: 'ბიზნესის კაბინეტი',
    more: 'მეტის ნახვა', previousPhoto: 'წინა ფოტო', nextPhoto: 'შემდეგი ფოტო',
    photoPosition: (position: number, total: number) => 'ფოტო ' + position + ', სულ ' + total,
  },
  ru: {
    back: 'Назад', title: 'Мероприятия', intro: 'Найдите зал или команду, которая организует ваше мероприятие.',
    category: 'Тип услуги', hall: 'Залы', organizer: 'Организаторы мероприятий',
    city: 'Город', all: 'Все города', citiesLoading: 'Загружаем города…', citiesError: 'Не удалось загрузить города.',
    loading: 'Загружаем результаты…', error: 'Не удалось загрузить результаты.', retry: 'Повторить',
    emptyHall: 'По выбранным условиям залов нет.', emptyOrganizer: 'По выбранным условиям организаторов нет.',
    capacity: 'Вместимость', guest: 'чел.', guests: 'чел.', locations: 'Города обслуживания', address: 'Адрес',
    catering: 'Питание доступно', price: 'Цена', eventTypes: 'Типы мероприятий', services: 'Услуги',
    call: 'Позвонить', directions: 'На карте', country: 'Грузия', register: 'Добавить бизнес', cabinet: 'Кабинет бизнеса',
    more: 'Показать ещё', previousPhoto: 'Предыдущее фото', nextPhoto: 'Следующее фото',
    photoPosition: (position: number, total: number) => 'Фото ' + position + ' из ' + total,
  },
  en: {
    back: 'Back', title: 'Events', intro: 'Find a venue or a team to organize your event.',
    category: 'Service type', hall: 'Venues', organizer: 'Event organizers',
    city: 'City', all: 'All cities', citiesLoading: 'Loading cities…', citiesError: 'Could not load cities.',
    loading: 'Loading results…', error: 'Could not load results.', retry: 'Retry',
    emptyHall: 'No venues match your selection.', emptyOrganizer: 'No organizers match your selection.',
    capacity: 'Capacity', guest: 'guest', guests: 'guests', locations: 'Service cities', address: 'Address',
    catering: 'Catering available', price: 'Price', eventTypes: 'Event types', services: 'Services',
    call: 'Call', directions: 'View on map', country: 'Georgia', register: 'Add a business', cabinet: 'Business dashboard',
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

function EventCard({item, cities, labels,cityId}: {item: EventListing; cities: EventCity[]; labels: Label;cityId:string}) {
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
  const mapQuery = item.kind === 'hall' && item.address && cityNames[0]
    ? [item.address, cityNames[0], labels.country].join(', ') : null;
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
      {item.kind==='organizer'&&item.logoUrl?<div className="mb-event-organizer-heading">
        <EventOrganizerLogo logo={item.logoUrl} publicListingId={item.id}/>
        <h2 id={headingId} ref={cardHeading} tabIndex={-1}>{item.title}</h2>
      </div>:<h2 id={headingId} ref={cardHeading} tabIndex={-1}>{item.title}</h2>}
      {item.businessName && item.businessName !== item.title && <p className="mb-event-business">{item.businessName}</p>}
      <p className="mb-event-description">{item.description}</p>
      <dl>
        {cityNames.length > 0 && <div><dt>{item.kind === 'hall' ? labels.city : labels.locations}</dt><dd>{cityNames.join(', ')}</dd></div>}
        {item.kind === 'hall' && item.address && <div><dt>{labels.address}</dt><dd>{item.address}</dd></div>}
        {item.kind === 'hall' && typeof item.capacity === 'number' && item.capacity > 0 && <div><dt>{labels.capacity}</dt><dd>{item.capacity} {item.capacity === 1 ? labels.guest : labels.guests}</dd></div>}
        {item.eventTypes.length > 0 && <div><dt>{labels.eventTypes}</dt><dd>{item.eventTypes.join(', ')}</dd></div>}
        {item.services.length > 0 && <div><dt>{labels.services}</dt><dd>{item.services.join(', ')}</dd></div>}
        {item.priceText && <div><dt>{labels.price}</dt><dd>{item.priceText}</dd></div>}
      </dl>
      {item.kind === 'hall' && item.catering === true && <p className="mb-event-tag">{labels.catering}</p>}
      <div className="mb-event-actions">
        {phone && <a href={phone} onClick={()=>measure(item.kind==='hall'?'hall_call':'organizer_call',{city:cityId})} className="mb-event-primary" aria-label={labels.call + ': ' + item.title}>{labels.call}</a>}
        {mapQuery && <a href={'https://www.google.com/maps/search/?' + new URLSearchParams({api: '1', query: mapQuery})}
          onClick={()=>measure('hall_directions',{city:cityId})} aria-label={labels.directions + ': ' + item.title}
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
  if (!row || row.kind !== kind || typeof row.id !== 'string' || !/^[a-z0-9_-]{1,64}$/i.test(row.id) ||
      typeof row.title !== 'string' || !row.title.trim()) return null;
  return {
    id: row.id, kind, title: row.title, cityIds: stringList(row.cityIds), businessName: stringValue(row.businessName),
    description: stringValue(row.description), phone: stringValue(row.phone), address: stringValue(row.address),
    capacity: typeof row.capacity === 'number' && Number.isInteger(row.capacity) ? row.capacity : undefined,
    eventTypes: stringList(row.eventTypes), services: stringList(row.services), priceText: stringValue(row.priceText),
    photos: stringList(row.photos), ...(kind==='organizer'?{logoUrl:publicOrganizerLogoUrl(row.logoUrl,row.id)}:{}), catering: row.catering === true, colorHighlighted: row.colorHighlighted === true,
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

async function getPage(kind: EventListingKind, cityId: string, position: PagePosition | null, signal: AbortSignal) {
  const query = new URLSearchParams({kind});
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


type SavedView = {kind: EventListingKind; cityId: string; scrollTop: number; loadedCount: number};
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
  const queryKey = [kind, cityId, retry, refreshVersion, queryRevision].join(':');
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
    const remember = () => saveView(navigationEntryId, {kind, cityId, scrollTop: viewport.scrollTop,
      loadedCount: display.loadedCount});
    remember();
    viewport.addEventListener('scroll', remember, {passive: true});
    return () => viewport.removeEventListener('scroll', remember);
  }, [navigationEntryId, kind, cityId, display.status, display.loadedCount]);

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
    void getPage(kind, cityId, null, request.signal)
      .then(async first => {
        const listings = new Map(first.listings.map(row => [row.id, row]));
        let loadedCount = first.count, continuation = first.continuation;
        // Entries never cache public record content; load fresh listing
        // statuses, also restoring pagination without an unbounded request loop.
        for (let page = 1; page < MAX_RESTORED_PAGES && continuation && loadedCount < restoreCount && !request.signal.aborted; page++) {
          try {
            const data = await getPage(kind, cityId, continuation, request.signal);
            for (const row of data.listings) if (!listings.has(row.id)) listings.set(row.id, row);
            loadedCount += data.count;
            continuation = data.continuation;
          } catch { break; }
        }
        if (!request.signal.aborted) {
          measure(kind==='hall'?'hall_search':'organizer_search',{city:cityId});
          if(!first.listings.length&&!first.promoted.length)measure(kind==='hall'?'hall_empty':'organizer_empty',{city:cityId});
          setResults({
          key: queryKey, status: 'ready', listings: [...listings.values()], promoted:first.promoted, loadedCount, continuation,
        });}
      }).catch(() => {
        if (!request.signal.aborted){measure(kind==='hall'?'hall_search_error':'organizer_search_error',{city:cityId});setResults({...noResults, key: queryKey, status: 'error'});}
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
    void getPage(kind, cityId, display.continuation, request.signal)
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
      <label className="mb-event-city">{t.city}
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
      <div className="mb-event-grid">{display.promoted.map(item => <EventCard key={item.id} item={item} cities={cities} labels={t} cityId={cityId}/>)}</div>
    </section>}
    {display.status === 'ready' && (regularRows.length
      ? <div className="mb-event-grid">{regularRows.map(item => <EventCard key={item.id} item={item} cities={cities} labels={t} cityId={cityId}/>)}</div>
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
