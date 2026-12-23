'use client';

import { useEffect, useState } from 'react';
import styles from './preloader.module.css';

type AdminPreloaderProps = {
  /** Название раздела; по умолчанию «ВиАвто · Админка» */
  label?: string;
};

/**
 * Единый фирменный прелоадер (Вариант 3) для loading.tsx панели.
 * Крутящееся кольцо + широкая жёлтая полоса + проценты.
 * Центрируется в рабочей области, не перекрывает меню.
 */
export function AdminPreloader({ label = 'ВиАвто · Админка' }: AdminPreloaderProps) {
  const [percent, setPercent] = useState(0);

  useEffect(() => {
    let frame = 0;
    const startedAt = performance.now();

    const tick = (now: number) => {
      const elapsed = now - startedAt;
      // Быстро до ~65% за ~300 мс, затем асимптотически к 95% и останавливаем rAF.
      let next: number;
      if (elapsed < 300) {
        const t = elapsed / 300;
        // ease-out до 65
        next = 65 * (1 - (1 - t) * (1 - t));
      } else {
        const t = (elapsed - 300) / 1000;
        next = 65 + 30 * (1 - Math.exp(-1.2 * t));
      }
      const clamped = Math.min(95, Math.round(next));
      setPercent(clamped);
      if (clamped >= 95) return;
      frame = requestAnimationFrame(tick);
    };

    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, []);

  return (
    <div
      className={styles.wrap}
      role="status"
      aria-busy="true"
      aria-live="polite"
      aria-label={`Загрузка: ${label}`}
    >
      <div className={styles.card}>
        <div className={styles.top}>
          <div className={styles.brand}>
            <svg
              className={styles.spinner}
              width="20"
              height="20"
              viewBox="0 0 20 20"
              fill="none"
              aria-hidden="true"
            >
              <circle
                cx="10"
                cy="10"
                r="8"
                stroke="rgba(255,255,255,0.12)"
                strokeWidth="2.5"
              />
              <path
                d="M10 2a8 8 0 0 1 8 8"
                stroke="var(--acc)"
                strokeWidth="2.5"
                strokeLinecap="round"
              />
            </svg>
            <span className={styles.label}>{label}</span>
          </div>
          <span className={styles.percent}>{percent}%</span>
        </div>

        <div className={styles.track} aria-hidden="true">
          <div className={styles.bar} style={{ width: `${percent}%` }} />
        </div>

        <p className={styles.hint}>Подготавливаем данные раздела...</p>
      </div>
    </div>
  );
}

export default AdminPreloader;
