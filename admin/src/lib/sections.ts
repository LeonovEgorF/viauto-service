/** Разделы админки из плана, пункт 4.1. Содержание будет следующими пунктами этапа 5. */
export const ADMIN_SECTIONS = [
  { slug: 'smeny', title: 'Смены', short: 'Смены' },
  { slug: 'grafik', title: 'График', short: 'График' },
  { slug: 'brigady', title: 'Персонал', short: 'Персонал' },
  { slug: 'kassa', title: 'Касса', short: 'Касса' },
  { slug: 'metriki', title: 'Метрики', short: 'Метрики' },
  { slug: 'hranenie', title: 'Хранение шин', short: 'Хранение шин' },
  { slug: 'nepoladki', title: 'Технические неполадки', short: 'Неполадки' },
  { slug: 'klienty', title: 'Клиенты', short: 'Клиенты' },
  { slug: 'promo', title: 'Промо', short: 'Промо' },
  { slug: 'nastroyki', title: 'Настройки', short: 'Настройки' },
] as const;

export type AdminSectionSlug = (typeof ADMIN_SECTIONS)[number]['slug'];

/** Подписи для крупных кнопок в мобильном меню «Ещё». */
export const MORE_HINTS: Record<string, string> = {
  grafik: 'график смен и выходы',
  brigady: 'сотрудники и бригады',
  metriki: 'только чтение',
  klienty: 'история',
  promo: 'коды',
  nepoladki: 'техсигналы',
  hranenie: 'склад и сроки',
  nastroyki: 'сервис',
};
