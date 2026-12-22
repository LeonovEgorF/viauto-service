'use client';

import { useEffect, useMemo, useRef, useState, useTransition } from 'react';
import { useToast } from '@/components/ToastProvider';
import type { EmployeeRecord } from '@/lib/employees-store';
import type { BrigadeRecord } from '@/lib/brigades-store';
import type { PersonalShiftRecord, ShiftRecord } from '@/lib/shifts-store';
import { EmployeeAvatar } from '../brigady/EmployeeAvatar';
import {
  addMemberToActiveShiftAction,
  changeActiveShiftBrigadierAction,
  closePersonalShiftAction,
  closeShiftAction,
  endPauseAction,
  startPauseAction,
} from './actions';
import {
  empFullName,
  formatDurationMinutes,
  formatMinskTime,
  roleTone,
} from './smeny-helpers';
import styles from './smeny.module.css';

interface ActiveShiftBoardProps {
  shift: ShiftRecord;
  brigades: BrigadeRecord[];
  employees: EmployeeRecord[];
  onShiftUpdated: (next: ShiftRecord) => void;
  onShiftClosed: (closedShift: ShiftRecord, nextHistory?: ShiftRecord[]) => void;
}

export function ActiveShiftBoard({
  shift,
  brigades,
  employees,
  onShiftUpdated,
  onShiftClosed,
}: ActiveShiftBoardProps) {
  const toast = useToast();
  const [pending, startTransition] = useTransition();
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [addPaneOpen, setAddPaneOpen] = useState(false);
  const [addQuery, setAddQuery] = useState('');
  const [confirmCloseOpen, setConfirmCloseOpen] = useState(false);
  const [closeNote, setCloseNote] = useState(shift.note ?? '');
  const [openMenuPsId, setOpenMenuPsId] = useState<number | null>(null);
  const menuWrapRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 30000);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    if (openMenuPsId === null) return;
    const onDown = (e: MouseEvent) => {
      if (menuWrapRef.current && !menuWrapRef.current.contains(e.target as Node)) {
        setOpenMenuPsId(null);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpenMenuPsId(null);
    };
    window.addEventListener('mousedown', onDown);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('mousedown', onDown);
      window.removeEventListener('keydown', onKey);
    };
  }, [openMenuPsId]);

  const empById = useMemo(
    () => new Map(employees.map((e) => [e.id, e])),
    [employees],
  );
  const brigadeById = useMemo(
    () => new Map(brigades.map((b) => [b.id, b])),
    [brigades],
  );
  const brigadeName =
    shift.brigade_id !== null
      ? brigadeById.get(shift.brigade_id)?.name ?? null
      : null;
  const brigadierEmp = empById.get(shift.brigadier_id);

  const shiftElapsedMin = useMemo(() => {
    const startMs = Date.parse(shift.started_at);
    if (!Number.isFinite(startMs)) return 0;
    return Math.max(0, Math.round((nowMs - startMs) / 60000));
  }, [shift.started_at, nowMs]);

  const onShiftEmployeeIds = useMemo(
    () =>
      new Set(
        shift.members
          .filter((m) => m.ended_at === null)
          .map((m) => m.employee_id),
      ),
    [shift.members],
  );

  const candidates = useMemo(() => {
    const q = addQuery.trim().toLowerCase();
    return employees
      .filter((e) => !e.is_disabled && !onShiftEmployeeIds.has(e.id))
      .filter((e) => {
        if (!q) return true;
        return (
          empFullName(e).toLowerCase().includes(q) ||
          e.phone.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => empFullName(a).localeCompare(empFullName(b), 'ru'));
  }, [employees, onShiftEmployeeIds, addQuery]);

  // Сортируем: бригадир первый, затем активные, затем завершившие
  const sortedMembers = useMemo(() => {
    return [...shift.members].sort((a, b) => {
      const aClosed = a.ended_at !== null ? 1 : 0;
      const bClosed = b.ended_at !== null ? 1 : 0;
      if (aClosed !== bClosed) return aClosed - bClosed;
      const aBrig = a.employee_id === shift.brigadier_id ? 0 : 1;
      const bBrig = b.employee_id === shift.brigadier_id ? 0 : 1;
      if (aBrig !== bBrig) return aBrig - bBrig;
      return Date.parse(a.started_at) - Date.parse(b.started_at);
    });
  }, [shift.members, shift.brigadier_id]);

  const activeCount = shift.members.filter((m) => m.ended_at === null).length;
  const pausedCount = shift.members.filter(
    (m) => m.ended_at === null && m.activePause !== null,
  ).length;
  const finishedCount = shift.members.filter((m) => m.ended_at !== null).length;

  function liveMemberMinutes(m: PersonalShiftRecord): { worked: number; pauses: number } {
    if (m.ended_at !== null) {
      return { worked: m.workedMinutes, pauses: m.pausesMinutes };
    }
    let pauseMs = 0;
    for (const p of m.pauses) {
      const s = Date.parse(p.started_at);
      const e = p.ended_at ? Date.parse(p.ended_at) : nowMs;
      if (Number.isFinite(s) && Number.isFinite(e) && e > s) pauseMs += e - s;
    }
    const pauseMin = Math.round(pauseMs / 60000);
    const startMs = Date.parse(m.started_at);
    const grossMin = Number.isFinite(startMs)
      ? Math.max(0, Math.round((nowMs - startMs) / 60000))
      : 0;
    return { worked: Math.max(0, grossMin - pauseMin), pauses: pauseMin };
  }

  function handlePauseToggle(m: PersonalShiftRecord) {
    if (pending || m.ended_at !== null) return;
    startTransition(async () => {
      const res = m.activePause
        ? await endPauseAction(m.id)
        : await startPauseAction(m.id);
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      onShiftUpdated(res.shift);
      toast.success(m.activePause ? 'Вернулся с паузы' : 'Поставлен на паузу');
    });
  }

  function handleMakeBrigadier(employeeId: number) {
    if (pending) return;
    setOpenMenuPsId(null);
    startTransition(async () => {
      const res = await changeActiveShiftBrigadierAction(shift.id, employeeId);
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      onShiftUpdated(res.shift);
      toast.success('Бригадир смены обновлён');
    });
  }

  function handleCloseMember(m: PersonalShiftRecord) {
    if (pending) return;
    setOpenMenuPsId(null);
    startTransition(async () => {
      const res = await closePersonalShiftAction(m.id);
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      onShiftUpdated(res.shift);
      toast.success('Выход сотрудника завершён');
    });
  }

  function handleAddMember(employeeId: number) {
    if (pending) return;
    startTransition(async () => {
      const res = await addMemberToActiveShiftAction(shift.id, employeeId);
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      onShiftUpdated(res.shift);
      const emp = empById.get(employeeId);
      toast.success((emp ? empFullName(emp) : 'Мастер') + ' добавлен в смену');
    });
  }

  function handleConfirmCloseShift() {
    if (pending) return;
    startTransition(async () => {
      const res = await closeShiftAction(shift.id, closeNote.trim() || null);
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      setConfirmCloseOpen(false);
      toast.success('Смена закрыта');
      onShiftClosed(res.shift, res.history);
    });
  }

  function renderAddMemberPane() {
    return (
      <div className={styles.sideCard}>
        <div className={styles.sideHeadRow}>
          <div>
            <h2 className={styles.sideTitle}>Добавить мастера</h2>
            <p className={styles.sideSub}>Выход начнётся с текущего времени</p>
          </div>
          <button
            type="button"
            className={styles.iconBtn}
            aria-label="Закрыть панель"
            onClick={() => setAddPaneOpen(false)}
          >
            ✕
          </button>
        </div>

        <input
          type="search"
          className={styles.searchInput}
          placeholder="Поиск по имени или телефону…"
          value={addQuery}
          onChange={(e) => setAddQuery(e.target.value)}
        />

        {candidates.length === 0 ? (
          <div className={styles.emptyBox}>
            {addQuery.trim()
              ? 'Никого не нашли по запросу.'
              : 'Все активные сотрудники уже на смене.'}
          </div>
        ) : (
          <div className={styles.candList}>
            {candidates.map((emp) => (
              <div key={emp.id} className={styles.candRow}>
                <div className={styles.candInfo}>
                  <EmployeeAvatar
                    firstName={emp.first_name}
                    lastName={emp.last_name}
                    avatarUrl={emp.avatar_url}
                    tone={roleTone(emp.role)}
                    size="sm"
                  />
                  <div className={styles.candText}>
                    <span className={styles.candName}>{empFullName(emp)}</span>
                    <span className={styles.candMeta}>{emp.role}</span>
                  </div>
                </div>
                <button
                  type="button"
                  className={styles.addSmallBtn}
                  disabled={pending}
                  onClick={() => handleAddMember(emp.id)}
                >
                  + В смену
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    );
  }

  return (
    <div className={styles.boardWrap}>
      {/* Живая шапка смены */}
      <section className={styles.liveBanner}>
        <div className={styles.liveBannerMain}>
          <div className={styles.liveStatusRow}>
            <span className={styles.livePill}>
              <span className={styles.liveDot} aria-hidden="true" />
              Смена идёт
            </span>
            <span className={styles.liveTime}>
              с {formatMinskTime(shift.started_at)} · {formatDurationMinutes(shiftElapsedMin)}
            </span>
            {brigadeName && (
              <span className={styles.brigadeBadge}>{brigadeName}</span>
            )}
          </div>

          <div className={styles.liveMetaRow}>
            <span className={styles.goldTag}>
              <span aria-hidden="true">★</span> Бригадир:{' '}
              <strong>{empFullName(brigadierEmp)}</strong>
            </span>
            {shift.note && <span className={styles.shiftNoteText}>{shift.note}</span>}
          </div>
        </div>

        <div className={styles.liveActions}>
          <button
            type="button"
            className={styles.primaryBtn}
            onClick={() => {
              setConfirmCloseOpen(false);
              setAddPaneOpen((v) => !v);
            }}
          >
            + Добавить мастера
          </button>
          <button
            type="button"
            className={styles.calmBtn}
            onClick={() => {
              setAddPaneOpen(false);
              setConfirmCloseOpen((v) => !v);
            }}
            disabled={pending}
          >
            Закрыть смену
          </button>
        </div>
      </section>

      {/* Инлайн-подтверждение закрытия смены (без модалок и красного свечения) */}
      {confirmCloseOpen && (
        <section className={styles.confirmBar} role="region" aria-label="Подтверждение закрытия смены">
          <div className={styles.confirmText}>
            <div className={styles.confirmTitle}>Закрыть текущую смену?</div>
            <p className={styles.confirmSub}>
              Будут автоматически завершены все активные выходы ({activeCount}) и открытые паузы ({pausedCount}).
            </p>
            <input
              type="text"
              className={styles.confirmInput}
              maxLength={300}
              placeholder="Итоговая заметка к смене (необязательно)"
              value={closeNote}
              onChange={(e) => setCloseNote(e.target.value)}
            />
          </div>
          <div className={styles.confirmBtns}>
            <button
              type="button"
              className={styles.primaryBtn}
              disabled={pending}
              onClick={handleConfirmCloseShift}
            >
              {pending ? 'Закрываем…' : 'Подтвердить закрытие'}
            </button>
            <button
              type="button"
              className={styles.calmBtn}
              disabled={pending}
              onClick={() => setConfirmCloseOpen(false)}
            >
              Отмена
            </button>
          </div>
        </section>
      )}

      <div className={styles.layout}>
        {/* Левая колонка (70%): мастера на смене */}
        <div className={styles.mainCol}>
          <section className={styles.card}>
            <div className={styles.sectionHead}>
              <div>
                <h2 className={styles.sectionTitle}>Мастера на смене</h2>
                <p className={styles.sectionSub}>
                  Чистое время считается без учёта пауз (время Минска)
                </p>
              </div>
              <span className={styles.countBadge}>
                {activeCount} актив. · {finishedCount} заверш.
              </span>
            </div>

            <div className={styles.memberList}>
              {sortedMembers.map((m) => {
                const emp = empById.get(m.employee_id);
                const isBrig = m.employee_id === shift.brigadier_id;
                const isClosed = m.ended_at !== null;
                const isPaused = !isClosed && m.activePause !== null;
                const { worked, pauses } = liveMemberMinutes(m);
                const isMenuOpen = openMenuPsId === m.id;

                const rowClass = [
                  styles.memberRow,
                  isBrig && !isClosed ? styles.memberRowGold : '',
                  isClosed ? styles.memberRowClosed : '',
                ]
                  .filter(Boolean)
                  .join(' ');

                return (
                  <div key={m.id} className={rowClass}>
                    <div className={styles.memberLeft}>
                      <span className={styles.avatarBox}>
                        <EmployeeAvatar
                          firstName={emp?.first_name ?? '?'}
                          lastName={emp?.last_name ?? null}
                          avatarUrl={emp?.avatar_url ?? null}
                          tone={emp ? roleTone(emp.role) : 'master'}
                          size="md"
                        />
                        {!isClosed && (
                          <span
                            className={isPaused ? styles.dotAmber : styles.dotGreen}
                            aria-hidden="true"
                          />
                        )}
                      </span>

                      <div className={styles.memberInfo}>
                        <div className={styles.memberNameRow}>
                          <span className={styles.memberName}>{empFullName(emp)}</span>
                          {isBrig && (
                            <span className={styles.brigadierChip}>★ Бригадир</span>
                          )}
                        </div>
                        <div className={styles.memberMeta}>
                          <span>
                            с {formatMinskTime(m.started_at)}
                            {isClosed ? ' до ' + formatMinskTime(m.ended_at) : ''}
                          </span>
                          <span className={styles.metaSep}>·</span>
                          <span>Чистыми: {formatDurationMinutes(worked)}</span>
                          {pauses > 0 && (
                            <>
                              <span className={styles.metaSep}>·</span>
                              <span>Паузы: {formatDurationMinutes(pauses)}</span>
                            </>
                          )}
                        </div>
                      </div>
                    </div>

                    <div className={styles.memberRight}>
                      <span
                        className={
                          isClosed
                            ? styles.badgeClosed
                            : isPaused
                              ? styles.badgePause
                              : styles.badgeActive
                        }
                      >
                        {isClosed ? 'Завершил' : isPaused ? 'На паузе' : 'На смене'}
                      </span>

                      {!isClosed && (
                        <div className={styles.memberControls}>
                          <button
                            type="button"
                            className={isPaused ? styles.resumeBtn : styles.pauseBtn}
                            disabled={pending}
                            onClick={() => handlePauseToggle(m)}
                          >
                            {isPaused ? 'С паузы' : 'Пауза'}
                          </button>

                          <div
                            className={styles.menuWrap}
                            ref={isMenuOpen ? menuWrapRef : null}
                          >
                            <button
                              type="button"
                              className={styles.dotsBtn}
                              aria-label="Действия"
                              aria-expanded={isMenuOpen}
                              onClick={() =>
                                setOpenMenuPsId((prev) => (prev === m.id ? null : m.id))
                              }
                            >
                              ⋯
                            </button>

                            {isMenuOpen && (
                              <div className={styles.menuDropdown} role="menu">
                                {!isBrig && (
                                  <button
                                    type="button"
                                    role="menuitem"
                                    className={styles.menuItemGold}
                                    disabled={pending}
                                    onClick={() => handleMakeBrigadier(m.employee_id)}
                                  >
                                    ★ Назначить бригадиром
                                  </button>
                                )}
                                {isBrig ? (
                                  <div
                                    className={styles.menuItemDisabled}
                                    role="menuitem"
                                    aria-disabled="true"
                                  >
                                    Сначала передайте роль бригадира
                                  </div>
                                ) : (
                                  <button
                                    type="button"
                                    role="menuitem"
                                    className={styles.menuItem}
                                    disabled={pending}
                                    onClick={() => handleCloseMember(m)}
                                  >
                                    Завершить выход
                                  </button>
                                )}
                              </div>
                            )}
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        </div>

        {/* Правая колонка (30%): добавление мастера ИЛИ сводка */}
        <aside className={styles.sideColDesktop}>
          {addPaneOpen ? (
            renderAddMemberPane()
          ) : (
            <div className={styles.sideCard}>
              <h2 className={styles.sideTitle}>Сводка смены</h2>
              <div className={styles.summaryBlock}>
                <div className={styles.summaryRow}>
                  <span className={styles.summaryKey}>На смене</span>
                  <span className={styles.summaryVal}>{activeCount}</span>
                </div>
                <div className={styles.summaryRow}>
                  <span className={styles.summaryKey}>На паузе</span>
                  <span className={styles.summaryVal}>{pausedCount}</span>
                </div>
                <div className={styles.summaryRow}>
                  <span className={styles.summaryKey}>Завершили выход</span>
                  <span className={styles.summaryVal}>{finishedCount}</span>
                </div>
                <div className={styles.summaryRow}>
                  <span className={styles.summaryKey}>Длительность</span>
                  <span className={styles.summaryVal}>
                    {formatDurationMinutes(shiftElapsedMin)}
                  </span>
                </div>
              </div>

              <button
                type="button"
                className={styles.calmBtnFull}
                onClick={() => setAddPaneOpen(true)}
              >
                + Добавить мастера в смену
              </button>
            </div>
          )}
        </aside>
      </div>

      {/* Мобильный Bottom Sheet для добавления мастера (<= 980px) */}
      {addPaneOpen && (
        <div className={styles.mobileSheetOverlay} role="dialog" aria-modal="true" aria-label="Добавить мастера">
          <button
            type="button"
            className={styles.backdrop}
            aria-label="Закрыть"
            onClick={() => setAddPaneOpen(false)}
          />
          <div className={styles.mobileSheet}>
            <div className={styles.handle} aria-hidden="true" />
            {renderAddMemberPane()}
          </div>
        </div>
      )}
    </div>
  );
}
