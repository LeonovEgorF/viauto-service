'use client';

import {
  useActionState,
  useEffect,
  useId,
  useRef,
  useState,
  useTransition,
  type FormEvent,
} from 'react';
import { createPortal } from 'react-dom';
import { useRouter } from 'next/navigation';
import {
  createAddonAction,
  deleteAddonAction,
  toggleAddonActiveAction,
  updateAddonAction,
  type SettingsState,
} from '@/lib/settings-actions';
import { FieldTitle } from './FieldHint';
import { reportSettingsDirty, reportSettingsSaved } from './settings-dirty';
import { useToast } from './ToastProvider';
import styles from './admin.module.css';

export type PriceUnitView = 'set' | 'wheel';

export interface ExtraView {
  id: number;
  name: string;
  price: string;
  price_from: boolean;
  price_unit: PriceUnitView;
  duration_slots: string;
  sort_order: string;
  is_active: boolean;
}

const initial: SettingsState = {};

function noopDirty() {}


const HINT_PRICE =
  'Базовая стоимость доп. услуги для клиента. Если выбрано «От», эта сумма показывается как минимальная.';
const HINT_SLOTS =
  'Ориентировочный запас времени при онлайн-записи, чтобы у мастера было окно на осмотр и базовый объём работы. Оставьте пустым, если доп. время не нужно.';
const HINT_FROM =
  'Выберите «От» для работ, где точную цену мастер называет после осмотра (например, правка диска или сложный ремонт).';
const HINT_UNIT =
  'Укажите, за что берётся цена: за всю машину/комплект разом или за каждое колесо отдельно. Мастер выставит точное количество после осмотра.';

function slotsWord(n: number): string {
  const abs = Math.abs(n) % 100;
  const last = abs % 10;
  if (abs > 10 && abs < 20) return 'слотов';
  if (last === 1) return 'слот';
  if (last >= 2 && last <= 4) return 'слота';
  return 'слотов';
}

function formatPriceAmount(raw: string, from: boolean): string {
  const n = Number(String(raw).replace(',', '.'));
  const pretty = Number.isFinite(n)
    ? n.toLocaleString('ru-RU', { maximumFractionDigits: 2 })
    : raw;
  return from ? 'от ' + pretty + ' BYN' : pretty + ' BYN';
}

function unitLabel(unit: PriceUnitView): string {
  return unit === 'wheel' ? 'колесо' : 'комплект';
}

function PriceModeToggle({
  name,
  value,
  onChange,
}: {
  name: string;
  value: boolean;
  onChange: (next: boolean) => void;
}) {
  return (
    <div className={styles.exSeg} role="group" aria-label="Тип цены">
      {value ? <input type="hidden" name={name} value="on" /> : null}
      <button
        type="button"
        className={!value ? styles.exSegOn : styles.exSegBtn}
        aria-pressed={!value}
        onClick={() => onChange(false)}
      >
        Точная
      </button>
      <button
        type="button"
        className={value ? styles.exSegOn : styles.exSegBtn}
        aria-pressed={value}
        onClick={() => onChange(true)}
      >
        От
      </button>
    </div>
  );
}

function PriceUnitToggle({
  name,
  value,
  onChange,
}: {
  name: string;
  value: PriceUnitView;
  onChange: (next: PriceUnitView) => void;
}) {
  return (
    <div className={styles.exSegWide} role="group" aria-label="Расчёт цены">
      <input type="hidden" name={name} value={value} />
      <button
        type="button"
        className={value === 'set' ? styles.exSegOn : styles.exSegBtn}
        aria-pressed={value === 'set'}
        onClick={() => onChange('set')}
      >
        За комплект
      </button>
      <button
        type="button"
        className={value === 'wheel' ? styles.exSegOn : styles.exSegBtn}
        aria-pressed={value === 'wheel'}
        onClick={() => onChange('wheel')}
      >
        За 1 колесо
      </button>
    </div>
  );
}

function IconEdit() {
  return (
    <svg
      width="15"
      height="15"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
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

function IconTrash() {
  return (
    <svg
      width="16"
      height="16"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M3 6h18" />
      <path d="M8 6V4.5A1.5 1.5 0 0 1 9.5 3h5A1.5 1.5 0 0 1 16 4.5V6" />
      <path d="M6 6l1 14a1.5 1.5 0 0 0 1.5 1.4h7A1.5 1.5 0 0 0 17 20l1-14" />
      <path d="M10 11v6M14 11v6" />
    </svg>
  );
}

function IconClock() {
  return (
    <svg
      width="13"
      height="13"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.9"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7v5l3 2" />
    </svg>
  );
}

function AddAddonModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const router = useRouter();
  const toast = useToast();
  const [state, action, busy] = useActionState(createAddonAction, initial);
  const [mounted, setMounted] = useState(false);
  const [priceFrom, setPriceFrom] = useState(false);
  const [priceUnit, setPriceUnit] = useState<PriceUnitView>('set');
  const lastN = useRef<number | undefined>(undefined);
  const titleId = useId();
  const nameId = useId();
  const priceId = useId();
  const durId = useId();

  useEffect(() => setMounted(true), []);

  useEffect(() => {
    if (!open) return;
    setPriceFrom(false);
    setPriceUnit('set');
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

  useEffect(() => {
    if (state.n == null || state.n === lastN.current) return;
    lastN.current = state.n;
    if (state.error) {
      toast.error(state.error);
      return;
    }
    if (state.message) {
      toast.success(state.message);
      reportSettingsSaved();
      onClose();
      router.refresh();
    }
  }, [state, toast, onClose, router]);

  if (!mounted || !open) return null;

  const g = (k: string) => state.values?.[k] ?? '';

  return createPortal(
    <div className={styles.exModalRoot}>
      <button
        type="button"
        className={styles.exModalDim}
        aria-label="Закрыть окно"
        onClick={onClose}
      />
      <div
        className={styles.exModal}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
      >
        <div className={styles.exModalHandle} aria-hidden="true" />
        <div className={styles.exModalHead}>
          <h3 className={styles.exModalTitle} id={titleId}>
            Новая доп. услуга
          </h3>
          <button
            type="button"
            className={styles.exModalClose}
            aria-label="Закрыть"
            onClick={onClose}
          >
            ×
          </button>
        </div>

        <form key={state.n ?? 0} action={action} className={styles.exModalForm}>
          <div className={styles.setField}>
            <FieldTitle htmlFor={nameId} required>
              Название
            </FieldTitle>
            <input
              id={nameId}
              className={styles.input}
              name="new_name"
              defaultValue={g('new_name')}
              placeholder="Например: Правка литого диска"
              autoComplete="off"
              autoFocus
            />
          </div>

          <div className={styles.exPriceRow}>
            <div className={styles.setField}>
              <FieldTitle htmlFor={priceId} hint={HINT_PRICE} required>
                Цена, BYN
              </FieldTitle>
              <div className={styles.exPriceControls}>
                <input
                  id={priceId}
                  className={styles.input}
                  name="new_price"
                  defaultValue={g('new_price')}
                  inputMode="decimal"
                  placeholder="25"
                  autoComplete="off"
                />
                <PriceModeToggle name="new_from" value={priceFrom} onChange={setPriceFrom} />
              </div>
            </div>

            <div className={styles.setField}>
              <FieldTitle htmlFor={durId} hint={HINT_SLOTS}>
                Слотов подряд
              </FieldTitle>
              <input
                id={durId}
                className={styles.input}
                name="new_dur"
                defaultValue={g('new_dur')}
                inputMode="numeric"
                placeholder="нет"
                autoComplete="off"
              />
            </div>
          </div>

          <div className={styles.setField}>
            <FieldTitle hint={HINT_UNIT}>Расчёт цены</FieldTitle>
            <PriceUnitToggle name="new_unit" value={priceUnit} onChange={setPriceUnit} />
          </div>

          <p className={styles.setHint}>{HINT_FROM}</p>

          <div className={styles.exModalFoot}>
            <button type="button" className={styles.exBtnGhost} onClick={onClose}>
              Отмена
            </button>
            <button type="submit" className={styles.button} disabled={busy}>
              {busy ? 'Добавляем…' : 'Добавить услугу'}
            </button>
          </div>
        </form>
      </div>
    </div>,
    document.body,
  );
}

function DeleteAddonModal({
  target,
  busy,
  onCancel,
  onConfirm,
}: {
  target: ExtraView | null;
  busy: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  const [mounted, setMounted] = useState(false);
  const titleId = useId();

  useEffect(() => setMounted(true), []);

  useEffect(() => {
    if (!target) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape' && !busy) onCancel();
    }
    document.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = prev;
      document.removeEventListener('keydown', onKey);
    };
  }, [target, busy, onCancel]);

  if (!mounted || !target) return null;

  return createPortal(
    <div className={styles.exModalRoot}>
      <button
        type="button"
        className={styles.exModalDim}
        aria-label="Закрыть окно"
        onClick={() => !busy && onCancel()}
      />
      <div
        className={styles.exConfirmModal}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
      >
        <div className={styles.exModalHandle} aria-hidden="true" />
        <h3 className={styles.exModalTitle} id={titleId}>
          Удалить услугу «{target.name}»?
        </h3>
        <p className={styles.exConfirmText}>
          Услуга исчезнет из списка. Если она уже есть в прошлых заказах, удалить её не получится —
          в таком случае просто отключите тумблером.
        </p>
        <div className={styles.exModalFoot}>
          <button type="button" className={styles.exBtnGhost} onClick={onCancel} disabled={busy}>
            Отмена
          </button>
          <button type="button" className={styles.exBtnDanger} onClick={onConfirm} disabled={busy}>
            {busy ? 'Удаляем…' : 'Удалить'}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}

function ExtraCard({
  extra,
  editing,
  onEdit,
  onCancelEdit,
  onChanged,
  onDelete,
  onDirtyChange,
}: {
  extra: ExtraView;
  editing: boolean;
  onEdit: () => void;
  onCancelEdit: () => void;
  onChanged: (next: ExtraView) => void;
  onDelete: () => void;
  onDirtyChange: (dirty: boolean) => void;
}) {
  const toast = useToast();
  const [active, setActive] = useState(extra.is_active);
  const [toggling, startToggle] = useTransition();
  const [saving, setSaving] = useState(false);
  const [name, setName] = useState(extra.name);
  const [price, setPrice] = useState(extra.price);
  const [priceFrom, setPriceFrom] = useState(extra.price_from);
  const [priceUnit, setPriceUnit] = useState<PriceUnitView>(extra.price_unit ?? 'set');
  const [slots, setSlots] = useState(extra.duration_slots);
  const nameId = useId();
  const priceId = useId();
  const durId = useId();
  const cardRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setActive(extra.is_active);
    if (!editing) {
      setName(extra.name);
      setPrice(extra.price);
      setPriceFrom(extra.price_from);
      setPriceUnit(extra.price_unit ?? 'set');
      setSlots(extra.duration_slots);
    }
  }, [extra, editing]);

  useEffect(() => {
    if (!editing) return;
    setName(extra.name);
    setPrice(extra.price);
    setPriceFrom(extra.price_from);
    setPriceUnit(extra.price_unit ?? 'set');
    setSlots(extra.duration_slots);
    const t = window.setTimeout(() => {
      const input = cardRef.current?.querySelector<HTMLInputElement>('input[name="name"]');
      input?.focus();
      input?.select();
    }, 0);
    return () => window.clearTimeout(t);
  }, [
    editing,
    extra.id,
    extra.name,
    extra.price,
    extra.price_from,
    extra.price_unit,
    extra.duration_slots,
  ]);

  useEffect(() => {
    if (!editing) return;
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape' && !saving) onCancelEdit();
    }
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [editing, saving, onCancelEdit]);

  useEffect(() => {
    if (!editing) return;
    const dirty =
      name.trim() !== extra.name.trim() ||
      price.trim() !== extra.price.trim() ||
      priceFrom !== extra.price_from ||
      priceUnit !== (extra.price_unit ?? 'set') ||
      String(slots) !== String(extra.duration_slots);
    onDirtyChange(dirty);
    return () => onDirtyChange(false);
  }, [
    editing,
    name,
    price,
    priceFrom,
    priceUnit,
    slots,
    extra.name,
    extra.price,
    extra.price_from,
    extra.price_unit,
    extra.duration_slots,
    onDirtyChange,
  ]);

  function toggleActive() {
    if (toggling || editing) return;
    const next = !active;
    setActive(next);
    startToggle(async () => {
      const res = await toggleAddonActiveAction(extra.id, next);
      if (res.error) {
        setActive(!next);
        toast.error(res.error);
        return;
      }
      onChanged({ ...extra, is_active: next });
      reportSettingsSaved();
      toast.success(res.ok ?? (next ? 'Услуга включена.' : 'Услуга скрыта.'));
    });
  }

  async function saveEdit(e: FormEvent) {
    e.preventDefault();
    if (saving) return;
    setSaving(true);
    try {
      const fd = new FormData();
      fd.set('id', String(extra.id));
      fd.set('name', name.trim());
      fd.set('price_byn', price.trim());
      fd.set('extra_slots', slots.trim());
      fd.set('price_unit', priceUnit);
      if (priceFrom) fd.set('price_from', 'on');
      const res = await updateAddonAction(fd);
      if (res.error) {
        toast.error(res.error);
        return;
      }
      const next: ExtraView = {
        ...extra,
        name: name.trim(),
        price: price.trim(),
        price_from: priceFrom,
        price_unit: priceUnit,
        duration_slots: slots.trim(),
        is_active: active,
      };
      onChanged(next);
      onCancelEdit();
      reportSettingsSaved();
      toast.success(res.ok ?? 'Услуга сохранена.');
    } finally {
      setSaving(false);
    }
  }

  const slotsNum = Number(extra.duration_slots);
  const hasSlots = Number.isFinite(slotsNum) && slotsNum >= 1;

  return (
    <div
      ref={cardRef}
      className={editing ? styles.exCardEditing : styles.exCard}
      data-inactive={!active ? 'true' : 'false'}
    >
      <div className={styles.exCardTop}>
        <div className={styles.exToggleWrap}>
          <button
            type="button"
            role="switch"
            aria-checked={active}
            aria-label={(active ? 'Отключить услугу ' : 'Включить услугу ') + extra.name}
            className={active ? styles.exSwitchOn : styles.exSwitch}
            onClick={toggleActive}
            disabled={toggling || editing}
          >
            <span className={styles.exSwitchThumb} />
          </button>
          <span className={active ? styles.exStateOn : styles.exStateOff}>
            {active ? 'Активна' : 'Скрыта'}
          </span>
        </div>

        <div className={styles.exCardActions}>
          {!editing && (
            <button
              type="button"
              className={styles.exEditBtn}
              aria-label={'Изменить услугу ' + extra.name}
              title="Изменить"
              onClick={onEdit}
            >
              <IconEdit />
              <span>Изменить</span>
            </button>
          )}
          <button
            type="button"
            className={styles.exDelBtn}
            aria-label={'Удалить услугу ' + extra.name}
            title="Удалить услугу"
            onClick={onDelete}
            disabled={editing || saving}
          >
            <IconTrash />
          </button>
        </div>
      </div>

      {editing ? (
        <form className={styles.exEditForm} onSubmit={saveEdit}>
          <div className={styles.setField}>
            <FieldTitle htmlFor={nameId}>Название</FieldTitle>
            <input
              id={nameId}
              className={styles.input}
              name="name"
              value={name}
              onChange={(ev) => setName(ev.target.value)}
              autoComplete="off"
            />
          </div>

          <div className={styles.exPriceRow}>
            <div className={styles.setField}>
              <FieldTitle htmlFor={priceId} hint={HINT_PRICE}>
                Цена, BYN
              </FieldTitle>
              <div className={styles.exPriceControls}>
                <input
                  id={priceId}
                  className={styles.input}
                  name="price_byn"
                  value={price}
                  onChange={(ev) => setPrice(ev.target.value)}
                  inputMode="decimal"
                  autoComplete="off"
                />
                <PriceModeToggle name="price_from" value={priceFrom} onChange={setPriceFrom} />
              </div>
            </div>

            <div className={styles.setField}>
              <FieldTitle htmlFor={durId} hint={HINT_SLOTS}>
                Слотов подряд
              </FieldTitle>
              <input
                id={durId}
                className={styles.input}
                name="extra_slots"
                value={slots}
                onChange={(ev) => setSlots(ev.target.value)}
                inputMode="numeric"
                autoComplete="off"
                placeholder="нет"
              />
            </div>
          </div>

          <div className={styles.setField}>
            <FieldTitle hint={HINT_UNIT}>Расчёт цены</FieldTitle>
            <PriceUnitToggle name="price_unit" value={priceUnit} onChange={setPriceUnit} />
          </div>

          <div className={styles.exEditFoot}>
            <button
              type="button"
              className={styles.exBtnGhost}
              onClick={onCancelEdit}
              disabled={saving}
            >
              Отмена
            </button>
            <button type="submit" className={styles.button} disabled={saving}>
              {saving ? 'Сохраняю…' : 'Сохранить'}
            </button>
          </div>
        </form>
      ) : (
        <div className={styles.exPreview}>
          <div className={styles.exPreviewName}>{extra.name}</div>
          <div className={styles.exPreviewMeta}>
            <span className={styles.exPreviewPriceWrap}>
              <span className={styles.exPreviewPrice}>
                {formatPriceAmount(extra.price, extra.price_from)}
              </span>
              <span className={styles.exPreviewUnit}>
                {' / '}
                {unitLabel(extra.price_unit ?? 'set')}
              </span>
            </span>
            {hasSlots ? (
              <span className={styles.exSlotPill}>
                <IconClock />+{slotsNum} {slotsWord(slotsNum)}
              </span>
            ) : (
              <span className={styles.exSlotMuted}>Без доп. времени</span>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

export function ExtrasForm({ extras }: { extras: ExtraView[] }) {
  const router = useRouter();
  const toast = useToast();
  const [list, setList] = useState<ExtraView[]>(extras);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [editDirty, setEditDirty] = useState(false);
  const [addOpen, setAddOpen] = useState(false);
  const [delTarget, setDelTarget] = useState<ExtraView | null>(null);
  const [delBusy, startDel] = useTransition();

  useEffect(() => {
    setList(extras);
  }, [extras]);

  useEffect(() => {
    reportSettingsDirty(editDirty);
  }, [editDirty]);

  useEffect(() => {
    return () => reportSettingsDirty(false);
  }, []);

  useEffect(() => {
    if (editingId == null) setEditDirty(false);
  }, [editingId]);

  function confirmDelete() {
    if (!delTarget) return;
    const id = delTarget.id;
    startDel(async () => {
      const res = await deleteAddonAction(id);
      setDelTarget(null);
      if (!res.ok) {
        toast.error(res.error ?? 'Не удалось удалить услугу.');
        return;
      }
      setList((prev) => prev.filter((x) => x.id !== id));
      if (editingId === id) setEditingId(null);
      reportSettingsSaved();
      toast.success(res.message ?? 'Услуга удалена.');
      router.refresh();
    });
  }

  return (
    <>
      <div className={styles.setStack} data-dirty-managed="true">
        <section className={styles.setCard}>
          <div className={styles.setCardHead + ' ' + styles.exCardHead}>
            <div>
              <h2>Доп. услуги</h2>
              <p>
                Активные услуги показываются клиенту при записи. Для работ с осмотром выберите цену
                «От».
              </p>
            </div>
            <button type="button" className={styles.exAddBtn} onClick={() => setAddOpen(true)}>
              + Добавить услугу
            </button>
          </div>

          {list.length === 0 ? (
            <div className={styles.exEmpty}>
              <p>Доп. услуг пока нет.</p>
              <button type="button" className={styles.exAddBtn} onClick={() => setAddOpen(true)}>
                + Добавить первую услугу
              </button>
            </div>
          ) : (
            <div className={styles.exGrid}>
              {list.map((e) => (
                <ExtraCard
                  key={e.id}
                  extra={e}
                  editing={editingId === e.id}
                  onEdit={() => setEditingId(e.id)}
                  onCancelEdit={() => setEditingId(null)}
                  onChanged={(next) =>
                    setList((prev) => prev.map((x) => (x.id === next.id ? next : x)))
                  }
                  onDelete={() => setDelTarget(e)}
                  onDirtyChange={editingId === e.id ? setEditDirty : noopDirty}
                />
              ))}
            </div>
          )}
        </section>
      </div>

      <AddAddonModal open={addOpen} onClose={() => setAddOpen(false)} />
      <DeleteAddonModal
        target={delTarget}
        busy={delBusy}
        onCancel={() => setDelTarget(null)}
        onConfirm={confirmDelete}
      />
    </>
  );
}
