export const CAR_TYPES = ["Легковая", "Кроссовер", "Внедорожник", "Микроавтобус"] as const;
export type CarType = (typeof CAR_TYPES)[number];
export const RADII = [13, 14, 15, 16, 17, 18, 19, 20, 21, 22] as const;

export type PayMethod = "cash" | "card" | "mixed";
export interface Payment { method: PayMethod; cash: number; card: number }

export interface Employee {
  id: number;
  firstName: string;
  lastName: string;
  name: string;
  phone: string;
  role: string;
  disabled: boolean;
  telegram: boolean;
  avatar: string | null;
  onboardingDone: boolean;
  testDone: boolean;
  testErrors: number;
}

export interface Extra {
  id: number;
  name: string;
  price: number;
  from: boolean;
  unit: "set" | "wheel";
  slots: number;
}
export interface CardExtra { extraId: number; amount: number }
export interface Promo { id: number; code: string; percent: number; validUntil: string | null; active: boolean }
export interface Price { carType: CarType; radius: number; amount: number; validFrom: string }
export interface Post { id: number | null; number: number }

export type CardSource = "сайт" | "звонок" | "живая очередь";
export type CloseResult = "оплата" | "Не приехал" | "отмена";

export interface HistoryItem { at: string; who: string; text: string }
export interface GarageCar { id: number; brand: string; carType: CarType; radius: number }

export interface Card {
  id: number;
  source: CardSource;
  confirmed: boolean;
  createdAt: string;
  at: string;
  status: "открыта" | "закрыта";
  result: CloseResult | null;
  clientId: number | null;
  clientName: string;
  clientPhone: string;
  carId: number | null;
  carType: CarType;
  radius: number;
  brand: string;
  base: number;
  total: number;
  post: number;
  pay: Payment | null;
  closedAt: string | null;
  closedBy: string;
  cancelReason: string;
  promo: Promo | null;
  extras: CardExtra[];
  shiftId: number | null;
  storageId: number | null;
  version: number;
  history: HistoryItem[];
  garage: GarageCar[];
  noShows: number;
}

export type StorageStatus = "запись на сдачу" | "шины приняты" | "закрыта";
export interface StorageCard {
  id: number;
  name: string;
  phone: string;
  brand: string;
  size: string;
  source: "сайт" | "мастер" | "мультикарточка";
  status: StorageStatus;
  amount: number;
  pay: Payment | null;
  paidShiftId: number | null;
  createdAt: string;
  cardId: number | null;
  /** Открытая машина, вместе с которой оплачивается это хранение. */
  withCard?: number | null;
  photos: string[];
  thenBrigadier: string;
}

export interface Pause { id: number; start: string; end: string | null; planned: number | null; reason: string }
export interface PersonalShift {
  id: number;
  employeeId: number;
  shiftId: number;
  date: string;
  start: string;
  end: string | null;
  hours: number | null;
  manualHours: number | null;
  note: string;
  noGeo: boolean;
  pauses: Pause[];
}
export interface BrigadeShift {
  id: number;
  date: string;
  brigadierId: number | null;
  status: "открыта" | "закрыта";
  start: string;
  end: string | null;
  plannedStart: string;
  plannedEnd: string;
}
export interface ScheduleDay {
  date: string;
  brigadierId: number | null;
  members: number[];
  dayOff: boolean;
  start: string;
  end: string;
}
export interface BrigadeRequest { id: number; requesterId: number; addresseeId: number | null; shiftId: number; status: string; at: string }
export interface Absence { staffId: number; type: "vacation" | "sick_leave" | "day_off"; start: string; end: string | null; status: string }
export interface RedSlot { at: string; until: string; who: string; reason: string }

export interface Settings {
  name: string;
  address: string;
  phone: string;
  lat: number;
  lng: number;
  posts: number;
  slotMinutes: number;
  open: string;
  close: string;
  lateCancel: number;
  siteOnly: boolean;
}

export interface Snapshot {
  mode: "supabase" | "mock";
  demo: boolean;
  testMode: boolean;
  now: string;
  today: string;
  me: Employee;
  settings: Settings;
  employees: Employee[];
  shift: BrigadeShift | null;
  stale: BrigadeShift | null;
  /** Данные прошлой незакрытой смены для её бригадира. */
  previous: PreviousDay | null;
  personal: PersonalShift[];
  myMonth: { shifts: number; hours: number };
  schedule: ScheduleDay[];
  requests: BrigadeRequest[];
  absences: Absence[];
  cards: Card[];
  redSlots: RedSlot[];
  storage: StorageCard[];
  storagePhotos: boolean;
  prices: Price[];
  extras: Extra[];
  posts: Post[];
}

export interface PreviousDay { shift: BrigadeShift; cards: Card[]; storage: StorageCard[]; people: number }

export interface ClientInfo { id: number; name: string; phone: string; noShows: number; cars: GarageCar[] }
