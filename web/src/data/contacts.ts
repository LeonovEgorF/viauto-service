export const CONTACTS = {
  brand: 'ВиАвто',
  legalName: 'ИП Самосейко Е.Л.',
  phone: '+375 (29) 106-74-11',
  phoneHref: 'tel:+375291067411',
  /** Демо-заглушка: настоящий бот появится на этапе уведомлений */
  telegram: 'https://t.me/viauto_by_bot',
  address: 'Минск, у ТЦ МОМО',
  addressNote: 'Въезд со стороны парковки ТЦ, от ст. м. Могилёвская 5 минут пешком',
  metro: 'Могилёвская',
  geo: { lat: 53.8616, lng: 27.6745 },
  /** Яндекс Карты строят маршрут от текущего места до точки */
  routeHref: 'https://yandex.by/maps/?rtext=~53.8616%2C27.6745&rtt=auto',
  yandexReviews:
    'https://yandex.by/maps/?text=%D0%92%D0%B8%D0%90%D0%B2%D1%82%D0%BE%20%D0%9C%D0%9E%D0%9C%D0%9E',
  rating: 5.0,
  reviewCount: 188,
  hours: {
    season: { label: 'Сезон: апр, май, окт, ноя', value: '9:00–21:00' },
    regular: { label: 'Обычное время', value: '9:00–20:00' },
  },
  openUntil: '21:00',
} as const;
