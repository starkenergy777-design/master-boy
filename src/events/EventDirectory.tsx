import {useEffect, useRef, useState} from 'react';
import {api} from '../api.js';
import {usePageRefresh} from '../pageRefresh.js';
import type {City, Language} from '../types.js';
import './eventDirectory.css';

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
  catering?: boolean | null;
};

const copy = {
  ka: {
    back: 'უკან', title: 'ღონისძიებები', intro: 'იპოვე დარბაზი ან გუნდი, რომელიც ღონისძიებას დაგიგეგმავს.',
    category: 'მომსახურების ტიპი', hall: 'დარბაზები', organizer: 'ღონისძიების ორგანიზატორები',
    city: 'ქალაქი', all: 'ყველა ქალაქი', citiesLoading: 'ქალაქები იტვირთება…', citiesError: 'ქალაქების ჩატვირთვა ვერ მოხერხდა.',
    loading: 'შედეგები იტვირთება…', error: 'შედეგების ჩატვირთვა ვერ მოხერხდა.', retry: 'ხელახლა ცდა',
    emptyHall: 'ამ არჩევანით დარბაზი ვერ მოიძებნა.', emptyOrganizer: 'ამ არჩევანით ორგანიზატორი ვერ მოიძებნა.',
    capacity: 'ტევადობა', guests: 'სტუმარი', locations: 'მომსახურების ქალაქები', address: 'მისამართი',
    catering: 'კვება ხელმისაწვდომია', price: 'ფასი', eventTypes: 'ღონისძიების ტიპები', services: 'მომსახურება',
    call: 'დარეკვა', directions: 'რუკაზე ნახვა', register: 'ბიზნესის დამატება',
    more: 'მეტის ნახვა', previousPhoto: 'წინა ფოტო', nextPhoto: 'შემდეგი ფოტო',
  },
  ru: {
    back: 'Назад', title: 'Мероприятия', intro: 'Найдите зал или команду, которая организует ваше мероприятие.',
    category: 'Тип услуги', hall: 'Залы', organizer: 'Организаторы мероприятий',
    city: 'Город', all: 'Все города', citiesLoading: 'Загружаем города…', citiesError: 'Не удалось загрузить города.',
    loading: 'Загружаем результаты…', error: 'Не удалось загрузить результаты.', retry: 'Повторить',
    emptyHall: 'По выбранным условиям залов нет.', emptyOrganizer: 'По выбранным условиям организаторов нет.',
    capacity: 'Вместимость', guests: 'чел.', locations: 'Города обслуживания', address: 'Адрес',
    catering: 'Питание доступно', price: 'Цена', eventTypes: 'Типы мероприятий', services: 'Услуги',
    call: 'Позвонить', directions: 'На карте', register: 'Добавить бизнес',
    more: 'Показать ещё', previousPhoto: 'Предыдущее фото', nextPhoto: 'Следующее фото',
  },
  en: {
    back: 'Back', title: 'Events', intro: 'Find a venue or a team to organize your event.',
    category: 'Service type', hall: 'Venues', organizer: 'Event organizers',
    city: 'City', all: 'All cities', citiesLoading: 'Loading cities…', citiesError: 'Could not load cities.',
    loading: 'Loading results…', error: 'Could not load results.', retry: 'Retry',
    emptyHall: 'No venues match your selection.', emptyOrganizer: 'No organizers match your selection.',
    capacity: 'Capacity', guests: 'guests', locations: 'Service cities', address: 'Address',
    catering: 'Catering available', price: 'Price', eventTypes: 'Event types', services: 'Services',
    call: 'Call', directions: 'View on map', register: 'Add a business',
    more: 'Show more', previousPhoto: 'Previous photo', nextPhoto: 'Next photo',
  },
} as const;
type Label = typeof copy[Language];

function photoUrl(value: string): string | null {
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

function EventCard({item, cities, labels}: {item: EventListing; cities: City[]; labels: Label}) {
  const [photoIndex, setPhotoIndex] = useState(0);
  const [failedPhotos, setFailedPhotos] = useState<string[]>([]);
  const photos = [...new Set(item.photos.map(photoUrl).filter((src): src is string => !!src && !failedPhotos.includes(src)))];
  const index = Math.min(photoIndex, photos.length - 1), src = photos[index];
  const phone = dialUrl(item.phone);
  const cityNames = item.cityIds.map(id => cities.find(city => city.id === id)?.name).filter(Boolean);
  const mapQuery = [item.address, cityNames[0]].filter(Boolean).join(', ');
  const headingId = 'event-listing-' + item.id;
  return <article className="mb-event-card" aria-labelledby={headingId}>
    {src && <div className="mb-event-photos">
      <img src={src} alt={item.title} loading="lazy" decoding="async" referrerPolicy="no-referrer"
        onError={() => setFailedPhotos(list => list.includes(src) ? list : [...list, src])}/>
      {photos.length > 1 && <div className="mb-event-photo-navigation">
        <button type="button" aria-label={labels.previousPhoto} onClick={() => setPhotoIndex((index + photos.length - 1) % photos.length)}>‹</button>
        <span aria-live="polite">{index + 1} / {photos.length}</span>
        <button type="button" aria-label={labels.nextPhoto} onClick={() => setPhotoIndex((index + 1) % photos.length)}>›</button>
      </div>}
    </div>}
    <div className="mb-event-card-content">
      <h2 id={headingId}>{item.title}</h2>
      {item.businessName && item.businessName !== item.title && <p className="mb-event-business">{item.businessName}</p>}
      <p className="mb-event-description">{item.description}</p>
      <dl>
        {cityNames.length > 0 && <div><dt>{item.kind === 'hall' ? labels.city : labels.locations}</dt><dd>{cityNames.join(', ')}</dd></div>}
        {item.kind === 'hall' && item.address && <div><dt>{labels.address}</dt><dd>{item.address}</dd></div>}
        {item.kind === 'hall' && typeof item.capacity === 'number' && item.capacity > 0 && <div><dt>{labels.capacity}</dt><dd>{item.capacity} {labels.guests}</dd></div>}
        {item.eventTypes.length > 0 && <div><dt>{labels.eventTypes}</dt><dd>{item.eventTypes.join(', ')}</dd></div>}
        {item.services.length > 0 && <div><dt>{labels.services}</dt><dd>{item.services.join(', ')}</dd></div>}
        {item.priceText && <div><dt>{labels.price}</dt><dd>{item.priceText}</dd></div>}
      </dl>
      {item.kind === 'hall' && item.catering === true && <p className="mb-event-tag">{labels.catering}</p>}
      <div className="mb-event-actions">
        {phone && <a href={phone} className="mb-event-primary" aria-label={labels.call + ': ' + item.title}>{labels.call}</a>}
        {item.kind === 'hall' && item.address && <a href={'https://www.google.com/maps/search/?' + new URLSearchParams({api: '1', query: mapQuery})}
          target="_blank" rel="noopener noreferrer">{labels.directions}</a>}
      </div>
    </div>
  </article>;
}

type Results = {
  key: string;
  status: 'loading' | 'ready' | 'error';
  listings: EventListing[];
  nextOffset: number;
  hasMore: boolean;
  pageStatus?: 'loading' | 'error';
};
type Page = {listings: EventListing[]; hasMore: boolean};
const noResults: Results = {key: '', status: 'loading', listings: [], nextOffset: 0, hasMore: false};

function getPage(kind: EventListingKind, cityId: string, offset: number, signal: AbortSignal) {
  const query = new URLSearchParams({kind});
  if (cityId) query.set('cityId', cityId);
  if (offset) query.set('offset', String(offset));
  return api.request<Page>('/events/listings?' + query, {signal});
}

type Props = {lang: Language; onBack: () => void; cities?: City[]; onRegister?: () => void};

export function EventDirectory({lang, onBack, cities: suppliedCities, onRegister}: Props) {
  const t = copy[lang];
  const refreshVersion = usePageRefresh();
  const [kind, setKind] = useState<EventListingKind>('hall');
  const [cityId, setCityId] = useState('');
  const [results, setResults] = useState<Results>(noResults);
  const paging = useRef<AbortController | null>(null);
  const [loadedCities, setLoadedCities] = useState<City[]>([]);
  const [cityState, setCityState] = useState<'loading' | 'ready' | 'error'>('loading');
  const [cityRetry, setCityRetry] = useState(0);
  const [retry, setRetry] = useState(0);
  const cities = (suppliedCities ?? loadedCities).filter(city => city.isActive);
  const queryKey = [kind, cityId, retry, refreshVersion].join(':');
  const display = results.key === queryKey ? results : noResults;

  useEffect(() => {
    if (suppliedCities !== undefined) return;
    const request = new AbortController();
    setCityState('loading');
    void api.request<City[]>('/cities', {signal: request.signal})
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
    void getPage(kind, cityId, 0, request.signal)
      .then(data => {
        if (!request.signal.aborted) setResults({
          key: queryKey, status: 'ready', listings: data.listings,
          nextOffset: data.listings.length, hasMore: data.hasMore && data.listings.length > 0,
        });
      }).catch(() => {
        if (!request.signal.aborted) setResults({...noResults, key: queryKey, status: 'error'});
      });
    return () => {
      request.abort();
      paging.current?.abort();
      paging.current = null;
    };
  }, [kind, cityId, queryKey]);

  function loadMore() {
    if (display.status !== 'ready' || !display.hasMore || paging.current) return;
    const request = new AbortController();
    paging.current = request;
    setResults(previous => previous.key === queryKey ? {...previous, pageStatus: 'loading'} : previous);
    void getPage(kind, cityId, display.nextOffset, request.signal)
      .then(data => {
        if (request.signal.aborted) return;
        setResults(previous => {
          if (previous.key !== queryKey) return previous;
          const rows = new Map(previous.listings.map(row => [row.id, row]));
          for (const row of data.listings) if (!rows.has(row.id)) rows.set(row.id, row);
          return {...previous, listings: [...rows.values()], nextOffset: previous.nextOffset + data.listings.length,
            hasMore: data.hasMore && data.listings.length > 0, pageStatus: undefined};
        });
      }).catch(() => {
        if (!request.signal.aborted) setResults(previous => previous.key === queryKey ? {...previous, pageStatus: 'error'} : previous);
      }).finally(() => { if (paging.current === request) paging.current = null; });
  }

  return <section className="mb-event-directory" aria-labelledby="mb-event-directory-title">
    <header className="mb-event-header">
      <div className="mb-event-header-nav">
        <button type="button" onClick={onBack}>{t.back}</button>
        {onRegister && <button type="button" onClick={onRegister}>{t.register}</button>}
      </div>
      <h1 id="mb-event-directory-title">{t.title}</h1>
      <p>{t.intro}</p>
    </header>
    <div className="mb-event-filters">
      <div className="mb-event-kinds" role="group" aria-label={t.category}>
        {(['hall', 'organizer'] as const).map(option => <button key={option} type="button"
          aria-pressed={kind === option} onClick={() => setKind(option)}>{t[option]}</button>)}
      </div>
      <label className="mb-event-city">{t.city}
        <select value={cityId} onChange={event => setCityId(event.target.value)}>
          <option value="">{t.all}</option>
          {cities.map(city => <option key={city.id} value={city.id}>{city.name}</option>)}
        </select>
      </label>
      {suppliedCities === undefined && cityState === 'loading' && <p role="status">{t.citiesLoading}</p>}
      {suppliedCities === undefined && cityState === 'error' && <div className="mb-event-status" role="alert">
        <p>{t.citiesError}</p><button type="button" onClick={() => setCityRetry(value => value + 1)}>{t.retry}</button>
      </div>}
    </div>
    {display.status === 'loading' && <p className="mb-event-status" role="status">{t.loading}</p>}
    {display.status === 'error' && <div className="mb-event-status" role="alert">
      <p>{t.error}</p><button type="button" onClick={() => setRetry(value => value + 1)}>{t.retry}</button>
    </div>}
    {display.status === 'ready' && (display.listings.length
      ? <div className="mb-event-grid">{display.listings.map(item => <EventCard key={item.id} item={item} cities={cities} labels={t}/>)}</div>
      : <p className="mb-event-status" role="status">{kind === 'hall' ? t.emptyHall : t.emptyOrganizer}</p>)}
    {display.status === 'ready' && display.hasMore && <div className="mb-event-actions">
      {display.pageStatus === 'error' && <p role="alert">{t.error}</p>}
      <button type="button" disabled={display.pageStatus === 'loading'} onClick={loadMore}>
        {display.pageStatus === 'loading' ? t.loading : display.pageStatus === 'error' ? t.retry : t.more}
      </button>
    </div>}
  </section>;
}
