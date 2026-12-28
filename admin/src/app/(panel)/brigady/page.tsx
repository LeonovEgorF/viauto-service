import { redirect } from 'next/navigation';
import { currentAdmin } from '@/lib/session';
import { getEmployeeHistory, listEmployees, listOnShiftEmployeeIds } from '@/lib/employees-store';
import { listBrigades } from '@/lib/brigades-store';
import { listAbsences } from '@/lib/absences-store';
import type { StaffAbsence } from '@/lib/absences';
import { minskWorkDate } from '@/lib/shifts-store';
import { EmployeesView } from './EmployeesView';

export const dynamic = 'force-dynamic';

type BrigadySearchParams = {
  tab?: string;
  brigade?: string;
};

export default async function BrigadyPage({
  searchParams,
}: {
  searchParams: Promise<BrigadySearchParams>;
}) {
  const me = await currentAdmin();
  if (!me) redirect('/vhod');

  const params = await searchParams;

  const [employees, brigades, onShiftEmployeeIds, absences] = await Promise.all([
    listEmployees(),
    listBrigades(),
    listOnShiftEmployeeIds(),
    listAbsences().catch((): StaffAbsence[] => []),
  ]);
  const initialSelected =
    employees.find((e) => e.id === me.id) ?? employees[0] ?? null;

  let initialHistory = null;
  if (initialSelected) {
    try {
      initialHistory = await getEmployeeHistory(initialSelected.id);
    } catch {
      initialHistory = null;
    }
  }

  const brigadeParam = params.brigade ? Number(params.brigade) : NaN;
  const initialMobileBrigadeId =
    Number.isInteger(brigadeParam) &&
    brigadeParam > 0 &&
    brigades.some((b) => b.id === brigadeParam)
      ? brigadeParam
      : null;

  const initialTab =
    params.tab === 'absences'
      ? 'absences'
      : params.tab === 'brigades' || initialMobileBrigadeId !== null
        ? 'brigades'
        : 'employees';

  return (
    <EmployeesView
      initialEmployees={employees}
      initialBrigades={brigades}
      currentAdminId={me.id}
      initialSelectedId={initialSelected?.id ?? null}
      initialHistory={initialHistory}
      onShiftEmployeeIds={onShiftEmployeeIds}
      initialAbsences={absences}
      todayDate={minskWorkDate()}
      initialTab={initialTab}
      initialMobileBrigadeId={initialMobileBrigadeId}
    />
  );
}
