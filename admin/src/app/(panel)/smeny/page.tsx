import { redirect } from 'next/navigation';
import { currentAdmin } from '@/lib/session';
import { listEmployees } from '@/lib/employees-store';
import { listBrigades } from '@/lib/brigades-store';
import { getActiveShift, listShiftHistory, minskWorkDate } from '@/lib/shifts-store';
import {
  getScheduleForDate,
  isValidIsoDate,
  listScheduleRange,
  monthDateRange,
} from '@/lib/shift-schedule-store';
import { getSettings } from '@/lib/settings-store';
import { parseWorkHours, DEFAULT_HOURS } from '@/lib/hours';
import { SmenyView, type SmenyTab } from './SmenyView';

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
  if (tab === 'current') return 'current';
  // schedule / calendar / unknown → calendar
  return 'calendar';
}

export default async function SmenyPage({
  searchParams,
}: {
  searchParams: Promise<SmenySearchParams>;
}) {
  const [me, params] = await Promise.all([currentAdmin(), searchParams]);
  if (!me) redirect('/vhod');
  const todayDate = minskWorkDate();
  const currentMonth = todayDate.slice(0, 7);

  const rawMonth = params.month && /^\d{4}-\d{2}$/.test(params.month) ? params.month : null;
  const initialSelectedDay =
    params.day && isValidIsoDate(params.day) ? params.day : null;
  const initialMonth =
    rawMonth ?? (initialSelectedDay ? initialSelectedDay.slice(0, 7) : currentMonth);

  const { fromDate, toDate } = monthDateRange(initialMonth);

  const [activeShift, history, brigades, employees, scheduleEntries, todaySchedule, settings] =
    await Promise.all([
      getActiveShift(),
      listShiftHistory(),
      listBrigades(),
      listEmployees(),
      listScheduleRange(fromDate, toDate),
      getScheduleForDate(todayDate),
      getSettings(),
    ]);

  const parsedHours = parseWorkHours(settings?.work_hours);
  const workingDays =
    parsedHours.days.length > 0 ? parsedHours.days : [...DEFAULT_HOURS.days];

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
      initialScheduleEntries={scheduleEntries}
      initialMonth={initialMonth}
      todayDate={todayDate}
      initialTodaySchedule={todaySchedule}
      initialTab={initialTab}
      initialShiftId={initialShiftId}
      initialSelectedDay={initialSelectedDay}
      workingDays={workingDays}
    />
  );
}
