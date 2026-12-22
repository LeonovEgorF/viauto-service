import { redirect } from 'next/navigation';
import { AdminNav } from '@/components/AdminNav';
import { AdminMobileNav } from '@/components/AdminMobileNav';
import { ToastProvider } from '@/components/ToastProvider';
import { logoutAction } from '@/lib/actions';
import { currentAdmin } from '@/lib/session';
import { storeMode } from '@/lib/store';
import styles from '@/components/admin.module.css';

export default async function AdminPanelLayout({ children }: { children: React.ReactNode }) {
  const me = await currentAdmin();
  if (!me) redirect( '/vhod');
  const name = [me.first_name, me.last_name].filter(Boolean).join(' ');
  return (
    <div className={styles.shell}>
      <aside className={styles.side}>
        <div className={styles.sideBrand}>
          ВиАвто
          <span>Админка</span>
        </div>
        <AdminNav />
        <div className={styles.sideFoot}>
          <div className={styles.who}>
            {name} · {me.role}
          </div>
          <form action={logoutAction}>
            <button className={styles.sideLogout} type="submit">
              Выйти
            </button>
          </form>
        </div>
      </aside>
      <div className={styles.main}>
        <div className={styles.scroll}>
          {storeMode() === 'local' && <p className={styles.modeChip} title="Данные сотрудников тестовые, база не подключена">Тестовый режим</p>}
          <main className={styles.content}>
            <ToastProvider>{children}</ToastProvider>
          </main>
        </div>
        <AdminMobileNav />
      </div>
    </div>
  );
}
