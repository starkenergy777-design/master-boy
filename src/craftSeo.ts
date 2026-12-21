import type { Language, CraftsmanPublic } from './types.js';

// Existing Georgian URLs stay canonical; translated directory pages use stable prefixes.
export function localizedCraftPath(path: string, lang: Language): string {
  const base = path.replace(/^\/(?:en|ru)(?=\/)/, '');
  return /^\/(?:profesiebi|xelosnebi|xelosani)\//.test(base) && lang !== 'ka' ? `/${lang}${base}` : base;
}

export const craftSeoLanguages = ['ka', 'ru', 'en'] as const;
export const sewerCleaningIntro: Record<Language, string> = {
  ka: 'თუ კანალიზაცია გაიჭედა ან წყალი აღარ გადის, აქ შეგიძლიათ იპოვოთ კანალიზაციის გაწმენდის სპეციალისტები და დაუკავშირდეთ მათ მითითებულ საჯარო ნომრებზე.',
  ru: 'Если засорилась канализация или не уходит вода, здесь можно найти специалистов по прочистке канализации и позвонить им по указанным номерам.',
  en: 'If a drain backs up, find drain and sewer cleaning specialists who clear blocked drains and sewers. Call them using the listed numbers.',
};

// Keep the Tbilisi category's visible headings and search copy consistent on server and client.
export const tbilisiSewerSeo: Record<Language, { heading: string; intro: string }> = {
  ka: {
    heading: 'კანალიზაციის გაწმენდა თბილისში',
    intro: 'გაჭედილი კანალიზაცია გაქვთ? მოძებნეთ კანალიზაციის ხელოსანი თბილისში. თუ მილების გაწმენდა გჭირდებათ, შეადარეთ სპეციალისტების პროფილები და დაურეკეთ მათ მითითებულ საჯარო ნომრებზე.',
  },
  ru: {
    heading: 'Прочистка канализации в Тбилиси',
    intro: 'Засорилась канализация или нужна прочистка труб? Найдите мастера по прочистке канализации в Тбилиси. Сравните профили и звоните специалистам по указанным номерам.',
  },
  en: {
    heading: 'Drain and sewer cleaning in Tbilisi',
    intro: 'Blocked drain or backed-up sewer? Find sewer cleaning specialists in Tbilisi for blocked drains and sewers. Compare profiles and call specialists using their listed numbers.',
  },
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
