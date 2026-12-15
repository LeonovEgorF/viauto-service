import { RecoverForm } from '@/components/AdminForms';
import styles from '@/components/admin.module.css';

export default function AdminRecoverPage() {
  return (
    <main className={styles.authWrap}>
      <div className={styles.authCard}>
        <div className={styles.brand}>ВиАвто-Сервис</div>
        <h1 className={styles.authTitle}>Восстановление пароля</h1>
        <p className={styles.authSub}>
          Укажите почту, привязанную к сотруднику. На неё придёт ссылка для задания нового пароля. Сам пароль
          не присылается.
        </p>
        <RecoverForm />
      </div>
    </main>
  );
}
