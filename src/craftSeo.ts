import type { Language, CraftsmanPublic } from './types.js';

// Existing Georgian URLs stay canonical; translated directory pages use stable prefixes.
export function localizedCraftPath(path: string, lang: Language): string {
  const base = path.replace(/^\/(?:en|ru)(?=\/)/, '');
  return (/^\/(?:profesiebi|xelosnebi|xelosani)\//.test(base)||base==='/holiday-rentals'||base==='/restaurants') && lang !== 'ka' ? `/${lang}${base}` : base;
}

export function profilePath(c:Pick<CraftsmanPublic,'id'|'professionId'|'isAdditionalProfession'>){
  const suffix=c.isAdditionalProfession?'?professionId='+encodeURIComponent(c.professionId):'';
  return '/xelosani/'+encodeURIComponent(c.id)+suffix;
}

export const craftSeoLanguages = ['ka', 'ru', 'en'] as const;
export const sewerPlumberQuery: Record<Language, string> = {
  ka: 'კანალიზაცია გაიჭედა ან წყალი აღარ გადის? სანტექნიკოსი გჭირდებათ?',
  ru: 'Засорилась канализация или не уходит вода? Нужен сантехник?',
  en: 'Need a plumber for a blocked drain?',
};
export function localService(trade: string, city: string, lang: Language) {
  if (lang === 'ka') return trade + ' ' + city.replace(/ი$/, '') + 'ში';
  if (lang === 'ru') return trade + ' в ' + (city === 'Сванетия' ? 'Сванетии' : city);
  return trade + ' in ' + city;
}

export function sewerServiceLabel(lang: Language, city?: string) {
  const trade = {ka: 'კანალიზაციის გაწმენდა', ru: 'Прочистка канализации', en: city ? 'Drain and sewer cleaning' : 'Sewer cleaning'}[lang];
  return city ? localService(trade, city, lang) : trade;
}

export function serviceInCity(id: string, trade: string, city: string, lang: Language) {
  return id === 'prof-sewer-cleaning' ? sewerServiceLabel(lang, city) : localService(trade, city, lang);
}

// Describe jobs to ask about, without promising that every provider does them.
export function serviceQuestion(id: string, lang: Language) {
  const questions: Record<string, Record<Language, string>> = {
    'prof-electrician': {
      ka: 'ელექტრიკი გჭირდებათ? უთხარით, როზეტი არ მუშაობს, შუქი გაითიშა თუ ახალი გაყვანილობის მონტაჟი გსურთ.',
      ru: 'Нужен электрик? Уточните, не работает ли розетка, пропал свет или нужно проложить проводку.',
      en: 'Need an electrician? Explain whether you have a faulty socket, a power outage or a wiring project.',
    },
    'prof-plumber': {
      ka: 'სანტექნიკი გჭირდებათ? აღწერეთ, სად ჟონავს წყალი ან რომელი მილია გაჭედილი.',
      ru: 'Нужен сантехник? Уточните, где протекает вода или в какой трубе засор.',
      en: 'Looking for a plumber? Describe where the leak is or which drain is blocked.',
    },
    'prof-painting': {
      ka: 'მღებავი გჭირდებათ? შეათანხმეთ კედლებისა და ჭერის ფართობი, ზედაპირის მომზადება და შეღებვის ფასი.',
      ru: 'Нужен маляр? Уточните площадь стен и потолков, подготовку поверхностей и стоимость покраски.',
      en: 'Looking for a painter? Ask about surface preparation and the price for painting your walls or ceilings.',
    },
  };
  return questions[id]?.[lang];
}

export type DirectoryContact = {
  href: string; name: string; city: string; top: boolean; phone?: string;
};

export const sewerDirectoryIntro: Record<Language, string> = {
  ka: 'კანალიზაცია გაიჭედა და სანტექნიკოსი გჭირდებათ? შეარჩიეთ კანალიზაციის გაწმენდის სპეციალისტი და დაურეკეთ მითითებულ ნომერზე. ჰკითხეთ, ემსახურება თუ არა თქვენს მისამართს და რა ღირს გამოძახება.',
  ru: 'Засорилась канализация и нужен сантехник? Выберите специалиста по прочистке канализации и позвоните по указанному номеру. Уточните, выезжает ли мастер по вашему адресу и сколько стоит вызов.',
  en: 'Need a plumber for sewer cleaning? Call a specialist about blocked drains or sewers. Ask whether they cover your address and what they charge for a call-out.',
};

export const sewerCleaningIntro: Record<Language, string> = {
  ka: `${sewerPlumberQuery.ka} ჰკითხეთ სპეციალისტს, რა ღირს კანალიზაციის მილების გაწმენდა, საჭიროა თუ არა ელექტრო ტროსი ან წყლის ჭავლი და შედის თუ არა ფასში გამოძახება.`,
  ru: `${sewerPlumberQuery.ru} Уточните цену прочистки канализации, входит ли в неё выезд и нужен ли трос или промывка водой под давлением.`,
  en: `${sewerPlumberQuery.en} Ask about the cost of drain and sewer cleaning, call-out fees and whether blocked sewers need a drain snake or water jetting.`,
};

export const craftSeoCopy = {
  "ka": {
    "citiesTitle": "ხელოსნები ქალაქების მიხედვით",
    "top15Hint": "ქალაქის გვერდზე ნახავთ ამ კატეგორიის მოქმედ TOP 15 ხელოსნებსა და სხვა აქტიურ პროფილებს. TOP 15-ის შემადგენლობა მიმდინარე წევრობების მიხედვით განახლდება.",
    "brand": "მასტერ ბოი",
    "find": "მოძებნეთ ხელოსანი ქალაქისა და პროფესიის მიხედვით საქართველოში.",
    "choose": "აირჩიეთ ქალაქი და შეამოწმეთ ხელმისაწვდომი ხელოსნები. შედეგები აქტიური პროფილების მიხედვით განახლდება.",
    "empty": "ამ პროფესიაში ამჟამად აქტიური ხელოსნის პროფილი არ არის გამოქვეყნებული.",
    "directory": "ხელოსნების პროფესიები",
    "languages": "გვერდის ენა",
    "other": "ხელმისაწვდომი ქალაქები",
    "related": "მსგავსი პროფესიები",
    "synonyms": "მომსახურება ასევე ცნობილია როგორც",
    "missing": "გვერდი ვერ მოიძებნა"
  },
  "ru": {
    "citiesTitle": "Мастера по городам",
    "top15Hint": "На странице города доступны действующие мастера TOP 15 этой категории и другие активные профили. Состав TOP 15 обновляется по текущим размещениям.",
    "brand": "Master Boy",
    "find": "Найдите мастера в Грузии по городу и профессии.",
    "choose": "Выберите город и проверьте доступных мастеров. Список обновляется по активным профилям.",
    "empty": "Сейчас по этой профессии нет опубликованных активных профилей.",
    "directory": "Профессии мастеров",
    "languages": "Язык страницы",
    "other": "Доступные города",
    "related": "Похожие профессии",
    "synonyms": "Другие названия услуги",
    "missing": "Страница не найдена"
  },
  "en": {
    "citiesTitle": "Tradespeople by city",
    "top15Hint": "Each city page shows current TOP 15 tradespeople in this category and other active profiles. TOP 15 availability reflects current memberships.",
    "brand": "Master Boy",
    "find": "Find a tradesperson in Georgia by city and profession.",
    "choose": "Choose a city and check available tradespeople. Results reflect currently active profiles.",
    "empty": "There are currently no published active profiles for this profession.",
    "directory": "Trades and services",
    "languages": "Page language",
    "other": "Available cities",
    "related": "Related services",
    "synonyms": "Also known as",
    "missing": "Page not found"
  }
};

// Derive crawlable city links only from the same public results shown to visitors.
export function craftSeoCities(profiles: Pick<CraftsmanPublic, 'cityId' | 'cityName' | 'isTop15'>[], lang: Language) {
  const cities = new Map<string, { id: string; name: string; hasTop15: boolean }>();
  for (const profile of profiles) {
    const city = cities.get(profile.cityId);
    if (city) city.hasTop15 ||= !!profile.isTop15;
    else cities.set(profile.cityId, { id: profile.cityId, name: profile.cityName, hasTop15: !!profile.isTop15 });
  }
  return [...cities.values()].sort((a, b) => a.name.localeCompare(b.name, lang));
}
