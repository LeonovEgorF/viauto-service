import type { Metadata } from 'next';
import { CabinetClient } from './CabinetClient';

export const metadata: Metadata = {
  title: 'Мои записи',
  description:
    'Личный кабинет без пароля: записи, машины, хранение шин и скидка постоянного клиента.',
  robots: { index: false },
};

export default function CabinetPage() {
  return <CabinetClient />;
}
