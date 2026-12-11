export type CarType = 'sedan' | 'crossover' | 'suv' | 'minibus';

export type Radius = 13 | 14 | 15 | 16 | 17 | 18 | 19 | 20 | 21 | 22;

export type AddonId = 'puncture' | 'alloyRepair' | 'steelRolling' | 'storage' | 'bags';

export type PromoCodeId = 'ХРАНЕНИЕ5' | 'ПОСТОЯННЫЙ7' | 'СЕТ10';

export interface CalculatorState {
  carType: CarType;
  radius: Radius;
  addons: AddonId[];
  promoCode: string | null;
}

export interface EstimateLine {
  id: string;
  title: string;
  /** Пояснение к строке: «4 × 5», «от» и т.п. */
  note?: string;
  amount: number;
  /** Цена «от»: окончательная сумма зависит от состояния диска/шины */
  isFrom?: boolean;
}

export type PromoStatus =
  | { kind: 'none' }
  | { kind: 'applied'; code: PromoCodeId; percent: number; amount: number }
  | { kind: 'needsAddon'; code: PromoCodeId; hint: string }
  | { kind: 'unknown'; code: string };

export interface Estimate {
  base: EstimateLine[];
  addons: EstimateLine[];
  subtotal: number;
  discount: number;
  total: number;
  isFrom: boolean;
  minutes: number;
  promo: PromoStatus;
}

export interface PromoCode {
  code: PromoCodeId;
  percent: number;
  title: string;
  /** Скидка действует только при выбранном допе */
  requiresAddon?: AddonId[];
  /** На что считается скидка: весь чек или только строки допов */
  appliesTo: 'all' | AddonId[];
  hint: string;
}

export type BookingStatus =
  'pending' | 'confirmed' | 'in_progress' | 'done' | 'cancelled' | 'no_show';

export interface Booking {
  id: string;
  /** ISO-строка начала слота */
  startsAt: string;
  slotLabel: string;
  calc: CalculatorState;
  total: number;
  status: BookingStatus;
  clientName: string;
  phone: string;
  carId?: string;
  carTitle?: string;
  channel: 'telegram' | 'sms';
  minutes: number;
  /** Ячейка хранения, если клиент едет переобуваться со склада */
  storageCell?: string;
  createdAt: string;
}

export interface SavedCar {
  id: string;
  title: string;
  plate?: string;
  carType: CarType;
  radius: Radius;
  color?: string;
  tireSize?: string;
  lastVisit?: string;
  lastTotal?: number;
}

export interface StorageSet {
  id: string;
  carId?: string;
  title: string;
  cell: string;
  tireSize: string;
  onRims: boolean;
  season: 'summer' | 'winter';
  qty: number;
  photos: string[];
  paidUntil: string;
  acceptedAt: string;
}

export interface Slot {
  id: string;
  startsAt: string;
  label: string;
  free: boolean;
}

export interface ServiceCard {
  slug: string;
  href: string;
  title: string;
  text: string;
  priceFrom: number;
  icon: 'tire' | 'storage' | 'alloy' | 'steel' | 'puncture';
}
