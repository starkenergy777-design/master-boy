export const catalogSeo = {
  restaurants: {
    path: '/restaurants',
    image: '/images/mobile-categories/restaurants.webp',
    ka: {
      title: 'რესტორნები და საცხობები საქართველოში',
      desc: 'აირჩიეთ ქალაქი, მოძებნეთ რესტორანი ან საცხობი, ნახეთ მენიუ, ფასები და მისასვლელი მარშრუტი.',
    },
    ru: {
      title: 'Рестораны и пекарни в Грузии',
      desc: 'Выберите город, найдите ресторан или пекарню, посмотрите меню, цены и маршрут.',
    },
    en: {
      title: 'Restaurants and bakeries in Georgia',
      desc: 'Choose a city in Georgia to find restaurants and bakeries, view menus and prices, and get directions.',
    },
  },
  events: {
    path: '/holiday-rentals',
    image: '/images/home-holiday-rentals.svg',
    ka: {
      title: 'ბინები დასასვენებლად',
      desc: 'მოძებნე დღიურად გასაქირავებელი ბინები, კოტეჯები და სახლები საქართველოში ქალაქის მიხედვით ან ჯარვისით. აქირავებ საცხოვრებელს? დაამატე განცხადება.',
    },
    ru: {
      title: 'Жильё для отдыха в Грузии',
      desc: 'Найдите квартиры, коттеджи и дома посуточно в Грузии по городу или с помощью Джарвиса. Сдаёте жильё? Добавьте объявление.',
    },
    en: {
      title: 'Holiday rentals in Georgia',
      desc: 'Find holiday apartments, cottages and homes in Georgia by city or with Jarvis. Renting out a property? Add your listing.',
    },
  },
} as const;

export function homeSeo(restaurants: boolean, rentals: boolean) {
  const categories = ['ხელოსნები'];
  if (restaurants) categories.push('რესტორნები');
  if (rentals) categories.push('ბინები');
  const services = ['ხელოსანი'];
  if (restaurants) services.push('რესტორანი', 'საცხობი');
  if (rentals) services.push('ბინა დასასვენებლად');
  const join = (values: string[], conjunction: string) => values.length < 2 ? values[0]
    : values.slice(0, -1).join(', ') + conjunction + values.at(-1);
  return {
    title: 'Master Boy | მასტერ ბოი — ' + join(categories, ' და ') + ' საქართველოში',
    desc: 'მოძებნე ' + join(services, ' ან ') + ' საქართველოს ქალაქებში. ძიება რეგისტრაციის გარეშე.',
  };
}
