'use client';

import { parseAddress } from '@/lib/address';
import { LATE_CANCEL_MAX_MINUTES } from '@/lib/settings-limits';
import styles from './admin.module.css';

export interface SitePreviewData {
  service_name: string;
  h1: string;
  contacts: string;
  address: string;
  work_hours: string;
  latitude: string;
  longitude: string;
  legal_name: string;
  unp: string;
}

export interface ProcessPreviewData {
  posts_count: string;
  slot_minutes: string;
  late_cancel_minutes: string;
  pendingNote?: string | null;
}

function pluralRu(n: number, one: string, few: string, many: string): string {
  const abs = Math.abs(n);
  if (!Number.isInteger(abs)) return few;
  const m10 = abs % 10;
  const m100 = abs % 100;
  if (m10 === 1 && m100 !== 11) return one;
  if (m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14)) return few;
  return many;
}

function hasValidCoords(lat: string, lng: string): boolean {
  const la = Number(lat.trim().replace(',', '.'));
  const lo = Number(lng.trim().replace(',', '.'));
  if (!lat.trim() || !lng.trim()) return false;
  if (!Number.isFinite(la) || !Number.isFinite(lo)) return false;
  return la >= -90 && la <= 90 && lo >= -180 && lo <= 180;
}

function buildSlotChips(stepMinutes: number, count = 5): string[] {
  const step = Math.max(5, Math.min(240, stepMinutes));
  const start = 9 * 60; // 09:00
  const out: string[] = [];
  for (let i = 0; i < count; i++) {
    const total = (start + i * step) % (24 * 60);
    const hh = String(Math.floor(total / 60)).padStart(2, '0');
    const mm = String(total % 60).padStart(2, '0');
    out.push(`${hh}:${mm}`);
  }
  return out;
}

export function SitePreview({ data }: { data: SitePreviewData }) {
  const name = data.service_name.trim();
  const h1 = data.h1.trim() || name;
  const phone = data.contacts.trim();
  const rawAddr = data.address.trim();
  const parsed = rawAddr ? parseAddress(rawAddr) : null;
  const streetPart = parsed
    ? [parsed.street, parsed.house, parsed.building].filter(Boolean).join(' ')
    : '';
  const mainAddr = parsed
    ? [parsed.city, streetPart].filter(Boolean).join(', ') || rawAddr
    : '';
  const landmark = parsed?.landmark?.trim() ?? '';
  const hours = data.work_hours.trim();
  const coordsReady = hasValidCoords(data.latitude, data.longitude);
  const legalName = data.legal_name.trim();
  const unp = data.unp.trim();
  const hasLegal = Boolean(legalName || unp);

  return (
    <aside className={styles.pvAside} aria-label="Живое превью сайта">
      <div className={styles.pvCard}>
        <div className={styles.pvTop}>
          <span className={styles.pvDot} aria-hidden="true" />
          <span className={styles.pvKicker}>Как увидит клиент</span>
        </div>

        <div className={styles.pvHero}>
          <div className={name ? styles.pvBrand : styles.pvBrandMuted}>
            {name || 'Название сервиса'}
          </div>
          <div className={h1 ? styles.pvH1 : styles.pvH1Muted}>
            {h1 || 'Заголовок главной страницы'}
          </div>
          <div className={styles.pvCta} aria-hidden="true">
            Записаться
          </div>
        </div>

        <div className={styles.pvList}>
          <div className={styles.pvRow}>
            <span className={styles.pvLabel}>Телефон</span>
            <span className={phone ? styles.pvVal : styles.pvMuted}>
              {phone || 'Телефон не указан'}
            </span>
          </div>

          <div className={styles.pvRow}>
            <span className={styles.pvLabel}>Адрес</span>
            <span className={mainAddr ? styles.pvVal : styles.pvMuted}>
              {mainAddr || 'Адрес не указан'}
            </span>
            {landmark && <span className={styles.pvSubVal}>Ориентир: {landmark}</span>}
          </div>

          <div className={styles.pvRow}>
            <span className={styles.pvLabel}>Часы работы</span>
            <span className={hours ? styles.pvVal : styles.pvMuted}>
              {hours || 'Режим работы не указан'}
            </span>
          </div>

          <div className={styles.pvRoute}>
            <span
              className={coordsReady ? styles.pvStatusOk : styles.pvStatusOff}
              aria-hidden="true"
            />
            <span className={coordsReady ? styles.pvRouteOk : styles.pvMuted}>
              {coordsReady ? 'Маршрут в Яндекс Картах готов' : 'Точка на карте не определена'}
            </span>
          </div>
        </div>

        <div className={styles.pvFoot}>
          {hasLegal ? (
            <>
              {legalName && <span className={styles.pvFootText}>{legalName}</span>}
              {unp && <span className={styles.pvFootMeta}>УНП {unp}</span>}
            </>
          ) : (
            <span className={styles.pvMuted}>Реквизиты в подвале не указаны</span>
          )}
        </div>
      </div>
    </aside>
  );
}

function formatCutoffFor10(minutes: number): string {
  const clamped = Math.max(0, Math.min(LATE_CANCEL_MAX_MINUTES, minutes));
  const total = 10 * 60 - clamped;
  const hh = String(Math.floor(total / 60)).padStart(2, '0');
  const mm = String(total % 60).padStart(2, '0');
  return hh + ':' + mm;
}

export function ProcessPreview({ data }: { data: ProcessPreviewData }) {
  const postsRaw = Number(data.posts_count.trim());
  const posts = Number.isInteger(postsRaw) && postsRaw >= 1 && postsRaw <= 20 ? postsRaw : null;

  const slotRaw = Number(data.slot_minutes.trim() || '30');
  const slot = Number.isInteger(slotRaw) && slotRaw >= 5 && slotRaw <= 240 ? slotRaw : 30;

  const lateTrim = data.late_cancel_minutes.trim();
  const lateRaw = lateTrim ? Number(lateTrim) : NaN;
  const late =
    Number.isInteger(lateRaw) && lateRaw >= 0 && lateRaw <= LATE_CANCEL_MAX_MINUTES
      ? lateRaw
      : null;

  const perHour = posts ? Math.round(((posts * 60) / slot) * 10) / 10 : null;
  const perHourText =
    perHour !== null
      ? Number.isInteger(perHour)
        ? String(perHour)
        : String(perHour).replace('.', ',')
      : null;

  const chips = buildSlotChips(slot, 5);
  const cutoff = late !== null ? formatCutoffFor10(late) : null;
  const latePct =
    late === null || late === 0
      ? 0
      : Math.min(78, Math.max(14, Math.round((late / Math.max(120, late + 30)) * 100)));
  const freePct = 100 - latePct;
  const totalBars = Math.max(6, Math.min(posts ?? 6, 8));

  return (
    <aside className={styles.pvAside} aria-label="Живое превью записи">
      <div className={styles.pvCard}>
        <div className={styles.pvTop}>
          <span className={styles.pvDot} aria-hidden="true" />
          <span className={styles.pvKicker}>Что увидит клиент</span>
        </div>

        <div className={styles.pvMetricBox}>
          {posts && perHourText ? (
            <>
              <div className={styles.pvCapMain}>
                До <span className={styles.pvCapNum}>{perHourText}</span>{' '}
                {pluralRu(perHour!, 'машины', 'машин', 'машин')} в час
              </div>
              <div className={styles.pvCapSub}>
                {posts} {pluralRu(posts, 'пост', 'поста', 'постов')} по {slot} мин
              </div>
              <div className={styles.pvPostBars} aria-hidden="true">
                {Array.from({ length: totalBars }, (_, idx) => (
                  <span
                    key={idx}
                    className={idx < posts ? styles.pvPostBarOn : styles.pvPostBar}
                  />
                ))}
              </div>
            </>
          ) : (
            <div className={styles.pvMuted}>Укажите число постов, чтобы увидеть нагрузку.</div>
          )}
        </div>

        <div className={styles.pvSection}>
          <span className={styles.pvLabel}>Окошки времени на сайте</span>
          <div className={styles.pvChips} aria-hidden="true">
            {chips.map((t, i) => (
              <span key={t} className={i === 0 ? styles.pvChipOn : styles.pvChip}>
                {t}
              </span>
            ))}
          </div>
          <span className={styles.pvSubVal}>Шаг записи: каждые {slot} мин</span>
        </div>

        <div className={styles.pvSection}>
          <span className={styles.pvLabel}>Отмена записи (пример на 10:00)</span>
          {late === null ? (
            <span className={styles.pvMuted}>Укажите время поздней отмены</span>
          ) : late === 0 ? (
            <>
              <div className={styles.pvTimelineBar} aria-hidden="true">
                <span className={styles.pvTimelineFree} style={{ width: '100%' }} />
              </div>
              <div className={styles.pvTimelineLegendSingle}>
                <span className={styles.pvLegendFree}>
                  <i className={styles.pvLegendDotFree} aria-hidden="true" />
                  Свободная отмена в любой момент
                </span>
              </div>
            </>
          ) : (
            <>
              <div className={styles.pvTimelineBar} aria-hidden="true">
                <span className={styles.pvTimelineFree} style={{ width: freePct + '%' }} />
                <span className={styles.pvTimelineLate} style={{ width: latePct + '%' }} />
              </div>
              <div className={styles.pvTimelineLegend}>
                <span className={styles.pvLegendFree}>
                  <i className={styles.pvLegendDotFree} aria-hidden="true" />
                  До {cutoff} · свободно
                </span>
                <span className={styles.pvLegendLate}>
                  <i className={styles.pvLegendDotLate} aria-hidden="true" />
                  {cutoff}–10:00 · неявка
                </span>
              </div>
            </>
          )}
        </div>

        {data.pendingNote && <div className={styles.pvPending}>{data.pendingNote}</div>}
      </div>
    </aside>
  );
}
