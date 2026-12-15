import { Header } from '@/components/Header';
import { Footer } from '@/components/Footer';
import { ReturningClientBar } from '@/components/ReturningClientBar';
import { CONTACTS } from '@/data/contacts';

const SITE_URL = 'https://viauto.by';

const jsonLd = {
  '@context': 'https://schema.org',
  '@type': 'AutoRepair',
  name: 'ВиАвто-Сервис',
  url: SITE_URL,
  image: `${SITE_URL}/img/a-wheel-lift.jpg`,
  telephone: '+375291067411',
  priceRange: '15–180 BYN',
  address: {
    '@type': 'PostalAddress',
    addressLocality: 'Минск',
    addressCountry: 'BY',
    streetAddress: 'у ТЦ МОМО, въезд со стороны парковки ТЦ',
  },
  geo: { '@type': 'GeoCoordinates', latitude: CONTACTS.geo.lat, longitude: CONTACTS.geo.lng },
  hasMap: CONTACTS.routeHref,
  openingHoursSpecification: [
    {
      '@type': 'OpeningHoursSpecification',
      dayOfWeek: ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'],
      opens: '09:00',
      closes: '20:00',
    },
  ],
  aggregateRating: {
    '@type': 'AggregateRating',
    ratingValue: CONTACTS.rating.toFixed(1),
    reviewCount: CONTACTS.reviewCount,
    bestRating: '5',
  },
  areaServed: 'Минск',
  description:
    'Шиномонтаж, балансировка, сезонное хранение шин, правка литых и раскатка стальных дисков рядом со ст. м. Могилёвская.',
};

export default function SiteLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
      />
      <ReturningClientBar />
      <Header />
      {children}
      <Footer />
    </>
  );
}
