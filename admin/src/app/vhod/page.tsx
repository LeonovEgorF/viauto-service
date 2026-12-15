import { redirect } from 'next/navigation';
import { LoginForm } from '@/components/AdminForms';
import { currentAdmin } from '@/lib/session';
import { storeMode } from '@/lib/store';
import styles from '@/components/admin.module.css';

export default async function AdminLoginPage() {
  if (await currentAdmin()) redirect('/');
  return (
    <main className={styles.authWrap}>
      <div className={styles.authCard}>
        <div className={styles.brand}>ВиАвто-Сервис</div>
        <h1 className={styles.authTitle}>Вход в админку</h1>
        <p className={styles.authSub}>Для владельца, администратора и суперадмина</p>
        <LoginForm />
        {storeMode() === 'local' && (
          <p className={styles.modeNote}>Тестовый режим</p>
        )}
      </div>
    </main>
  );
}
