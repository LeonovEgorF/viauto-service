import { redirect } from 'next/navigation';
import { currentAdmin } from '@/lib/session';
import { listEmployees } from '@/lib/employees-store';
import { listBrigades } from '@/lib/brigades-store';
import { listAbsences } from '@/lib/absences-store';
import type { StaffAbsence } from '@/lib/absences';
import { getActiveShift, listShiftHistory, minskWorkDate } from '@/lib/shifts-store';
import { getScheduleForDate, listScheduleRange } from '@/lib/shift-schedule-store';
import { getTodayPostsLoadSummary } from '@/lib/shift-bookings-summary';
import { getSettings } from '@/lib/settings-store';
import { SmenyView, type SmenyTab } from './SmenyView';
import { shiftIsoDate } from './smeny-date';

export const dynamic = 'force-dynamic';

type SmenySearchParams = {
  tab?: string;
  shift?: string;
  month?: string;
  day?: string;
};

function resolveInitialTab(
  tab: string | undefined,
  hasShiftId: boolean,
): SmenyTab {
  if (hasShiftId || tab === 'history') return 'history';
  return 'current';
}

export default async function SmenyPage({
  searchParams,
}: {
  searchParams: Promise<SmenySearchParams>;
}) {
  const [me, params] = await Promise.all([currentAdmin(), searchParams]);
  if (!me) redirect('/vhod');

  // Старые ссылки на вкладку графика внутри «Смен» → отдельный раздел.
  if (params.tab === 'schedule' || params.tab === 'calendar') {
    const qs = new URLSearchParams();
    if (params.month && /^\d{4}-(0[1-9]|1[0-2])$/.test(params.month)) {
      qs.set('month', params.month);
    }
    if (params.day) qs.set('day', params.day);
    const suffix = qs.toString();
    redirect(suffix ? '/grafik?' + suffix : '/grafik');
  }

  const todayDate = minskWorkDate();
  const currentMonth = todayDate.slice(0, 7);
  const tomorrowDate = shiftIsoDate(todayDate, 1);

  const [activeShift, history, brigades, employees, todaySchedule, todayPostsLoad, settings, historySchedule, absences, tomorrowSchedule] = await Promise.all([
    getActiveShift(),
    listShiftHistory(),
    listBrigades(),
    listEmployees(),
    getScheduleForDate(todayDate),
    getTodayPostsLoadSummary(todayDate),
    getSettings().catch(() => null),
    listScheduleRange('2020-01-01', todayDate).catch(() => []),
    listAbsences().catch((): StaffAbsence[] => []),
    // График на завтра для блока «Завтра по графику» (история графика грузится только до сегодня).
    getScheduleForDate(tomorrowDate).catch(() => null),
  ]);

  const shiftParam = params.shift ? Number(params.shift) : NaN;
  const initialShiftId =
    Number.isInteger(shiftParam) &&
    shiftParam > 0 &&
    history.some((s) => s.id === shiftParam)
      ? shiftParam
      : null;

  const initialTab = resolveInitialTab(params.tab, initialShiftId !== null);

  return (
    <SmenyView
      initialActiveShift={activeShift}
      initialHistory={history}
      initialBrigades={brigades}
      initialEmployees={employees}
      initialMonth={currentMonth}
      todayDate={todayDate}
      initialTodaySchedule={todaySchedule}
      todayPostsLoad={todayPostsLoad}
      workHoursRaw={settings?.work_hours ?? null}
      initialSchedule={historySchedule}
      initialTab={initialTab}
      initialShiftId={initialShiftId}
      initialAbsences={absences}
      tomorrowDate={tomorrowDate}
      initialTomorrowSchedule={tomorrowSchedule}
    />
  );
}
