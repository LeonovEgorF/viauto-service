import type { Metadata } from 'next';
import Link from 'next/link';
import { PricesNote } from '@/components/service/PricesNote';
import { FaqGrid } from '@/components/service/FaqGrid';
import {
  JsonLd,
  Section,
  ServiceHero,
  Steps,
  TreadTrace,
  seoMeta,
  serviceSchema,
} from '@/components/service/ServiceKit';
import { Icon } from '@/components/Icon';
import { Reviews } from '../_home/Reviews';
import { Geo } from '../_home/Geo';
import { storagePrice } from '@/data/pricing';
import { CONTACTS } from '@/data/contacts';
import { bindMany } from '@/lib/cx';
import ui from '@/styles/ui.module.css';
import svc from '@/components/service/service.module.css';
import { StorageRequest } from './StorageRequest';

const cls = bindMany(ui, svc);
const PATH = '/hranenie-shin';
const TITLE = 'Сезонное хранение шин в Минске у ТЦ МОМО';
const DESC =
  'Хранение шин и колёс в сборе в Минске у ст. м. Могилёвская: тёплый склад, опись и акт. В кабинете видно, что шины приняты и оплата прошла. От 80 BYN за сезон.';

export const metadata: Metadata = seoMeta(PATH, TITLE, DESC);

const p = storagePrice(17);

const FAQ = [
  {
    icon: 'thermo',
    q: 'Какая температура и влажность на складе?',
    a: 'Склад отапливаемый и сухой, без сквозняков и протечек. Резина лежит на стеллажах, а не на бетоне. Температуру и влажность контролируем в течение всего сезона',
  },
  {
    icon: 'clock',
    q: 'Что будет, если я не заберу комплект вовремя?',
    a: 'За 2 недели до конца сезона напомним в Telegram или SMS. После срока хранение можно продлить помесячно по тарифу, комплект никуда не денется. Если не выходите на связь, позвоним сами',
  },
  {
    icon: 'box3',
    q: 'Как забрать шины?',
    a: 'Запишитесь на переобувку в кабинете. Там видно, что шины приняты и оплата прошла, комплект будет готов к вашему слоту',
  },
  {
    icon: 'list',
    q: 'Выдаёте ли вы акт?',
    a: 'Да. При приёмке отдаём акт с описью. В кабинете видно, что шины приняты и оплата прошла. При выдаче акт закрываем вместе с вами',
  },
] as const;

const STEPS = [
  {
    icon: (
      <>
        <circle cx="16" cy="16" r="13" />
        <circle cx="16" cy="16" r="6.5" />
        <path d="M9 5.5c2 2.5 2 5-.5 7M23 5.5c2 2.5 2 5-.5 7" />
      </>
    ),
    title: 'Мойка и осмотр',
    text: 'Моем комплект, смотрим протектор, боковины и состояние дисков',
    tm: 'при вас',
  },
  {
    icon: (
      <>
        <circle cx="16" cy="16" r="12" />
        <path d="M11 16.5l3.2 3.2L21.5 12" />
      </>
    ),
    title: 'Приёмка и оплата',
    text: 'Отмечаем комплект и оплату. В кабинете видно, что шины приняты и оплата прошла',
    tm: 'статус в кабинете',
  },
  {
    icon: (
      <>
        <path d="M8 6h16v20H8z" />
        <path d="M12 12h8M12 17h8M12 22h5" />
      </>
    ),
    title: 'Опись и акт',
    text: 'Составляем опись комплекта и отдаём акт приёма',
    tm: 'на руки при приёмке',
  },
  {
    icon: (
      <>
        <circle cx="16" cy="16" r="12" />
        <path d="M16 9v7l4.5 3" />
      </>
    ),
    title: 'Напоминание и выдача',
    text: 'За 2 недели до конца сезона напомним и выдадим комплект к вашему слоту на переобувку',
    tm: 'за 14 дней до конца сезона',
  },
];

export default function StoragePage() {
  return (
    <main className="wrap">
      <JsonLd
        data={serviceSchema({
          name: 'Сезонное хранение шин',
          description: DESC,
          path: PATH,
          offers: [
            { name: 'Хранение шин без дисков, сезон 6 месяцев', price: p.tires },
            { name: 'Хранение колёс в сборе, сезон 6 месяцев', price: p.rims },
          ],
        })}
      />
      <ServiceHero
        crumb="Хранение шин"
        titleLines={['Сезонное хранение шин', 'в Минске у ТЦ МОМО']}
        lead="Тёплый сухой склад, опись и акт при приёмке. В кабинете видно, что шины приняты и оплата прошла"
        ctaLabel="Записаться на сдачу"
        ctaHref="#request"
        facts={[
          { icon: 'thermo', title: 'Тёплый склад', text: 'сухо, без перепадов' },
          { icon: 'list', title: 'Опись и акт', text: 'на каждый комплект' },
          { icon: 'chk', title: 'Шины приняты', text: 'статус в кабинете' },
          { icon: 'rcp', title: 'Оплата прошла', text: 'видно там же' },
        ]}
        visual={{
          badgeLabel: 'статус',
          badge: 'приняты',
          title: 'Michelin Primacy 4 · 215/60 R17',
          sub: 'шины приняты · оплата прошла',
        }}
      />
      <TreadTrace />

      <Section
        n="01"
        title="Тарифы и условия"
        first
        more={
          <Link href="/#prices">
            Все цены
            <Icon name="arr" className={cls('i')} />
          </Link>
        }
      >
        <div className={cls('tar')}>
          <div className={cls('tc', 'feat')}>
            <div className={cls('k')}>комплект 4 шт</div>
            <h3>Шины без дисков</h3>
            <div className={cls('sub')}>резина на хранение, диски остаются у вас</div>
            <div className={cls('prow')}>
              <span>
                Сезон, 6 месяцев<small>выгоднее всего</small>
              </span>
              <b>
                {p.tires}
                <em>BYN*</em>
              </b>
            </div>
            <div className={cls('prow', 'm')}>
              <span>Помесячно</span>
              <b>
                {p.monthTires}
                <em>BYN/мес*</em>
              </b>
            </div>
            <div className={cls('note')}>+ пакеты для шин, 5 BYN, если нужны</div>
          </div>
          <div className={cls('tc')}>
            <div className={cls('k')}>комплект 4 шт</div>
            <h3>Колёса в сборе</h3>
            <div className={cls('sub')}>шины на дисках, готовы к установке</div>
            <div className={cls('prow')}>
              <span>
                Сезон, 6 месяцев<small>выгоднее всего</small>
              </span>
              <b>
                {p.rims}
                <em>BYN*</em>
              </b>
            </div>
            <div className={cls('prow', 'm')}>
              <span>Помесячно</span>
              <b>
                {p.monthRims}
                <em>BYN/мес*</em>
              </b>
            </div>
            <div className={cls('note')}>диски любого типа, литые и стальные</div>
          </div>
          <div className={cls('tc')}>
            <div className={cls('k')}>что входит</div>
            <h3>Условия хранения</h3>
            <ul className={cls('cond')}>
              {[
                'Опись и акт|при приёмке и при выдаче',
                'Шины приняты|статус в кабинете',
                'Оплата прошла|видно там же',
                'Продление|помесячно после сезона',
              ].map((row) => {
                const [b, t] = row.split('|');
                return (
                  <li key={b}>
                    <Icon name="chk" className={cls('i')} />
                    <span>
                      <b>{b}</b> {t}
                    </span>
                  </li>
                );
              })}
            </ul>
          </div>
        </div>
        <PricesNote />
      </Section>

      <Section n="02" title="Как проходит приёмка и выдача">
        <Steps steps={STEPS} />
      </Section>

      <Section
        n="03"
        title="Запись на сдачу шин"
        id="request"
        more={
          <a href={CONTACTS.phoneHref}>
            Только позвонить: {CONTACTS.phone}
            <Icon name="arr" className={cls('i')} />
          </a>
        }
      >
        <StorageRequest />
      </Section>

      <Section n="04" title="Частые вопросы">
        <FaqGrid items={[...FAQ]} />
      </Section>
      <Reviews />
      <Geo />
    </main>
  );
}
