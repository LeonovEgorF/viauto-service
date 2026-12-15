import { ResetForm } from '@/components/AdminForms';
import styles from '@/components/admin.module.css';

export default async function AdminResetPage({
  searchParams,
}: {
  searchParams: Promise<{ token?: string }>;
}) {
  const { token } = await searchParams;
  return (
    <main className={styles.authWrap}>
      <div className={styles.authCard}>
        <div className={styles.brand}>ВиАвто-Сервис</div>
        <h1 className={styles.authTitle}>Новый пароль</h1>
        <p className={styles.authSub}>Задайте новый пароль для входа в админку.</p>
        {token ? (
          <ResetForm token={token} />
        ) : (
          <p className={styles.error}>В ссылке нет кода восстановления. Запросите новую ссылку.</p>
        )}
      </div>
    </main>
  );
}
