import Link from 'next/link';
import {
  ExtrasForm,
  PricesForm,
  ProcessSettingsForm,
  SiteSettingsForm,
  type ExtraView,
  type PriceRowView,
  type ProcessFormValues,
  type SiteFormValues,
} from '@/components/SettingsForms';
import { AdminIcon } from '@/components/AdminIcons';
import { SettingsStatusBar } from '@/components/SettingsStatusBar';
import {
  CAR_TYPES,
  RADII,
  applyPendingSlotIfDue,
  getCurrentPrices,
  getExtras,
  getPendingSlot,
  getSettings,
} from '@/lib/settings-store';
import { storeMode } from '@/lib/store';
import styles from '@/components/admin.module.css';

/**
 * Раздел «Настройки»: шаг 2 этапа 5, план 4.1 вместе с ценами и допами (5.3) и поздней отменой (5.1).
 * Вкладки: контент сайта, процессы, цены, допы.
 */

const TABS = [
  { id: 'sayt', title: 'Контент сайта', short: 'Сайт', icon: 'site' },
  { id: 'processy', title: 'Запись и слоты', short: 'Слоты', icon: 'smeny' },
  { id: 'ceny', title: 'Основной прайс', short: 'Прайс', icon: 'price' },
  { id: 'dopy', title: 'Доп. услуги', short: 'Допы', icon: 'extras' },
] as const;

type TabId = (typeof TABS)[number]['id'];

const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL || 'https://viauto-service.vercel.app';

const s = (v: number | null | undefined) => (v === null || v === undefined ? '' : String(v));
const money = (v: number) => (Number.isInteger(v) ? String(v) : v.toFixed(2).replace('.', ','));

function resolveTab(raw: string | undefined): TabId {
  if (raw === 'servis') return 'sayt';
  return TABS.some((t) => t.id === raw) ? (raw as TabId) : 'sayt';
}

export default async function SettingsPage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string; vkladka?: string }>;
}) {
  const sp = await searchParams;
  const tab = resolveTab(sp.tab ?? sp.vkladka);

  let loadError = false;
  let body: React.ReactNode = null;
  try {
    if (tab === 'sayt') {
      const st = await getSettings();
      const v: SiteFormValues = {
        service_name: st?.service_name ?? '',
        h1: st?.h1 ?? '',
        contacts: st?.contacts ?? '',
        address: st?.address ?? '',
        legal_info: st?.legal_info ?? '',
        work_hours: st?.work_hours ?? '',
        latitude: s(st?.latitude),
        longitude: s(st?.longitude),
      };
      body = <SiteSettingsForm v={v} isNew={!st} />;
    } else if (tab === 'processy') {
      await applyPendingSlotIfDue();
      const st = await getSettings();
      const pending = await getPendingSlot();
      const v: ProcessFormValues = {
        posts_count: s(st?.posts_count),
        slot_minutes: pending ? String(pending.minutes) : String(st?.slot_minutes ?? 30),
        late_cancel_minutes: s(st?.late_cancel_minutes),
      };
      const pendingNote = pending
        ? 'Сейчас действует ' +
          (st?.slot_minutes ?? 30) +
          ' мин. Значение ' +
          pending.minutes +
          ' мин начнёт действовать с ' +
          new Intl.DateTimeFormat('ru-RU', {
            timeZone: 'Europe/Minsk',
            day: 'numeric',
            month: 'long',
          }).format(new Date(pending.from)) +
          '.'
        : null;
      body = <ProcessSettingsForm v={v} pendingNote={pendingNote} isNew={!st} />;
    } else if (tab === 'ceny') {
      const current = await getCurrentPrices();
      const types: string[] = [...CAR_TYPES];
      for (const c of current) if (!types.includes(c.car_type)) types.push(c.car_type);
      const radii: string[] = [...RADII];
      for (const c of current) if (!radii.includes(c.radius)) radii.push(c.radius);
      radii.sort((a, b) => Number(a) - Number(b) || a.localeCompare(b));
      const rows: PriceRowView[] = types.map((t) => ({
        car_type: t,
        values: radii.map((r) => {
          const c = current.find((x) => x.car_type === t && x.radius === r);
          return { radius: r, amount: c ? money(c.amount) : '' };
        }),
      }));
      body = <PricesForm rows={rows} radii={radii} empty={current.length === 0} />;
    } else {
      const extras = await getExtras();
      const views: ExtraView[] = extras.map((e) => ({
        id: e.id,
        name: e.name,
        price: money(e.price),
        price_from: e.price_from,
        price_unit: e.price_unit,
        duration_slots: s(e.duration_slots),
        sort_order: String(e.sort_order),
        is_active: e.is_active,
      }));
      body = <ExtrasForm extras={views} />;
    }
  } catch {
    loadError = true;
  }

  return (
    <>
      <header className={styles.pageHead}>
        <div className={styles.mBrandRow}>
          <span className={styles.mBrand}>ВиАвто · админка</span>
        </div>
        <div className={styles.pageHeadRow}>
          <div className={styles.setHeadLeft}>
            <span className={styles.setTitleBadge} aria-hidden="true">
              <AdminIcon name="nastroyki" size={20} />
            </span>
            <div>
              <span className={styles.pageKicker}>Управление сервисом</span>
              <h1 className={styles.pageTitle}>Настройки</h1>
              <p className={styles.pageDesc}>
                Контакты и витрина сайта, правила записи, прайс и доп. услуги.
              </p>
            </div>
          </div>
          <SettingsStatusBar siteUrl={SITE_URL} resetKey={tab} />
        </div>
        <nav className={styles.setTabs} aria-label="Вкладки настроек">
          {TABS.map((t) => (
            <Link
              key={t.id}
              href={t.id === 'sayt' ? '/nastroyki' : '/nastroyki?tab=' + t.id}
              className={t.id === tab ? styles.setTabOn : styles.setTab}
              aria-current={t.id === tab ? 'page' : undefined}
            >
              <span className={styles.setTabIcon}>
                <AdminIcon name={t.icon} size={15} />
              </span>
              <span className={styles.onlyDesktop}>{t.title}</span>
              <span className={styles.onlyMobile}>{t.short}</span>
            </Link>
          ))}
        </nav>
      </header>
      <div className={styles.setWrap} data-settings-wrap>
        {storeMode() === 'local' && (
          <p className={styles.setNote}>
            Тестовый режим: база не подключена, изменения хранятся только локально.
          </p>
        )}
        {loadError ? (
          <p className={styles.error} role="alert">
            Не удалось загрузить настройки из базы. Попробуйте обновить страницу позже.
          </p>
        ) : (
          body
        )}
      </div>
    </>
  );
}
