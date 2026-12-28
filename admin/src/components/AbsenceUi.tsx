'use client';

import {
  absenceReasonPhrase,
  formatAbsenceBadge,
  type StaffAbsence,
} from '@/lib/absences';
import styles from './absence-ui.module.css';

/** Янтарный бейдж причины отсутствия под именем мастера. */
export function AbsenceReasonBadge({
  absence,
  place = 'picker',
}: {
  absence: Pick<StaffAbsence, 'type' | 'start_date' | 'end_date'>;
  place?: 'staff' | 'picker';
}) {
  return <span className={styles.reasonBadge}>{formatAbsenceBadge(absence, place)}</span>;
}

export interface AbsenceConflictItem {
  id: number;
  name: string;
  absence: Pick<StaffAbsence, 'type' | 'start_date' | 'end_date'>;
}

/** Плашка «Есть накладка в составе» над списком мастеров. */
export function AbsenceConflictBanner({
  items,
  place,
}: {
  items: AbsenceConflictItem[];
  place: 'grafik' | 'smeny';
}) {
  if (items.length === 0) return null;
  return (
    <div className={styles.conflictBanner} role="alert">
      <span className={styles.conflictIcon} aria-hidden="true">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z" />
          <line x1="12" y1="9" x2="12" y2="13" />
          <line x1="12" y1="17" x2="12.01" y2="17" />
        </svg>
      </span>
      <div className={styles.conflictBody}>
        <div className={styles.conflictTitle}>Есть накладка в составе</div>
        {items.map((it) => (
          <p key={it.id} className={styles.conflictText}>
            {it.name} уже стоял {place === 'grafik' ? 'в графике' : 'в составе смены'}, но сейчас{' '}
            {absenceReasonPhrase(it.absence)}. Уберите или замените его.
          </p>
        ))}
      </div>
    </div>
  );
}
