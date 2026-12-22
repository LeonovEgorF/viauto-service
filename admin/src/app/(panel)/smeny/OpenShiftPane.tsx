'use client';

import { useMemo, useState, useTransition } from 'react';
import { useToast } from '@/components/ToastProvider';
import type { EmployeeRecord } from '@/lib/employees-store';
import type { BrigadeRecord } from '@/lib/brigades-store';
import type { ShiftRecord } from '@/lib/shifts-store';
import type { ShiftScheduleEntry } from '@/lib/shift-schedule-store';
import { EmployeeAvatar } from '../brigady/EmployeeAvatar';
import { openShiftAction } from './actions';
import { empFullName, pluralMasters, roleTone } from './smeny-helpers';
import styles from './smeny.module.css';

interface OpenShiftPaneProps {
  brigades: BrigadeRecord[];
  employees: EmployeeRecord[];
  todaySchedule?: ShiftScheduleEntry | null;
  onShiftOpened: (shift: ShiftRecord) => void;
  onCancel?: () => void;
}

export function OpenShiftPane({
  brigades,
  employees,
  todaySchedule = null,
  onShiftOpened,
  onCancel,
}: OpenShiftPaneProps) {
  const toast = useToast();
  const [pending, startTransition] = useTransition();

  const activeEmployees = useMemo(
    () =>
      employees
        .filter((e) => !e.is_disabled)
        .sort((a, b) => {
          const aMaster = a.role === 'мастер' ? 0 : 1;
          const bMaster = b.role === 'мастер' ? 0 : 1;
          if (aMaster !== bMaster) return aMaster - bMaster;
          return empFullName(a).localeCompare(empFullName(b), 'ru');
        }),
    [employees],
  );

  const empById = useMemo(
    () => new Map(activeEmployees.map((e) => [e.id, e])),
    [activeEmployees],
  );
  const brigadeById = useMemo(
    () => new Map(brigades.map((b) => [b.id, b])),
    [brigades],
  );

  const hasPlanPrefill = Boolean(
    todaySchedule && !todaySchedule.isDayOff && todaySchedule.memberIds.length > 0,
  );

  const [selectedBrigadeId, setSelectedBrigadeId] = useState<number | null>(() =>
    hasPlanPrefill ? todaySchedule!.brigadeId : null,
  );
  const [memberIds, setMemberIds] = useState<number[]>(() =>
    hasPlanPrefill
      ? todaySchedule!.memberIds.filter((id) => empById.has(id))
      : [],
  );
  const [brigadierId, setBrigadierId] = useState<number | null>(() => {
    if (!hasPlanPrefill || !todaySchedule?.brigadierId) return null;
    const validMembers = todaySchedule.memberIds.filter((id) => empById.has(id));
    return validMembers.includes(todaySchedule.brigadierId)
      ? todaySchedule.brigadierId
      : null;
  });
  const [note, setNote] = useState<string>(() =>
    hasPlanPrefill ? todaySchedule?.note ?? '' : '',
  );
  const [error, setError] = useState<string | null>(null);

  const selectedSet = useMemo(() => new Set(memberIds), [memberIds]);
  const selectedBrigade =
    selectedBrigadeId !== null ? brigadeById.get(selectedBrigadeId) ?? null : null;
  const brigadierEmp = brigadierId !== null ? empById.get(brigadierId) ?? null : null;

  function applyBrigade(b: BrigadeRecord) {
    setError(null);
    if (selectedBrigadeId === b.id) {
      setSelectedBrigadeId(null);
      return;
    }
    const validMembers = b.member_ids.filter((id) => empById.has(id));
    setSelectedBrigadeId(b.id);
    setMemberIds(validMembers);
    if (b.brigadier_id && validMembers.includes(b.brigadier_id)) {
      setBrigadierId(b.brigadier_id);
    } else {
      setBrigadierId(null);
    }
  }

  function toggleMember(empId: number) {
    setError(null);
    setMemberIds((prev) => {
      if (prev.includes(empId)) {
        const next = prev.filter((id) => id !== empId);
        if (brigadierId === empId) setBrigadierId(null);
        return next;
      }
      return [...prev, empId];
    });
  }

  function pickBrigadier(empId: number) {
    setError(null);
    if (!selectedSet.has(empId)) {
      setMemberIds((prev) => [...prev, empId]);
    }
    setBrigadierId((prev) => (prev === empId ? null : empId));
  }

  const canOpen = memberIds.length > 0 && brigadierId !== null && selectedSet.has(brigadierId);

  function handleOpenShift() {
    if (!canOpen || pending) return;
    setError(null);
    startTransition(async () => {
      const res = await openShiftAction({
        brigadeId: selectedBrigadeId,
        brigadierId,
        memberIds,
        note: note.trim() || null,
      });
      if (!res.ok) {
        setError(res.error);
        toast.error(res.error);
        return;
      }
      toast.success('Смена открыта');
      onShiftOpened(res.shift);
    });
  }

  return (
    <div className={styles.openWrap}>
      {hasPlanPrefill && (
        <div className={styles.planBanner} role="status">
          <span className={styles.planBannerDot} aria-hidden="true" />
          <div className={styles.planBannerText}>
            <strong>Подставлено из графика на сегодня</strong>
            {todaySchedule?.note && (
              <span className={styles.planBannerNote}> · {todaySchedule.note}</span>
            )}
          </div>
        </div>
      )}

      {todaySchedule?.isDayOff && (
        <div className={styles.amberHint} role="status">
          По графику сегодня выходной, но вы можете открыть смену вручную
        </div>
      )}

      <div className={styles.layout}>
        {/* Левая колонка (70%): выбор бригады + состав смены */}
        <div className={styles.mainCol}>
          {brigades.length > 0 && (
            <section className={styles.card}>
              <div className={styles.sectionHead}>
                <div>
                  <h2 className={styles.sectionTitle}>Готовые бригады</h2>
                  <p className={styles.sectionSub}>
                    Клик по бригаде сразу подставит её состав и бригадира
                  </p>
                </div>
                {selectedBrigadeId !== null && (
                  <button
                    type="button"
                    className={styles.ghostBtnSm}
                    onClick={() => setSelectedBrigadeId(null)}
                  >
                    Собрать вручную
                  </button>
                )}
              </div>

              <div className={styles.brigadeGrid}>
                {brigades.map((b) => {
                  const activeMembers = b.member_ids
                    .map((id) => empById.get(id))
                    .filter((e): e is EmployeeRecord => Boolean(e));
                  const bBrigadier =
                    b.brigadier_id !== null ? empById.get(b.brigadier_id) ?? null : null;
                  const isReady = activeMembers.length > 0 && bBrigadier !== null;
                  const isPicked = selectedBrigadeId === b.id;

                  return (
                    <button
                      key={b.id}
                      type="button"
                      className={isPicked ? styles.brigadeCardOn : styles.brigadeCard}
                      onClick={() => applyBrigade(b)}
                    >
                      <div className={styles.brigadeCardTop}>
                        <span className={styles.brigadeCardName}>{b.name}</span>
                        <span
                          className={
                            isReady ? styles.readyPill : styles.needsBrigPill
                          }
                        >
                          <span className={styles.pillDot} aria-hidden="true" />
                          {isReady ? 'Готова к смене' : 'Нужен бригадир'}
                        </span>
                      </div>

                      <div className={styles.brigadeCardMid}>
                        <div className={styles.avatarStack}>
                          {activeMembers.slice(0, 5).map((m) => (
                            <span key={m.id} className={styles.stackItem}>
                              <EmployeeAvatar
                                firstName={m.first_name}
                                lastName={m.last_name}
                                avatarUrl={m.avatar_url}
                                tone={roleTone(m.role)}
                                size="sm"
                              />
                            </span>
                          ))}
                          {activeMembers.length > 5 && (
                            <span className={styles.stackMore}>
                              +{activeMembers.length - 5}
                            </span>
                          )}
                        </div>
                        <span className={styles.brigadeCount}>
                          {pluralMasters(activeMembers.length)}
                        </span>
                      </div>

                      <div className={styles.brigadeCardFoot}>
                        {bBrigadier ? (
                          <span className={styles.goldTag}>
                            <span aria-hidden="true">★</span> {empFullName(bBrigadier)}
                          </span>
                        ) : (
                          <span className={styles.mutedHint}>Бригадир не назначен</span>
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>
            </section>
          )}

          <section className={styles.card}>
            <div className={styles.sectionHead}>
              <div>
                <h2 className={styles.sectionTitle}>Состав на сегодня</h2>
                <p className={styles.sectionSub}>
                  Отметьте мастеров, кто выходит на смену, и назначьте бригадира (★)
                </p>
              </div>
              <span className={styles.countBadge}>
                Выбрано: {memberIds.length}
              </span>
            </div>

            {activeEmployees.length === 0 ? (
              <div className={styles.emptyBox}>
                Нет активных сотрудников. Сначала добавьте мастеров в разделе «Персонал».
              </div>
            ) : (
              <div className={styles.pickList}>
                {activeEmployees.map((emp) => {
                  const checked = selectedSet.has(emp.id);
                  const isBrig = brigadierId === emp.id;

                  return (
                    <div
                      key={emp.id}
                      className={
                        isBrig
                          ? styles.pickRowGold
                          : checked
                            ? styles.pickRowOn
                            : styles.pickRow
                      }
                    >
                      <button
                        type="button"
                        className={styles.pickRowMain}
                        onClick={() => toggleMember(emp.id)}
                        aria-pressed={checked}
                      >
                        <span
                          className={checked ? styles.checkBoxOn : styles.checkBox}
                          aria-hidden="true"
                        >
                          {checked ? '✓' : ''}
                        </span>
                        <EmployeeAvatar
                          firstName={emp.first_name}
                          lastName={emp.last_name}
                          avatarUrl={emp.avatar_url}
                          tone={roleTone(emp.role)}
                          size="md"
                        />
                        <span className={styles.pickInfo}>
                          <span className={styles.pickName}>{empFullName(emp)}</span>
                          <span className={styles.pickRole}>
                            {emp.role === 'мастер' ? 'Мастер' : emp.role}
                            {emp.phone ? ' · ' + emp.phone : ''}
                          </span>
                        </span>
                      </button>

                      <button
                        type="button"
                        className={isBrig ? styles.starBtnOn : styles.starBtn}
                        onClick={() => pickBrigadier(emp.id)}
                        title={isBrig ? 'Снять бригадира' : 'Назначить бригадиром'}
                      >
                        <span aria-hidden="true">★</span>
                        <span>{isBrig ? 'Бригадир' : 'Бригадиром'}</span>
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </div>

        {/* Правая колонка (30%): сводка и запуск смены */}
        <aside className={styles.sideCol}>
          <div className={styles.sideCard}>
            <div className={styles.sideHeadRow}>
              <div>
                <h2 className={styles.sideTitle}>Открыть смену</h2>
                <p className={styles.sideSub}>
                  После запуска мастера появятся в статусе «На смене».
                </p>
              </div>
              {onCancel && (
                <button
                  type="button"
                  className={styles.iconBtn}
                  aria-label="Свернуть форму"
                  onClick={onCancel}
                >
                  ✕
                </button>
              )}
            </div>

            <div className={styles.summaryBlock}>
              <div className={styles.summaryRow}>
                <span className={styles.summaryKey}>Бригада</span>
                <span className={styles.summaryVal}>
                  {selectedBrigade ? selectedBrigade.name : 'Свободный состав'}
                </span>
              </div>
              <div className={styles.summaryRow}>
                <span className={styles.summaryKey}>Участников</span>
                <span className={styles.summaryVal}>{memberIds.length}</span>
              </div>
              <div className={styles.summaryRow}>
                <span className={styles.summaryKey}>Бригадир</span>
                <span className={brigadierEmp ? styles.summaryValGold : styles.summaryValWarn}>
                  {brigadierEmp ? '★ ' + empFullName(brigadierEmp) : 'Не выбран'}
                </span>
              </div>
            </div>

            {!brigadierEmp && (
              <div className={styles.amberHint} role="status">
                Выберите бригадира, чтобы открыть смену
              </div>
            )}

            <label className={styles.field}>
              <span className={styles.fieldLabel}>Заметка (необязательно)</span>
              <textarea
                className={styles.textarea}
                rows={2}
                maxLength={300}
                placeholder="Например: высокий сезон, усиленный выход"
                value={note}
                onChange={(e) => setNote(e.target.value)}
              />
            </label>

            {error && <div className={styles.errorBox}>{error}</div>}

            <button
              type="button"
              className={styles.primaryBtnFull}
              disabled={!canOpen || pending}
              onClick={handleOpenShift}
            >
              {pending ? 'Открываем смену…' : 'Открыть смену'}
            </button>
          </div>
        </aside>
      </div>
    </div>
  );
}
