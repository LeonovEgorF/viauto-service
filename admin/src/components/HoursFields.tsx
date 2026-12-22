'use client';

import { useMemo, useState } from 'react';
import {
  MONTHS,
  WEEKDAYS,
  composeWorkHours,
  hoursError,
  parseWorkHours,
  timeChoices,
  type WorkHours,
} from '@/lib/hours';
import styles from './admin.module.css';

function toggle(list: number[], id: number): number[] {
  return list.includes(id) ? list.filter((n) => n !== id) : [...list, id].sort((a, b) => a - b);
}

export function HoursFields({ value }: { value: string }) {
  const initial = useMemo(() => parseWorkHours(value), [value]);
  const [hours, setHours] = useState<WorkHours>(initial);
  const [touched, setTouched] = useState(false);
  const error = touched ? hoursError(hours) : null;
  const stored = composeWorkHours(hours);

  function patch(next: Partial<WorkHours>) {
    setHours((prev) => ({ ...prev, ...next }));
    setTouched(true);
  }

  return (
    <div className={styles.setField}>
      <div className={styles.pickBlock}>
        <span className={styles.pickLabel}>Рабочие дни</span>
        <div className={styles.pickRow} role="group" aria-label="Рабочие дни">
          {WEEKDAYS.map((d) => {
            const on = hours.days.includes(d.id);
            return (
              <button
                key={d.id}
                type="button"
                className={on ? styles.pickCardOn : styles.pickCard}
                aria-pressed={on}
                onClick={() => patch({ days: toggle(hours.days, d.id) })}
              >
                {d.short}
              </button>
            );
          })}
        </div>
      </div>

      <div className={styles.hoursTimes}>
        <label className={styles.setSub}>
          <span>Открытие</span>
          <select
            className={styles.select}
            value={hours.from}
            onChange={(e) => patch({ from: e.target.value })}
          >
            {timeChoices(hours.from).map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>
        </label>
        <label className={styles.setSub}>
          <span>Закрытие</span>
          <select
            className={styles.select}
            value={hours.to}
            onChange={(e) => patch({ to: e.target.value })}
          >
            {timeChoices(hours.to).map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>
        </label>
      </div>

      <label className={styles.setCheck}>
        <input
          type="checkbox"
          checked={hours.season}
          onChange={(e) => patch({ season: e.target.checked })}
        />
        <span>Отдельные часы в сезон</span>
      </label>

      {hours.season && (
        <>
          <div className={styles.pickBlock}>
            <span className={styles.pickLabel}>Месяцы сезона</span>
            <div className={styles.pickRow} role="group" aria-label="Месяцы сезона">
              {MONTHS.map((m) => {
                const on = hours.seasonMonths.includes(m.id);
                return (
                  <button
                    key={m.id}
                    type="button"
                    className={on ? styles.pickCardOn : styles.pickCard}
                    aria-pressed={on}
                    onClick={() => patch({ seasonMonths: toggle(hours.seasonMonths, m.id) })}
                  >
                    {m.short}
                  </button>
                );
              })}
            </div>
          </div>
          <div className={styles.hoursTimes}>
            <label className={styles.setSub}>
              <span>Сезон: открытие</span>
              <select
                className={styles.select}
                value={hours.seasonFrom}
                onChange={(e) => patch({ seasonFrom: e.target.value })}
              >
                {timeChoices(hours.seasonFrom).map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            </label>
            <label className={styles.setSub}>
              <span>Сезон: закрытие</span>
              <select
                className={styles.select}
                value={hours.seasonTo}
                onChange={(e) => patch({ seasonTo: e.target.value })}
              >
                {timeChoices(hours.seasonTo).map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            </label>
          </div>
        </>
      )}

      <input type="hidden" name="work_hours" value={stored} />
      {error ? (
        <span className={styles.fieldError}>{error}</span>
      ) : (
        <span className={styles.setHint}>{stored}</span>
      )}
    </div>
  );
}
