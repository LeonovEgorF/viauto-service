'use client';

import { useEffect, useState } from 'react';
import { AdminIcon } from './AdminIcons';
import {
  SETTINGS_DIRTY_EVENT,
  type SettingsDirtyDetail,
} from './settings-dirty';
import styles from './admin.module.css';

export function SettingsStatusBar({
  siteUrl,
  resetKey,
}: {
  siteUrl: string;
  resetKey: string;
}) {
  const [dirty, setDirty] = useState(false);

  useEffect(() => {
    setDirty(false);
  }, [resetKey]);

  useEffect(() => {
    function onDirtyEvent(e: Event) {
      const ce = e as CustomEvent<SettingsDirtyDetail>;
      setDirty(Boolean(ce.detail?.dirty));
    }

    window.addEventListener(SETTINGS_DIRTY_EVENT, onDirtyEvent);
    return () => window.removeEventListener(SETTINGS_DIRTY_EVENT, onDirtyEvent);
  }, []);

  return (
    <div className={styles.setStatusWrap}>
      <div className={styles.setHeadRight}>
        <div
          className={dirty ? styles.setStatusDirty : styles.setStatusOk}
          role="status"
          aria-live="polite"
        >
          <span className={styles.setStatusDot} aria-hidden="true" />
          <span>{dirty ? 'Есть несохранённые правки' : 'Изменения сохранены'}</span>
        </div>
        <a
          className={styles.setOpenSite}
          href={siteUrl}
          target="_blank"
          rel="noopener noreferrer"
        >
          <span className={styles.onlyDesktop}>Открыть сайт</span>
          <span className={styles.onlyMobile}>Сайт</span>
          <AdminIcon name="external" size={14} />
        </a>
      </div>
      {dirty && (
        <div className={styles.setStatusMobileBanner} role="status" aria-live="polite">
          <span className={styles.setStatusDot} aria-hidden="true" />
          <span>Есть несохранённые правки</span>
        </div>
      )}
    </div>
  );
}
