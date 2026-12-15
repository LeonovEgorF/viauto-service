import type {
  AddonId,
  CalculatorState,
  CarType,
  Estimate,
  EstimateLine,
  PromoCode,
  PromoCodeId,
  PromoStatus,
  Radius,
} from '@/types/viauto';

export const CAR_TYPES: { id: CarType; title: string }[] = [
  { id: 'sedan', title: 'Легковая' },
  { id: 'crossover', title: 'Кроссовер' },
  { id: 'suv', title: 'Внедорожник' },
  { id: 'minibus', title: 'Микроавтобус' },
];

export const RADII: Radius[] = [13, 14, 15, 16, 17, 18, 19, 20, 21, 22];

export const WHEELS = 4;

/**
 * Комплекс «шиномонтаж» за 4 колеса, BYN.
 * Легковая взята из утверждённой таблицы на главной (R17 = 80).
 * Ячейки, которые в макете были «—», заполнены примерно: сверить с Лёней.
 */
export const PRICE_MATRIX: Record<CarType, Record<Radius, number>> = {
  sedan: { 13: 60, 14: 65, 15: 70, 16: 78, 17: 80, 18: 95, 19: 105, 20: 120, 21: 135, 22: 150 },
  crossover: {
    13: 70,
    14: 75,
    15: 80,
    16: 88,
    17: 95,
    18: 105,
    19: 115,
    20: 130,
    21: 145,
    22: 160,
  },
  suv: { 13: 80, 14: 85, 15: 90, 16: 98, 17: 105, 18: 115, 19: 125, 20: 140, 21: 155, 22: 170 },
  minibus: {
    13: 85,
    14: 90,
    15: 95,
    16: 105,
    17: 115,
    18: 125,
    19: 135,
    20: 150,
    21: 165,
    22: 180,
  },
};

/** Доля строк сметы в комплексе: снятие/установка 25%, монтаж 37,5%, балансировка 37,5% (80 = 20 + 30 + 30). */
const SHARES = { mount: 0.25, tire: 0.375 } as const;

export interface Addon {
  id: AddonId;
  title: string;
  note: string;
  price: number;
  isFrom: boolean;
  minutes: number;
  /** Строка во всю ширину под сеткой 2×2 на десктопе */
  wide?: boolean;
}

export const ADDONS: Addon[] = [
  {
    id: 'puncture',
    title: 'Ремонт прокола',
    note: '+15 мин',
    price: 15,
    isFrom: false,
    minutes: 15,
  },
  {
    id: 'alloyRepair',
    title: 'Правка литых дисков',
    note: '+40 мин',
    price: 30,
    isFrom: true,
    minutes: 40,
  },
  {
    id: 'steelRolling',
    title: 'Раскатка стальных',
    note: '+30 мин',
    price: 20,
    isFrom: true,
    minutes: 30,
  },
  {
    id: 'storage',
    title: 'Хранение шин',
    note: 'сезон, ячейка и фото',
    price: 80,
    isFrom: true,
    minutes: 5,
  },
  {
    id: 'bags',
    title: 'Пакеты для шин',
    note: '4 шт, если нужны',
    price: 5,
    isFrom: false,
    minutes: 0,
    wide: true,
  },
];

export const PROMO_CODES: PromoCode[] = [
  {
    code: 'ХРАНЕНИЕ5',
    percent: 5,
    title: 'Переобувка + хранение',
    appliesTo: 'all',
    requiresAddon: ['storage'],
    hint: 'Код работает вместе с хранением шин',
  },
  {
    code: 'ПОСТОЯННЫЙ7',
    percent: 7,
    title: 'Сезонная скидка постоянным',
    appliesTo: 'all',
    hint: 'Со второго визита',
  },
  {
    code: 'СЕТ10',
    percent: 10,
    title: 'Правка и раскатка дисков',
    appliesTo: ['alloyRepair', 'steelRolling'],
    requiresAddon: ['alloyRepair', 'steelRolling'],
    hint: 'Код работает с правкой или раскаткой дисков',
  },
];

export const DEFAULT_STATE: CalculatorState = {
  carType: 'sedan',
  radius: 17,
  addons: [],
  promoCode: null,
};

export function carTypeTitle(id: CarType): string {
  return CAR_TYPES.find((t) => t.id === id)?.title ?? '';
}

export function normalizePromo(raw: string): string {
  return raw.trim().toUpperCase().replace(/\s+/g, '');
}

export function findPromo(raw: string): PromoCode | undefined {
  const code = normalizePromo(raw);
  return PROMO_CODES.find((p) => p.code === code);
}

/** «7,50» — как в смете макета */
export function formatPerWheel(value: number): string {
  return Number.isInteger(value) ? String(value) : value.toFixed(2).replace('.', ',');
}

function baseMinutes(state: CalculatorState): number {
  const byRadius = state.radius >= 20 ? 10 : state.radius >= 18 ? 5 : 0;
  const byType: Record<CarType, number> = { sedan: 0, crossover: 5, suv: 10, minibus: 15 };
  return 30 + byRadius + byType[state.carType];
}

export function calculateEstimate(state: CalculatorState): Estimate {
  const total4 = PRICE_MATRIX[state.carType][state.radius];
  // Цена за колесо округляется до 0,50 BYN, остаток уходит в балансировку: 80 = 4×5 + 4×7,50 + 4×7,50
  const toHalf = (v: number) => Math.round(v * 2) / 2;
  const mount = toHalf((total4 * SHARES.mount) / WHEELS) * WHEELS;
  const tire = toHalf((total4 * SHARES.tire) / WHEELS) * WHEELS;
  const balance = total4 - mount - tire;

  const base: EstimateLine[] = [
    {
      id: 'mount',
      title: 'Снятие и установка',
      note: `${WHEELS} × ${formatPerWheel(mount / WHEELS)}`,
      amount: mount,
    },
    {
      id: 'tire',
      title: 'Монтаж и демонтаж шин',
      note: `${WHEELS} × ${formatPerWheel(tire / WHEELS)}`,
      amount: tire,
    },
    {
      id: 'balance',
      title: 'Балансировка',
      note: `${WHEELS} × ${formatPerWheel(balance / WHEELS)}`,
      amount: balance,
    },
  ];

  const selected = ADDONS.filter((a) => state.addons.includes(a.id));
  const addons: EstimateLine[] = selected.map((a) => ({
    id: a.id,
    title: a.title,
    note: a.isFrom ? 'от' : undefined,
    amount: a.price,
    isFrom: a.isFrom,
  }));

  const subtotal = [...base, ...addons].reduce((sum, l) => sum + l.amount, 0);
  const promo = resolvePromo(state, addons);
  const discount = promo.kind === 'applied' ? promo.amount : 0;

  return {
    base,
    addons,
    subtotal,
    discount,
    total: subtotal - discount,
    isFrom: addons.some((l) => l.isFrom),
    minutes: baseMinutes(state) + selected.reduce((m, a) => m + a.minutes, 0),
    promo,
  };
}

function resolvePromo(state: CalculatorState, addonLines: EstimateLine[]): PromoStatus {
  if (!state.promoCode) return { kind: 'none' };
  const promo = findPromo(state.promoCode);
  if (!promo) return { kind: 'unknown', code: state.promoCode };
  if (promo.requiresAddon && !promo.requiresAddon.some((id) => state.addons.includes(id))) {
    return { kind: 'needsAddon', code: promo.code, hint: promo.hint };
  }
  const scope = promo.appliesTo;
  const base =
    scope === 'all'
      ? PRICE_MATRIX[state.carType][state.radius] + addonLines.reduce((s, l) => s + l.amount, 0)
      : addonLines
          .filter((l) => (scope as string[]).includes(l.id))
          .reduce((s, l) => s + l.amount, 0);
  return {
    kind: 'applied',
    code: promo.code,
    percent: promo.percent,
    amount: Math.round((base * promo.percent) / 100),
  };
}

export function promoCodeIds(): PromoCodeId[] {
  return PROMO_CODES.map((p) => p.code);
}

/** Примерные цены по дискам и хранению, BYN: сверить с владельцем перед запуском. */
export const discPrice = (r: number) => ({ alloy: 30 + (r - 13) * 5, steel: 20 + (r - 13) * 3 });

export const storagePrice = (r: number) => ({
  tires: r <= 17 ? 80 : 90,
  rims: r <= 17 ? 100 : 110,
  monthTires: 15,
  monthRims: 20,
});

export const BUNDLE_PROMO: PromoCodeId = 'ХРАНЕНИЕ5';
