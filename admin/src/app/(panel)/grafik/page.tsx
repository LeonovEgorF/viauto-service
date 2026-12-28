import { redirect } from 'next/navigation';
import { currentAdmin } from '@/lib/session';
import { listEmployees } from '@/lib/employees-store';
import { listBrigades } from '@/lib/brigades-store';
import { listAbsences } from '@/lib/absences-store';
import type { StaffAbsence } from '@/lib/absences';
import { getActiveShift, listShiftHistory, minskWorkDate } from '@/lib/shifts-store';
import {
  isValidIsoDate,
  listScheduleRange,
  monthDateRange,
} from '@/lib/shift-schedule-store';
import { getSettings } from '@/lib/settings-store';
import { parseWorkHours, DEFAULT_HOURS } from '@/lib/hours';
import { GrafikView } from './GrafikView';

export const dynamic = 'force-dynamic';

type GrafikSearchParams = {
  month?: string;
  day?: string;
};

export default async function GrafikPage({
  searchParams,
}: {
  searchParams: Promise<GrafikSearchParams>;
}) {
  const [me, params] = await Promise.all([currentAdmin(), searchParams]);
  if (!me) redirect('/vhod');

  const todayDate = minskWorkDate();
  const currentMonth = todayDate.slice(0, 7);

  const rawMonth = params.month && /^\d{4}-(0[1-9]|1[0-2])$/.test(params.month) ? params.month : null;
  const initialSelectedDay =
    params.day && isValidIsoDate(params.day) ? params.day : null;
  const initialMonth =
    rawMonth ?? (initialSelectedDay ? initialSelectedDay.slice(0, 7) : currentMonth);

  const { fromDate, toDate } = monthDateRange(initialMonth);

  const [activeShift, history, brigades, employees, scheduleEntries, settings, absences] =
    await Promise.all([
      getActiveShift(),
      listShiftHistory(),
      listBrigades(),
      listEmployees(),
      listScheduleRange(fromDate, toDate),
      getSettings(),
      listAbsences().catch((): StaffAbsence[] => []),
    ]);

  const parsedHours = parseWorkHours(settings?.work_hours);
  const workingDays =
    parsedHours.days.length > 0 ? parsedHours.days : [...DEFAULT_HOURS.days];

  return (
    <GrafikView
      initialActiveShift={activeShift}
      initialHistory={history}
      initialBrigades={brigades}
      initialEmployees={employees}
      initialScheduleEntries={scheduleEntries}
      initialMonth={initialMonth}
      todayDate={todayDate}
      initialSelectedDay={initialSelectedDay}
      workingDays={workingDays}
      workHoursRaw={settings?.work_hours ?? null}
      initialAbsences={absences}
    />
  );
}
