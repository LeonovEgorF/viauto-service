'use client';

import { useId, useState } from 'react';
import { parseAmount } from '@/lib/kassa';
import {
  PAY_METHODS,
  complementMixed,
  halfSplit,
  type PayMethod,
  type PaymentInput,
} from '@/lib/hranenie';
import s from './hranenie.module.css';

const fmt = (n: number) => String(n).replace('.', ',');

export interface PayState {
  amount: string;
  method: PayMethod;
  cash: string;
  card: string;
}

export function usePayment(initial: number) {
  const [st, setSt] = useState<PayState>(() => {
    const h = halfSplit(initial);
    return { amount: fmt(initial), method: 'card', cash: fmt(h.cash), card: fmt(h.card) };
  });
  const setAmount = (amount: string) =>
    setSt((p) => {
      const total = parseAmount(amount) ?? 0;
      const h = halfSplit(total);
      return { ...p, amount, cash: fmt(h.cash), card: fmt(h.card) };
    });
  const setMethod = (method: PayMethod) => setSt((p) => ({ ...p, method }));
  const setPart = (part: 'cash' | 'card', raw: string) =>
    setSt((p) => {
      const total = parseAmount(p.amount) ?? 0;
      const v = parseAmount(raw);
      if (v === null) return { ...p, [part]: raw };
      const next = complementMixed(total, part, v);
      const other = part === 'cash' ? 'card' : 'cash';
      return { ...p, [part]: v > total ? fmt(total) : raw, [other]: fmt(next[other]) };
    });
  const input: PaymentInput = st;
  return { st, input, setAmount, setMethod, setPart };
}

export type PaymentCtl = ReturnType<typeof usePayment>;

export function Pills<T extends string | number | boolean>({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: Array<{ id: T; label: string }>;
  value: T;
  onChange: (v: T) => void;
}) {
  const id = useId();
  return (
    <div className={s.field}>
      <span className={s.lbl} id={id}>
        {label}
      </span>
      <div
        className={s.pills + (options.length === 2 ? ' ' + s.pills2 : '')}
        role="group"
        aria-labelledby={id}
      >
        {options.map((o) => (
          <button
            key={String(o.id)}
            type="button"
            className={s.pill + (o.id === value ? ' ' + s.pillOn : '')}
            aria-pressed={o.id === value}
            onClick={() => onChange(o.id)}
          >
            {o.label}
          </button>
        ))}
      </div>
    </div>
  );
}

export function Field({
  label,
  value,
  onChange,
  mono,
  placeholder,
  inputMode,
  type = 'text',
  maxLength,
  readOnly,
}: {
  label: string;
  value: string;
  onChange?: (v: string) => void;
  mono?: boolean;
  placeholder?: string;
  inputMode?: 'decimal' | 'numeric' | 'tel' | 'text';
  type?: string;
  maxLength?: number;
  readOnly?: boolean;
}) {
  const id = useId();
  return (
    <div className={s.field}>
      <label className={s.lbl} htmlFor={id}>
        {label}
      </label>
      <input
        id={id}
        className={s.input + (mono ? ' ' + s.mono : '') + (readOnly ? ' ' + s.inputRo : '')}
        type={type}
        value={value}
        placeholder={placeholder}
        inputMode={inputMode}
        maxLength={maxLength}
        readOnly={readOnly}
        autoComplete="off"
        onChange={(e) => onChange?.(e.target.value)}
      />
    </div>
  );
}

export function PaymentBlock({ pay, hasShift }: { pay: PaymentCtl; hasShift: boolean }) {
  return (
    <>
      <Pills
        label={hasShift ? 'Способ оплаты (уйдёт в «Кассу»)' : 'Способ оплаты'}
        options={PAY_METHODS}
        value={pay.st.method}
        onChange={pay.setMethod}
      />
      {pay.st.method === 'mixed' && (
        <div className={s.row2}>
          <Field
            label="Наличные (BYN)"
            mono
            inputMode="decimal"
            value={pay.st.cash}
            onChange={(v) => pay.setPart('cash', v)}
          />
          <Field
            label="Карта (BYN)"
            mono
            inputMode="decimal"
            value={pay.st.card}
            onChange={(v) => pay.setPart('card', v)}
          />
        </div>
      )}
    </>
  );
}
