import type { Language } from './types.js';

export const policyTopics = ['privacy', 'payments', 'craftsmen', 'restaurants', 'event-halls', 'event-organizers'] as const;
export type PolicyTopic = typeof policyTopics[number];
export function policyTopic(hash: string): PolicyTopic | null {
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
    'event-halls': 'ღონისძიებების დარბაზები',
    'event-organizers': 'ღონისძიებების ორგანიზატორები',
    links: 'კონფიდენციალურობა და მომსახურების წესები',
    newTab: 'იხსნება ახალ ჩანართში',
    paymentSummary: 'Master Boy-ისთვის გადახდილი საფასური ეხება პლატფორმის მომსახურებას: რეგისტრაციას ან განთავსებას, TOP 15-ს ან პროფილის ფერით გამორჩევას, თუ ეს არჩევანი ხელმისაწვდომია. ეს არ არის ხელოსნის სამუშაოს, საკვების, დარბაზის ჯავშნის ან ღონისძიების ორგანიზების საფასური. ამ მომსახურების ფასსა და გაუქმებას უშუალოდ მის მიმწოდებელთან ათანხმებთ.',
    paymentHelp: 'საბოლოო ფასი ლარში ჩანს გადახდამდე. თუ თანხა ჩამოიჭრა, მაგრამ მომსახურება არ გააქტიურდა, ან ჩამოჭრა განმეორდა, ხელახლა ნუ გადაიხდით. გადაამოწმეთ სტატუსი კაბინეტში და მოგვწერეთ ქვემოთ მითითებულ ელფოსტაზე. მიუთითეთ ბიზნესის ან პროფილის სახელი, შეკვეთის ნომერი (თუ ჩანს), თარიღი, თანხა და რა უნდა გადავამოწმოთ. არ გამოგზავნოთ პაროლი, SMS-ის კოდი, ბარათის სრული ნომერი ან CVV.',
    statutory: 'დაბრუნების მოთხოვნა განიხილება კონკრეტული შეკვეთის პირობებისა და მოქმედი კანონმდებლობის მიხედვით. ეს ინფორმაცია არ ცვლის უკვე შეძენილი მომსახურების პირობებს და არ ზღუდავს კანონით მინიჭებულ უფლებებს ან ბანკისთვის მიმართვას.',
    eventOffer: 'კაბინეტში ჩანს რეგისტრაციის, TOP 15-ისა და ფერით გამორჩევის ხელმისაწვდომობა და ფასი. ფასიანი მომსახურება აქტიურდება გადახდის დადასტურების შემდეგ, შესაბამისი პირობების შესრულებისას. კატალოგში გამოქვეყნებას სჭირდება პროფილის დამტკიცება და რეგისტრაციის აქტივაცია. ფასიანი განთავსება არ იძლევა შეკვეთების გარანტიას.',
    hall: 'დარბაზის პროფილში შეიძლება საჯაროდ გამოჩნდეს დასახელება, საკონტაქტო ტელეფონი, მისამართი, ტევადობა, აღწერა და ფოტოები. დარბაზის ქირას, დაჯავშნასა და გაუქმების პირობებს მომხმარებელი დარბაზთან ათანხმებს.',
    organizer: 'ორგანიზატორის პროფილში შეიძლება საჯაროდ გამოჩნდეს კომპანიის სახელი, საკონტაქტო ტელეფონი, მომსახურების ქალაქები და ღონისძიებების ტიპები, აღწერა, ლოგო და ფოტოები. ორგანიზების საფასურს, შესრულების ვადებსა და გაუქმებას მომხმარებელი ორგანიზატორთან ათანხმებს.',
    sharedPrivacy: 'ეს პოლიტიკა ვრცელდება სტუმრებზე, ხელოსნებზე, რესტორნებსა და საცხობებზე, ღონისძიებების დარბაზებსა და ორგანიზატორებზე. ანგარიშის ტელეფონი და საჯარო პროფილის საკონტაქტო ნომერი შეიძლება განსხვავდებოდეს. დამტკიცებული და აქტიური ბიზნესპროფილისთვის მითითებული სახელწოდება, საკონტაქტო ინფორმაცია, მდებარეობა, ფოტოები და მომსახურების დეტალები შეიძლება გამოჩნდეს კატალოგსა და საძიებო შედეგებში. პაროლი, SMS-ის კოდი, IBAN და შეკვეთის მონაცემები საჯარო პროფილის ნაწილი არ არის. ჩართული SMS ვერიფიკაციისას ნომერი გამოიყენება კოდის გასაგზავნად SMS-ის მომწოდებლის მეშვეობით.',
  },
  ru: {
    privacy: 'Политика конфиденциальности', payments: 'Условия услуг, оплаты и возврата',
    craftsmen: 'Мастера', restaurants: 'Рестораны и пекарни', 'event-halls': 'Залы для мероприятий', 'event-organizers': 'Организаторы мероприятий',
    links: 'Конфиденциальность и условия услуг', newTab: 'открывается в новой вкладке',
    paymentSummary: 'Плата Master Boy относится к услугам платформы: регистрации или размещению, TOP 15 или цветовому выделению профиля, если такая опция доступна. Это не оплата работы мастера, еды, бронирования зала или организации мероприятия. Цену и условия отмены этих услуг согласовывайте непосредственно с исполнителем.',
    paymentHelp: 'Итоговая цена в грузинских лари показана до оплаты. Если деньги списаны без активации услуги или списание повторилось, не платите снова. Проверьте статус в кабинете и напишите на указанную ниже почту. Укажите название компании или профиля, номер заказа (если виден), дату, сумму и что нужно проверить. Не отправляйте пароль, SMS-код, полный номер карты или CVV.',
    statutory: 'Запрос на возврат рассматривается по условиям конкретного заказа и применимому законодательству. Эта информация не меняет условия уже приобретённой услуги, не ограничивает законные права и возможность обратиться в банк.',
    eventOffer: 'В кабинете видны доступность и цена регистрации, TOP 15 и цветового выделения. Платная услуга активируется после подтверждения оплаты при выполнении остальных условий. Для публикации в каталоге нужны одобрение профиля и активная регистрация. Платное размещение не гарантирует заказы.',
    hall: 'В профиле зала могут быть опубликованы название, контактный телефон, адрес, вместимость, описание и фотографии. Стоимость аренды, бронирование и условия отмены согласовываются напрямую с залом.',
    organizer: 'В профиле организатора могут быть опубликованы название компании, контактный телефон, города, типы мероприятий, описание, логотип и фотографии. Стоимость организации, сроки и отмену согласовывают напрямую с организатором.',
    sharedPrivacy: 'Политика распространяется на посетителей, мастеров, рестораны и пекарни, залы и организаторов мероприятий. Телефон аккаунта и публичный телефон профиля могут отличаться. Название, контакты, местоположение, фотографии и описание услуг одобренного активного профиля могут появиться в каталоге и результатах поиска. Пароли, SMS-коды, IBAN и данные заказов не входят в публичный профиль. Если включена SMS-проверка, номер используется для отправки кода через SMS-провайдера.',
  },
  en: {
    privacy: 'Privacy policy', payments: 'Service, payment and refund terms',
    craftsmen: 'Craftsmen', restaurants: 'Restaurants and bakeries', 'event-halls': 'Event halls', 'event-organizers': 'Event organizers',
    links: 'Privacy and service terms', newTab: 'opens in a new tab',
    paymentSummary: 'Fees paid to Master Boy cover platform services: registration or listing, TOP 15 placement, or a profile color highlight, where available. They do not pay for a craftsman’s work, food, a hall booking or event planning. Agree prices and cancellation terms for those services directly with the provider.',
    paymentHelp: 'The final price in Georgian lari is shown before payment. If you were charged without activation or charged twice, do not pay again. Check the status in your account and email the address below. Include the business or profile name, order number if available, date, amount and what needs checking. Do not send passwords, SMS codes, full card numbers or CVV.',
    statutory: 'Refund requests are reviewed under the terms of the specific order and applicable law. This information does not change terms for services already purchased, limit statutory rights, or prevent you from contacting your bank.',
    eventOffer: 'Your dashboard shows the availability and price of registration, TOP 15 and color highlighting. Paid services activate after confirmed payment once the other applicable conditions are met. Profiles require approval and active registration before publication. Paid placement does not guarantee orders.',
    hall: 'A hall profile may publicly show the venue name, contact number, address, capacity, description and photos. Customers agree rental prices, bookings and cancellation terms directly with the venue.',
    organizer: 'An organizer profile may publicly show the company name, contact number, service cities and event types, description, logo and photos. Customers agree fees, delivery dates and cancellation terms directly with the organizer.',
    sharedPrivacy: 'This policy covers visitors, craftsmen, restaurants and bakeries, event halls and event organizers. The account phone and the public profile number can differ. The name, contacts, location, photos and service details of an approved active business profile may appear in the directory and search results. Passwords, SMS codes, bank account numbers and order details are not part of a public profile. When SMS verification is enabled, the phone number is used to send a code through the SMS provider.',
  },
} satisfies Record<Language, Record<PolicyTopic | 'links' | 'newTab' | 'paymentSummary' | 'paymentHelp' | 'statutory' | 'eventOffer' | 'hall' | 'organizer' | 'sharedPrivacy', string>>;
