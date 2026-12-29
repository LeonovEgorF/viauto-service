import { notFound, redirect } from 'next/navigation';
import { ADMIN_SECTIONS } from '@/lib/sections';
import { KassaView } from '@/components/KassaView';
import styles from '@/components/admin.module.css';

export default async function AdminSectionPage({ params }: { params: Promise<{ razdel: string }> }) {
  const { razdel } = await params;
  if (razdel === 'sklad') redirect('/hranenie');
  const section = ADMIN_SECTIONS.find((s) => s.slug === razdel);
  if (!section) notFound();
  if (section.slug === 'kassa') return <KassaView />;
  return (
    <>
      <header className={styles.pageHead}>
        <div className={styles.mBrandRow}>
          <span className={styles.mBrand}>ВиАвто · админка</span>
        </div>
        <div className={styles.pageHeadRow}>
          <div>
            <h1 className={styles.pageTitle}>{section.title}</h1>
          </div>
        </div>
      </header>
      <div className={styles.stubWrap}>
        <div className={styles.stub}>
          Раздел пока пустой. Его сделаем следующим шагом.
        </div>
      </div>
    </>
  );
}
