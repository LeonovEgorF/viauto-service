'use client';

import type { AssignableRole, EmployeeRecord } from '@/lib/employees-store';
import type { BrigadeRecord } from '@/lib/brigades-store';
import { EmployeeAvatar } from './EmployeeAvatar';
import {
  ROLE_LABELS,
  buildTelegramUrl,
  roleTone,
  telHref,
  type EmployeeCounts,
  type FilterId,
} from './brigady-helpers';
import { PhoneIcon, TelegramIcon } from './brigady-icons';
import styles from './brigady.module.css';
import type { StaffAbsence } from '@/lib/absences';
import { activeAbsenceMapForDate, formatAbsenceBadge } from '@/lib/absences';
import absenceStyles from '@/components/absence-ui.module.css';

export interface EmployeeListProps {
  filter: FilterId;
  onFilterChange: (next: FilterId) => void;
  query: string;
  onQueryChange: (next: string) => void;
  counts: EmployeeCounts;
  visible: EmployeeRecord[];
  selectedEmployeeId: number | null;
  currentAdminId: number;
  brigadesByEmployee: Map<number, BrigadeRecord[]>;
  onShiftSet: Set<number>;
  onSelectEmployee: (emp: EmployeeRecord, startEdit?: boolean, openSheet?: boolean) => void;
  onOpenCreate: (defaultRole?: AssignableRole) => void;
  absences?: StaffAbsence[];
  todayDate?: string;
}

export function EmployeeList({
  filter,
  onFilterChange,
  query,
  onQueryChange,
  counts,
  visible,
  selectedEmployeeId,
  currentAdminId,
  brigadesByEmployee,
  onShiftSet,
  onSelectEmployee,
  onOpenCreate,
  absences = [],
  todayDate = '',
}: EmployeeListProps) {
  const absenceToday = activeAbsenceMapForDate(absences, todayDate);

  const filters: Array<{ id: FilterId; label: string; count: number }> = [
    { id: 'active', label: 'Активные', count: counts.active },
    { id: 'masters', label: 'Мастера', count: counts.masters },
    { id: 'admins', label: 'Админы', count: counts.admins },
    { id: 'disabled', label: 'Архив', count: counts.disabled },
  ];

  return (
  <div className={styles.listPane}>
    <div className={styles.controls}>
      <div className={styles.segmented} role="tablist" aria-label="Фильтр сотрудников">
        {filters.map((f) => {
          const active = filter === f.id;
          return (
            <button
              key={f.id}
              type="button"
              role="tab"
              aria-selected={active}
              className={active ? styles.segBtnOn : styles.segBtn}
              onClick={() => onFilterChange(f.id)}
            >
              <span>{f.label}</span>
              <span className={active ? styles.segCountOn : styles.segCount}>
                {f.count}
              </span>
            </button>
          );
        })}
      </div>

      <div className={styles.searchWrap}>
        <svg
          className={styles.searchIcon}
          width="16"
          height="16"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <circle cx="11" cy="11" r="7" />
          <path d="m20 20-3.5-3.5" />
        </svg>
        <input
          type="search"
          className={styles.searchInput}
          value={query}
          onChange={(e) => onQueryChange(e.target.value)}
          placeholder="Имя, телефон или @ник"
          aria-label="Поиск по имени, телефону или Telegram"
        />
        {query && (
          <button
            type="button"
            className={styles.searchClear}
            aria-label="Очистить поиск"
            onClick={() => onQueryChange('')}
          >
            ×
          </button>
        )}
      </div>
    </div>

    <div className={styles.listDivider}>
      {visible.length === 0 ? (
        <div className={styles.emptyCard}>
          {query.trim() ? (
            <>
              <div className={styles.emptyTitle}>Никого не нашли</div>
              <p className={styles.emptyText}>
                По запросу «{query.trim()}» в этой вкладке нет сотрудников.
              </p>
              <button
                type="button"
                className={styles.secondaryBtn}
                onClick={() => onQueryChange('')}
              >
                Сбросить поиск
              </button>
            </>
          ) : filter === 'masters' ? (
            <>
              <div className={styles.emptyTitle}>Мастеров пока нет</div>
              <p className={styles.emptyText}>
                Добавьте мастеров, чтобы назначать их в смены и учитывать рабочие часы.
              </p>
              <button
                type="button"
                className={styles.addBtn}
                onClick={() => onOpenCreate('мастер')}
              >
                Добавить первого мастера
              </button>
            </>
          ) : filter === 'disabled' ? (
            <>
              <div className={styles.emptyTitle}>Отключённых сотрудников нет</div>
              <p className={styles.emptyText}>
                Когда вы отключите уволенного сотрудника, он появится здесь, а история его смен сохранится.
              </p>
            </>
          ) : (
            <>
              <div className={styles.emptyTitle}>Список пуст</div>
              <p className={styles.emptyText}>Добавьте первого сотрудника сервиса.</p>
              <button
                type="button"
                className={styles.addBtn}
                onClick={() => onOpenCreate('мастер')}
              >
                Добавить сотрудника
              </button>
            </>
          )}
        </div>
      ) : (
        <div className={styles.listBox}>
          <div className={styles.tableHead} aria-hidden="true">
            <span>Сотрудник</span>
            <span>Бригада</span>
            <span>Контакты</span>
            <span>Статус</span>
            <span className={styles.tableHeadActions}>Связь</span>
          </div>
          <div className={styles.listBody} role="list">
            {visible.map((emp) => {
              const isSelf = emp.id === currentAdminId;
              const isSelected = selectedEmployeeId === emp.id;
              const tone = roleTone(emp.role);
              const fullName = [emp.first_name, emp.last_name].filter(Boolean).join(' ');
              const tgUrl = buildTelegramUrl(emp);
              const empBrigades = brigadesByEmployee.get(emp.id) ?? [];

              const absence = !emp.is_disabled ? absenceToday.get(emp.id) ?? null : null;
              const rowClass = [
                styles.empRow,
                emp.is_disabled ? styles.rowDisabled : '',
                isSelected ? styles.rowSelected : '',
                absence ? styles.rowAbsent : '',
              ]
                .filter(Boolean)
                .join(' ');

              return (
                <div
                  key={emp.id}
                  role="listitem"
                  className={rowClass}
                  onClick={() => onSelectEmployee(emp, false, true)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      onSelectEmployee(emp, false, true);
                    }
                  }}
                  tabIndex={0}
                  aria-current={isSelected ? 'true' : undefined}
                >
                  {/* 1. Сотрудник */}
                  <div className={styles.rowEmployee}>
                    <div className={styles.avatarWrap}>
                      <EmployeeAvatar
                        firstName={emp.first_name}
                        lastName={emp.last_name}
                        avatarUrl={emp.avatar_url}
                        tone={tone}
                        size="sm"
                        alt={fullName}
                      />
                      {onShiftSet.has(emp.id) && !emp.is_disabled && (
                        <span
                          className={styles.onShiftDot}
                          title="На смене"
                          aria-label="На смене"
                        />
                      )}
                    </div>
                    <div className={styles.rowEmployeeText}>
                      <div className={styles.rowName}>{fullName}</div>
                      <div className={styles.rowMetaBadges}>
                        <span className={styles.roleBadge} data-tone={tone}>
                          {ROLE_LABELS[emp.role]}
                        </span>
                        {isSelf && <span className={styles.selfBadge}>Вы</span>}
                        {emp.is_disabled && (
                          <span className={styles.disabledBadge}>Отключён</span>
                        )}
                      </div>
                      <div className={styles.rowMobileMeta}>
                        {absence ? (
                          <span className={absenceStyles.reasonBadge}>
                            {formatAbsenceBadge(absence, 'staff')}
                          </span>
                        ) : null}
                        <a
                          className={styles.phoneText}
                          href={telHref(emp.phone)}
                          onClick={(e) => e.stopPropagation()}
                        >
                          {emp.phone}
                        </a>
                        {emp.telegram_username && (
                          <span className={styles.tgHandle}>
                            @{emp.telegram_username}
                          </span>
                        )}
                        {empBrigades.map((b) => (
                          <span key={b.id} className={styles.brigadeChip}>
                            {b.brigadier_id === emp.id && (
                              <span className={styles.brigadierStar} aria-hidden="true">
                                ★
                              </span>
                            )}
                            <span>{b.name}</span>
                          </span>
                        ))}
                      </div>
                    </div>
                  </div>

                  {/* 2. Бригада */}
                  <div className={styles.rowBrigade}>
                    {empBrigades.length > 0 ? (
                      <div className={styles.brigadeChipWrap}>
                        {empBrigades.map((b) => {
                          const isLeaderHere = b.brigadier_id === emp.id;
                          return (
                            <span key={b.id} className={styles.brigadeChip}>
                              {isLeaderHere && (
                                <span
                                  className={styles.brigadierStar}
                                  title="Бригадир"
                                  aria-label="Бригадир"
                                >
                                  ★
                                </span>
                              )}
                              <span>{b.name}</span>
                            </span>
                          );
                        })}
                      </div>
                    ) : (
                      <span className={styles.rowMuted}>Без бригады</span>
                    )}
                  </div>

                  {/* 3. Контакты (без прочерка!) */}
                  <div className={styles.rowContacts}>
                    <a
                      className={styles.phoneText}
                      href={telHref(emp.phone)}
                      onClick={(e) => e.stopPropagation()}
                    >
                      {emp.phone}
                    </a>
                    {emp.telegram_username && (
                      <span className={styles.tgHandle}>@{emp.telegram_username}</span>
                    )}
                  </div>

                  {/* 4. Статус */}
                  <div className={styles.rowStatus}>
                    {absence ? (
                      <span className={absenceStyles.reasonBadge}>
                        {formatAbsenceBadge(absence, 'staff')}
                      </span>
                    ) : onShiftSet.has(emp.id) && !emp.is_disabled ? (
                      <span className={styles.onShiftChip}>
                        <span className={styles.onShiftChipDot} aria-hidden="true" />
                        На смене
                      </span>
                    ) : (
                      <span className={styles.offShiftText}>Не на смене</span>
                    )}
                    <div className={styles.botStatus}>
                      <span
                        className={emp.telegram_id ? styles.botDotOn : styles.botDotOff}
                        aria-hidden="true"
                      />
                      <span className={emp.telegram_id ? styles.botTextOn : styles.botTextOff}>
                        {emp.telegram_id ? 'С ботом' : 'Без бота'}
                      </span>
                    </div>
                  </div>

                  {/* 5. Связь */}
                  <div className={styles.rowActions}>
                    <a
                      className={styles.actBtn}
                      href={telHref(emp.phone)}
                      onClick={(e) => e.stopPropagation()}
                      title="Позвонить"
                    >
                      <PhoneIcon size={14} />
                      <span>Позвонить</span>
                    </a>
                    {tgUrl ? (
                      <a
                        className={styles.actBtnTg}
                        href={tgUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        onClick={(e) => e.stopPropagation()}
                        title="Написать в Telegram"
                      >
                        <TelegramIcon size={14} />
                        <span>Написать</span>
                      </a>
                    ) : (
                      <span className={styles.actBtnDisabled} aria-hidden="true">
                        <TelegramIcon size={14} />
                        <span>Написать</span>
                      </span>
                    )}
                    <button
                      type="button"
                      className={styles.rowOpenBtn}
                      onClick={(e) => {
                        e.stopPropagation();
                        onSelectEmployee(emp, false, true);
                      }}
                      aria-label="Открыть профиль"
                    >
                      <span>Профиль</span>
                      <span className={styles.rowChevron} aria-hidden="true">
                        ›
                      </span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  </div>
  );
}
