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
  'Хранение шин и колёс в сборе в Минске у ст. м. Могилёвская: тёплый склад, опись и акт, фото комплекта в кабинете, бирка с ячейкой. От 80 BYN за сезон.';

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
    a: 'Выберите время в «Моих записях» и нажмите «Записаться на переобувку». Номер ячейки и радиус подставятся мастеру автоматически, комплект будет готов к вашему слоту',
  },
  {
    icon: 'list',
    q: 'Выдаёте ли вы акт?',
    a: 'Да. При приёмке выдаём акт с описью и номером ячейки, фото комплекта сохраняются в личном кабинете. При выдаче акт закрываем вместе с вами',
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
        <path d="M5 11h5l2-3.5h8L22 11h5v14H5z" />
        <circle cx="16" cy="17.5" r="4.5" />
      </>
    ),
    title: 'Фотофиксация',
    text: 'Снимаем каждое колесо, фото сразу попадают в личный кабинет',
    tm: 'в кабинете «Хранение шин»',
  },
  {
    icon: (
      <>
        <path d="M4 16V6h10l14 14-10 10z" />
        <circle cx="9.5" cy="11.5" r="1.6" />
      </>
    ),
    title: 'Бирка и акт',
    text: 'Вешаем бирку с номером ячейки, на руки отдаём акт приёма с описью',
    tm: 'ячейка, например B-14',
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
        lead="Тёплый сухой склад, опись и фото комплекта при приёмке. Бирка с номером ячейки, акт на руки и выдача к вашему слоту на переобувку"
        ctaLabel="Оставить заявку на хранение"
        ctaHref="#request"
        facts={[
          { icon: 'thermo', title: 'Тёплый склад', text: 'сухо, без перепадов' },
          { icon: 'list', title: 'Опись и акт', text: 'на каждый комплект' },
          { icon: 'cam', title: 'Фото при приёмке', text: 'в личном кабинете' },
          { icon: 'tag', title: 'Бирка с ячейкой', text: 'номер за вами весь сезон' },
        ]}
        visual={{
          badgeLabel: 'ячейка',
          badge: 'B-14',
          title: 'Michelin Primacy 4 · 215/60 R17',
          sub: 'принято 18.10.2026 · оплачено до 15.05.2027',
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
                'Фото комплекта|сразу в кабинете',
                'Бирка и ячейка|закреплены за вами',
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
        title="Расчёт и заявка"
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
