import { ChangePasswordForm } from '@/components/AdminForms';
import styles from '@/components/admin.module.css';

export default function AdminPasswordPage() {
  return (
    <>
      <header className={styles.pageHead}>
        <div className={styles.mBrandRow}>
          <span className={styles.mBrand}>ВиАвто · админка</span>
        </div>
        <div className={styles.pageHeadRow}>
          <div>
            <h1 className={styles.pageTitle}>Сменить пароль</h1>
          </div>
        </div>
      </header>
      <div className={styles.stubWrap}>
        <div className={styles.narrow}>
          <ChangePasswordForm />
        </div>
      </div>
    </>
  );
}
