'use client';

import { useEffect, useState } from 'react';
import { AdminIcon } from './AdminIcons';
import {
  SETTINGS_DIRTY_EVENT,
  SETTINGS_SAVED_EVENT,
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
  const [savedInSession, setSavedInSession] = useState(false);

  useEffect(() => {
    setDirty(false);
    setSavedInSession(false);
  }, [resetKey]);

  useEffect(() => {
    function onDirtyEvent(e: Event) {
      const ce = e as CustomEvent<SettingsDirtyDetail>;
      const nextDirty = Boolean(ce.detail?.dirty);
      setDirty(nextDirty);
      if (nextDirty) setSavedInSession(false);
    }

    function onSavedEvent() {
      setDirty(false);
      setSavedInSession(true);
    }

    window.addEventListener(SETTINGS_DIRTY_EVENT, onDirtyEvent);
    window.addEventListener(SETTINGS_SAVED_EVENT, onSavedEvent);
    return () => {
      window.removeEventListener(SETTINGS_DIRTY_EVENT, onDirtyEvent);
      window.removeEventListener(SETTINGS_SAVED_EVENT, onSavedEvent);
    };
  }, []);

  return (
    <div className={styles.setStatusWrap}>
      <div className={styles.setHeadRight}>
        {!dirty && savedInSession && (
          <div className={styles.setStatusOk} role="status" aria-live="polite">
            <span className={styles.setStatusDot} aria-hidden="true" />
            <span>Изменения сохранены</span>
          </div>
        )}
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
    </div>
  );
}

function submitCurrentSettingsForm(): void {
  const root = document.querySelector('[data-settings-wrap]');
  if (!(root instanceof HTMLElement)) return;
  const forms = Array.from(root.querySelectorAll('form'));
  const form =
    forms.find((f) => f.querySelector('button[type="submit"], input[type="submit"]')) ??
    forms[0];
  form?.requestSubmit();
}

/** Заметная плашка под вкладками: появляется, когда на текущей вкладке есть несохранённые правки. */
export function SettingsUnsavedBanner({ resetKey }: { resetKey: string }) {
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

  if (!dirty) return null;

  return (
    <div className={styles.setUnsavedBar} role="status" aria-live="polite">
      <div className={styles.setUnsavedText}>
        <span className={styles.setUnsavedDot} aria-hidden="true" />
        <span>Есть несохранённые изменения</span>
      </div>
      <button
        type="button"
        className={styles.setUnsavedSave}
        onClick={submitCurrentSettingsForm}
      >
        Сохранить
      </button>
    </div>
  );
}
