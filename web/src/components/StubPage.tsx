import Link from 'next/link';
import { Icon } from './Icon';
import styles from './StubPage.module.css';

/** Временная страница раздела, пока его вёрстка в работе (этап 2). */
export function StubPage({ path, title, text }: { path: string; title: string; text: string }) {
  return (
    <main className={`wrap ${styles.stub}`}>
      <span className={styles.k}>{path} · раздел в работе</span>
      <h1 className={styles.h}>{title}</h1>
      <p className={styles.t}>{text}</p>
      <Link className={styles.back} href="/#calc">
        К калькулятору
        <Icon name="arr" className={styles.i} />
      </Link>
    </main>
  );
}
