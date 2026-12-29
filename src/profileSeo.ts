import type { Language } from './types.js';
import { localService, sewerPlumberQuery } from './craftSeo.js';

// A trade's examples are questions for the customer to clarify, never offers by an individual.
const examples: Record<string, Record<Language, readonly string[]>> = {
  'prof-plumber': {
    ka: ["ონკანის შეკეთება", "წყლის მილის შეცვლა", "გაჟონვის შეჩერება", "ნიჟარის მონტაჟი", "უნიტაზის დაყენება", "სიფონის შეცვლა", "საშხაპის მოწყობა", "წყლის გაყვანილობა", "შემრევის მონტაჟი"],
    ru: ["ремонт крана", "замена труб", "устранение протечки", "установка раковины", "монтаж унитаза", "замена сифона", "установка душа", "разводка воды", "монтаж смесителя"],
    en: ["tap repair", "water pipe replacement", "leak repair", "sink installation", "toilet fitting", "sink trap replacement", "shower installation", "bathroom plumbing", "mixer tap fitting"],
  },
  'prof-electrician': {
    ka: ["ელექტროგაყვანილობის მონტაჟი", "როზეტის შეცვლა", "ჩამრთველის შეკეთება", "ჭაღის დაკიდება", "განათების მონტაჟი", "ელექტროფარის აწყობა", "ავტომატის შეცვლა", "მოკლე ჩართვის დიაგნოსტიკა", "დამიწების შემოწმება"],
    ru: ["монтаж проводки", "замена розетки", "ремонт выключателя", "установка люстры", "монтаж освещения", "сборка электрощита", "замена автомата", "поиск короткого замыкания", "проверка заземления"],
    en: ["house wiring", "socket replacement", "light switch repair", "chandelier installation", "lighting installation", "electrical panel fitting", "circuit breaker replacement", "short circuit diagnosis", "grounding checks"],
  },
  'prof-sewer-cleaning': {
    ka: ["კანალიზაციის მილების გაწმენდა", "გაჭედილი მილის გახსნა", "ნიჟარის გაწმენდა", "უნიტაზის გაჭედვა", "აბაზანის გადინების აღდგენა", "სიფონის გაწმენდა", "სანიაღვრე მილის გაწმენდა", "კანალიზაციის სუნის მიზეზის დადგენა", "კანალიზაციის გაწმენდა აპარატით"],
    ru: ["прочистка канализационных труб", "устранение засора", "прочистка раковины", "засор унитаза", "прочистка слива ванны", "чистка сифона", "прочистка ливневой трубы", "поиск причины запаха канализации", "машинная прочистка труб"],
    en: ["sewer pipe cleaning", "blocked pipe repair", "sink unblocking", "clogged toilet", "bathtub drain cleaning", "trap cleaning", "storm drain clearing", "sewer odour investigation", "mechanical drain cleaning"],
  },
  'prof-heating': {
    ka: ["გათბობის ქვაბის შეკეთება", "ქვაბის მონტაჟი", "ქვაბის გაწმენდა", "გათბობის სისტემის დიაგნოსტიკა", "რადიატორის შეცვლა", "თერმოსტატის მონტაჟი", "ცირკულაციის ტუმბოს შეკეთება", "ქვაბის წნევის შემოწმება", "გათბობის სისტემის გამორეცხვა"],
    ru: ["ремонт котла отопления", "установка котла", "чистка котла", "диагностика отопления", "замена радиатора", "монтаж термостата", "ремонт циркуляционного насоса", "проверка давления в котле", "промывка системы отопления"],
    en: ["boiler repair", "boiler installation", "boiler cleaning", "heating diagnostics", "radiator replacement", "thermostat fitting", "circulation pump repair", "boiler pressure check", "central heating flush"],
  },
  'prof-painting': {
    ka: ["კედლების შეღებვა", "ჭერის შეღებვა", "სამღებრო სამუშაოები", "კედლის მოშპაკვლა", "ზედაპირის გახეხვა", "ძველი საღებავის მოცილება", "კედლის დაგრუნტვა", "კარის შეღებვა", "ბინის გადაღებვა"],
    ru: ["покраска стен", "покраска потолка", "малярные работы", "шпаклёвка стен", "шлифовка поверхности", "снятие старой краски", "грунтовка стен", "покраска дверей", "перекраска квартиры"],
    en: ["wall painting", "ceiling painting", "interior decorating", "wall filling", "surface sanding", "paint removal", "wall priming", "door painting", "apartment repainting"],
  },
  'prof-plasterer': {
    ka: ["კედლის შელესვა", "ჭერის შელესვა", "სალესი სამუშაოები", "კედლის გასწორება", "ფასადის შელესვა", "ბათქაშის აღდგენა", "ბზარების ამოვსება", "კუთხეების გასწორება", "ფანჯრის ღიობის შელესვა"],
    ru: ["штукатурка стен", "штукатурка потолка", "штукатурные работы", "выравнивание стен", "штукатурка фасада", "ремонт штукатурки", "заделка трещин", "выравнивание углов", "штукатурка откосов"],
    en: ["wall plastering", "ceiling plastering", "skim coating", "wall levelling", "exterior rendering", "plaster repair", "crack filling", "corner finishing", "window reveal plastering"],
  },
  'prof-masonry': {
    ka: ["ბლოკის წყობა", "აგურის წყობა", "ქვის კედლის აშენება", "ტიხრის ამოყვანა", "ღობის აშენება", "კედლის აღდგენა", "ქვით მოპირკეთება", "კარის ღიობის მოწყობა", "ქვის ნაკერების შევსება"],
    ru: ["кладка блоков", "кирпичная кладка", "строительство каменной стены", "кладка перегородок", "строительство забора", "ремонт кладки", "облицовка камнем", "устройство дверного проёма", "расшивка швов"],
    en: ["block laying", "bricklaying", "stone wall construction", "partition wall building", "masonry fencing", "masonry repair", "stone cladding", "doorway construction", "stone repointing"],
  },
  'prof-stretch-ceiling': {
    ka: ["გასაჭიმი ჭერის მონტაჟი", "ფრანგული ჭერი", "მატოვანი ჭერი", "პრიალა ჭერი", "ორნაწილიანი ჭერი", "ჭერის აზომვა", "სანათების მონტაჟი", "ფარული განათება", "გასაჭიმი ჭერის შეკეთება"],
    ru: ["монтаж натяжного потолка", "французские потолки", "матовый потолок", "глянцевый потолок", "двухуровневый потолок", "замер потолка", "установка светильников", "скрытая подсветка", "ремонт натяжного потолка"],
    en: ["stretch ceiling installation", "French stretch ceiling", "matte ceiling", "glossy ceiling", "two-level ceiling", "ceiling measurement", "spotlight fitting", "concealed lighting", "stretch ceiling repair"],
  },
  'prof-apartment-renovation': {
    ka: ["ბინის რემონტი", "რემონტი გასაღების ჩაბარებით", "შავი კარკასის რემონტი", "თეთრი კარკასის დასრულება", "აბაზანის რემონტი", "სამზარეულოს რემონტი", "კედლების მოპირკეთება", "იატაკის მოწყობა", "რემონტის ხარჯთაღრიცხვა"],
    ru: ["ремонт квартиры", "ремонт под ключ", "черновая отделка", "чистовая отделка", "ремонт ванной", "ремонт кухни", "отделка стен", "укладка пола", "смета на ремонт"],
    en: ["apartment refurbishment", "turnkey renovation", "shell renovation", "interior finishing", "bathroom renovation", "kitchen remodelling", "wall finishing", "floor installation", "renovation estimate"],
  },
  'prof-ac': {
    ka: ["კონდიციონერის მონტაჟი", "კონდიციონერის შეკეთება", "კონდიციონერის გაწმენდა", "ფილტრის შეცვლა", "ფრეონის შევსება", "გაჟონვის დიაგნოსტიკა", "გარე ბლოკის გადატანა", "დრენაჟის გაწმენდა", "კონდიციონერის დემონტაჟი"],
    ru: ["установка кондиционера", "ремонт кондиционера", "чистка кондиционера", "замена фильтра", "заправка фреоном", "поиск утечек", "перенос наружного блока", "чистка дренажа", "демонтаж кондиционера"],
    en: ["AC installation", "air conditioner repair", "AC cleaning", "filter replacement", "refrigerant recharge", "leak detection", "outdoor unit relocation", "condensate drain cleaning", "AC removal"],
  },
  'prof-carpenter': {
    ka: ["ავეჯის აწყობა", "ავეჯის შეკეთება", "კარადის დამზადება", "თაროს დაყენება", "მაგიდის დამზადება", "ხის კარის შეკეთება", "სამზარეულოს ავეჯი", "უჯრის შეკეთება", "ანჯამის შეცვლა"],
    ru: ["сборка мебели", "ремонт мебели", "изготовление шкафа", "установка полки", "столы на заказ", "ремонт деревянной двери", "кухонная мебель", "ремонт ящиков", "замена петель"],
    en: ["furniture assembly", "furniture repair", "custom wardrobes", "shelf fitting", "custom tables", "wooden door repair", "kitchen cabinets", "drawer repair", "hinge replacement"],
  },
  'prof-tiler': {
    ka: ["კაფელის დაგება", "მეტლახის დაგება", "აბაზანის მოპირკეთება", "სამზარეულოს კაფელი", "ფილების ჭრა", "მოზაიკის დაგება", "ნაკერების შევსება", "გატეხილი ფილის შეცვლა", "საშხაპის ჰიდროიზოლაცია"],
    ru: ["укладка кафеля", "напольная плитка", "облицовка ванной", "кухонный фартук", "резка плитки", "укладка мозаики", "затирка швов", "замена треснувшей плитки", "гидроизоляция душевой"],
    en: ["ceramic tiling", "floor tiling", "bathroom tiling", "kitchen backsplash", "tile cutting", "mosaic installation", "tile grouting", "broken tile replacement", "shower waterproofing"],
  },
  'prof-locksmith': {
    ka: ["საკეტის შეცვლა", "საკეტის შეკეთება", "საკეტის მონტაჟი", "ცილინდრის შეცვლა", "კარის სახელურის შეკეთება", "საკეტის რეგულირება", "ჩასაშენებელი საკეტი", "დამატებითი საკეტი", "ელექტრონული საკეტის დაყენება"],
    ru: ["замена замка", "ремонт замка", "установка замка", "замена личинки", "ремонт ручки", "регулировка замка", "врезной замок", "дополнительный замок", "монтаж электронного замка"],
    en: ["lock replacement", "lock repair", "lock fitting", "cylinder replacement", "door handle repair", "lock adjustment", "mortise lock fitting", "secondary lock installation", "smart lock installation"],
  },
  'prof-demolition-drill': {
    ka: ["კაფელის დემონტაჟი", "ბათქაშის მოხსნა", "იატაკის აყრა", "ტიხრის დემონტაჟი", "ბეტონის ბურღვა", "კედლის გახვრეტა", "სადენების არხის გაჭრა", "მეტლახის მოცილება", "ბეტონის საფარის დაშლა"],
    ru: ["демонтаж кафеля", "снятие штукатурки", "демонтаж пола", "снос перегородок", "бурение бетона", "сверление стен", "штробление под проводку", "снятие плитки с пола", "демонтаж стяжки"],
    en: ["tile removal", "plaster removal", "floor removal", "partition demolition", "concrete drilling", "wall drilling", "cable channel cutting", "floor tile removal", "screed removal"],
  },
  'prof-waste-removal': {
    ka: ["სამშენებლო ნარჩენების გატანა", "სარემონტო ნაგვის გატანა", "ძველი ავეჯის გატანა", "ნარჩენების ჩატვირთვა", "ნაგვის ჩამოტანა", "ეზოს დასუფთავება", "კარდონის გატანა", "ჭარბი მიწის გატანა", "ნაგვის მანქანის გამოძახება"],
    ru: ["вывоз строительного мусора", "вывоз отходов ремонта", "вывоз старой мебели", "погрузка мусора", "спуск мусора с этажа", "очистка двора", "вывоз картона", "вывоз грунта", "заказ машины для мусора"],
    en: ["construction waste removal", "renovation debris collection", "old furniture disposal", "waste loading", "rubbish carrying", "garden clearance", "cardboard collection", "soil removal", "rubbish truck hire"],
  },
  'prof-gas-water-heater': {
    ka: ["კალონკის შეკეთება", "წყლის გამაცხელებლის მონტაჟი", "კალონკის გაწმენდა", "ცხელი წყლის შეფერხება", "თბომცვლელის გაწმენდა", "ანთების დიაგნოსტიკა", "მემბრანის შეცვლა", "გამაცხელებლის გაჟონვა", "კალონკის შეცვლა"],
    ru: ["ремонт газовой колонки", "монтаж водонагревателя", "чистка колонки", "перебои горячей воды", "чистка теплообменника", "диагностика розжига", "замена мембраны", "течь водонагревателя", "замена колонки"],
    en: ["gas water heater repair", "water heater installation", "heater cleaning", "intermittent hot water", "heat exchanger cleaning", "ignition diagnostics", "diaphragm replacement", "water heater leak", "heater replacement"],
  },
  'prof-drywall': {
    ka: ["გიფსოკარდონის მონტაჟი", "თაბაშირმუყაოს ტიხარი", "შეკიდული ჭერი", "კედლის მოპირკეთება", "ლითონის კარკასის აწყობა", "ნაკერების დამუშავება", "ნიშის მოწყობა", "მილის დაფარვა", "თაბაშირმუყაოს შეკეთება"],
    ru: ["монтаж гипсокартона", "гипсокартонная перегородка", "подвесной потолок", "обшивка стен", "сборка каркаса", "заделка швов", "устройство ниши", "короб для труб", "ремонт гипсокартона"],
    en: ["drywall installation", "plasterboard partition", "suspended ceiling", "wall lining", "metal framing", "joint taping", "wall niche fitting", "pipe boxing", "drywall repair"],
  },
  'prof-window-door': {
    ka: ["კარის მონტაჟი", "ფანჯრის დაყენება", "კარის მორგება", "ფანჯრის რეგულირება", "მინის შეცვლა", "სახელურის შეკეთება", "რეზინის შეცვლა", "რაფის დაყენება", "ძველი ჩარჩოს მოხსნა"],
    ru: ["монтаж двери", "установка окна", "подгонка двери", "регулировка окон", "замена стекла", "ремонт ручки", "замена уплотнителя", "установка подоконника", "демонтаж рамы"],
    en: ["door installation", "window fitting", "door adjustment", "window alignment", "glass replacement", "handle repair", "seal replacement", "window sill fitting", "frame removal"],
  },
  'prof-door-lock': {
    ka: ["კარის შეკეთება", "საკეტის შეცვლა", "ანჯამის რეგულირება", "კარის ჩარჩოს გასწორება", "სახელურის მონტაჟი", "საკეტის ცილინდრის შეცვლა", "კარის დამხურავის დაყენება", "კარის გაჭედვა", "საკეტის ენის შეკეთება"],
    ru: ["ремонт двери", "замена замка", "регулировка петель", "выравнивание дверной коробки", "установка ручки", "замена цилиндра", "монтаж доводчика", "заедание двери", "ремонт защёлки"],
    en: ["door repair", "lock replacement", "hinge adjustment", "door frame alignment", "handle fitting", "lock cylinder replacement", "door closer installation", "sticking door", "latch repair"],
  },
  'prof-cctv-alarm': {
    ka: ["კამერების მონტაჟი", "სიგნალიზაციის დაყენება", "ვიდეომეთვალყურეობის სისტემა", "გარე კამერის დაყენება", "ჩამწერის გამართვა", "მოძრაობის სენსორი", "კამერის კაბელის გაყვანა", "კამერის შეკეთება", "სიგნალიზაციის შემოწმება"],
    ru: ["монтаж видеокамер", "установка сигнализации", "система видеонаблюдения", "наружная камера", "настройка регистратора", "датчик движения", "прокладка кабеля", "ремонт видеокамеры", "проверка сигнализации"],
    en: ["CCTV installation", "alarm installation", "video surveillance system", "outdoor camera fitting", "recorder setup", "motion sensor fitting", "camera cabling", "camera repair", "alarm testing"],
  },
  'prof-welder': {
    ka: ["ლითონის შედუღება", "ელექტროშედუღება", "რკინის ჭიშკრის შეკეთება", "მოაჯირის დამზადება", "მილის შედუღება", "ლითონის კარკასი", "ღობის შედუღება", "რკინის კარის შეკეთება", "ლითონის კონსტრუქციის გამაგრება"],
    ru: ["сварка металла", "электросварка", "ремонт ворот", "изготовление перил", "сварка труб", "металлокаркас", "сварка забора", "ремонт стальной двери", "усиление металлоконструкций"],
    en: ["metal welding", "arc welding", "gate repair", "railing fabrication", "pipe welding", "steel framing", "fence welding", "steel door repair", "metal structure reinforcement"],
  },
  'prof-house-cleaning': {
    ka: ["ბინის დალაგება", "რემონტის შემდეგ დასუფთავება", "გენერალური დალაგება", "ფანჯრების წმენდა", "სამზარეულოს დასუფთავება", "აბაზანის გაწმენდა", "იატაკის წმენდა", "მტვრის მოცილება", "გადასვლის შემდეგ დალაგება"],
    ru: ["уборка квартиры", "уборка после ремонта", "генеральная уборка", "мытьё окон", "уборка кухни", "чистка ванной", "мытьё полов", "удаление пыли", "уборка после переезда"],
    en: ["apartment cleaning", "post-renovation cleaning", "deep cleaning", "window washing", "kitchen cleaning", "bathroom cleaning", "floor washing", "dust removal", "move-out cleaning"],
  },
  'prof-house-construction': {
    ka: ["კერძო სახლის მშენებლობა", "საძირკვლის მოწყობა", "ბლოკის კედლები", "ბეტონის კარკასი", "გადახურვის მოწყობა", "სახურავის აშენება", "ფასადის მოპირკეთება", "სახლის მიშენება", "მშენებლობის ხარჯთაღრიცხვა"],
    ru: ["строительство коттеджа", "устройство фундамента", "кладка стен", "бетонный каркас", "монтаж перекрытий", "строительство крыши", "отделка фасада", "пристройка к дому", "смета на строительство"],
    en: ["home building", "foundation work", "block walls", "concrete framing", "floor slab construction", "roof construction", "facade finishing", "house extension", "construction estimate"],
  },
  'prof-stairwell-cleaning': {
    ka: ["კიბის დასუფთავება", "ბაქნების მოწმენდა", "მოაჯირების წმენდა", "სადარბაზოს ფანჯრების რეცხვა", "ლიფტის დასუფთავება", "შესასვლელის დალაგება", "საერთო დერეფნის წმენდა", "სადარბაზოს გენერალური დალაგება", "ყოველკვირეული დასუფთავება"],
    ru: ["мытьё лестниц", "уборка площадок", "протирка перил", "мытьё окон подъезда", "уборка лифта", "уборка входной зоны", "мытьё общих коридоров", "генеральная уборка подъезда", "еженедельная уборка"],
    en: ["stair cleaning", "landing cleaning", "handrail cleaning", "stairwell window washing", "lift cleaning", "entrance cleaning", "communal hallway cleaning", "stairwell deep cleaning", "weekly cleaning"],
  },
  'prof-day-labourer': {
    ka: ["დამხმარე მუშა", "ტვირთის გადაზიდვა", "მასალების ატანა", "მანქანის დაცლა", "ავეჯის გადატანა", "ეზოს გაწმენდა", "მიწის გათხრა", "სამშენებლო მასალის ჩატვირთვა", "რემონტის დამხმარე"],
    ru: ["подсобный рабочий", "перенос грузов", "подъём материалов", "разгрузка машины", "перенос мебели", "расчистка двора", "земляные работы", "погрузка стройматериалов", "помощник на ремонте"],
    en: ["general labourer", "load carrying", "carrying supplies upstairs", "truck unloading", "furniture moving", "yard clearance", "digging work", "loading building materials", "renovation helper"],
  },
  'prof-thermal-insulation': {
    ka: ["სახლის დათბუნება", "ფასადის იზოლაცია", "კედლების თბოიზოლაცია", "სახურავის დათბუნება", "იატაკის იზოლაცია", "სხვენის დათბუნება", "მინერალური ბამბის მონტაჟი", "საიზოლაციო ფილების დაგება", "თბოდანაკარგის შეფასება"],
    ru: ["утепление дома", "изоляция фасада", "утепление стен", "утепление крыши", "изоляция пола", "утепление чердака", "монтаж минеральной ваты", "укладка утеплителя", "оценка теплопотерь"],
    en: ["home insulation", "facade insulation", "wall insulation", "roof insulation", "floor insulation", "loft insulation", "mineral wool fitting", "insulation board fitting", "heat loss assessment"],
  },
  'prof-metal-plastic': {
    ka: ["მეტალოპლასტმასის ფანჯრები", "აივნის კარის მონტაჟი", "მინაპაკეტის შეცვლა", "პლასტმასის კარის შეკეთება", "ფანჯრის მექანიზმის შეცვლა", "ფანჯრის რეზინი", "ფანჯრის რეგულირება", "მწერების ბადის დაყენება", "აივნის შემინვა"],
    ru: ["металлопластиковые окна", "монтаж балконной двери", "замена стеклопакета", "ремонт пластиковой двери", "замена оконной фурнитуры", "оконный уплотнитель", "регулировка окна", "установка москитной сетки", "остекление балкона"],
    en: ["uPVC windows", "balcony door fitting", "double glazing replacement", "uPVC door repair", "window hardware replacement", "window seals", "window adjustment", "insect screen installation", "balcony glazing"],
  },
  'prof-flooring': {
    ka: ["ლამინატის დაგება", "პარკეტის დაგება", "იატაკის გასწორება", "იატაკის შეკეთება", "პლინტუსის მონტაჟი", "პარკეტის მოხვეწა", "იატაკის ლაქირება", "ვინილის დაგება", "ძველი იატაკის მოხსნა"],
    ru: ["укладка ламината", "укладка паркета", "выравнивание пола", "ремонт пола", "монтаж плинтуса", "циклёвка паркета", "лакировка пола", "укладка винила", "демонтаж старого пола"],
    en: ["laminate fitting", "parquet installation", "floor levelling", "floor repair", "skirting board fitting", "parquet sanding", "floor varnishing", "vinyl flooring", "old floor removal"],
  },
  'prof-gas-heater': {
    ka: ["გაზის გამათბობლის შეკეთება", "გამათბობლის მონტაჟი", "გამათბობლის გაწმენდა", "ანთების შემოწმება", "თერმოსტატის შეცვლა", "სანთურის დიაგნოსტიკა", "საკვამურის შემოწმება", "გამათბობლის შეცვლა", "სეზონური შემოწმება"],
    ru: ["ремонт газового обогревателя", "монтаж обогревателя", "чистка обогревателя", "проверка розжига", "замена термостата", "диагностика горелки", "проверка дымохода", "замена обогревателя", "сезонная проверка"],
    en: ["gas heater repair", "heater installation", "heater cleaning", "ignition checks", "thermostat replacement", "burner diagnostics", "flue inspection", "heater replacement", "seasonal servicing"],
  },
  'prof-refrigerator': {
    ka: ["მაცივრის შეკეთება", "საყინულის შეკეთება", "კომპრესორის შეცვლა", "მაცივრის რეზინის შეცვლა", "ფრეონის გაჟონვა", "თერმოსტატის შეკეთება", "მაცივრის ხმაური", "გაგრილების დიაგნოსტიკა", "მაცივრიდან წყლის გაჟონვა"],
    ru: ["ремонт холодильника", "ремонт морозильника", "замена компрессора", "замена уплотнителя", "утечка фреона", "ремонт термостата", "шум холодильника", "диагностика охлаждения", "течь холодильника"],
    en: ["fridge repair", "freezer repair", "compressor replacement", "fridge seal replacement", "refrigerant leak", "thermostat repair", "noisy refrigerator", "cooling diagnostics", "leaking fridge"],
  },
};
examples['prof-painter'] = examples['prof-painting'];
examples['prof-tile-laying'] = examples['prof-tiler'];

const shortNames: Record<string, Record<Language, string>> = {
  'prof-masonry': {ka:'ქვისა და ბლოკის ოსტატი', ru:'Каменщик', en:'Bricklayer'},
  'prof-painter': {ka:'მღებავი', ru:'Маляр', en:'Painter'},
  'prof-ac': {ka:'კონდიციონერის ხელოსანი', ru:'Мастер по кондиционерам', en:'AC technician'},
  'prof-house-cleaning': {ka:'სახლის დალაგება', ru:'Уборка дома', en:'House cleaning'},
  'prof-carpenter': {ka:'დურგალი', ru:'Плотник', en:'Carpenter'},
  'prof-welder': {ka:'შემდუღებელი', ru:'Сварщик', en:'Welder'},
  'prof-metal-plastic': {ka:'მეტალოპლასტმასის ხელოსანი', ru:'Мастер по окнам ПВХ', en:'uPVC installer'},
};

export function tradeExamples(id: string, lang: Language) {
  return examples[id]?.[lang] ?? [];
}

export const daysOfWeek = [
  { key: 'monday', ka: 'ორშაბათი', ru: 'Понедельник', en: 'Monday' },
  { key: 'tuesday', ka: 'სამშაბათი', ru: 'Вторник', en: 'Tuesday' },
  { key: 'wednesday', ka: 'ოთხშაბათი', ru: 'Среда', en: 'Wednesday' },
  { key: 'thursday', ka: 'ხუთშაბათი', ru: 'Четверг', en: 'Thursday' },
  { key: 'friday', ka: 'პარასკევი', ru: 'Пятница', en: 'Friday' },
  { key: 'saturday', ka: 'შაბათი', ru: 'Суббота', en: 'Saturday' },
  { key: 'sunday', ka: 'კვირა', ru: 'Воскресенье', en: 'Sunday' },
] as const;

export const jobGuide = {
  ka: { heading: 'რომელი სამუშაო გჭირდებათ?', note: 'ეს ამ პროფესიის სამუშაოების მაგალითებია. ხელოსანთან წინასწარ დააზუსტეთ, ასრულებს თუ არა თქვენთვის საჭირო სამუშაოს, რა ეღირება და რა ვადაში დასრულდება.' },
  ru: { heading: 'Какая работа вам нужна?', note: 'Это примеры работ по специальности. Уточните у мастера, берётся ли он за вашу задачу, сколько это стоит и какие сроки возможны.' },
  en: { heading: 'What work do you need?', note: 'These are examples for this trade. Ask the provider whether they handle your specific job, how much it will cost and when they can finish.' },
};

type Profile = {
  professionId: string; professionName: string; cityName: string;
  name: string; phoneVisible: boolean; phone?: string | null; description?: string | null;
};

// Keep the original display fields intact. Avoid reintroducing the site name through free text.
export function containsSiteName(value?: string | null) {
  return /master[\s._-]*boy|მასტერ[\s._-]*ბოი|мастер[\s._-]*бой/iu.test(value || '');
}

export function publicPhone({phoneVisible, phone}: Pick<Profile, 'phoneVisible' | 'phone'>) {
  return phoneVisible && phone && /^\+?[0-9]{7,15}$/.test(phone) ? phone : undefined;
}

export function profileSeo(profile: Profile, lang: Language) {
  const city = profile.cityName;
  const trade = shortNames[profile.professionId]?.[lang] ?? profile.professionName;
  const heading = localService(trade, city, lang);
  const tasks = tradeExamples(profile.professionId, lang);
  const phone = publicPhone(profile);
  const contact = phone ? ' ' + {ka:'ტელ.',ru:'Тел.',en:'Tel.'}[lang] + ' ' + phone + '.' : '';
  const context = profile.professionId === 'prof-sewer-cleaning' ? sewerPlumberQuery[lang] + ' ' : '';
  // A profile without a usable name must still be distinct from its city results page.
  const publicLabel = containsSiteName(profile.name) || !profile.name?.trim()
    ? { ka: 'ხელოსნის პროფილი', ru: 'Профиль мастера', en: 'Tradesperson profile' }[lang]
    : profile.name;
  const label = heading + ' — ' + publicLabel;
  const bio = containsSiteName(profile.description) ? '' : profile.description || '';
  const description = (label + '.' + contact + ' ' + context + bio).trim().slice(0, 300);
  return { heading, label, bio, tasks, phone, description };
}
