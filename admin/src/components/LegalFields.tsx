'use client';

import { useId, useState } from 'react';
import { unpError } from '@/lib/legal';
import styles from './admin.module.css';

export function LegalFields({ legalName, unp }: { legalName: string; unp: string }) {
  const nameId = useId();
  const unpId = useId();
  const [name, setName] = useState(legalName);
  const [code, setCode] = useState(unp);
  const [touched, setTouched] = useState(() => unpError(unp) !== null);
  const error = touched ? unpError(code) : null;

  return (
    <div className={`${styles.setField} ${styles.setSpan}`}>
      <div className={styles.legalRow}>
        <label className={styles.setSub} htmlFor={nameId}>
          <span>ИП или юрлицо</span>
          <input
            id={nameId}
            className={styles.input}
            name="legal_name"
            value={name}
            autoComplete="organization"
            placeholder="ИП Самосейко Е.Л."
            onChange={(e) => setName(e.target.value)}
          />
        </label>
        <label className={styles.setSub} htmlFor={unpId}>
          <span>УНП</span>
          <input
            id={unpId}
            className={`${styles.input} ${error ? styles.inputBad : ''}`}
            name="unp"
            value={code}
            inputMode="numeric"
            autoComplete="off"
            placeholder="193456789"
            aria-invalid={Boolean(error)}
            onBlur={() => setTouched(true)}
            onChange={(e) => setCode(e.target.value)}
          />
        </label>
      </div>
      {error && <span className={styles.fieldError}>{error}</span>}
    </div>
  );
}
