'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import {
  MONTHS,
  WEEKDAYS,
  composeWorkHours,
  hoursError,
  parseWorkHours,
  timeChoices,
  type WorkHours,
} from '@/lib/hours';
import { TimeSelect } from './TimeSelect';
import styles from './admin.module.css';

function toggle(list: number[], id: number): number[] {
  return list.includes(id) ? list.filter((n) => n !== id) : [...list, id].sort((a, b) => a - b);
}

export function HoursFields({ value }: { value: string }) {
  const initial = useMemo(() => parseWorkHours(value), [value]);
  const [hours, setHours] = useState<WorkHours>(initial);
  const [touched, setTouched] = useState(false);
  const hiddenRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setHours(initial);
    setTouched(false);
  }, [initial]);

  const error = touched ? hoursError(hours) : null;
  const stored = composeWorkHours(hours);

  useEffect(() => {
    const el = hiddenRef.current;
    if (!el || !touched) return;
    el.dispatchEvent(new Event('change', { bubbles: true }));
  }, [stored, touched]);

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
        <div className={styles.setSub}>
          <span>Открытие</span>
          <TimeSelect
            value={hours.from}
            options={timeChoices(hours.from)}
            onChange={(next) => patch({ from: next })}
            ariaLabel="Время открытия"
          />
        </div>
        <div className={styles.setSub}>
          <span>Закрытие</span>
          <TimeSelect
            value={hours.to}
            options={timeChoices(hours.to)}
            onChange={(next) => patch({ to: next })}
            ariaLabel="Время закрытия"
          />
        </div>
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
            <div className={styles.setSub}>
              <span>Сезон: открытие</span>
              <TimeSelect
                value={hours.seasonFrom}
                options={timeChoices(hours.seasonFrom)}
                onChange={(next) => patch({ seasonFrom: next })}
                ariaLabel="Сезон: время открытия"
              />
            </div>
            <div className={styles.setSub}>
              <span>Сезон: закрытие</span>
              <TimeSelect
                value={hours.seasonTo}
                options={timeChoices(hours.seasonTo)}
                onChange={(next) => patch({ seasonTo: next })}
                ariaLabel="Сезон: время закрытия"
              />
            </div>
          </div>
        </>
      )}

      <input ref={hiddenRef} type="hidden" name="work_hours" value={stored} />
      {error ? (
        <span className={styles.fieldError}>{error}</span>
      ) : (
        <span className={styles.setHint}>{stored}</span>
      )}
    </div>
  );
}
