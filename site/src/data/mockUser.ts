import type { CalculatorState, SavedCar, StorageSet } from '@/types/viauto';

/** Демо-клиент для кабинета (вход по номеру без пароля). */
export const MOCK_USER = {
  name: 'Андрей',
  phone: '+375296140082',
  discountPercent: 7,
};

export const MOCK_CARS: SavedCar[] = [
  {
    id: 'car-1',
    title: 'Geely Coolray',
    color: 'белый',
    carType: 'sedan',
    radius: 17,
    tireSize: '215/60',
    lastVisit: '18.04.2026',
    lastTotal: 80,
  },
  {
    id: 'car-2',
    title: 'VW Polo',
    color: 'серый',
    carType: 'sedan',
    radius: 15,
    tireSize: '185/60',
    lastVisit: '21.10.2025',
    lastTotal: 70,
  },
];

export const MOCK_STORAGE: StorageSet[] = [
  {
    id: 'st-1',
    carId: 'car-1',
    title: 'Michelin Primacy 4',
    cell: 'B-14',
    tireSize: '215/60 R17',
    onRims: false,
    season: 'summer',
    qty: 4,
    photos: ['боковина', 'протектор'],
    paidUntil: '2027-05-15',
    acceptedAt: '2026-10-18',
  },
];

export interface PastVisit {
  id: string;
  season: string;
  date: string;
  service: string;
  carTitle: string;
  calc: CalculatorState;
  total: number;
}

export const MOCK_HISTORY: PastVisit[] = [
  {
    id: 'h-1',
    season: 'Весна 2026',
    date: '18.04.2026',
    service: 'Шиномонтаж',
    carTitle: 'Geely Coolray',
    calc: { carType: 'sedan', radius: 17, addons: [], promoCode: null },
    total: 80,
  },
  {
    id: 'h-2',
    season: 'Осень 2025',
    date: '21.10.2025',
    service: 'Шиномонтаж',
    carTitle: 'VW Polo',
    calc: { carType: 'sedan', radius: 15, addons: [], promoCode: null },
    total: 70,
  },
];
