import { redirect } from 'next/navigation';
import { AdminSidebar } from '@/components/AdminSidebar';
import {
  AdminMobileNav,
  type MobileNavLiveShift,
} from '@/components/AdminMobileNav';
import { ToastProvider } from '@/components/ToastProvider';
import { currentAdmin } from '@/lib/session';
import { storeMode } from '@/lib/store';
import { getActiveShift } from '@/lib/shifts-store';
import { listBrigades } from '@/lib/brigades-store';
import { listEmployees } from '@/lib/employees-store';
import styles from '@/components/admin.module.css';

async function loadMobileNavLiveShift(): Promise<MobileNavLiveShift | null> {
  try {
    const shift = await getActiveShift();
    if (!shift) return null;

    const [brigades, employees] = await Promise.all([listBrigades(), listEmployees()]);
    const brigadeName =
      shift.brigade_id !== null
        ? (brigades.find((b) => b.id === shift.brigade_id)?.name ?? 'Свободный состав')
        : 'Свободный состав';

    const activeMembers = shift.members.filter((m) => m.ended_at === null);
    const onPauseCount = activeMembers.filter((m) => m.activePause !== null).length;
    const brigadier = employees.find((e) => e.id === shift.brigadier_id);
    const brigadierName = brigadier
      ? [brigadier.first_name, brigadier.last_name].filter(Boolean).join(' ')
      : null;

    return {
      brigadeName,
      mastersCount: activeMembers.length,
      onPauseCount,
      startedAt: shift.started_at,
      brigadierName,
    };
  } catch {
    return null;
  }
}

export default async function AdminPanelLayout({ children }: { children: React.ReactNode }) {
  const me = await currentAdmin();
  if (!me) redirect('/vhod');
  const name = [me.first_name, me.last_name].filter(Boolean).join(' ');
  const liveShift = await loadMobileNavLiveShift();

  return (
    <div className={styles.shell}>
      <AdminSidebar name={name} role={me.role} />
      <div className={styles.main}>
        <AdminMobileNav
          adminName={name}
          adminRole={me.role}
          liveShift={liveShift}
          topSlot={
            storeMode() === 'local' ? (
              <p
                className={styles.modeChip}
                title="Данные сотрудников тестовые, база не подключена"
              >
                Тестовый режим
              </p>
            ) : null
          }
        >
          <ToastProvider>{children}</ToastProvider>
        </AdminMobileNav>
      </div>
    </div>
  );
}
