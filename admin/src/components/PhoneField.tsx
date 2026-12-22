'use client';

import { useMemo, useState } from 'react';
import {
  PHONE_COUNTRIES,
  composePhone,
  digitsOnly,
  formatNational,
  parseStoredPhone,
  phoneError,
} from '@/lib/phone';
import { FieldTitle } from './FieldHint';
import styles from './admin.module.css';

export function PhoneField({ value, required }: { value: string; required?: boolean }) {
  const parsed = useMemo(() => parseStoredPhone(value), [value]);
  const [dial, setDial] = useState(parsed.dial);
  const [national, setNational] = useState(parsed.national);
  const [touched, setTouched] = useState(() => phoneError(parsed.dial, parsed.national) !== null);
  const error = touched ? phoneError(dial, national) : null;
  const stored = composePhone(dial, national);

  return (
    <div className={`${styles.setField} ${styles.setSpan}`}>
      <FieldTitle
        required={required}
        hint="Номер на сайте и для звонка. Сначала код страны, затем сам номер."
      >
        Телефон для клиентов
      </FieldTitle>
      <div className={styles.phoneRow}>
        <label className={styles.phoneCode}>
          <span className={styles.srOnly}>Код страны</span>
          <select
            className={styles.select}
            value={dial}
            onChange={(e) => {
              const next = e.target.value;
              setDial(next);
              setNational((n) =>
                digitsOnly(n).slice(
                  0,
                  PHONE_COUNTRIES.find((c) => c.dial === next)?.nationalLength ?? 9,
                ),
              );
            }}
          >
            {PHONE_COUNTRIES.map((c) => (
              <option key={c.iso} value={c.dial}>
                +{c.dial} · {c.name}
              </option>
            ))}
          </select>
        </label>
        <input
          className={`${styles.input} ${error ? styles.inputBad : ''}`}
          value={formatNational(dial, national)}
          inputMode="tel"
          autoComplete="tel-national"
          aria-label="Номер телефона"
          placeholder={dial === '375' ? '(29) 106-74-11' : 'номер'}
          aria-invalid={Boolean(error)}
          onBlur={() => setTouched(true)}
          onChange={(e) => setNational(digitsOnly(e.target.value))}
        />
      </div>
      <input type="hidden" name="contacts" value={stored} />
      {error ? (
        <span className={styles.fieldError}>{error}</span>
      ) : (
        <span className={styles.setHint}>
          Код страны и номер. Для Беларуси: +375 и 9 цифр, например (29) 106-74-11.
        </span>
      )}
    </div>
  );
}
