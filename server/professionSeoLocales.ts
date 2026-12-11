import type { Language } from '../src/types.js';
import { professionSeo } from './professionSeo.js';

type Copy = { also: string; service: string; ask: string };
// Human-readable service synonyms share one canonical page per language.
const localized: Record<string, { ru: [string, string]; en: [string, string] }> = {
  "prof-plumber": {
    "ru": [
      "Сантехник, сантехника, ремонт водопровода",
      "Монтаж и ремонт водопроводных труб, смесителей, раковин и сантехники."
    ],
    "en": [
      "Plumber, plumbing, water pipe repair",
      "Installation and repair of water pipes, taps, sinks and bathroom plumbing."
    ]
  },
  "prof-electrician": {
    "ru": [
      "Электрик, электромонтаж, ремонт проводки",
      "Монтаж и ремонт проводки, розеток, освещения и подключений электроприборов."
    ],
    "en": [
      "Electrician, electrical installation, wiring repair",
      "Installation and repair of wiring, sockets, lighting and electrical appliance connections."
    ]
  },
  "prof-ac": {
    "ru": [
      "Мастер кондиционеров, установка и чистка кондиционера",
      "Установка, чистка и диагностика неисправностей кондиционеров."
    ],
    "en": [
      "AC technician, air conditioning installation and repair",
      "Air conditioner installation, cleaning and fault diagnosis."
    ]
  },
  "prof-carpenter": {
    "ru": [
      "Плотник, мебельщик, сборка мебели",
      "Сборка и ремонт мебели, изготовление и ремонт деревянных изделий."
    ],
    "en": [
      "Carpenter, furniture assembly and repair",
      "Furniture assembly and repair, and work on wooden fittings."
    ]
  },
  "prof-painter": {
    "ru": [
      "Маляр, покраска стен, малярные работы",
      "Подготовка и покраска стен, потолков и других согласованных поверхностей."
    ],
    "en": [
      "Painter, decorator, wall painting",
      "Preparation and painting of walls, ceilings and other agreed surfaces."
    ]
  },
  "prof-tiler": {
    "ru": [
      "Плиточник, укладка кафеля и плитки",
      "Укладка и ремонт плитки на стенах, полах и в ванных комнатах."
    ],
    "en": [
      "Tiler, tile installation, wall and floor tiling",
      "Installation and repair of wall, floor and bathroom tiles."
    ]
  },
  "prof-locksmith": {
    "ru": [
      "Слесарь по замкам, замочный мастер",
      "Установка, замена и ремонт замков и их механизмов."
    ],
    "en": [
      "Locksmith, lock installation and repair",
      "Installation, replacement and repair of locks and locking mechanisms."
    ]
  },
  "prof-heating": {
    "ru": [
      "Мастер по котлам отопления, ремонт котла",
      "Установка, диагностика и ремонт отопительных котлов."
    ],
    "en": [
      "Heating boiler technician, boiler repair",
      "Heating boiler installation, fault diagnosis and repair."
    ]
  },
  "prof-demolition-drill": {
    "ru": [
      "Демонтаж перфоратором, демонтажные работы",
      "Демонтаж согласованных поверхностей и подготовительные строительные работы."
    ],
    "en": [
      "Demolition worker, hammer drill demolition",
      "Demolition of agreed surfaces and preparatory building work."
    ]
  },
  "prof-waste-removal": {
    "ru": [
      "Вывоз мусора, вывоз строительного мусора",
      "Сбор и перевозка строительных и других согласованных отходов."
    ],
    "en": [
      "Waste removal, construction rubbish removal",
      "Collection and transport of construction waste and other agreed rubbish."
    ]
  },
  "prof-gas-water-heater": {
    "ru": [
      "Мастер по газовым колонкам, ремонт колонки",
      "Диагностика и ремонт газовых водонагревателей специалистом соответствующей квалификации."
    ],
    "en": [
      "Gas water heater technician, gas boiler servicing",
      "Diagnosis and repair of gas water heaters by an appropriately qualified specialist."
    ]
  },
  "prof-sewer-cleaning": {
    "ru": [
      "Прочистка канализации, устранение засоров",
      "Прочистка засорившихся труб и диагностика проблем с отводом воды."
    ],
    "en": [
      "Drain cleaning, sewer cleaning, blocked drain service",
      "Cleaning blocked pipes and investigating drainage problems."
    ]
  },
  "prof-drywall": {
    "ru": [
      "Мастер по гипсокартону, монтаж гипсокартона",
      "Монтаж гипсокартонных перегородок, потолков и других согласованных конструкций."
    ],
    "en": [
      "Drywall installer, plasterboard installation",
      "Installation of plasterboard partitions, ceilings and other agreed structures."
    ]
  },
  "prof-stretch-ceiling": {
    "ru": [
      "Мастер по натяжным потолкам, монтаж потолка",
      "Замер и монтаж натяжных потолков с учётом расположения освещения."
    ],
    "en": [
      "Stretch ceiling installer, ceiling installation",
      "Measurement and installation of stretch ceilings with provision for lighting."
    ]
  },
  "prof-plasterer": {
    "ru": [
      "Штукатур, штукатурка стен",
      "Подготовка и оштукатуривание стен и потолков перед отделкой."
    ],
    "en": [
      "Plasterer, wall plastering, rendering",
      "Preparation and plastering of walls and ceilings before finishing."
    ]
  },
  "prof-masonry": {
    "ru": [
      "Каменщик, кладка камня и блоков",
      "Кладка камня и строительных блоков по проекту и согласованным условиям."
    ],
    "en": [
      "Mason, bricklayer, stone and block masonry",
      "Stone and block masonry according to the project and agreed working conditions."
    ]
  },
  "prof-window-door": {
    "ru": [
      "Мастер по дверям и окнам, установка и ремонт",
      "Установка, регулировка и ремонт дверей и окон."
    ],
    "en": [
      "Door and window installer, window repair",
      "Installation, adjustment and repair of doors and windows."
    ]
  },
  "prof-door-lock": {
    "ru": [
      "Мастер по дверям и замкам, ремонт дверного замка",
      "Подгонка дверей, установка замков и ремонт дверных механизмов."
    ],
    "en": [
      "Door and lock specialist, door lock repair",
      "Door fitting, lock installation and repair of door mechanisms."
    ]
  },
  "prof-cctv-alarm": {
    "ru": [
      "Видеонаблюдение, установка камер и сигнализации",
      "Монтаж и проверка камер видеонаблюдения и охранной сигнализации."
    ],
    "en": [
      "CCTV installer, security cameras, alarm technician",
      "Installation and testing of CCTV cameras and alarm systems."
    ]
  },
  "prof-welder": {
    "ru": [
      "Сварщик, электросварщик, сварочные работы",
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
      "House cleaning, home cleaner, post-renovation cleaning",
      "Cleaning homes and agreed surfaces after renovation work."
    ]
  },
  "prof-apartment-renovation": {
    "ru": [
      "Полный ремонт квартиры, комплексный ремонт",
      "Комплексные ремонтные работы в квартире по согласованному проекту."
    ],
    "en": [
      "Apartment renovation, full refurbishment",
      "Complete apartment renovation according to an agreed project."
    ]
  },
  "prof-house-construction": {
    "ru": [
      "Строительство дома, строительная бригада",
      "Строительство дома по проекту, разрешениям и согласованному объёму работ."
    ],
    "en": [
      "House construction, home builder, building contractor",
      "House construction according to the project, permits and agreed scope of work."
    ]
  },
  "prof-stairwell-cleaning": {
    "ru": [
      "Уборка подъездов, уборка лестничных клеток",
      "Уборка лестниц, площадок и согласованных общих помещений."
    ],
    "en": [
      "Stairwell cleaning, communal area cleaning",
      "Cleaning stairs, landings and agreed shared spaces."
    ]
  },
  "prof-day-labourer": {
    "ru": [
      "Разнорабочий, подёнщик, рабочий на день",
      "Согласованные подсобные и физические работы с подённой оплатой."
    ],
    "en": [
      "Day labourer, day laborer, general labourer",
      "Agreed manual and general assistance work paid by the day."
    ]
  },
  "prof-tile-laying": {
    "ru": [
      "Укладка плитки, плиточник, облицовка кафелем",
      "Облицовка полов и стен керамической и другой согласованной плиткой."
    ],
    "en": [
      "Tile laying, tiling, tile installer",
      "Fitting ceramic and other agreed tiles to floors and walls."
    ]
  },
  "prof-painting": {
    "ru": [
      "Маляр, покраска стен и потолков",
      "Подготовка и окрашивание стен, потолков и других согласованных поверхностей."
    ],
    "en": [
      "Painter, painting services, decorating",
      "Preparation and painting of walls, ceilings and other agreed surfaces."
    ]
  },
  "prof-thermal-insulation": {
    "ru": [
      "Теплоизоляция, утепление фасада, утепление крыши",
      "Утепление стен, фасадов, крыш и полов."
    ],
    "en": [
      "Thermal insulation, insulation installer, roof and wall insulation",
      "Thermal insulation for walls, façades, roofs and floors."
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
