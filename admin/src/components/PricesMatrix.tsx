'use client';

import {
  useActionState,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { createPortal } from 'react-dom';
import { useRouter } from 'next/navigation';
import { savePricesAction, type SettingsState } from '@/lib/settings-actions';
import { FieldHint } from './FieldHint';
import { reportSettingsDirty, reportSettingsSaved } from './settings-dirty';
import { useToast } from './ToastProvider';
import styles from './admin.module.css';

export interface PriceRowView {
  car_type: string;
  values: Array<{ radius: string; amount: string }>;
}

const initial: SettingsState = {};

const HINT_PRICES =
  'В стоимость комплекса за 4 колеса входит снятие, перебортовка, балансировка и установка. Изменение цен влияет только на новые записи — уже созданные карточки сохраняют свою цену.';

type CarIconKind = 'all' | 'Легковая' | 'Кроссовер' | 'Внедорожник' | 'Микроавтобус';

function CarIcon({ kind, size = 22 }: { kind: CarIconKind; size?: number }) {
  const common = {
    width: size,
    height: size,
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: 1.8,
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
    'aria-hidden': true as const,
  };

  let body: ReactNode;
  if (kind === 'all') {
    body = (
      <>
        <rect x="1.8" y="1.8" width="8.8" height="8.8" rx="1.8" />
        <rect x="13.4" y="1.8" width="8.8" height="8.8" rx="1.8" />
        <rect x="1.8" y="13.4" width="8.8" height="8.8" rx="1.8" />
        <rect x="13.4" y="13.4" width="8.8" height="8.8" rx="1.8" />
      </>
    );
  } else if (kind === 'Легковая') {
    body = (
      <>
        <path d="M2 16.5h20" />
        <path d="M3.5 16.5 5.5 9.5h13l2 7" />
        <path d="M7 9.5 8.6 5.8h6.8L17 9.5" />
        <circle cx="7.2" cy="16.5" r="1.9" />
        <circle cx="16.8" cy="16.5" r="1.9" />
      </>
    );
  } else if (kind === 'Кроссовер') {
    body = (
      <>
        <path d="M2 16.8h20" />
        <path d="M3.2 16.8 5.2 9h13.6l2 7.8" />
        <path d="M6.2 9 7.8 5.2h8.4L17.8 9" />
        <path d="M5.2 12.2h13.6" />
        <circle cx="7.2" cy="16.8" r="1.9" />
        <circle cx="16.8" cy="16.8" r="1.9" />
      </>
    );
  } else if (kind === 'Внедорожник') {
    body = (
      <>
        <path d="M2 17.2h20" />
        <path d="M3.5 17.2V9.2h17v8" />
        <path d="M3.5 9.2h4.2L9.5 5.5h5L16.3 9.2H20.5" />
        <path d="M5.5 12.5h13" />
        <circle cx="7.2" cy="17.2" r="2" />
        <circle cx="16.8" cy="17.2" r="2" />
      </>
    );
  } else {
    body = (
      <>
        <path d="M2 17.5h20" />
        <path d="M3.5 17.5V6.5h14.2L21 11v6.5" />
        <path d="M3.5 11.2h14" />
        <circle cx="7.2" cy="17.5" r="1.9" />
        <circle cx="16.8" cy="17.5" r="1.9" />
      </>
    );
  }

  return <svg {...common}>{body}</svg>;
}


function IconShift({ size = 16 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M4 8h10" />
      <path d="M18 8h2" />
      <circle cx="16" cy="8" r="2" />
      <path d="M4 16h2" />
      <path d="M10 16h10" />
      <circle cx="8" cy="16" r="2" />
    </svg>
  );
}

function carIconKind(carType: string): CarIconKind {
  if (
    carType === 'Легковая' ||
    carType === 'Кроссовер' ||
    carType === 'Внедорожник' ||
    carType === 'Микроавтобус'
  ) {
    return carType;
  }
  return 'Легковая';
}

function cellKey(carType: string, radius: string): string {
  return carType + '__' + radius;
}

function buildMap(rows: PriceRowView[]): Record<string, string> {
  const out: Record<string, string> = {};
  for (const row of rows) {
    for (const c of row.values) {
      out[cellKey(row.car_type, c.radius)] = c.amount;
    }
  }
  return out;
}

function isCellChanged(curr: string, base: string): boolean {
  const a = curr.trim().replace(/\s+/g, '').replace(',', '.');
  const b = base.trim().replace(/\s+/g, '').replace(',', '.');
  if (a === b) return false;
  if (a !== '' && b !== '' && !Number.isNaN(Number(a)) && !Number.isNaN(Number(b))) {
    return Number(a) !== Number(b);
  }
  return true;
}

function parseAmount(raw: string): number | null {
  const s = raw.trim().replace(/\s+/g, '').replace(',', '.');
  if (!s) return null;
  if (!/^\d+(\.\d{1,2})?$/.test(s)) return NaN;
  const n = Number(s);
  return Number.isFinite(n) ? n : NaN;
}

/** Цены в сетке ходят шагом 0.50 BYN: массовый сдвиг тоже округляем к этому шагу. */
function roundToHalf(value: number): number {
  return Math.round(value * 2) / 2;
}

function formatRange(amounts: string[]): string {
  const nums = amounts
    .map(parseAmount)
    .filter((n): n is number => n != null && !Number.isNaN(n) && n > 0)
    .sort((a, b) => a - b);
  if (nums.length === 0) return '— BYN';
  const min = nums[0];
  const max = nums[nums.length - 1];
  const fmt = (n: number) => n.toLocaleString('ru-RU', { maximumFractionDigits: 2 });
  if (min === max) return fmt(min) + ' BYN';
  return fmt(min) + ' – ' + fmt(max) + ' BYN';
}

function RadiusRow({
  carType,
  radius,
  value,
  baseValue,
  changed,
  warning,
  last,
  onChange,
}: {
  carType: string;
  radius: string;
  value: string;
  baseValue: string;
  changed: boolean;
  warning: string | null;
  last?: boolean;
  onChange: (next: string) => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const cls = [
    styles.pmLine,
    changed ? styles.pmLineChanged : '',
    warning ? styles.pmLineWarn : '',
    last ? styles.pmLineLast : '',
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <label className={cls} onClick={() => inputRef.current?.focus()}>
      <span className={styles.pmLineLeft}>
        <span className={styles.pmLineRadius}>
          <span className={styles.pmRadPrefix}>R</span>
          <span className={styles.pmRadNum}>{radius}</span>
        </span>
        {changed && <span className={styles.pmLineDot} aria-hidden="true" />}
      </span>

      <span className={styles.pmRowLeader} aria-hidden="true" />

      <span className={styles.pmLineRight}>
        {warning && (
          <span className={styles.pmWarnIcon} title={warning} aria-label={warning}>
            !
          </span>
        )}
        {changed && baseValue.trim() !== '' && (
          <span className={styles.pmOldPrice} title={'Было ' + baseValue + ' BYN'}>
            {baseValue}
          </span>
        )}
        <span className={styles.pmInputWrap}>
          <input
            ref={inputRef}
            className={styles.pmLineInput}
            value={value}
            onChange={(ev) => onChange(ev.target.value)}
            inputMode="decimal"
            autoComplete="off"
            placeholder="—"
            aria-label={carType + ', R' + radius + ', BYN'}
          />
          <span className={styles.pmLineUnit}>BYN</span>
        </span>
      </span>
    </label>
  );
}


function ShiftSheet({
  open,
  onClose,
  carTypes,
  sheetTarget,
  onSheetTarget,
  changedCount,
  onShift,
  onReset,
}: {
  open: boolean;
  onClose: () => void;
  carTypes: string[];
  sheetTarget: string;
  onSheetTarget: (next: string) => void;
  changedCount: number;
  onShift: (mode: 'minus10pct' | 'minus5' | 'plus5' | 'plus10pct') => void;
  onReset: () => void;
}) {
  const [mounted, setMounted] = useState(false);
  const titleId = useId();

  useEffect(() => setMounted(true), []);

  useEffect(() => {
    if (!open) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') onClose();
    }
    document.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = prev;
      document.removeEventListener('keydown', onKey);
    };
  }, [open, onClose]);

  if (!mounted || !open) return null;

  return createPortal(
    <div className={styles.pmSheetRoot}>
      <button
        type="button"
        className={styles.pmSheetDim}
        aria-label="Закрыть окно"
        onClick={onClose}
      />
      <div
        className={styles.pmSheet}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
      >
        <div className={styles.pmSheetHandle} aria-hidden="true" />
        <div className={styles.pmSheetHead}>
          <h3 className={styles.pmSheetTitle} id={titleId}>
            Изменить все цены
          </h3>
          <button
            type="button"
            className={styles.pmSheetClose}
            aria-label="Закрыть"
            onClick={onClose}
          >
            ×
          </button>
        </div>

        <div className={styles.pmSheetScope} role="group" aria-label="Область сдвига">
          <button
            type="button"
            className={
              sheetTarget === 'all' ? styles.pmSheetScopeAllOn : styles.pmSheetScopeAll
            }
            aria-pressed={sheetTarget === 'all'}
            onClick={() => onSheetTarget('all')}
          >
            <CarIcon kind="all" size={18} />
            <span>Все машины</span>
          </button>
          <div className={styles.pmSheetScopeGrid}>
            {carTypes.map((type) => {
              const on = sheetTarget === type;
              return (
                <button
                  key={type}
                  type="button"
                  className={on ? styles.pmSheetScopeOn : styles.pmSheetScopeBtn}
                  aria-pressed={on}
                  onClick={() => onSheetTarget(type)}
                >
                  <CarIcon kind={carIconKind(type)} size={18} />
                  <span>{type}</span>
                </button>
              );
            })}
          </div>
        </div>

        <div className={styles.pmSheetShift} role="group" aria-label="Величина сдвига">
          <button type="button" className={styles.pmSheetShiftBtn} onClick={() => onShift('minus5')}>
            −5 BYN
          </button>
          <button type="button" className={styles.pmSheetShiftBtn} onClick={() => onShift('plus5')}>
            +5 BYN
          </button>
          <button
            type="button"
            className={styles.pmSheetShiftBtn}
            onClick={() => onShift('minus10pct')}
          >
            −10%
          </button>
          <button
            type="button"
            className={styles.pmSheetShiftBtn}
            onClick={() => onShift('plus10pct')}
          >
            +10%
          </button>
        </div>

        <div className={styles.pmSheetStatus}>
          <span>Изменено цен: {changedCount}</span>
          {changedCount > 0 && (
            <button type="button" className={styles.pmSheetReset} onClick={onReset}>
              Сбросить правки
            </button>
          )}
        </div>

        <button type="button" className={styles.pmSheetDone} onClick={onClose}>
          Закрыть
        </button>
      </div>
    </div>,
    document.body,
  );
}

function CarTypeCard({
  row,
  values,
  baseline,
  changedKeys,
  changedCount,
  warningsByKey,
  carWarnings,
  scoped,
  onChange,
  compact,
  onOpenShift,
}: {
  row: PriceRowView;
  values: Record<string, string>;
  baseline: Record<string, string>;
  changedKeys: Set<string>;
  changedCount: number;
  warningsByKey: Record<string, string>;
  carWarnings: string[];
  scoped?: boolean;
  onChange: (carType: string, radius: string, next: string) => void;
  compact?: boolean;
  onOpenShift?: () => void;
}) {
  const amounts = row.values.map((c) => values[cellKey(row.car_type, c.radius)] ?? '');
  const left = row.values.slice(0, 5);
  const right = row.values.slice(5);
  const icon = carIconKind(row.car_type);

  return (
    <article className={scoped ? styles.pmCarCardScoped : styles.pmCarCard}>
      <div className={compact ? styles.pmCarHeadMob : styles.pmCarHead}>
        {compact ? (
          <>
            <div className={styles.pmCarTitleBlock}>
              <div className={styles.pmCarTitle}>
                <span className={styles.pmCarIconBadge} aria-hidden="true">
                  <CarIcon kind={icon} size={24} />
                </span>
                <div className={styles.pmCarTitleText}>
                  <h3>{row.car_type}</h3>
                  <span className={styles.pmCarRangeMob}>{formatRange(amounts)}</span>
                </div>
              </div>
              <div className={styles.pmCarMetaMob}>
                {carWarnings.length > 0 && (
                  <span className={styles.pmWarnBadge} title={carWarnings.join(' • ')}>
                    Проверь цены
                  </span>
                )}
                {changedCount > 0 && (
                  <span className={styles.pmCarBadge}>{changedCount} изм.</span>
                )}
              </div>
            </div>
            {onOpenShift && (
              <button type="button" className={styles.pmShiftOpenBtn} onClick={onOpenShift}>
                <IconShift size={16} />
                <span>Изменить все цены</span>
              </button>
            )}
          </>
        ) : (
          <>
            <div className={styles.pmCarTitle}>
              <span className={styles.pmCarIconBadge} aria-hidden="true">
                <CarIcon kind={icon} size={25} />
              </span>
              <h3>{row.car_type}</h3>
            </div>
            <div className={styles.pmCarMeta}>
              <span className={styles.pmCarRange}>{formatRange(amounts)}</span>
              {carWarnings.length > 0 && (
                <span className={styles.pmWarnBadge} title={carWarnings.join(' • ')}>
                  Проверь цены
                </span>
              )}
              {changedCount > 0 && (
                <span className={styles.pmCarBadge}>{changedCount} изм.</span>
              )}
            </div>
          </>
        )}
      </div>

      {compact ? (
        <div className={styles.pmLineList}>
          {row.values.map((c, i) => {
            const k = cellKey(row.car_type, c.radius);
            return (
              <RadiusRow
                key={c.radius}
                carType={row.car_type}
                radius={c.radius}
                value={values[k] ?? ''}
                baseValue={baseline[k] ?? ''}
                changed={changedKeys.has(k)}
                warning={warningsByKey[k] ?? null}
                last={i === row.values.length - 1}
                onChange={(next) => onChange(row.car_type, c.radius, next)}
              />
            );
          })}
        </div>
      ) : (
        <div className={styles.pmLineCols}>
          <div className={styles.pmLineCol}>
            {left.map((c, i) => {
              const k = cellKey(row.car_type, c.radius);
              return (
                <RadiusRow
                  key={c.radius}
                  carType={row.car_type}
                  radius={c.radius}
                  value={values[k] ?? ''}
                  baseValue={baseline[k] ?? ''}
                  changed={changedKeys.has(k)}
                  warning={warningsByKey[k] ?? null}
                  last={i === left.length - 1}
                  onChange={(next) => onChange(row.car_type, c.radius, next)}
                />
              );
            })}
          </div>
          <div className={styles.pmLineDivider} aria-hidden="true" />
          <div className={styles.pmLineCol}>
            {right.map((c, i) => {
              const k = cellKey(row.car_type, c.radius);
              return (
                <RadiusRow
                  key={c.radius}
                  carType={row.car_type}
                  radius={c.radius}
                  value={values[k] ?? ''}
                  baseValue={baseline[k] ?? ''}
                  changed={changedKeys.has(k)}
                  warning={warningsByKey[k] ?? null}
                  last={i === right.length - 1}
                  onChange={(next) => onChange(row.car_type, c.radius, next)}
                />
              );
            })}
          </div>
        </div>
      )}
    </article>
  );
}

export function PricesForm({
  rows,
  empty,
}: {
  rows: PriceRowView[];
  radii: string[];
  empty: boolean;
}) {
  const router = useRouter();
  const toast = useToast();
  const formRef = useRef<HTMLFormElement>(null);
  const [state, action, busy] = useActionState(savePricesAction, initial);

  const [baseline, setBaseline] = useState<Record<string, string>>(() => buildMap(rows));
  const [values, setValues] = useState<Record<string, string>>(() => buildMap(rows));
  const valuesRef = useRef(values);
  valuesRef.current = values;

  const [scope, setScope] = useState<string>('all');
  const [mobileCar, setMobileCar] = useState<string>(() => rows[0]?.car_type ?? '');
  const mobileCarRef = useRef(mobileCar);
  mobileCarRef.current = mobileCar;
  const [shiftOpen, setShiftOpen] = useState(false);
  const [sheetTarget, setSheetTarget] = useState<string>('all');
  const lastN = useRef<number | undefined>(undefined);

  useEffect(() => {
    const next = buildMap(rows);
    setBaseline(next);
    setValues(next);
    if (rows.length > 0 && !rows.some((r) => r.car_type === mobileCarRef.current)) {
      setMobileCar(rows[0].car_type);
    }
  }, [rows]);

  useEffect(() => {
    if (state.n == null || state.n === lastN.current) return;
    lastN.current = state.n;
    if (state.error) {
      toast.error(state.error);
      return;
    }
    if (state.message) {
      toast.success(state.message);
      setBaseline({ ...valuesRef.current });
      reportSettingsSaved();
      router.refresh();
    }
  }, [state, toast, router]);

  const { changedKeys, changedCount, changedByCar, warningsByKey, warningsByCar } = useMemo(() => {
    const keys = new Set<string>();
    const byCar: Record<string, number> = {};
    const warnKey: Record<string, string> = {};
    const warnCar: Record<string, string[]> = {};

    for (const row of rows) {
      let rowCount = 0;
      const carWarns: string[] = [];
      let prevValid: { radius: string; amount: number } | null = null;

      for (const c of row.values) {
        const k = cellKey(row.car_type, c.radius);
        const currRaw = values[k] ?? '';
        const baseRaw = baseline[k] ?? '';

        if (isCellChanged(currRaw, baseRaw)) {
          keys.add(k);
          rowCount += 1;
        }

        const parsed = parseAmount(currRaw);
        if (parsed === null) {
          if (baseRaw.trim() !== '') {
            const msg = 'R' + c.radius + ': пустое значение';
            warnKey[k] = 'Проверь цену: поле пустое';
            carWarns.push(msg);
          }
          continue;
        }
        if (Number.isNaN(parsed) || parsed <= 0) {
          const msg = 'R' + c.radius + ': проверь цену';
          warnKey[k] = 'Проверь цену';
          carWarns.push(msg);
          continue;
        }
        if (prevValid && parsed < prevValid.amount) {
          const msg =
            'Ниже, чем у R' + prevValid.radius + ' (' + prevValid.amount + ' BYN)';
          warnKey[k] = msg;
          carWarns.push('R' + c.radius + ': ' + msg.toLowerCase());
        } else {
          prevValid = { radius: c.radius, amount: parsed };
        }
      }

      byCar[row.car_type] = rowCount;
      warnCar[row.car_type] = carWarns;
    }

    return {
      changedKeys: keys,
      changedCount: keys.size,
      changedByCar: byCar,
      warningsByKey: warnKey,
      warningsByCar: warnCar,
    };
  }, [rows, values, baseline]);

  useEffect(() => {
    reportSettingsDirty(changedCount > 0);
  }, [changedCount]);

  useEffect(() => {
    return () => reportSettingsDirty(false);
  }, []);

  function updateCell(carType: string, radius: string, nextVal: string) {
    const k = cellKey(carType, radius);
    setValues((prev) => ({ ...prev, [k]: nextVal }));
  }

  function applyShift(
    mode: 'minus10pct' | 'minus5' | 'plus5' | 'plus10pct',
    scopeOverride?: string,
  ) {
    const activeScope = scopeOverride ?? scope;
    let touched = 0;
    const next: Record<string, string> = { ...values };
    for (const row of rows) {
      if (activeScope !== 'all' && row.car_type !== activeScope) continue;
      for (const c of row.values) {
        const k = cellKey(row.car_type, c.radius);
        const n = parseAmount(next[k] ?? '');
        if (n == null || Number.isNaN(n)) continue;
        let updated: number;
        if (mode === 'minus10pct') {
          updated = roundToHalf(n * 0.9);
        } else if (mode === 'minus5') {
          updated = roundToHalf(n - 5);
        } else if (mode === 'plus5') {
          updated = roundToHalf(n + 5);
        } else {
          updated = roundToHalf(n * 1.1);
        }
        updated = Math.max(0, updated);
        next[k] = String(updated);
        touched += 1;
      }
    }
    if (touched === 0) return;
    setValues(next);
  }

  function resetChanges() {
    setValues({ ...baseline });
  }

  const activeMobileRow = rows.find((r) => r.car_type === mobileCar) ?? rows[0];

  return (
    <form ref={formRef} action={action} className={styles.setStack} data-dirty-managed="true">
      {rows.map((row) =>
        row.values.map((c) => {
          const k = cellKey(row.car_type, c.radius);
          return (
            <input
              key={k}
              type="hidden"
              name={'price__' + row.car_type + '__' + c.radius}
              value={values[k] ?? ''}
            />
          );
        }),
      )}

      <section className={styles.setCard}>
        <div className={styles.setCardHead + ' ' + styles.pmCardHead}>
          <div>
            <div className={styles.pmHeadTitle}>
              <h2>Цены шиномонтажа</h2>
              <FieldHint title="Цены шиномонтажа" text={HINT_PRICES} />
            </div>
            <p>Комплекс за 4 колеса, BYN. Нажмите на цену радиуса, чтобы изменить её.</p>
          </div>

          <div className={styles.pmHeadActions}>
            {changedCount > 0 ? (
              <>
                <button
                  type="button"
                  className={styles.pmHeadCancel}
                  onClick={resetChanges}
                  disabled={busy}
                >
                  Отменить
                </button>
                <button type="submit" className={styles.pmHeadSaveActive} disabled={busy}>
                  {busy ? 'Сохраняем…' : 'Сохранить цены (' + changedCount + ')'}
                </button>
              </>
            ) : (
              <button
                type="submit"
                className={styles.pmHeadSaveIdle}
                disabled={busy || changedCount === 0}
              >
                {busy ? 'Сохраняем…' : 'Сохранить цены'}
              </button>
            )}
          </div>
        </div>

        {empty && <p className={styles.setNote}>Цены ещё не заданы. Впишите суммы и сохраните.</p>}

        <div className={styles.pmToolbar}>
          <div className={styles.pmToolbarLabel}>Изменить все цены</div>
          <div className={styles.pmToolbarBody}>
            <div className={styles.pmScopeGroup} role="group" aria-label="Область массового сдвига">
              <button
                type="button"
                className={scope === 'all' ? styles.pmScopeOn : styles.pmScopeBtn}
                aria-pressed={scope === 'all'}
                onClick={() => setScope('all')}
              >
                <CarIcon kind="all" size={22} />
                <span>Все машины</span>
              </button>
              {rows.map((row) => (
                <button
                  key={row.car_type}
                  type="button"
                  className={scope === row.car_type ? styles.pmScopeOn : styles.pmScopeBtn}
                  aria-pressed={scope === row.car_type}
                  onClick={() => setScope(row.car_type)}
                >
                  <CarIcon kind={carIconKind(row.car_type)} size={22} />
                  <span>{row.car_type}</span>
                </button>
              ))}
            </div>

            <div className={styles.pmToolbarSep} aria-hidden="true" />

            <div className={styles.pmShiftGroup} role="group" aria-label="Массовый сдвиг цен">
              <button
                type="button"
                className={styles.pmShiftBtn}
                onClick={() => applyShift('minus10pct')}
              >
                −10%
              </button>
              <button
                type="button"
                className={styles.pmShiftBtn}
                onClick={() => applyShift('minus5')}
              >
                −5 BYN
              </button>
              <button
                type="button"
                className={styles.pmShiftBtn}
                onClick={() => applyShift('plus5')}
              >
                +5 BYN
              </button>
              <button
                type="button"
                className={styles.pmShiftBtn}
                onClick={() => applyShift('plus10pct')}
              >
                +10%
              </button>
            </div>
          </div>

          {changedCount > 0 && (
            <button type="button" className={styles.pmResetBtn} onClick={resetChanges}>
              Сбросить правки
            </button>
          )}
        </div>

        <div className={styles.pmDesktop}>
          <div className={styles.pmCarGrid}>
            {rows.map((row) => (
              <CarTypeCard
                key={row.car_type}
                row={row}
                values={values}
                baseline={baseline}
                changedKeys={changedKeys}
                changedCount={changedByCar[row.car_type] ?? 0}
                warningsByKey={warningsByKey}
                carWarnings={warningsByCar[row.car_type] ?? []}
                scoped={scope !== 'all' && scope === row.car_type}
                onChange={updateCell}
              />
            ))}
          </div>
        </div>

        <div className={styles.pmMobile}>
          <div className={styles.pmCarTabs} role="tablist" aria-label="Тип машины">
            {rows.map((row) => {
              const selected = activeMobileRow?.car_type === row.car_type;
              const hasChanges = (changedByCar[row.car_type] ?? 0) > 0;
              const hasWarns = (warningsByCar[row.car_type]?.length ?? 0) > 0;
              return (
                <button
                  key={row.car_type}
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  className={selected ? styles.pmCarTabOn : styles.pmCarTab}
                  onClick={() => setMobileCar(row.car_type)}
                >
                  <CarIcon kind={carIconKind(row.car_type)} size={20} />
                  <span>{row.car_type}</span>
                  {hasWarns ? (
                    <span className={styles.pmTabWarnDot} aria-hidden="true" />
                  ) : hasChanges ? (
                    <span className={styles.pmTabDot} aria-hidden="true" />
                  ) : null}
                </button>
              );
            })}
          </div>

          {activeMobileRow && (
            <CarTypeCard
              row={activeMobileRow}
              values={values}
              baseline={baseline}
              changedKeys={changedKeys}
              changedCount={changedByCar[activeMobileRow.car_type] ?? 0}
              warningsByKey={warningsByKey}
              carWarnings={warningsByCar[activeMobileRow.car_type] ?? []}
              onChange={updateCell}
              compact
              onOpenShift={() => {
                setSheetTarget(activeMobileRow.car_type);
                setShiftOpen(true);
              }}
            />
          )}
        </div>
      </section>

      <ShiftSheet
        open={shiftOpen}
        onClose={() => setShiftOpen(false)}
        carTypes={rows.map((r) => r.car_type)}
        sheetTarget={sheetTarget}
        onSheetTarget={setSheetTarget}
        changedCount={changedCount}
        onShift={(mode) => {
          applyShift(mode, sheetTarget);
          if (sheetTarget !== 'all') {
            setMobileCar(sheetTarget);
          }
          setShiftOpen(false);
        }}
        onReset={() => {
          resetChanges();
          setShiftOpen(false);
        }}
      />

      {changedCount > 0 && (
        <div className={styles.pmStickyBar}>
          <div className={styles.pmStickyLeft}>
            <span className={styles.pmStickyDot} aria-hidden="true" />
            <span>Изменено цен: {changedCount}</span>
          </div>
          <div className={styles.pmStickyRight}>
            <button
              type="button"
              className={styles.pmStickyCancel}
              onClick={resetChanges}
              disabled={busy}
            >
              Отменить
            </button>
            <button className={styles.button} type="submit" disabled={busy}>
              {busy ? 'Сохраняем…' : 'Сохранить цены'}
            </button>
          </div>
        </div>
      )}
    </form>
  );
}
