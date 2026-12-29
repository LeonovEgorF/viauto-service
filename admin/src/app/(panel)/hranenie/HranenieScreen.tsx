'use client';

import { useMemo, useRef, useState } from 'react';
import { formatMoney } from '@/lib/today-monitor';
import {
  EXPIRING_DAYS,
  SET_FILTERS,
  buildKpi,
  filterCounts,
  filterSets,
  setSpecs,
  setTitle,
  setsCount,
  setsWord,
  statusView,
  untilShort,
  type HranenieData,
  type SetFilter,
} from '@/lib/hranenie';
import { IntakeDrawer } from './IntakeDrawer';
import { SetDetail } from './SetDetail';
import s from './hranenie.module.css';

const LIST_TITLE: Record<SetFilter, string> = {
  active: 'Комплекты на складе',
  overdue: 'Просроченные комплекты',
  expiring: 'Скоро истекают',
  released: 'Выданные комплекты',
};

export function HranenieScreen({ data }: { data: HranenieData }) {
  const [filter, setFilter] = useState<SetFilter>('active');
  const [query, setQuery] = useState('');
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [drill, setDrill] = useState(false);
  const [drawer, setDrawer] = useState(false);
  const splitRef = useRef<HTMLElement>(null);

  const kpi = useMemo(() => buildKpi(data.sets), [data.sets]);
  const counts = useMemo(() => filterCounts(data.sets), [data.sets]);
  const items = useMemo(() => filterSets(data.sets, filter, query), [data.sets, filter, query]);
  const current = items.find((x) => x.id === selectedId) ?? items[0] ?? null;
  const canIntake = data.dbConnected && !data.failed && data.caps.intake;
  const empty = data.sets.length === 0;

  const pick = (f: SetFilter) => {
    setFilter(f);
    setDrill(false);
  };
  const reset = () => {
    setQuery('');
    pick('active');
  };
  const open = (id: number) => {
    setSelectedId(id);
    setDrill(true);
    if (window.matchMedia('(max-width: 900px)').matches) {
      requestAnimationFrame(() => splitRef.current?.scrollIntoView({ block: 'start' }));
    }
  };

  return (
    <div className={s.page + ' ' + s.tokens}>
      <header className={s.topbar}>
        <div className={s.head}>
          <h1 className={s.pageTitle}>Хранение шин</h1>
          <p className={s.pageSub}>
            Склад по ячейкам · сроки оплаты, продление и выдача комплектов
          </p>
        </div>
        <button
          type="button"
          className={s.primary}
          disabled={!canIntake}
          onClick={() => setDrawer(true)}
        >
          + Принять комплект
        </button>
      </header>

      {data.failed ? (
        <p className={s.banner + ' ' + s.warn}>
          <span className={s.dot} aria-hidden="true" />
          Не удалось загрузить склад. Обновите страницу через минуту.
        </p>
      ) : !data.dbConnected ? (
        <p className={s.banner + ' ' + s.muted}>
          <span className={s.dot} aria-hidden="true" />
          База данных не подключена: приёмка комплектов недоступна.
        </p>
      ) : !data.caps.intake ? (
        <p className={s.banner + ' ' + s.warn}>
          <span className={s.dot} aria-hidden="true" />
          Приёмка и продление станут доступны после обновления схемы базы.
        </p>
      ) : null}

      <section className={s.kpi} aria-label="Сводка склада">
        <div className={s.card}>
          <div className={s.kLbl}>На складе сейчас</div>
          <div className={s.kVal}>
            {kpi.active}
            <span>{setsWord(kpi.active)}</span>
          </div>
          <div className={s.kSub}>
            {kpi.racks.length > 0 && (
              <>
                Стеллажи <strong>{kpi.racks.slice(0, 6).join(', ')}</strong> ·{' '}
              </>
            )}
            <span className={s.nowrap}>
              {kpi.racks.length ? 'выдано ' : 'Выдано '}
              <strong>{kpi.released}</strong>
            </span>
          </div>
        </div>
        <div className={s.card}>
          <div className={s.kLbl}>Просрочено и истекает</div>
          <div className={s.kVal + (kpi.overdue ? ' ' + s.bad : kpi.expiring ? ' ' + s.warn : '')}>
            {kpi.attention}
            <span>{setsWord(kpi.attention)}</span>
          </div>
          <div className={s.kSub}>
            <span className={s.nowrap}>
              <strong>{kpi.overdue}</strong> просрочено
            </span>{' '}
            ·{' '}
            <span className={s.nowrap}>
              <strong>{kpi.expiring}</strong> до {EXPIRING_DAYS} дн.
            </span>
            {kpi.overdue > 0 && (
              <>
                {' '}
                · <span className={s.nowrap}>в «Сегодня»</span>
              </>
            )}
          </div>
        </div>
        <div className={s.card}>
          <div className={s.kLbl}>Оплаты хранения (активные)</div>
          <div className={s.kVal}>
            {formatMoney(kpi.total)}
            <span>BYN</span>
          </div>
          <div className={s.kSub}>
            <span className={s.nowrap}>
              Наличные <strong className={s.mono}>{formatMoney(kpi.cash)}</strong>
            </span>{' '}
            ·{' '}
            <span className={s.nowrap}>
              Карта <strong className={s.mono}>{formatMoney(kpi.card)}</strong>
            </span>
            {kpi.total > 0 && (
              <>
                {' '}
                ·{' '}
                <span className={s.nowrap}>
                  {kpi.outsideKassa > 0
                    ? 'без смены ' + formatMoney(kpi.outsideKassa)
                    : 'учтено в «Кассе»'}
                </span>
              </>
            )}
          </div>
        </div>
      </section>

      <section className={s.filterBar}>
        <div className={s.search}>
          <svg
            className={s.searchIco}
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            aria-hidden="true"
          >
            <circle cx="11" cy="11" r="7" />
            <path d="M20 20l-3.5-3.5" />
          </svg>
          <input
            className={s.searchInput}
            type="search"
            aria-label="Поиск комплекта"
            placeholder="Номер авто, телефон, имя или ячейка…"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setDrill(false);
            }}
          />
        </div>
        <div className={s.seg} role="group" aria-label="Статус комплектов">
          {SET_FILTERS.map((f) => (
            <button
              key={f.id}
              type="button"
              className={s.segBtn + (filter === f.id ? ' ' + s.segOn : '')}
              aria-pressed={filter === f.id}
              onClick={() => pick(f.id)}
            >
              {f.id === 'overdue' && <span className={s.dot + ' ' + s.bad} aria-hidden="true" />}
              {f.id === 'expiring' && <span className={s.dot + ' ' + s.warn} aria-hidden="true" />}
              {f.label} ({counts[f.id]})
            </button>
          ))}
        </div>
      </section>

      <section ref={splitRef} className={s.split + (drill && current ? ' ' + s.drill : '')}>
        <div className={s.card + ' ' + s.listCard}>
          <div className={s.pHead}>
            <h2 className={s.pTitle}>{LIST_TITLE[filter]}</h2>
            <span className={s.pSub}>{setsCount(items.length)}</span>
          </div>
          {items.length ? (
            <ul className={s.list}>
              {items.map((x) => {
                const st = statusView(x);
                const on = current?.id === x.id;
                return (
                  <li key={x.id} className={s.li}>
                    <button
                      type="button"
                      className={s.row + (on ? ' ' + s.rowOn : '')}
                      aria-current={on ? 'true' : undefined}
                      onClick={() => open(x.id)}
                    >
                      <span className={s.rLeft}>
                        <span className={s.cell}>{x.cell || '№' + x.id}</span>
                        <span className={s.rMain}>
                          <span className={s.rCar}>
                            {setTitle(x)}
                            {x.plate && <span className={s.rPlate}>{x.plate}</span>}
                          </span>
                          <span className={s.rMeta}>
                            {[...setSpecs(x), x.car ? x.client : ''].filter(Boolean).join(' · ') ||
                              'Данные не указаны'}
                          </span>
                        </span>
                      </span>
                      <span className={s.rRight}>
                        <span className={s.rUntil}>{untilShort(x)}</span>
                        <span className={s.rSt + ' ' + s[st.tone]}>
                          <span className={s.dot} aria-hidden="true" />
                          {st.text}
                        </span>
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          ) : empty ? (
            <div className={s.empty}>
              <div className={s.emptyTitle}>
                {data.failed ? 'Склад недоступен' : 'Склад пока пуст'}
              </div>
              <div>
                {data.failed
                  ? 'Данные не загрузились.'
                  : 'Принятые на хранение комплекты появятся здесь.'}
              </div>
            </div>
          ) : (
            <div className={s.empty}>
              <div className={s.emptyTitle}>Ничего не найдено</div>
              <div>Попробуйте другой номер авто, телефон или ячейку</div>
              <button type="button" className={s.btn + ' ' + s.ghost} onClick={reset}>
                Сбросить фильтр
              </button>
            </div>
          )}
        </div>

        <div className={s.card + ' ' + s.detailCard}>
          {current ? (
            <SetDetail key={current.id} set={current} data={data} onBack={() => setDrill(false)} />
          ) : (
            <div className={s.empty}>
              <div className={s.emptyTitle}>Комплект не выбран</div>
              <div>
                {empty
                  ? 'Здесь откроется карточка комплекта со сроком, оплатой и фото.'
                  : 'Измените поиск или сбросьте фильтр, чтобы открыть карточку хранения'}
              </div>
            </div>
          )}
        </div>
      </section>

      {drawer && (
        <IntakeDrawer
          data={data}
          onClose={() => setDrawer(false)}
          onCreated={(id) => {
            setDrawer(false);
            reset();
            setSelectedId(id);
          }}
        />
      )}
    </div>
  );
}
