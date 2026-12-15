'use client';

import { formatPhone } from '@/lib/phone';
import { bindStyles } from '@/lib/cx';
import ui from '@/styles/ui.module.css';

const cls = bindStyles(ui);

interface Props {
  id: string;
  value: string;
  onChange: (value: string) => void;
  error?: string;
  label?: string;
}

/** Поле телефона РБ с маской +375 (XX) XXX-XX-XX. */
export function PhoneField({ id, value, onChange, error, label = 'Телефон' }: Props) {
  return (
    <div className={cls('fld')}>
      <label htmlFor={id}>{label}</label>
      <input
        id={id}
        className={cls('inp', 'mono-inp', error && 'bad')}
        inputMode="tel"
        autoComplete="tel"
        placeholder="+375 (__) ___-__-__"
        value={value}
        onFocus={() => !value && onChange('+375 (')}
        onChange={(e) => onChange(e.target.value.length < 5 ? '' : formatPhone(e.target.value))}
      />
      {error && <p className={cls('err')}>{error}</p>}
    </div>
  );
}
