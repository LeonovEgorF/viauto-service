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
import { Geo } from '../_home/Geo';
import { RADII, discPrice } from '@/data/pricing';
import { bindMany } from '@/lib/cx';
import ui from '@/styles/ui.module.css';
import svc from '@/components/service/service.module.css';
import { DiskCalc } from './DiskCalc';

const cls = bindMany(ui, svc);
const PATH = '/pravka-diskov';
const TITLE = 'Правка и ремонт литых дисков в Минске у ТЦ МОМО';
const DESC =
  'Правка литых дисков от 30 BYN и раскатка стальных от 20 BYN в Минске у ст. м. Могилёвская: диагностика на стенде, выправка, проверка биения, балансировка. Цена до начала работы.';

export const metadata: Metadata = seoMeta(PATH, TITLE, DESC);

const FAQ = [
  {
    icon: 'clock',
    q: 'Сколько занимает правка одного диска?',
    a: 'Обычно около 40 минут на диск вместе с проверкой биения. Если вы записались на переобувку, правим диски в тот же визит и сразу собираем колёса',
  },
  {
    icon: 'info',
    q: 'Всегда ли получается выправить диск?',
    a: 'Нет. Трещины и сильные сколы мы не варим и не выправляем: скажем об этом после диагностики на стенде, до начала работы, и вы ничего не платите за осмотр',
  },
  {
    icon: 'list',
    q: 'Чем отличается правка литых от раскатки стальных?',
    a: 'Литой диск хрупкий, поэтому его выправляем аккуратно, при необходимости с локальным прогревом. Штампованный стальной диск раскатываем на станке: он пластичный и возвращает форму без нагрева',
  },
  {
    icon: 'tag',
    q: 'Есть ли скидка, если делать вместе с шиномонтажом?',
    a: 'Да, −10% по коду СЕТ10 при заказе правки или раскатки вместе с комплексным шиномонтажом. Код можно ввести в калькуляторе или при записи',
  },
] as const;

const STEPS = [
  {
    icon: (
      <>
        <circle cx="16" cy="16" r="12" />
        <circle cx="16" cy="16" r="3" />
        <path d="M16 4v6M16 22v6M4 16h6M22 16h6" />
      </>
    ),
    title: 'Диагностика на стенде',
    text: 'Замеряем радиальное и торцевое биение, ищем трещины и сколы',
    tm: 'до начала работ, бесплатно',
  },
  {
    icon: (
      <>
        <path d="M5 22h22M9 22c0-8 3-13 7-13s7 5 7 13" />
        <path d="M16 4v5" />
      </>
    ),
    title: 'Выправка',
    text: 'Литой диск правим без нагрева или с локальным прогревом, стальной раскатываем на станке',
    tm: '~40 мин на диск',
  },
  {
    icon: (
      <>
        <circle cx="16" cy="16" r="12" />
        <path d="M10.5 16.5l4 4 7-8" />
      </>
    ),
    title: 'Проверка геометрии',
    text: 'Повторно замеряем биение: диск должен уложиться в допуск',
    tm: 'результат покажем на стенде',
  },
  {
    icon: (
      <>
        <circle cx="16" cy="16" r="13" />
        <circle cx="16" cy="16" r="6.5" />
        <path d="M16 3v4M16 25v4M3 16h4M25 16h4" />
      </>
    ),
    title: 'Балансировка',
    text: 'Собираем колесо и балансируем, чтобы руль не бил на скорости',
    tm: 'вместе с шиномонтажом',
  },
];

export default function DisksPage() {
  return (
    <main className="wrap">
      <JsonLd
        data={serviceSchema({
          name: 'Правка литых и раскатка стальных дисков',
          description: DESC,
          path: PATH,
          offers: [
            { name: 'Правка литого диска', price: discPrice(13).alloy },
            { name: 'Раскатка стального диска', price: discPrice(13).steel },
          ],
        })}
      />
      <ServiceHero
        crumb="Правка дисков"
        titleLines={['Правка и ремонт литых дисков', 'в Минске у ТЦ МОМО']}
        lead="Диагностика на стенде и точная цена до начала работы. Выправляем литые диски после ям, раскатываем стальные, сразу балансируем колесо"
        ctaLabel="Рассчитать и записаться"
        ctaHref="#request"
        facts={[
          { icon: 'info', title: 'Диагностика', text: 'на стенде, до работы' },
          { icon: 'clock', title: '~40 минут', text: 'на один диск' },
          { icon: 'chk', title: 'Проверка биения', text: 'результат на стенде' },
          { icon: 'tag', title: '−10% с монтажом', text: 'по коду СЕТ10' },
        ]}
        visual={{
          badgeLabel: 'правка от',
          badge: `${discPrice(13).alloy} BYN`,
          title: 'Литой диск R13–R22',
          sub: 'цена зависит от радиуса и повреждения',
        }}
      />
      <TreadTrace />

      <Section
        n="01"
        title="Тарифы по радиусам"
        first
        more={
          <Link href="/#prices">
            Все цены
            <Icon name="arr" className={cls('i')} />
          </Link>
        }
      >
        <div className={cls('tar', 'two')}>
          <div className={cls('tc', 'feat')}>
            <div className={cls('k')}>за 1 диск</div>
            <h3>Правка литых дисков</h3>
            <div className={cls('sub')}>
              после ям и бордюров, без нагрева или с локальным прогревом
            </div>
            <div className={cls('dgrid')}>
              {RADII.map((r) => (
                <div key={r} className={cls('dcell')}>
                  <b>R{r}</b>от {discPrice(r).alloy}
                </div>
              ))}
            </div>
          </div>
          <div className={cls('tc')} id="raskatka">
            <div className={cls('k')}>за 1 диск</div>
            <h3>Раскатка стальных дисков</h3>
            <div className={cls('sub')}>штампованные диски, выравнивание на станке</div>
            <div className={cls('dgrid')}>
              {RADII.map((r) => (
                <div key={r} className={cls('dcell')}>
                  <b>R{r}</b>от {discPrice(r).steel}
                </div>
              ))}
            </div>
          </div>
        </div>
        <PricesNote />
      </Section>

      <Section n="02" title="Как проходит работа">
        <Steps steps={STEPS} />
      </Section>
      <Section n="03" title="Расчёт и запись" id="request">
        <DiskCalc />
      </Section>
      <Section n="04" title="Частые вопросы">
        <FaqGrid items={[...FAQ]} />
      </Section>
      <Geo />
    </main>
  );
}
