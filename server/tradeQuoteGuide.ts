import type { Language } from '../src/types.js';

// Only the requested trade and language travel with the public page.
const advice: Record<string, Record<Language, string>> = {
  'prof-plumber': {
    ka: "გაჟონვისას მიუთითეთ, წყალი ონკანიდან წვეთავს, შეერთებიდან ჟონავს თუ კედელზე ჩნდება. ჰკითხეთ სანტექნიკოსს, ცალკე ფასდება თუ არა დაზიანების ადგილის დადგენა და მოპირკეთების აღდგენა.",
    ru: "Опишите, где видна вода — у крана, на стыке труб или на стене. Уточните у сантехника, оплачиваются ли отдельно поиск утечки и восстановление отделки.",
    en: "Tell the plumber where you see water, whether at a tap, a pipe joint or on a wall. Ask if tracing the leak and restoring the wall finish are separate charges.",
  },
  'prof-electrician': {
    ka: "ელექტრიკს უთხარით, ერთ როზეტს ეხება პრობლემა, ერთ ოთახს თუ მთელ ბინას. ახალი წერტილის დამატებისას ჰკითხეთ, შედის თუ არა ფასში კაბელი, კედლის გაჭრა და დაზიანებული ადგილის აღდგენა.",
    ru: "Сообщите электрику, что обесточено — одна розетка, комната или квартира. Для новой розетки уточните, включены ли кабель, штробление и заделка стены.",
    en: "Tell the electrician if one socket, one room or the whole flat has lost power. For a new socket, check whether the quote covers cable, cutting the channel and patching the wall.",
  },
  'prof-sewer-cleaning': {
    ka: "ხელოსანს უთხარით, წყალი მხოლოდ ნიჟარაში გუბდება თუ რამდენიმე წერტილში ერთდროულად ამოდის. მიუთითეთ სართული და აქვს თუ არა ხელოსანს საერთო მილთან მისასვლელი.",
    ru: "Скажите, застаивается ли вода только в раковине или поднимается сразу в нескольких местах. Назовите этаж и уточните, есть ли доступ к общему стояку.",
    en: "Describe whether a single sink drains slowly or water backs up at several fixtures. Mention the floor and whether the shared waste pipe is accessible.",
  },
  'prof-heating': {
    ka: "გათბობის ქვაბის მოდელთან ერთად ჩაინიშნეთ ეკრანზე გამოსახული კოდი. დააზუსტეთ, გათბობა გაითიშა, ცხელი წყალი თუ ორივე. ჰკითხეთ, გამოაკლდება თუ არა დიაგნოსტიკის საფასური შეკეთების ფასს.",
    ru: "Назовите модель котла и код на дисплее. Уточните, пропало отопление, горячая вода или и то и другое. Спросите, засчитают ли диагностику в стоимость ремонта.",
    en: "Give the boiler model and any displayed code. Say whether heating, hot water or both have stopped. Ask whether the diagnostic fee is credited toward the repair.",
  },
  'prof-painting': {
    ka: "მალიარს მიაწოდეთ შესაღები კედლებისა და ჭერის ფართობი ცალ-ცალკე. შეადარეთ ერთი და იმავე რაოდენობის ფენების ფასი და გაარკვიეთ, შედის თუ არა ავეჯის დაფარვა და ფერის სინჯი.",
    ru: "Сообщите маляру площади стен и потолка по отдельности. Сравните сметы на одинаковое число слоёв и уточните, включены ли укрытие мебели и пробный выкрас.",
    en: "Give separate wall and ceiling areas. Compare quotes for the same number of coats and check whether they include covering furniture and preparing a colour sample.",
  },
  'prof-painter': {
    ka: "თუ ძველი საღებავი აქერცლილია, აჩვენეთ მღებავს დაზიანებული მონაკვეთის ფოტო. ცალ-ცალკე მოითხოვეთ ძველი ფენის მოხსნის, ზედაპირის გასწორებისა და ხელახლა შეღებვის ფასი.",
    ru: "Если краска шелушится, покажите маляру фото участка. Попросите отдельно оценить снятие покрытия, выравнивание и повторную покраску.",
    en: "Show the painter a photo of any peeling paint. Ask for separate figures for stripping the old finish, repairing the surface and repainting.",
  },
  'prof-plasterer': {
    ka: "მლესავს უთხარით, კედელი აგურისაა, ბლოკის თუ ბეტონის. გაზომვისას დააზუსტეთ საჭირო ფენის სისქე და როგორ ითვლება ფანჯრებისა და კარების ღიობების დამუშავება.",
    ru: "Укажите материал стен — кирпич, блок или бетон. При замере уточните толщину штукатурки и как рассчитывают отделку оконных и дверных откосов.",
    en: "Tell the plasterer whether the walls are brick, block or concrete. At the survey, ask how plaster thickness and finishing around doors and windows affect the price.",
  },
  'prof-masonry': {
    ka: "მიუთითეთ კედლის სიგრძე, სიმაღლე, ბლოკის ზომა და ღიობების რაოდენობა. გაარკვიეთ, წყობის საფასურს ფართობით ანგარიშობენ თუ ცალობით და ვინ აიტანს მასალას სართულზე.",
    ru: "Назовите длину и высоту стены, размер блока и число проёмов. Уточните, считают ли кладку по площади или поштучно и кто поднимет материалы на этаж.",
    en: "Give the wall length and height, block size and number of openings. Ask if bricklaying is billed per unit or by area and who will carry materials upstairs.",
  },
  'prof-stretch-ceiling': {
    ka: "ოთახის ფართობთან ერთად დაითვალეთ კუთხეები, სანათები და მილები, რომლებსაც ჭერი უნდა შემოუაროს. ცალკე დააზუსტეთ ფარდის კარნიზისთვის ნიშის მოწყობის ღირებულება.",
    ru: "Помимо площади комнаты укажите число углов, светильников и обходов труб. Отдельно уточните стоимость ниши под карниз.",
    en: "Along with the room area, count the corners, light fittings and pipes the ceiling must fit around. Ask separately about the cost of a recessed curtain track.",
  },
  'prof-apartment-renovation': {
    ka: "შეადარეთ ორი ხარჯთაღრიცხვა სამუშაოების ერთი და იმავე ჩამონათვალით. თითოეული ეტაპისთვის ცალკე მოითხოვეთ მასალის ფასი, ხელობა, დასრულების თარიღი და ჩაბარების პირობა.",
    ru: "Сравнивайте сметы с одинаковым перечнем работ. По каждому этапу отдельно согласуйте материалы, оплату труда, дату завершения и условия приёмки.",
    en: "Compare estimates against the same list of rooms and tasks. For each stage agree on materials, labour, a completion date and what you will check at handover.",
  },
  'prof-ac': {
    ka: "კონდიციონერის მონტაჟისთვის მიუთითეთ შიდა და გარე ბლოკების სავარაუდო მანძილი და გარე კედელთან მისასვლელი. ჰკითხეთ, რამდენი მეტრი მილი შედის ფასში და რა ღირს დამატებითი მეტრი.",
    ru: "Укажите примерное расстояние между блоками кондиционера и доступ к фасаду. Спросите, сколько метров трассы входит в монтаж и сколько стоит каждый дополнительный метр.",
    en: "Estimate the distance between the AC units and describe access to the outside wall. Ask how much pipework installation includes and what each extra metre costs.",
  },
  'prof-carpenter': {
    ka: "ავეჯის შეკვეთისას მიაწოდეთ დურგალს ნიშის სიგანე, სიმაღლე და სიღრმე. შეადარეთ შეთავაზებები ერთნაირი მასალითა და ფურნიტურით და გადაამოწმეთ, შედის თუ არა ადგილზე აწყობა.",
    ru: "Для мебели на заказ сообщите ширину, высоту и глубину ниши. Сравните варианты с одинаковыми материалами и фурнитурой и проверьте, включена ли сборка на месте.",
    en: "For made-to-measure furniture, give the width, height and depth of the space. Compare the same boards and fittings and check if on-site assembly is included.",
  },
  'prof-tiler': {
    ka: "მეკაფელეს აჩვენეთ აბაზანის კუთხეებისა და ნიშების ფოტო. გაარკვიეთ, როგორ ფასდება ძველი კაფელის მოხსნა, ჰიდროიზოლაცია და მილებისთვის ხვრელების გამოჭრა.",
    ru: "Покажите плиточнику фото углов и ниш в ванной. Уточните расценки на демонтаж старой плитки, гидроизоляцию и вырезы под трубы.",
    en: "Show the tiler the corners and recesses in your bathroom. Check the cost of removing old tiles, waterproofing and cutting openings for pipes.",
  },
  'prof-tile-laying': {
    ka: "ფილების დაგებისას დაასახელეთ ფილის ფორმატი, ფართობი და სასურველი ნახატი. გადაამოწმეთ, კვადრატული მეტრის ფასი მოიცავს თუ არა იატაკის გასწორებას, კიდეების ჭრასა და ნაკერების შევსებას.",
    ru: "Назовите формат плитки, площадь и схему укладки. Узнайте, входят ли в цену за квадратный метр выравнивание пола, подрезка краёв и затирка швов.",
    en: "Specify tile dimensions, area and laying pattern. Check whether the square metre price covers levelling the floor, trimming edges and grouting.",
  },
  'prof-locksmith': {
    ka: "ხელოსანს აუხსენით, გასაღები იჭედება თუ საკეტი აღარ იკეტება. სთხოვეთ, სამუშაოს დაწყებამდე ცალკე შეგიფასოთ მექანიზმის შეკეთება და ახალი საკეტის დაყენება.",
    ru: "Опишите, заедает ли ключ или замок перестал закрываться. До начала работы запросите две оценки — за ремонт механизма и за замену замка.",
    en: "Explain whether the key sticks or the lock will no longer engage. Before work begins, compare the cost of repairing the mechanism with fitting a new lock.",
  },
  'prof-demolition-drill': {
    ka: "მიუთითეთ დასაშლელი მონაკვეთის მასალა, ფართობი და სისქე. ფასში ცალ-ცალკე გამოყავით დემონტაჟი, ნარჩენების შეფუთვა, სართულიდან ჩამოტანა და გატანა.",
    ru: "Укажите материал, площадь и толщину участка. Разделите смету на демонтаж, упаковку мусора, спуск с этажа и вывоз.",
    en: "Specify the material, area and thickness of the section to remove. Ask for a breakdown covering demolition, bagging, carrying debris downstairs and disposal.",
  },
  'prof-waste-removal': {
    ka: "გადამზიდავს უთხარით, რამდენი ტომარაა, რა ტიპის ნარჩენია და არის თუ არა სატვირთო ლიფტი. გადაამოწმეთ, ფასში რამდენი რეისი, დატვირთვა და ნარჩენების ჩაბარება შედის.",
    ru: "Назовите число мешков, вид отходов и наличие грузового лифта. Уточните число рейсов и входят ли в смету погрузка и сдача отходов.",
    en: "Give the number of bags, type of waste and availability of a goods lift. Check how many trips the quote covers and whether loading and disposal are included.",
  },
  'prof-gas-water-heater': {
    ka: "გაზის წყლის გამაცხელებლის მოდელთან ერთად მიუთითეთ, ყველა ონკანზე იცვლება წყლის ტემპერატურა თუ მხოლოდ ერთზე. წინასწარ დააზუსტეთ დიაგნოსტიკის საფასური და ნაწილების გარანტია.",
    ru: "Укажите модель газовой колонки и меняется ли температура воды во всех кранах или только в одном. Уточните цену диагностики и гарантию на детали.",
    en: "Give the gas water heater model and say whether the temperature fluctuates at one tap or throughout the home. Ask about the inspection fee and parts warranty.",
  },
  'prof-drywall': {
    ka: "ტიხრის შეკვეთისას მიუთითეთ სიგრძე, ჭერის სიმაღლე და კარის ღიობები. გაარკვიეთ, ფასი ტიხრის ერთ მხარეს ეხება თუ ორივეს და მოიცავს თუ არა კარკასს, იზოლაციასა და ნაკერების დამუშავებას.",
    ru: "Для перегородки укажите длину, высоту потолка и дверные проёмы. Проверьте, рассчитана цена на одну сторону или обе и входят ли каркас, изоляция и заделка стыков.",
    en: "For a partition, provide length, ceiling height and door openings. Check whether the price covers one face or both and includes framing, insulation and finishing the joints.",
  },
  'prof-window-door': {
    ka: "მიუთითეთ ჩარჩოს მასალა და თითოეული ღიობის ზომა. თუ ფანჯრიდან ქარი შემოდის, ჰკითხეთ, შეაფასებენ თუ არა რეგულირებისა და შემჭიდროებელი რეზინის შეცვლის ვარიანტებს ცალ-ცალკე.",
    ru: "Укажите материал рамы и размер каждого проёма. Если из окна дует, попросите отдельно оценить регулировку створки и замену уплотнителя.",
    en: "List the frame material and size of each opening. For a draughty window, ask for separate estimates for adjusting the sash and replacing the seal.",
  },
  'prof-door-lock': {
    ka: "თუ კარი ჩარჩოს ედება, ხელოსანს მიუთითეთ სად ეხახუნება და რა მასალისაა კარი. შეადარეთ ანჯამების რეგულირების, ჩარჩოს გასწორებისა და საკეტის გამოცვლის ვარიანტები.",
    ru: "Если дверь цепляет коробку, укажите место трения и материал двери. Обсудите варианты регулировки петель, выравнивания коробки и замены замка.",
    en: "If the door rubs against the frame, identify the contact point and door material. Ask about hinge adjustment, frame alignment and whether a new lock is necessary.",
  },
  'prof-cctv-alarm': {
    ka: "მიუთითეთ შიდა და გარე კამერების რაოდენობა და ჩანაწერის შენახვის სასურველი ვადა. გაარკვიეთ, შედის თუ არა ფასში კაბელი, ჩამწერი, მეხსიერება და ტელეფონზე გამართვა.",
    ru: "Укажите количество камер внутри и снаружи и желаемый срок хранения записей. Проверьте, входят ли в смету кабели, регистратор, накопитель и настройка телефона.",
    en: "Count indoor and outdoor cameras and specify how long recordings should be kept. Check if the quote covers cabling, recorder, storage and setup on your phone.",
  },
  'prof-welder': {
    ka: "შემდუღებელს აჩვენეთ ნაკეთობის ფოტო ზომებთან ერთად. დააზუსტეთ, ადგილზე შესრულდება სამუშაო თუ სახელოსნოში და შედის თუ არა ფასში ტრანსპორტირება, მონტაჟი და დამცავი საფარი.",
    ru: "Покажите сварщику фото изделия с размерами. Уточните, где выполнят работу и включены ли перевозка, монтаж и защитное покрытие.",
    en: "Send the welder a photo and dimensions. Ask if the job is done on site or in a workshop and whether transport, fitting and a protective finish are included.",
  },
  'prof-house-cleaning': {
    ka: "რემონტის შემდეგ დალაგებისას ფართობის გარდა მიუთითეთ ფანჯრების რაოდენობა და საღებავის ან წებოს კვალი. გადაამოწმეთ, მოიცავს თუ არა ფასი მინების რეცხვასა და კარადების შიგნიდან წმენდას.",
    ru: "Для уборки после ремонта назовите площадь, число окон и наличие следов краски или клея. Проверьте, включены ли мытьё стёкол и уборка внутри шкафов.",
    en: "For post-renovation cleaning, give the floor area, window count and details of paint or glue residue. Ask if glass cleaning and cupboard interiors are included.",
  },
  'prof-house-construction': {
    ka: "ხარჯთაღრიცხვისთვის მიაწოდეთ მშენებელს პროექტი და ნაკვეთთან მისასვლელის აღწერა. სამუშაოების ჩამონათვალში გამიჯნეთ საძირკველი, კარკასი, გადახურვა და კომუნიკაციები.",
    ru: "Передайте строителю проект и опишите подъезд к участку. Попросите разбить смету на фундамент, каркас, кровлю и инженерные сети.",
    en: "Share the plans and describe vehicle access to the plot. Ask the builder to separate the costs of foundations, structure, roofing and utilities.",
  },
  'prof-stairwell-cleaning': {
    ka: "მიუთითეთ სადარბაზოების, სართულებისა და ლიფტების რაოდენობა. თვიური ფასის შედარებისას შეათანხმეთ დალაგების სიხშირე და ცალკე ჩამოწერეთ მოაჯირები, ფანჯრები და შესასვლელი.",
    ru: "Укажите число подъездов, этажей и лифтов. Сравнивая месячную цену, согласуйте частоту уборки и отдельно перечислите перила, окна и входную зону.",
    en: "List the number of entrances, floors and lifts. When comparing monthly prices, agree on visit frequency and specify whether handrails, windows and entrance areas are included.",
  },
  'prof-day-labourer': {
    ka: "დღიური მუშის დაქირავებამდე აღწერეთ ტვირთი, სართული და გადასატანი მანძილი. შეათანხმეთ სამუშაო დღის დაწყება და დასრულება, შესვენება, ტრანსპორტი და დამატებითი საათის ანაზღაურება.",
    ru: "Перед наймом разнорабочего на день опишите груз, этаж и расстояние переноски. Согласуйте продолжительность смены, перерыв, проезд и оплату дополнительных часов.",
    en: "Before hiring a day labourer, describe the load, floor and carrying distance. Agree on start and finish times, breaks, travel and pay for extra hours.",
  },
  'prof-thermal-insulation': {
    ka: "ფასების შესადარებლად მოითხოვეთ ერთი და იმავე სისქისა და ტიპის საიზოლაციო მასალის გათვლა. შეამოწმეთ, მოიცავს თუ არა შეთავაზება ხარაჩოს, ღიობების დამუშავებას და საბოლოო მოპირკეთებას.",
    ru: "Сравните расчёты на утеплитель одного типа и толщины. Проверьте, включены ли леса, отделка откосов и финишное покрытие фасада.",
    en: "Compare quotes for the same type and thickness of insulation. Check whether scaffolding, the edges around openings and the final exterior finish are included.",
  },
  'prof-metal-plastic': {
    ka: "მეტალოპლასტმასის ფანჯრებისთვის მიუთითეთ გასაღები ნაწილების რაოდენობა და გაღების მიმართულება. შეადარეთ პროფილი, მინის პაკეტი და ფურნიტურა. ჰკითხეთ, ვინ მოხსნის და გაიტანს ძველ ჩარჩოს.",
    ru: "Для окон ПВХ укажите количество открывающихся створок и направление открывания. Сравните профиль, стеклопакет и фурнитуру. Уточните, кто снимет и вывезет старые рамы.",
    en: "For uPVC windows, specify how many sections open and in which direction. Compare frames, glazing and fittings. Ask who will remove and dispose of the old frames.",
  },
  'prof-flooring': {
    ka: "ლამინატის ან პარკეტის დაგებისთვის გაზომეთ ოთახების ფართობი და პლინტუსის სიგრძე. ცალკე მოითხოვეთ საფუძვლის გასწორების, ქვეშსაგებისა და კარის ზღურბლების მონტაჟის ფასი.",
    ru: "Для укладки ламината или паркета измерьте площадь комнат и длину плинтуса. Отдельно запросите стоимость выравнивания основания, подложки и монтажа порожков.",
    en: "For laminate or parquet, measure the room area and length of skirting. Ask for separate prices for subfloor levelling, underlay and fitting thresholds.",
  },
  'prof-gas-heater': {
    ka: "ოთახის გაზის გამათბობლის მოდელი და სიმძლავრე მიუთითეთ, თუ ცნობილია. დააზუსტეთ, გჭირდებათ სეზონური მომსახურება თუ შეკეთება და შედის თუ არა შემდგომი შემოწმება ფასში.",
    ru: "Назовите модель и мощность газового обогревателя, если они известны. Уточните, нужен сезонный осмотр или ремонт и входит ли контрольная проверка в цену.",
    en: "Give the gas room heater model and output if known. Specify whether you need seasonal servicing or a repair and ask whether the price covers a final check.",
  },
  'prof-refrigerator': {
    ka: "მაცივრის მოდელთან ერთად უთხარით ხელოსანს, საყინულე მუშაობს თუ არა და როდის შეიცვალა ტემპერატურა. ჰკითხეთ, ადგილზე შეაკეთებს თუ სახელოსნოში და რა გარანტია აქვს შეცვლილ ნაწილს.",
    ru: "Назовите модель холодильника, работает ли морозилка и когда изменилась температура. Спросите, возможен ли ремонт на дому и какова гарантия на заменённую деталь.",
    en: "Tell the technician the fridge model, whether the freezer still works and when the temperature changed. Ask about home repairs and the warranty on replacement parts.",
  },
};

const sewerQuestions = {
  ka: [
    { title: 'რა შედის კანალიზაციის გაწმენდის ფასში?', text: 'ცალ-ცალკე ჰკითხეთ გამოძახების, დიაგნოსტიკისა და გაწმენდის ფასი. თუ სამუშაოს დროს სხვა მეთოდი გახდა საჭირო, წინასწარ შეთანხმდით, როდის დაგიკავშირდებათ ხელოსანი დამატებითი ხარჯის დასადასტურებლად.' },
    { title: 'მილის გაწმენდა მჭირდება თუ ამოტუმბვა?', text: 'თუ წყალი მილში არ გადის, აღწერეთ სად გროვდება. თუ ავზი ან ორმო გაივსო, იკითხეთ ამოტუმბვის შესახებ და მიუთითეთ, რა მანძილზე შეუძლია მანქანას მიახლოება. გადაამოწმეთ, ასრულებს თუ არა სპეციალისტი სწორედ ამ სამუშაოს.' },
    { title: 'როგორ მოვიქცე, თუ მილი ისევ გაიჭედა?', text: 'უთხარით სპეციალისტს, რამდენ ხანში განმეორდა პრობლემა და როგორ გაწმინდეს მილი წინა ჯერზე. ჰკითხეთ, გამოდგება თუ არა კამერით დათვალიერება მიზეზის დასადგენად და შედის თუ არა ჩანაწერი ფასში.' },
  ],
  ru: [
    { title: 'Что входит в цену прочистки канализации?', text: 'Попросите указать стоимость выезда, диагностики и прочистки отдельно. Если понадобится другой метод, договоритесь о согласовании доплаты до начала дополнительных работ.' },
    { title: 'Когда спрашивать о прочистке, а когда об откачке?', text: 'Если вода не уходит в трубу, опишите, где она скапливается. Для заполненного резервуара или ямы спросите об откачке и сообщите, как близко может подъехать машина. Уточните, выполняет ли мастер такую работу.' },
    { title: 'Что сообщить, если засор повторяется?', text: 'Назовите срок после последней прочистки и использованный метод. Спросите, поможет ли видеоинспекция труб найти причину и включена ли запись в стоимость.' },
  ],
  en: [
    { title: 'What does a sewer cleaning quote include?', text: 'Ask for separate figures for the call-out, inspection and cleaning. Agree on when the technician will contact you for approval if a different method costs extra.' },
    { title: 'Should I ask for drain cleaning or pumping?', text: 'For a blocked drain, describe where water collects. For a full tank or pit, ask about pumping and say how close a truck can get. Confirm that the provider handles that type of job.' },
    { title: 'What if the blockage keeps coming back?', text: 'Mention how soon the problem returned and how the drain was last cleared. Ask whether a camera inspection could identify the cause and whether you will receive a recording for the quoted price.' },
  ],
};

export function quoteGuide(id: string, lang: Language) {
  const text = advice[id]?.[lang];
  if (!text) return [];
  const title = {
    ka: 'როგორ შევადარო ფასები?',
    ru: 'Как сравнить предложения мастеров?',
    en: 'How can I compare quotes?',
  }[lang];
  return [{ title, text }, ...(id === 'prof-sewer-cleaning' ? sewerQuestions[lang] : [])];
}
