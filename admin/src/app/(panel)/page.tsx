import { redirect } from 'next/navigation';
import { currentAdmin } from '@/lib/session';
import { loadTodayData } from '@/lib/today-data';
import { formatClosedShiftDateTitle, formatUpcomingDayLabel } from '@/lib/smeny-closed';
import { TodayView } from './TodayView';

export const dynamic = 'force-dynamic';

/** Экран «Сегодня» (v7): живой монитор владельца на реальных данных. */
export default async function AdminHomePage() {
  const me = await currentAdmin();
  if (!me) redirect('/vhod');
  const data = await loadTodayData();
  return (
    <TodayView
      data={data}
      dateTitle={formatClosedShiftDateTitle(data.todayIso)}
      dateShort={formatUpcomingDayLabel(data.todayIso)}
    />
  );
}
