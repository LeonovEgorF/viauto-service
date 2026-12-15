import Link from 'next/link';
import styles from '@/components/admin.module.css';

/**
 * Экран «Сегодня» по одобренному макету 15.12.
 * Данные примерные: касса, смены и записи пока не подключены к базе.
 */

const BOOKINGS = [
  { time: '14:30', car: 'Toyota Camry · R17', status: 'ждёт', tone: 'warn', post: 'пост 1', meta: 'Иван', metaDesktop: 'Иван · +375 29 ··· ··45' },
  { time: '15:00', car: 'VW Tiguan · R18', status: 'в работе', tone: 'ok', post: 'пост 2', meta: 'Алексей', metaDesktop: 'Алексей · шиномонтаж + хранение' },
  { time: '15:30', car: 'Hyundai Solaris · R16', status: 'готово', tone: 'mute', post: 'пост 1', meta: 'Мария', metaDesktop: 'Мария · оплачено безнал', desktopOnly: true },
  { time: '16:00', car: 'BMW X5 · R19', status: 'в работе', tone: 'ok', post: 'пост 3', meta: 'Дмитрий', metaDesktop: 'Дмитрий · 4 колеса' },
  { time: '17:00', car: 'Kia Sportage · R17', status: 'ждёт', tone: 'warn', post: 'пост 2', meta: 'Ольга', metaDesktop: 'Ольга · запись с сайта' },
] as const;

const CREW = [
  { initials: 'АК', name: 'Артём К.', role: 'бригадир · с 09:02', roleDesktop: 'бригадир · на смене с 09:02', badge: 'бригадир', tone: 'warn' },
  { initials: 'ИС', name: 'Игорь С.', role: 'мастер · с 09:05', roleDesktop: 'мастер · на смене с 09:05' },
  { initials: 'ПМ', name: 'Павел М.', role: 'мастер · пауза', roleDesktop: 'мастер · пауза 20 мин', badge: 'пауза', tone: 'mute' },
] as const;

function pill(tone: string) {
  if (tone === 'ok') return styles.pillOk;
  if (tone === 'warn') return styles.pillWarn;
  if (tone === 'bad') return styles.pillBad;
  return styles.pillMute;
}

function todayLabel() {
  const now = new Date();
  const full = new Intl.DateTimeFormat('ru-RU', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'Europe/Minsk' }).format(now);
  const short = new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'long', timeZone: 'Europe/Minsk' }).format(now);
  return { full, short };
}

export default function AdminHomePage() {
  const d = todayLabel();
  return (
    <>
      <header className={styles.pageHead}>
        <div className={styles.mBrandRow}>
          <span className={styles.mBrand}>ВиАвто · админка</span>
          <span className={styles.pillOk}>
            <span className={styles.dot} />
            открыта
          </span>
        </div>
        <div className={styles.pageHeadRow}>
          <div>
            <h1 className={styles.pageTitle}>Сегодня</h1>
            <p className={styles.pageMeta}>
              <span className={styles.onlyDesktop}>{d.full} · </span>
              <span className={styles.onlyMobile}>{d.short} · </span>
              смена до 21:00
            </p>
          </div>
          <div className={styles.pageHeadActions}>
            <span className={styles.pillOk}>
              <span className={styles.dot} />
              Смена открыта
            </span>
            <Link className={styles.buttonGhost} href="/parol">
              Сменить пароль
            </Link>
          </div>
        </div>
      </header>

      <div className={styles.todayGrid}>
        <div className={styles.heroRow}>
          <section className={styles.statAccent}>
            <div className={styles.statLbl}>Касса дня · пример</div>
            <div className={styles.statValBig}>1 240 BYN</div>
            <div className={styles.statSub}>
              по карточкам 1 180 · <strong className={styles.diff}>разница +60</strong>
            </div>
          </section>
          <div className={styles.heroPair}>
            <section className={styles.stat}>
              <div className={styles.statLbl}>Записи сегодня · пример</div>
              <div className={styles.statVal}>11</div>
              <div className={styles.statSub}>
                3 ждут · 5 в работе<span className={styles.onlyDesktop}> · 3 готовы</span>
              </div>
            </section>
            <section className={styles.stat}>
              <div className={styles.statLbl}>
                <span className={styles.onlyDesktop}>Внимание</span>
                <span className={styles.onlyMobile}>Сигналы</span>
              </div>
              <div className={styles.statVal}>
                <span className={styles.onlyDesktop}>2 сигнала</span>
                <span className={styles.onlyMobile}>2</span>
              </div>
              <div className={styles.statSub}>
                <span className={styles.onlyDesktop}>1 жалоба · смена вчера не закрыта</span>
                <span className={styles.onlyMobile}>жалоба · смена</span>
              </div>
            </section>
          </div>
        </div>

        <div className={styles.todayCols}>
          <div className={styles.col}>
            <section className={`${styles.panel} ${styles.signalsMobile}`}>
              <div className={styles.panelHead}>
                <h2>Сигналы</h2>
              </div>
              <div className={`${styles.alert} ${styles.alertBad}`}>
                <div className={styles.alertTitle}>Смена вчера не закрыта</div>
                <div className={styles.alertText}>
                  <span className={styles.onlyDesktop}>Бригадир </span>Артём · 14 декабря.
                  <span className={styles.onlyDesktop}> Закрыть можно здесь.</span>
                  <span className={styles.onlyMobile}> Нажмите, чтобы закрыть.</span>
                </div>
              </div>
              <div className={styles.alert}>
                <div className={styles.alertTitle}>Новая жалоба</div>
                <div className={styles.alertText}>
                  <span className={styles.onlyDesktop}>Клиент </span>Иван · долгое ожидание · <span className={styles.onlyDesktop}>сегодня </span>12:40
                </div>
              </div>
            </section>

            <section className={styles.panel}>
              <div className={styles.panelHead}>
                <h2>
                  <span className={styles.onlyDesktop}>Записи по постам</span>
                  <span className={styles.onlyMobile}>Записи</span>
                </h2>
                <span className={styles.ex}>
                  <span className={styles.onlyDesktop}>по времени · </span>пример
                </span>
              </div>
              <div>
                {BOOKINGS.map((b) => (
                  <div key={b.time} className={'desktopOnly' in b && b.desktopOnly ? `${styles.slot} ${styles.onlyDesktopGrid}` : styles.slot}>
                    <div className={styles.slotTime}>{b.time}</div>
                    <div className={styles.slotBody}>
                      <div className={styles.slotTop}>
                        <span className={styles.car}>{b.car}</span>
                        <span className={pill(b.tone)}>{b.status}</span>
                        <span className={styles.post}>{b.post}</span>
                      </div>
                      <div className={styles.slotMeta}>
                        <span className={styles.onlyDesktop}>{b.metaDesktop}</span>
                        <span className={styles.onlyMobile}>{b.meta}</span>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </section>
          </div>

          <div className={styles.col}>
            <section className={styles.panel}>
              <div className={styles.panelHead}>
                <h2>Кто на смене</h2>
                <span className={styles.ex}>пример</span>
              </div>
              <div className={styles.crew}>
                {CREW.map((p) => (
                  <div key={p.initials} className={styles.person}>
                    <div className={styles.ava}>{p.initials}</div>
                    <div className={styles.personText}>
                      <div className={styles.personName}>{p.name}</div>
                      <div className={styles.personRole}>
                        <span className={styles.onlyDesktop}>{p.roleDesktop}</span>
                        <span className={styles.onlyMobile}>{p.role}</span>
                      </div>
                    </div>
                    {'badge' in p && p.badge && <span className={`${pill(p.tone ?? 'mute')} ${styles.personBadge}`}>{p.badge}</span>}
                  </div>
                ))}
              </div>
            </section>

            <section className={`${styles.panel} ${styles.onlyDesktop}`}>
              <div className={styles.panelHead}>
                <h2>Касса сегодня</h2>
                <span className={styles.ex}>пример</span>
              </div>
              <div className={styles.cashRow}>
                <span>По карточкам</span>
                <b>1 180 BYN</b>
              </div>
              <div className={styles.cashRow}>
                <span>Нал</span>
                <b>420 BYN</b>
              </div>
              <div className={styles.cashRow}>
                <span>Безнал</span>
                <b>820 BYN</b>
              </div>
              <div className={`${styles.cashRow} ${styles.cashHl}`}>
                <span>Расхождение</span>
                <b>+60 BYN</b>
              </div>
            </section>

            <section className={`${styles.panel} ${styles.onlyDesktop}`}>
              <div className={styles.panelHead}>
                <h2>Сигналы</h2>
              </div>
              <div className={`${styles.alert} ${styles.alertBad}`}>
                <div className={styles.alertTitle}>Смена вчера не закрыта</div>
                <div className={styles.alertText}>Бригадир Артём · 14 декабря. Закрыть можно здесь.</div>
              </div>
              <div className={styles.alert}>
                <div className={styles.alertTitle}>Новая жалоба</div>
                <div className={styles.alertText}>Клиент Иван · долгое ожидание · сегодня 12:40</div>
              </div>
            </section>
          </div>
        </div>
      </div>
    </>
  );
}
