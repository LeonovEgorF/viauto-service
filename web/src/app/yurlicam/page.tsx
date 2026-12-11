import type { Metadata } from 'next';
import { FaqGrid } from '@/components/service/FaqGrid';
import {
  Footnote,
  JsonLd,
  Section,
  ServiceHero,
  Steps,
  TreadTrace,
  seoMeta,
  serviceSchema,
} from '@/components/service/ServiceKit';
import { Icon } from '@/components/Icon';
import { Geo } from '../_home/Geo';
import { bindMany } from '@/lib/cx';
import ui from '@/styles/ui.module.css';
import svc from '@/components/service/service.module.css';
import { B2bRequest } from './B2bRequest';

const cls = bindMany(ui, svc);
const PATH = '/yurlicam';
const TITLE = 'Шиномонтаж для юрлиц и автопарков в Минске у ТЦ МОМО';
const DESC =
  'Шиномонтаж и хранение шин для организаций и автопарков в Минске у ст. м. Могилёвская: безналичный расчёт, договор и закрывающие документы, приоритетные окна, единая карта хранения комплектов.';

export const metadata: Metadata = seoMeta(PATH, TITLE, DESC);

const FAQ = [
  {
    icon: 'rcp',
    q: 'Какие документы вы даёте?',
    a: 'Договор, счёт на оплату и акт выполненных работ на каждый заезд. Работаем с НДС или по УСН: условия уточняем при заключении договора',
  },
  {
    icon: 'clock',
    q: 'Как работает приоритет для автопарка?',
    a: 'По договору вы заранее бронируете окна на неделю или месяц, машины заезжают ко времени без живой очереди. Если машин много, делим парк на несколько заездов',
  },
  {
    icon: 'box3',
    q: 'Можно ли хранить шины всего парка?',
    a: 'Да. Каждый комплект получает бирку и ячейку, а в личном кабинете компании виден единый список: какая машина, где лежит комплект и до какой даты оплачено',
  },
  {
    icon: 'tag',
    q: 'Есть ли скидки для организаций?',
    a: 'Цену считаем по парку и регулярности заездов. Укажите число машин в запросе, и мы пришлём коммерческое предложение с итоговой стоимостью',
  },
] as const;

const BENEFITS = [
  {
    k: 'расчёт',
    h: 'Безнал и документы',
    items: [
      'Безналичный расчёт по счёту',
      'Договор, акт на каждый заезд',
      'НДС или УСН: условия уточняем*',
    ],
  },
  {
    k: 'время',
    h: 'Приоритет для парка',
    items: [
      'Окна бронируются заранее на период',
      'Заезд ко времени, без живой очереди',
      'Парк делим на несколько заездов',
    ],
  },
  {
    k: 'склад',
    h: 'Единая карта хранения',
    items: [
      'Бирка и ячейка на каждый комплект',
      'Список комплектов по машинам в кабинете',
      'Напоминание о сроке за 2 недели',
    ],
  },
];

const STEPS = [
  {
    icon: (
      <>
        <path d="M5 8h22v14H13l-6 5v-5H5z" />
        <path d="M10 13h12M10 17h7" />
      </>
    ),
    title: 'Запрос',
    text: 'Оставляете название компании, размер парка и телефон',
    tm: 'за минуту на сайте',
  },
  {
    icon: (
      <>
        <path d="M8 3h13l5 5v21H8z" />
        <path d="M21 3v5h5M12 15h10M12 20h10" />
      </>
    ),
    title: 'КП и договор',
    text: 'Присылаем коммерческое предложение, согласуем условия и подписываем договор',
    tm: 'обычно в течение дня',
  },
  {
    icon: (
      <>
        <rect x="4" y="6" width="24" height="21" rx="2" />
        <path d="M4 12h24M10 3v6M22 3v6" />
      </>
    ),
    title: 'График заездов',
    text: 'Бронируем окна под ваш парк и закрепляем ячейки хранения',
    tm: 'неделя или месяц вперёд',
  },
  {
    icon: (
      <>
        <path d="M7 3h18v26l-4-3-5 3-5-3-4 3z" />
        <path d="M11 10h10M11 15h10" />
      </>
    ),
    title: 'Акты и отчёт',
    text: 'После каждого заезда отдаём акт, в кабинете виден состав работ по машинам',
    tm: 'закрывающие документы',
  },
];

export default function B2bPage() {
  return (
    <main className="wrap">
      <JsonLd
        data={serviceSchema({
          name: 'Шиномонтаж для юридических лиц и автопарков',
          description: DESC,
          path: PATH,
        })}
      />
      <ServiceHero
        crumb="Юрлицам"
        titleLines={['Шиномонтаж для юрлиц', 'и автопарков у ТЦ МОМО']}
        lead="Безналичный расчёт, договор и закрывающие документы, окна под ваш парк и единая карта хранения комплектов. Без очереди и без ручной переписки"
        ctaLabel="Запросить коммерческое предложение"
        ctaHref="#request"
        facts={[
          { icon: 'rcp', title: 'Безнал и договор', text: 'счёт и акты на заезд' },
          { icon: 'clock', title: 'Приоритет', text: 'окна под ваш парк' },
          { icon: 'box3', title: 'Единая карта', text: 'хранение всех комплектов' },
          { icon: 'list', title: 'Отчёт по машинам', text: 'что и когда сделано' },
        ]}
        visual={{
          badgeLabel: 'для парков',
          badge: 'B2B',
          title: 'Договор · безнал · акты',
          sub: 'условия по НДС и УСН уточняются при подписании',
        }}
      />
      <TreadTrace />

      <Section n="01" title="Что получает компания" first>
        <div className={cls('tar')}>
          {BENEFITS.map((b) => (
            <div key={b.h} className={cls('tc')}>
              <div className={cls('k')}>{b.k}</div>
              <h3>{b.h}</h3>
              <ul className={cls('cond')}>
                {b.items.map((it) => (
                  <li key={it}>
                    <Icon name="chk" className={cls('i')} />
                    <span>{it}</span>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
        <Footnote>
          Условия по НДС и УСН, форма договора и скидки для парка уточняются с владельцем перед
          запуском
        </Footnote>
      </Section>

      <Section n="02" title="Как начать работу">
        <Steps steps={STEPS} />
      </Section>
      <Section n="03" title="Запросить коммерческое предложение" id="request">
        <B2bRequest />
      </Section>
      <Section n="04" title="Частые вопросы">
        <FaqGrid items={[...FAQ]} />
      </Section>
      <Geo />
    </main>
  );
}
