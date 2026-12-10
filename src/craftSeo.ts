import type { Language } from './types.js';

// Existing Georgian URLs stay canonical; translated directory pages use stable prefixes.
export function localizedCraftPath(path: string, lang: Language): string {
  const base = path.replace(/^\/(?:en|ru)(?=\/)/, '');
  return /^\/(?:profesiebi|xelosnebi|xelosani)\//.test(base) && lang !== 'ka' ? `/${lang}${base}` : base;
}

export const craftSeoLanguages = ['ka', 'ru', 'en'] as const;
export const craftSeoCopy = {
  "ka": {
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
