import type { Language } from './types.js';

export const policyTopics = ['privacy', 'payments', 'craftsmen', 'restaurants', 'holiday-apartments', 'holiday-homes'] as const;
export type PolicyTopic = typeof policyTopics[number];
export function policyTopic(hash: string): PolicyTopic | null {
  if(hash==='#event-halls')return 'holiday-apartments';
  if(hash==='#event-organizers')return 'holiday-homes';
  if (/^#information-[0-6]$/.test(hash)) return 'craftsmen';
  return policyTopics.find(topic => hash === '#' + topic) ?? null;
}
export const policyPath = (topic: PolicyTopic) => '/platform-info#' + topic;

export const servicePolicies = {
  ka: {
    privacy: 'კონფიდენციალურობის პოლიტიკა',
    payments: 'მომსახურების, გადახდისა და თანხის დაბრუნების წესები',
    craftsmen: 'ხელოსნები',
    restaurants: 'რესტორნები და საცხობები',
    'holiday-apartments': 'დასასვენებელი ბინები',
    'holiday-homes': 'დასასვენებელი სახლები და კოტეჯები',
    links: 'კონფიდენციალურობა და მომსახურების წესები',
    newTab: 'იხსნება ახალ ჩანართში',
    paymentSummary: 'Master Boy-ისთვის გადახდილი საფასური ეხება მხოლოდ პლატფორმის მომსახურებას: რეგისტრაციას ან განთავსებას, TOP 15-ს ან ფერით გამორჩევას. ეს არ არის ხელოსნის სამუშაოს, საკვების ან საცხოვრებლის ქირის საფასური. ამ მომსახურების ფასსა და გაუქმებას უშუალოდ მის მიმწოდებელთან ათანხმებთ.',
    paymentHelp: 'საბოლოო ფასი ლარში ჩანს გადახდამდე. თუ თანხა ჩამოიჭრა, მაგრამ მომსახურება არ გააქტიურდა, ან ჩამოჭრა განმეორდა, ხელახლა ნუ გადაიხდით. გადაამოწმეთ სტატუსი კაბინეტში და მოგვწერეთ ქვემოთ მითითებულ ელფოსტაზე. მიუთითეთ ბიზნესის ან პროფილის სახელი, შეკვეთის ნომერი (თუ ჩანს), თარიღი, თანხა და რა უნდა გადავამოწმოთ. არ გამოგზავნოთ პაროლი, SMS-ის კოდი, ბარათის სრული ნომერი ან CVV.',
    statutory: 'დაბრუნების მოთხოვნა განიხილება კონკრეტული შეკვეთის პირობებისა და მოქმედი კანონმდებლობის მიხედვით. ეს ინფორმაცია არ ცვლის უკვე შეძენილი მომსახურების პირობებს და არ ზღუდავს კანონით მინიჭებულ უფლებებს ან ბანკისთვის მიმართვას.',
    eventOffer: 'კაბინეტში ჩანს რეგისტრაციის, TOP 15-ისა და ფერით გამორჩევის ხელმისაწვდომობა და ფასი. ფასიანი მომსახურება აქტიურდება გადახდის დადასტურების შემდეგ, შესაბამისი პირობების შესრულებისას. კატალოგში გამოქვეყნებას სჭირდება პროფილის დამტკიცება და რეგისტრაციის აქტივაცია. ფასიანი განთავსება არ იძლევა შეკვეთების გარანტიას.',
    hall: 'ბინის ბარათზე შეიძლება საჯაროდ გამოჩნდეს გამქირავებლის სახელი, საკონტაქტო ტელეფონი, მისამართი, რუკის კოორდინატები, სტუმრების რაოდენობა, ფოტოები, ღამის ფასი და მეპატრონის მიერ გამოცხადებული თავისუფალი თარიღები. ღამის ფასთან ერთად მითითებულია ერთჯერადი სავალდებულო საფასური და დასაბრუნებელი დეპოზიტი, თუ არსებობს. ქირას, დაჯავშნას, დეპოზიტსა და გაუქმებას მხარეები უშუალოდ ათანხმებენ. Master Boy არ იღებს საცხოვრებლის ქირას და არ ადასტურებს ჯავშანს.',
    organizer: 'სახლის ან კოტეჯის ბარათზე შეიძლება საჯაროდ გამოჩნდეს გამქირავებლის სახელი, საკონტაქტო ტელეფონი, მდებარეობა, რუკის კოორდინატები, სტუმრების რაოდენობა, აღწერა, ფოტოები და ღამის ფასი. თავისუფალი თარიღები და სრული პირობები გამქირავებელთან გადაამოწმე. ქირა და ჯავშანი უშუალოდ მხარეებს შორის თანხმდება.',
    sharedPrivacy: 'ეს პოლიტიკა ვრცელდება სტუმრებზე, ხელოსნებზე, რესტორნებსა და საცხობებზე, დასასვენებელი საცხოვრებლების გამქირავებლებზე. ანგარიშის ტელეფონი და საჯარო საკონტაქტო ნომერი შეიძლება განსხვავდებოდეს. დამტკიცებული პროფილის სახელი, კონტაქტი, მდებარეობა, ფოტოები და საცხოვრებლის დეტალები შესაძლოა საჯაროდ გამოჩნდეს. პაროლი, SMS-ის კოდი, IBAN და გადახდის მონაცემები საჯარო არ არის. SMS ვერიფიკაციისას ნომერი გამოიყენება კოდის გასაგზავნად.',
  },
  ru: {
    privacy: 'Политика конфиденциальности', payments: 'Условия услуг, оплаты и возврата',
    craftsmen: 'Мастера', restaurants: 'Рестораны и пекарни', 'holiday-apartments': 'Квартиры для отдыха', 'holiday-homes': 'Дома и коттеджи для отдыха',
    links: 'Конфиденциальность и условия услуг', newTab: 'открывается в новой вкладке',
    paymentSummary: 'Плата Master Boy относится только к услугам платформы: регистрации, размещению, TOP 15 или цветовому выделению. Это не оплата работы мастера, еды или проживания. Цену и отмену этих услуг согласовывайте напрямую с исполнителем.',
    paymentHelp: 'Итоговая цена в грузинских лари показана до оплаты. Если деньги списаны без активации услуги или списание повторилось, не платите снова. Проверьте статус в кабинете и напишите на указанную ниже почту. Укажите название компании или профиля, номер заказа (если виден), дату, сумму и что нужно проверить. Не отправляйте пароль, SMS-код, полный номер карты или CVV.',
    statutory: 'Запрос на возврат рассматривается по условиям конкретного заказа и применимому законодательству. Эта информация не меняет условия уже приобретённой услуги, не ограничивает законные права и возможность обратиться в банк.',
    eventOffer: 'В кабинете видны доступность и цена регистрации, TOP 15 и цветового выделения. Платная услуга активируется после подтверждения оплаты при выполнении остальных условий. Для публикации в каталоге нужны одобрение профиля и активная регистрация. Платное размещение не гарантирует заказы.',
    hall: 'В карточке квартиры могут публиковаться имя хозяина, телефон, адрес, координаты, вместимость, фотографии, цена за ночь и указанные хозяином свободные даты. Помимо цены за ночь указываются обязательный разовый сбор и возвратный депозит, если они есть. Аренду, бронь, депозит и отмену стороны согласовывают напрямую. Master Boy не принимает оплату проживания и не подтверждает бронирование.',
    organizer: 'В карточке дома или коттеджа могут публиковаться имя хозяина, телефон, местоположение, координаты, вместимость, описание, фотографии и цена за ночь. Уточняйте свободные даты и условия у хозяина. Аренду и бронь стороны согласовывают напрямую.',
    sharedPrivacy: 'Политика распространяется на посетителей, мастеров, рестораны, пекарни и арендодателей жилья для отдыха. Телефон аккаунта и публичный контакт могут отличаться. Имя, контакт, местоположение, фотографии и данные жилья одобренного профиля могут публиковаться. Пароли, SMS-коды, IBAN и платёжные данные не публикуются. При SMS-проверке номер используется для отправки кода.',
  },
  en: {
    privacy: 'Privacy policy', payments: 'Service, payment and refund terms',
    craftsmen: 'Craftsmen', restaurants: 'Restaurants and bakeries', 'holiday-apartments': 'Holiday apartments', 'holiday-homes': 'Holiday homes and cottages',
    links: 'Privacy and service terms', newTab: 'opens in a new tab',
    paymentSummary: 'Fees paid to Master Boy cover only platform services: registration, listing, TOP 15 placement or color highlighting. They do not pay for a craftsman’s work, food or accommodation rent. Agree prices and cancellation terms directly with the provider.',
    paymentHelp: 'The final price in Georgian lari is shown before payment. If you were charged without activation or charged twice, do not pay again. Check the status in your account and email the address below. Include the business or profile name, order number if available, date, amount and what needs checking. Do not send passwords, SMS codes, full card numbers or CVV.',
    statutory: 'Refund requests are reviewed under the terms of the specific order and applicable law. This information does not change terms for services already purchased, limit statutory rights, or prevent you from contacting your bank.',
    eventOffer: 'Your dashboard shows the availability and price of registration, TOP 15 and color highlighting. Paid services activate after confirmed payment once the other applicable conditions are met. Profiles require approval and active registration before publication. Paid placement does not guarantee orders.',
    hall: 'An apartment listing may display the host name, contact phone, address, map coordinates, capacity, photos, nightly price and host-reported available dates. The nightly price, required one-time fee and refundable deposit, when applicable, are displayed separately. Rent, reservation, deposit and cancellation are agreed directly between the parties. Master Boy does not collect accommodation rent or confirm bookings.',
    organizer: 'A holiday home or cottage listing may display the host name, phone, location, map coordinates, capacity, description, photos and nightly price. Confirm available dates and final terms with the host. The parties arrange rent and reservations directly.',
    sharedPrivacy: 'This policy covers visitors, craftsmen, restaurants and bakeries, and hosts of holiday rentals. The account phone and public contact number may differ. Approved profile name, contact details, location, photos and property information may be public. Passwords, SMS codes, IBAN and payment details are not published. With SMS verification, the phone is used to send a code.',
  },
} satisfies Record<Language, Record<PolicyTopic | 'links' | 'newTab' | 'paymentSummary' | 'paymentHelp' | 'statutory' | 'eventOffer' | 'hall' | 'organizer' | 'sharedPrivacy', string>>;
