import type { Language } from '../src/types.js';
import { professionSeo } from './professionSeo.js';

type Copy = { also: string; service: string; ask: string };
// Human-readable service synonyms share one canonical page per language.
const localized: Record<string, { ru: [string, string]; en: [string, string] }> = {
  "prof-plumber": {
    "ru": [
      "Сантехник, сантехника, ремонт труб и смесителей",
      "Монтаж и ремонт водопроводных труб, смесителей, раковин и сантехники."
    ],
    "en": [
      "Plumber, plumbing services, water pipe and tap repair",
      "Installation and repair of water pipes, taps, sinks and bathroom plumbing."
    ]
  },
  "prof-electrician": {
    "ru": [
      "Электрик, электромонтаж, ремонт проводки и розеток",
      "Монтаж и ремонт проводки, розеток, освещения и подключений электроприборов."
    ],
    "en": [
      "Electrician, electrical services, wiring and socket repair",
      "Installation and repair of wiring, sockets, lighting and electrical appliance connections."
    ]
  },
  "prof-ac": {
    "ru": [
      "Мастер кондиционеров, установка, чистка и ремонт кондиционера",
      "Установка, чистка и диагностика неисправностей кондиционеров."
    ],
    "en": [
      "AC technician, air conditioning installation, cleaning and repair",
      "Air conditioner installation, cleaning and fault diagnosis."
    ]
  },
  "prof-carpenter": {
    "ru": [
      "Плотник, мебельщик, сборка и ремонт мебели",
      "Сборка и ремонт мебели, изготовление и ремонт деревянных изделий."
    ],
    "en": [
      "Carpenter, furniture fitter, furniture assembly and repair",
      "Furniture assembly and repair, and work on wooden fittings."
    ]
  },
  "prof-painter": {
    "ru": [
      "Маляр, малярные работы, покраска стен и потолков",
      "Подготовка и покраска стен, потолков и других согласованных поверхностей."
    ],
    "en": [
      "Painter, decorator, interior painting, wall and ceiling painting",
      "Preparation and painting of walls, ceilings and other agreed surfaces."
    ]
  },
  "prof-tiler": {
    "ru": [
      "Плиточник, укладка кафеля, облицовка стен и пола плиткой",
      "Укладка и ремонт плитки на стенах, полах и в ванных комнатах."
    ],
    "en": [
      "Tiler, tile installer, wall and floor tiling",
      "Installation and repair of wall, floor and bathroom tiles."
    ]
  },
  "prof-locksmith": {
    "ru": [
      "Замочный мастер, слесарь по замкам, замена и ремонт замков",
      "Установка, замена и ремонт замков и их механизмов."
    ],
    "en": [
      "Locksmith, lock replacement, lock installation and repair",
      "Installation, replacement and repair of locks and locking mechanisms."
    ]
  },
  "prof-heating": {
    "ru": [
      "Мастер по котлам отопления, диагностика и ремонт котла",
      "Установка, диагностика и ремонт отопительных котлов."
    ],
    "en": [
      "Heating boiler technician, boiler servicing and boiler repair",
      "Heating boiler installation, fault diagnosis and repair."
    ]
  },
  "prof-demolition-drill": {
    "ru": [
      "Демонтаж перфоратором, демонтажные работы",
      "Демонтаж согласованных поверхностей и подготовительные строительные работы."
    ],
    "en": [
      "Demolition worker, demolition services, hammer drill demolition",
      "Demolition of agreed surfaces and preparatory building work."
    ]
  },
  "prof-waste-removal": {
    "ru": [
      "Вывоз мусора, вывоз строительного мусора и отходов ремонта",
      "Сбор и перевозка строительных и других согласованных отходов."
    ],
    "en": [
      "Waste removal, rubbish removal, construction debris removal",
      "Collection and transport of construction waste and other agreed rubbish."
    ]
  },
  "prof-gas-water-heater": {
    "ru": [
      "Мастер по газовым колонкам, ремонт газового водонагревателя",
      "Диагностика и ремонт газовых водонагревателей специалистом соответствующей квалификации."
    ],
    "en": [
      "Gas water heater technician, gas water heater repair and servicing",
      "Diagnosis and repair of gas water heaters by an appropriately qualified specialist."
    ]
  },
  "prof-sewer-cleaning": {
    "ru": [
      "Канализация, прочистка канализации, устранение засоров, прочистка труб, вызов сантехника для устранения засора",
      "Кто прочистит канализацию? Если засорился унитаз или вода не уходит из раковины, уточните у мастера стоимость прочистки труб и выезда на дом."
    ],
    "en": [
      "Drain cleaning, sewer cleaning, blocked drains, drain unblocking, plumbing services for clogged drains",
      "Need someone to unclog a drain? If your kitchen sink won’t drain or your toilet is blocked, ask the plumber about sewer line cleaning and call-out fees."
    ]
  },
  "prof-drywall": {
    "ru": [
      "Мастер по гипсокартону, монтаж перегородок и потолков",
      "Монтаж гипсокартонных перегородок, потолков и других согласованных конструкций."
    ],
    "en": [
      "Drywall installer, plasterboard installation, partitions and ceilings",
      "Installation of plasterboard partitions, ceilings and other agreed structures."
    ]
  },
  "prof-stretch-ceiling": {
    "ru": [
      "Натяжные потолки, монтаж и установка натяжного потолка",
      "Замер и монтаж натяжных потолков с учётом расположения освещения."
    ],
    "en": [
      "Stretch ceiling installer, stretch ceiling installation",
      "Measurement and installation of stretch ceilings with provision for lighting."
    ]
  },
  "prof-plasterer": {
    "ru": [
      "Штукатур, штукатурные работы, штукатурка стен и потолков",
      "Подготовка и оштукатуривание стен и потолков перед отделкой."
    ],
    "en": [
      "Plasterer, plastering services, wall and ceiling plastering",
      "Preparation and plastering of walls and ceilings before finishing."
    ]
  },
  "prof-masonry": {
    "ru": [
      "Каменщик, строитель, кладка камня и строительных блоков",
      "Кладка камня и строительных блоков по проекту и согласованным условиям."
    ],
    "en": [
      "Mason, bricklayer, stone and block masonry",
      "Stone and block masonry according to the project and agreed working conditions."
    ]
  },
  "prof-window-door": {
    "ru": [
      "Мастер по дверям и окнам, установка, регулировка и ремонт",
      "Установка, регулировка и ремонт дверей и окон."
    ],
    "en": [
      "Door and window installer, door fitting, window adjustment and repair",
      "Installation, adjustment and repair of doors and windows."
    ]
  },
  "prof-door-lock": {
    "ru": [
      "Мастер по дверям и замкам, регулировка дверей и ремонт замков",
      "Подгонка дверей, установка замков и ремонт дверных механизмов."
    ],
    "en": [
      "Door and lock specialist, door adjustment and lock repair",
      "Door fitting, lock installation and repair of door mechanisms."
    ]
  },
  "prof-cctv-alarm": {
    "ru": [
      "Видеонаблюдение, установка камер, охранная сигнализация",
      "Монтаж и проверка камер видеонаблюдения и охранной сигнализации."
    ],
    "en": [
      "CCTV installer, security camera installation, alarm technician",
      "Installation and testing of CCTV cameras and alarm systems."
    ]
  },
  "prof-welder": {
    "ru": [
      "Сварщик, электросварщик, сварочные работы по металлу",
      "Сварка металлических деталей и конструкций в согласованных условиях."
    ],
    "en": [
      "Welder, metal welding, welding services",
      "Welding of metal parts and structures under agreed working conditions."
    ]
  },
  "prof-house-cleaning": {
    "ru": [
      "Уборка дома, клининг, уборка после ремонта",
      "Уборка жилых помещений и согласованных поверхностей после ремонта."
    ],
    "en": [
      "House cleaning, home cleaner, cleaning services, post-renovation cleaning",
      "Cleaning homes and agreed surfaces after renovation work."
    ]
  },
  "prof-apartment-renovation": {
    "ru": [
      "Полный ремонт квартиры, комплексный ремонт, ремонтные работы",
      "Комплексные ремонтные работы в квартире по согласованному проекту."
    ],
    "en": [
      "Apartment renovation, complete refurbishment, home renovation",
      "Complete apartment renovation according to an agreed project."
    ]
  },
  "prof-house-construction": {
    "ru": [
      "Строительство дома, строительная бригада, строительные работы",
      "Строительство дома по проекту, разрешениям и согласованному объёму работ."
    ],
    "en": [
      "House construction, home builder, building contractor",
      "House construction according to the project, permits and agreed scope of work."
    ]
  },
  "prof-stairwell-cleaning": {
    "ru": [
      "Уборка подъездов, уборка лестниц и лестничных клеток",
      "Уборка лестниц, площадок и согласованных общих помещений."
    ],
    "en": [
      "Stairwell cleaning, staircase cleaning, communal area cleaning",
      "Cleaning stairs, landings and agreed shared spaces."
    ]
  },
  "prof-day-labourer": {
    "ru": [
      "Разнорабочий, подёнщик, рабочий на день, подсобный рабочий",
      "Согласованные подсобные и физические работы с подённой оплатой."
    ],
    "en": [
      "Day labourer, day laborer, general labourer, manual labour",
      "Agreed manual and general assistance work paid by the day."
    ]
  },
  "prof-tile-laying": {
    "ru": [
      "Укладка плитки, плиточник, облицовка кафелем",
      "Облицовка полов и стен керамической и другой согласованной плиткой."
    ],
    "en": [
      "Tile laying, tiling, tile installation, floor and wall tiles",
      "Fitting ceramic and other agreed tiles to floors and walls."
    ]
  },
  "prof-painting": {
    "ru": [
      "Маляр, малярные работы, покраска стен и потолков",
      "Подготовка и окрашивание стен, потолков и других согласованных поверхностей."
    ],
    "en": [
      "Painter, decorator, painting services, wall and ceiling painting",
      "Preparation and painting of walls, ceilings and other agreed surfaces."
    ]
  },
  "prof-thermal-insulation": {
    "ru": [
      "Теплоизоляция, утепление дома, фасада, крыши и стен",
      "Утепление стен, фасадов, крыш и полов."
    ],
    "en": [
      "Thermal insulation, home insulation, roof and wall insulation",
      "Thermal insulation for walls, façades, roofs and floors."
    ]
  },
  "prof-metal-plastic": {
    "ru": [
      "Металлопластиковые окна и двери, установка, регулировка и ремонт окон",
      "Монтаж, регулировка и ремонт металлопластиковых окон и дверей."
    ],
    "en": [
      "uPVC windows and doors, window installation, adjustment and repair",
      "Installation, adjustment and repair of uPVC windows and doors."
    ]
  },
  "prof-flooring": {
    "ru": [
      "Напольные покрытия, укладка ламината и паркета, ремонт пола",
      "Укладка и ремонт напольных покрытий, включая ламинат и паркет."
    ],
    "en": [
      "Flooring, laminate installation, parquet flooring, floor repair",
      "Installation and repair of floor coverings, including laminate and parquet."
    ]
  },
  "prof-gas-heater": {
    "ru": [
      "Газовые обогреватели, ремонт и обслуживание газовых обогревателей",
      "Диагностика, ремонт и техническое обслуживание газовых обогревателей."
    ],
    "en": [
      "Gas heaters, gas heater repair, gas heater servicing",
      "Diagnosis, repair and maintenance of gas space heaters."
    ]
  },
  "prof-refrigerator": {
    "ru": [
      "Ремонт холодильников, мастер по холодильникам, диагностика холодильника",
      "Диагностика, ремонт и техническое обслуживание холодильников."
    ],
    "en": [
      "Refrigerator repair, fridge repair, refrigerator technician",
      "Diagnosis, repair and maintenance of refrigerators."
    ]
  }
};

export function getProfessionSeo(id: string, lang: Language): Copy | undefined {
  const source = professionSeo[id];
  if (!source) return undefined;
  if (lang === 'ka') return source;
  const copy = localized[id]?.[lang];
  if (!copy) return undefined;
  return { also: copy[0], service: copy[1], ask: lang === 'ru'
    ? 'Перед началом работ согласуйте объём, необходимые материалы, стоимость, сроки и условия безопасности.'
    : 'Before work begins, agree on the scope, materials, price, timing and safety requirements.' };
}
