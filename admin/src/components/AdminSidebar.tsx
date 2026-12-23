'use client';

import { useCallback, useEffect, useState } from 'react';
import { usePathname } from 'next/navigation';
import { logoutAction } from '@/lib/actions';
import { AdminIcon } from './AdminIcons';
import { AdminNav } from './AdminNav';
import styles from './admin.module.css';

const STORAGE_KEY = 'viauto-admin-sidebar-collapsed';

interface TooltipState {
  label: string;
  tag?: string;
  top: number;
  left: number;
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'А';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[1][0]).toUpperCase();
}

export function AdminSidebar({ name, role }: { name: string; role: string }) {
  const pathname = usePathname();
  const [collapsed, setCollapsed] = useState(false);
  const [tooltip, setTooltip] = useState<TooltipState | null>(null);

  useEffect(() => {
    try {
      if (window.localStorage.getItem(STORAGE_KEY) === '1') {
        setCollapsed(true);
      }
    } catch {
      // localStorage недоступен — оставляем развёрнутым
    }
  }, []);

  useEffect(() => {
    setTooltip(null);
  }, [pathname, collapsed]);

  useEffect(() => {
    const onResize = () => setTooltip(null);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  const toggleCollapsed = useCallback(() => {
    setTooltip(null);
    setCollapsed((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem(STORAGE_KEY, next ? '1' : '0');
      } catch {
        // игнорируем ошибки записи
      }
      return next;
    });
  }, []);

  const showTooltip = useCallback(
    (el: HTMLElement, label: string, tag?: string) => {
      if (typeof window === 'undefined') return;
      const sidebarHidden = window.matchMedia('(max-width: 1240px)').matches;
      if (sidebarHidden || !collapsed) return;
      const rect = el.getBoundingClientRect();
      setTooltip({
        label,
        tag,
        top: rect.top + rect.height / 2,
        left: rect.right + 12,
      });
    },
    [collapsed],
  );

  const hideTooltip = useCallback(() => {
    setTooltip(null);
  }, []);

  const userLabel = name ? `${name} · ${role}` : role;
  const initials = getInitials(name || role);

  return (
    <aside className={[styles.side, collapsed ? styles.sideCollapsed : ''].join(' ')}>
      <div className={styles.sideHead}>
        <div className={styles.sideBrand}>
          <span className={styles.sideBrandFull}>
            ВиАвто
            <span>Админка</span>
          </span>
          <span className={styles.sideBrandMark} aria-hidden="true">
            ВА
          </span>
        </div>
        <button
          type="button"
          className={styles.sideToggle}
          onClick={toggleCollapsed}
          aria-label={collapsed ? 'Развернуть меню' : 'Свернуть меню'}
          aria-expanded={!collapsed}
          title={collapsed ? undefined : 'Свернуть меню'}
          onMouseEnter={(e) => showTooltip(e.currentTarget, 'Развернуть меню')}
          onMouseLeave={hideTooltip}
          onFocus={(e) => showTooltip(e.currentTarget, 'Развернуть меню')}
          onBlur={hideTooltip}
        >
          <AdminIcon name={collapsed ? 'sidebarExpand' : 'sidebarCollapse'} size={16} />
        </button>
      </div>

      <AdminNav onShowTooltip={showTooltip} onHideTooltip={hideTooltip} />

      <div className={styles.sideFoot}>
        <div className={styles.who}>{userLabel}</div>
        <div
          className={styles.sideAvatar}
          tabIndex={0}
          role="img"
          aria-label={userLabel}
          onMouseEnter={(e) => showTooltip(e.currentTarget, userLabel)}
          onMouseLeave={hideTooltip}
          onFocus={(e) => showTooltip(e.currentTarget, userLabel)}
          onBlur={hideTooltip}
        >
          {initials}
        </div>
        <form action={logoutAction} className={styles.sideLogoutForm}>
          <button
            className={styles.sideLogout}
            type="submit"
            aria-label="Выйти"
            onMouseEnter={(e) => showTooltip(e.currentTarget, 'Выйти')}
            onMouseLeave={hideTooltip}
            onFocus={(e) => showTooltip(e.currentTarget, 'Выйти')}
            onBlur={hideTooltip}
          >
            <span className={styles.sideLogoutIco}>
              <AdminIcon name="logout" size={17} />
            </span>
            <span className={styles.sideLogoutText}>Выйти</span>
          </button>
        </form>
      </div>

      {tooltip && (
        <div
          className={styles.sideTooltip}
          role="tooltip"
          style={{ top: tooltip.top, left: tooltip.left }}
        >
          <span>{tooltip.label}</span>
          {tooltip.tag && <span className={styles.sideTooltipTag}>{tooltip.tag}</span>}
        </div>
      )}
    </aside>
  );
}
