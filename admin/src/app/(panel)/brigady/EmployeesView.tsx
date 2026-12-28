'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type {
  AssignableRole,
  EmployeeHistory,
  EmployeeRecord,
} from '@/lib/employees-store';
import type { BrigadeRecord } from '@/lib/brigades-store';
import { bucketAbsencesForTab, getActiveAbsenceForDate, formatAbsenceBadge, type StaffAbsence } from '@/lib/absences';
import { getEmployeeHistoryAction } from './actions';
import { AbsencesTab } from './AbsencesTab';
import { BrigadesTab } from './BrigadesTab';
import { EmployeeAvatar } from './EmployeeAvatar';
import { EmployeeList } from './EmployeeList';
import { EmployeeProfilePane } from './EmployeeProfilePane';
import { CreateEmployeePane } from './CreateEmployeePane';
import {
  buildTelegramUrl,
  isAdminRole,
  roleTone,
  sortList,
  telHref,
  type EmployeeCounts,
  type FilterId,
} from './brigady-helpers';
import {
  BrigadesIcon,
  ChevronsLeftIcon,
  EditIcon,
  PhoneIcon,
  TelegramIcon,
  UsersIcon,
} from './brigady-icons';
import adminStyles from '@/components/admin.module.css';
import styles from './brigady.module.css';

type MainTab = 'employees' | 'brigades' | 'absences';

interface EmployeesViewProps {
  initialEmployees: EmployeeRecord[];
  initialBrigades: BrigadeRecord[];
  currentAdminId: number;
  initialSelectedId: number | null;
  initialHistory: EmployeeHistory | null;
  onShiftEmployeeIds: number[];
  initialTab?: MainTab;
  initialMobileBrigadeId?: number | null;
  initialAbsences?: StaffAbsence[];
  todayDate?: string;
}

export function EmployeesView({
  initialEmployees,
  initialBrigades,
  currentAdminId,
  initialSelectedId,
  initialHistory,
  onShiftEmployeeIds,
  initialTab = 'employees',
  initialMobileBrigadeId = null,
  initialAbsences = [],
  todayDate = '',
}: EmployeesViewProps) {
  const [mainTab, setMainTab] = useState<MainTab>(initialTab);
  const [absences, setAbsences] = useState<StaffAbsence[]>(initialAbsences);
  const [brigades, setBrigades] = useState<BrigadeRecord[]>(initialBrigades);
  const [createBrigadeOpen, setCreateBrigadeOpen] = useState(false);
  const [brigadeProfileId, setBrigadeProfileId] = useState<number | null>(null);
  const [mobileBrigadeId, setMobileBrigadeId] = useState<number | null>(initialMobileBrigadeId);

  function buildBrigadyUrl(tab: MainTab, brigadeId: number | null) {
    if (tab === 'employees') return '/brigady';
    const params = new URLSearchParams();
    params.set('tab', tab);
    if (tab === 'absences') return '/brigady?' + params.toString();
    if (brigadeId !== null) params.set('brigade', String(brigadeId));
    return '/brigady?' + params.toString();
  }

  function syncBrigadyUrl(
    tab: MainTab,
    brigadeId: number | null,
    mode: 'replace' | 'push' = 'replace',
  ) {
    if (typeof window === 'undefined') return;
    const nextUrl = buildBrigadyUrl(tab, brigadeId);
    const curUrl = window.location.pathname + window.location.search;
    if (curUrl === nextUrl) return;
    if (mode === 'push') window.history.pushState({ tab, brigadeId }, '', nextUrl);
    else window.history.replaceState({ tab, brigadeId }, '', nextUrl);
  }

  function selectMainTab(next: MainTab) {
    setMainTab(next);
    setBrigadeProfileId(null);
    if (next === 'absences') {
      setCreateBrigadeOpen(false);
      setMobileBrigadeId(null);
      setMobileSheetOpen(false);
      syncBrigadyUrl('absences', null, 'replace');
    } else if (next === 'employees') {
      setCreateBrigadeOpen(false);
      setMobileBrigadeId(null);
      syncBrigadyUrl('employees', null, 'replace');
    } else {
      syncBrigadyUrl('brigades', mobileBrigadeId, 'replace');
    }
  }

  function openMobileBrigade(id: number) {
    setMobileBrigadeId(id);
    setCreateBrigadeOpen(false);
    setBrigadeProfileId(null);
    syncBrigadyUrl('brigades', id, 'push');
  }

  function closeMobileBrigade(mode: 'replace' | 'back' = 'replace') {
    setMobileBrigadeId(null);
    if (mode === 'back' && typeof window !== 'undefined' && window.history.length > 1) {
      syncBrigadyUrl('brigades', null, 'replace');
    } else {
      syncBrigadyUrl('brigades', null, 'replace');
    }
  }

  useEffect(() => {
    const onPop = () => {
      const params = new URLSearchParams(window.location.search);
      const tabParam = params.get('tab');
      const tab: MainTab =
        tabParam === 'absences' ? 'absences' : tabParam === 'brigades' ? 'brigades' : 'employees';
      const rawBid = params.get('brigade');
      const parsedBid = rawBid ? Number(rawBid) : null;
      const validBid =
        tab === 'brigades' && parsedBid && Number.isInteger(parsedBid) && brigades.some((b) => b.id === parsedBid)
          ? parsedBid
          : null;
      setMainTab(tab);
      setMobileBrigadeId(validBid);
      setBrigadeProfileId(null);
      if (tab === 'employees') setCreateBrigadeOpen(false);
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, [brigades]);

  const [employees, setEmployees] = useState<EmployeeRecord[]>(() => sortList(initialEmployees));
  const [filter, setFilter] = useState<FilterId>('active');
  const [query, setQuery] = useState('');

  const [selectedId, setSelectedId] = useState<number | null>(() => {
    if (initialSelectedId !== null) return initialSelectedId;
    return initialEmployees.find((e) => e.id === currentAdminId)?.id ?? initialEmployees[0]?.id ?? null;
  });
  const [collapsed, setCollapsed] = useState(false);
  const [mobileSheetOpen, setMobileSheetOpen] = useState(false);
  const [editingInline, setEditingInline] = useState(false);
  const [createOpen, setCreateOpen] = useState(false);
  const [createDefaultRole, setCreateDefaultRole] = useState<AssignableRole>('мастер');

  const [historyCache, setHistoryCache] = useState<Record<number, EmployeeHistory>>(() =>
    initialSelectedId !== null && initialHistory
      ? { [initialSelectedId]: initialHistory }
      : {},
  );
  const [historyLoadingId, setHistoryLoadingId] = useState<number | null>(null);
  const [historyError, setHistoryError] = useState<string | null>(null);
  const historyReqId = useRef(0);

  const selectedEmployee = useMemo(
    () => employees.find((e) => e.id === selectedId) ?? employees[0] ?? null,
    [employees, selectedId],
  );

  const onShiftSet = useMemo(() => new Set(onShiftEmployeeIds), [onShiftEmployeeIds]);
  const onShiftCount = onShiftEmployeeIds.length;

  useEffect(() => {
    setEmployees(sortList(initialEmployees));
  }, [initialEmployees]);

  useEffect(() => {
    setBrigades(initialBrigades);
  }, [initialBrigades]);

  useEffect(() => {
    setAbsences(initialAbsences);
  }, [initialAbsences]);

  const currentAbsenceCount = useMemo(
    () => (todayDate ? bucketAbsencesForTab(absences, todayDate).current.length : 0),
    [absences, todayDate],
  );

  const fetchHistory = useCallback(
    async (empId: number, force = false) => {
      if (!force && historyCache[empId]) {
        setHistoryError(null);
        return;
      }
      const reqId = ++historyReqId.current;
      setHistoryLoadingId(empId);
      setHistoryError(null);
      const res = await getEmployeeHistoryAction(empId);
      if (historyReqId.current !== reqId) return;
      setHistoryLoadingId(null);
      if (!res.ok) {
        setHistoryError(res.error);
        return;
      }
      setHistoryCache((prev) => ({ ...prev, [empId]: res.history }));
    },
    [historyCache],
  );

  const selectedEmployeeId = selectedEmployee?.id ?? null;

  useEffect(() => {
    if (selectedEmployeeId === null) return;
    if (historyCache[selectedEmployeeId]) return;
    void fetchHistory(selectedEmployeeId);
  }, [selectedEmployeeId, historyCache, fetchHistory]);

  useEffect(() => {
    if (!mobileSheetOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMobileSheetOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [mobileSheetOpen]);

  const brigadesByEmployee = useMemo(() => {
    const map = new Map<number, BrigadeRecord[]>();
    for (const b of brigades) {
      for (const eid of b.member_ids) {
        const arr = map.get(eid) ?? [];
        arr.push(b);
        map.set(eid, arr);
      }
    }
    return map;
  }, [brigades]);

  const counts = useMemo<EmployeeCounts>(() => {
    let active = 0;
    let masters = 0;
    let admins = 0;
    let disabled = 0;
    let withBot = 0;
    const inBrigadeIds = new Set<number>();
    for (const b of brigades) {
      for (const id of b.member_ids) inBrigadeIds.add(id);
    }
    let inBrigadesActive = 0;
    for (const e of employees) {
      if (e.is_disabled) {
        disabled += 1;
      } else {
        active += 1;
        if (e.role === 'мастер') masters += 1;
        else if (isAdminRole(e.role)) admins += 1;
        if (e.telegram_id) withBot += 1;
        if (inBrigadeIds.has(e.id)) inBrigadesActive += 1;
      }
    }
    return { active, masters, admins, disabled, withBot, inBrigadesActive };
  }, [employees, brigades]);

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    const qDigits = q.replace(/\D/g, '');
    return employees.filter((e) => {
      if (filter === 'active' && e.is_disabled) return false;
      if (filter === 'masters' && (e.is_disabled || e.role !== 'мастер')) return false;
      if (filter === 'admins' && (e.is_disabled || !isAdminRole(e.role))) return false;
      if (filter === 'disabled' && !e.is_disabled) return false;
      if (!q) return true;
      const fullName = [e.first_name, e.last_name].filter(Boolean).join(' ').toLowerCase();
      if (fullName.includes(q)) return true;
      if ((e.email ?? '').toLowerCase().includes(q)) return true;
      if ((e.telegram_username ?? '').toLowerCase().includes(q.replace(/^@/, ''))) return true;
      if (e.phone.toLowerCase().includes(q)) return true;
      if (qDigits && e.phone.replace(/\D/g, '').includes(qDigits)) return true;
      return false;
    });
  }, [employees, filter, query]);

  function selectEmployee(emp: EmployeeRecord, startEdit = false, openSheet = false) {
    setCreateOpen(false);
    setSelectedId(emp.id);
    setEditingInline(startEdit);
    setCollapsed(false);
    if (
      openSheet &&
      typeof window !== 'undefined' &&
      window.matchMedia('(max-width: 980px)').matches
    ) {
      setMobileSheetOpen(true);
    }
  }

  function openCreate(defaultRole: AssignableRole = 'мастер') {
    setEditingInline(false);
    setCollapsed(false);
    setCreateDefaultRole(defaultRole);
    setCreateOpen(true);
    if (
      typeof window !== 'undefined' &&
      window.matchMedia('(max-width: 980px)').matches
    ) {
      setMobileSheetOpen(true);
    }
  }

  function closeCreate() {
    setCreateOpen(false);
    if (
      typeof window !== 'undefined' &&
      window.matchMedia('(max-width: 980px)').matches
    ) {
      setMobileSheetOpen(false);
    }
  }

  function handleSelectBrigadeProfile(id: number | null) {
    if (id === null) {
      setBrigadeProfileId(null);
      return;
    }
    setCreateBrigadeOpen(false);
    setSelectedId(id);
    setBrigadeProfileId(id);
    setEditingInline(false);
  }

  function handleEmployeeUpdated(updated: EmployeeRecord) {
    setEmployees((prev) =>
      sortList(prev.map((item) => (item.id === updated.id ? updated : item))),
    );
  }

  function renderProfileContent(
    isMobileSheet: boolean,
    options?: { onClose?: () => void; closeLabel?: string },
  ) {
    const emp = selectedEmployee;
    return (
      <EmployeeProfilePane
        employee={emp}
        currentAdminId={currentAdminId}
        brigades={brigades}
        empBrigades={emp ? brigadesByEmployee.get(emp.id) ?? [] : []}
        isOnShift={emp ? onShiftSet.has(emp.id) : false}
        isMobileSheet={isMobileSheet}
        editingInline={editingInline}
        onEditingInlineChange={setEditingInline}
        history={emp ? historyCache[emp.id] ?? null : null}
        isHistoryLoading={emp ? historyLoadingId === emp.id : false}
        historyError={historyError}
        onRetryHistory={(id) => void fetchHistory(id, true)}
        onEmployeeUpdated={handleEmployeeUpdated}
        onBrigadesUpdated={setBrigades}
        absenceBadge={
          emp && todayDate && !emp.is_disabled
            ? (() => {
                const a = getActiveAbsenceForDate(absences, emp.id, todayDate);
                return a ? formatAbsenceBadge(a, 'staff') : null;
              })()
            : null
        }
        onOpenAbsences={() => selectMainTab('absences')}
        onCollapse={() => setCollapsed(true)}
        onCloseMobileSheet={() => setMobileSheetOpen(false)}
        onClose={options?.onClose}
        closeLabel={options?.closeLabel}
      />
    );
  }

  function renderCreateContent(isMobileSheet: boolean) {
    return (
      <CreateEmployeePane
        defaultRole={createDefaultRole}
        brigades={brigades}
        isMobileSheet={isMobileSheet}
        onClose={closeCreate}
        onCreated={(emp, nextBrigades) => {
          if (nextBrigades) setBrigades(nextBrigades);
          setEmployees((prev) => sortList([...prev, emp]));
          setSelectedId(emp.id);
          setEditingInline(false);
          setCollapsed(false);
          setCreateOpen(false);
        }}
      />
    );
  }

    return (
    <div className={styles.page}>
      <header className={styles.pageHead}>
        <div className={adminStyles.pageHeadRow}>
          <div className={adminStyles.setHeadLeft}>
            <span className={adminStyles.setTitleBadge} aria-hidden="true">
              <UsersIcon size={20} />
            </span>
            <div>
              <span className={adminStyles.pageKicker}>Команда</span>
              <h1 className={adminStyles.pageTitle}>Персонал</h1>
              <p className={adminStyles.pageDesc}>Сотрудники, роли и составы бригад</p>
            </div>
          </div>
          {mainTab !== 'absences' && (
          <button
            type="button"
            className={styles.addBtn + ' ' + styles.addBtnHeader}
            onClick={() =>
              mainTab === 'employees'
                ? openCreate(filter === 'admins' ? 'администратор' : 'мастер')
                : (() => { setBrigadeProfileId(null); setCreateBrigadeOpen(true); })()
            }
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden="true">
              <path d="M12 5v14M5 12h14" />
            </svg>
            <span>{mainTab === 'employees' ? 'Добавить сотрудника' : 'Создать бригаду'}</span>
          </button>
          )}
        </div>

        <div className={styles.topTabsRow}>
          <nav
            className={[adminStyles.setTabs, adminStyles.setTabsInline, adminStyles.setTabsInStack, styles.mainTabs].join(' ')}
            role="tablist"
            aria-label="Подразделы персонала"
          >
            <button
              type="button"
              role="tab"
              aria-selected={mainTab === 'employees'}
              className={mainTab === 'employees' ? adminStyles.setTabOn : adminStyles.setTab}
              onClick={() => selectMainTab('employees')}
            >
              <span className={adminStyles.setTabIcon} aria-hidden="true">
                <UsersIcon size={15} />
              </span>
              <span>Сотрудники</span>
              <span className={adminStyles.setTabCount}>{counts.active}</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mainTab === 'brigades'}
              className={mainTab === 'brigades' ? adminStyles.setTabOn : adminStyles.setTab}
              onClick={() => selectMainTab('brigades')}
            >
              <span className={adminStyles.setTabIcon} aria-hidden="true">
                <BrigadesIcon size={15} />
              </span>
              <span>Бригады</span>
              <span className={adminStyles.setTabCount}>{brigades.length}</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mainTab === 'absences'}
              className={mainTab === 'absences' ? adminStyles.setTabOn : adminStyles.setTab}
              onClick={() => selectMainTab('absences')}
            >
              <span>Отсутствия</span>
              {currentAbsenceCount > 0 && (
                <span className={adminStyles.setTabCount}>{currentAbsenceCount}</span>
              )}
            </button>
          </nav>

          <div className={styles.teamSummary} aria-label="Сводка команды">
            <div className={styles.summaryCell}>
              <span className={styles.summaryDotAccent} data-tone="masters" aria-hidden="true" />
              <span className={styles.summaryLabel}>Мастеров</span>
              <strong className={styles.summaryValue}>{counts.masters}</strong>
            </div>
            <div className={styles.summaryCell}>
              <span className={styles.summaryDotAccent} data-tone="brigades" aria-hidden="true" />
              <span className={styles.summaryLabel}>В бригадах</span>
              <strong className={styles.summaryValue}>{counts.inBrigadesActive}</strong>
            </div>
            <div className={styles.summaryCell}>
              <span className={styles.summaryDotAccent} data-tone="bot" aria-hidden="true" />
              <span className={styles.summaryLabel}>С ботом</span>
              <strong className={styles.summaryValue}>{counts.withBot}</strong>
            </div>
            {onShiftCount > 0 && (
              <div className={styles.summaryCell}>
                <span className={styles.summaryDotAccent} data-tone="shift" aria-hidden="true" />
                <span className={styles.summaryLabel}>На смене</span>
                <strong className={styles.summaryValue}>{onShiftCount}</strong>
              </div>
            )}
          </div>
        </div>

        {mainTab !== 'absences' && (
        <button
          type="button"
          className={styles.addBtnMobile}
          onClick={() =>
            mainTab === 'employees'
              ? openCreate(filter === 'admins' ? 'администратор' : 'мастер')
              : (() => {
                  setBrigadeProfileId(null);
                  setCreateBrigadeOpen(true);
                })()
          }
        >
          <svg
            width="16"
            height="16"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.4"
            strokeLinecap="round"
            aria-hidden="true"
          >
            <path d="M12 5v14M5 12h14" />
          </svg>
          <span>{mainTab === 'employees' ? 'Добавить сотрудника' : 'Создать бригаду'}</span>
        </button>
        )}
      </header>

      <div className={styles.body}>
        {mainTab === 'absences' ? (
          <AbsencesTab
            absences={absences}
            onAbsencesChange={setAbsences}
            employees={employees}
            todayDate={todayDate}
          />
        ) : mainTab === 'brigades' ? (
          <BrigadesTab
            brigades={brigades}
            employees={employees}
            onShiftEmployeeIds={onShiftEmployeeIds}
            onBrigadesChange={setBrigades}
            createOpen={createBrigadeOpen}
            onCloseCreate={() => setCreateBrigadeOpen(false)}
            onOpenCreate={() => {
              setBrigadeProfileId(null);
              setCreateBrigadeOpen(true);
            }}
            selectedProfileId={brigadeProfileId}
            onSelectProfile={handleSelectBrigadeProfile}
            renderEmployeeProfile={(isMobile) =>
              renderProfileContent(isMobile, {
                onClose: () => setBrigadeProfileId(null),
                closeLabel: 'Вернуться к «Без бригады»',
              })
            }
            mobileBrigadeId={mobileBrigadeId}
            onOpenMobileBrigade={openMobileBrigade}
            onCloseMobileBrigade={() => closeMobileBrigade('back')}
            onMobileBrigadeDeleted={() => {
              setMobileBrigadeId(null);
              syncBrigadyUrl('brigades', null, 'replace');
            }}
          />
        ) : (
          <div className={styles.layout}>
            <EmployeeList
              filter={filter}
              onFilterChange={setFilter}
              query={query}
              onQueryChange={setQuery}
              counts={counts}
              visible={visible}
              selectedEmployeeId={selectedEmployee?.id ?? null}
              currentAdminId={currentAdminId}
              brigadesByEmployee={brigadesByEmployee}
              onShiftSet={onShiftSet}
              onSelectEmployee={selectEmployee}
              onOpenCreate={openCreate}
              absences={absences}
              todayDate={todayDate}
            />

            {/* Правая постоянная панель профиля (30% на десктопе > 980px) */}
            {collapsed && !createOpen ? (
              <aside
                className={styles.profilePaneCollapsed}
                aria-label="Свёрнутая панель профиля"
              >
                <button
                  type="button"
                  className={styles.expandBtn}
                  title="Развернуть профиль"
                  aria-label="Развернуть профиль"
                  onClick={() => setCollapsed(false)}
                >
                  <ChevronsLeftIcon size={16} />
                </button>

                {selectedEmployee && (
                  <>
                    <button
                      type="button"
                      className={styles.collapsedAvatarBtn}
                      title={[selectedEmployee.first_name, selectedEmployee.last_name]
                        .filter(Boolean)
                        .join(' ')}
                      onClick={() => setCollapsed(false)}
                    >
                      <span className={styles.avatarWrap}>
                        <EmployeeAvatar
                          firstName={selectedEmployee.first_name}
                          lastName={selectedEmployee.last_name}
                          avatarUrl={selectedEmployee.avatar_url}
                          tone={roleTone(selectedEmployee.role)}
                          size="md"
                        />
                        {onShiftSet.has(selectedEmployee.id) && !selectedEmployee.is_disabled && (
                          <span className={styles.onShiftDot} aria-hidden="true" />
                        )}
                      </span>
                    </button>

                    <div className={styles.collapsedActions}>
                      <a
                        className={styles.railBtn}
                        href={telHref(selectedEmployee.phone)}
                        title="Позвонить"
                        aria-label="Позвонить"
                      >
                        <PhoneIcon size={16} />
                      </a>
                      {buildTelegramUrl(selectedEmployee) && (
                        <a
                          className={styles.railBtnTg}
                          href={buildTelegramUrl(selectedEmployee)!}
                          target="_blank"
                          rel="noopener noreferrer"
                          title="Написать в Telegram"
                          aria-label="Написать в Telegram"
                        >
                          <TelegramIcon size={16} />
                        </a>
                      )}
                      <button
                        type="button"
                        className={styles.railBtn}
                        title="Редактировать"
                        aria-label="Редактировать"
                        onClick={() => {
                          setEditingInline(true);
                          setCollapsed(false);
                        }}
                      >
                        <EditIcon size={15} />
                      </button>
                    </div>
                  </>
                )}
              </aside>
            ) : (
              <aside
                className={
                  createOpen
                    ? styles.profilePane + ' ' + styles.profilePaneCreate
                    : styles.profilePane
                }
                aria-label={createOpen ? 'Новый сотрудник' : 'Профиль сотрудника'}
              >
                {createOpen ? renderCreateContent(false) : renderProfileContent(false)}
              </aside>
            )}
          </div>
        )}
      </div>

      {/* Мобильный Bottom Sheet профиля / создания (<= 980px) */}
      {mobileSheetOpen && (createOpen || selectedEmployee) && (
        <div
          className={styles.mobileSheetOverlay}
          role="dialog"
          aria-modal="true"
          aria-label={createOpen ? 'Новый сотрудник' : 'Профиль сотрудника'}
        >
          <button
            type="button"
            className={styles.backdrop}
            aria-label={createOpen ? 'Закрыть создание' : 'Закрыть профиль'}
            onClick={() => {
              if (createOpen) {
                closeCreate();
              } else {
                setMobileSheetOpen(false);
              }
            }}
          />
          <div
            className={
              createOpen
                ? styles.mobileSheet + ' ' + styles.mobileSheetCreate
                : styles.mobileSheet
            }
          >
            <div className={styles.handle} aria-hidden="true" />
            {createOpen ? renderCreateContent(true) : renderProfileContent(true)}
          </div>
        </div>
      )}
    </div>
  );
}
