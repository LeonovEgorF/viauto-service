'use client';

import { useCallback, useEffect, useRef, type RefObject } from 'react';

export const SETTINGS_DIRTY_EVENT = 'viauto:settings-dirty';
export const SETTINGS_SAVED_EVENT = 'viauto:settings-saved';

export type SettingsDirtyDetail = { dirty: boolean };

export function reportSettingsDirty(dirty: boolean): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(
    new CustomEvent<SettingsDirtyDetail>(SETTINGS_DIRTY_EVENT, {
      detail: { dirty },
    }),
  );
}

export function reportSettingsSaved(): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent(SETTINGS_SAVED_EVENT));
}

export function serializeForm(form: HTMLFormElement): string {
  const fd = new FormData(form);
  const parts: string[] = [];
  for (const [k, v] of fd.entries()) {
    if (typeof v === 'string' && !k.startsWith('$ACTION')) {
      parts.push(k + '=' + v);
    }
  }
  parts.sort();
  return parts.join('\n');
}

/** Точный dirty для обычных settings-форм: снимок FormData + учёт success/error. */
export function useManagedFormDirty(
  formRef: RefObject<HTMLFormElement | null>,
  state: { n?: number; error?: string; message?: string },
): void {
  const baselineRef = useRef<string | null>(null);

  const recheck = useCallback(() => {
    const form = formRef.current;
    if (!form) return;
    if (baselineRef.current == null) {
      baselineRef.current = serializeForm(form);
      reportSettingsDirty(false);
      return;
    }
    reportSettingsDirty(serializeForm(form) !== baselineRef.current);
  }, [formRef]);

  useEffect(() => {
    const form = formRef.current;
    if (!form) return;

    if (state.message && !state.error) {
      baselineRef.current = serializeForm(form);
      reportSettingsDirty(false);
      reportSettingsSaved();
    } else if (state.error) {
      recheck();
    } else if (baselineRef.current == null) {
      baselineRef.current = serializeForm(form);
      reportSettingsDirty(false);
    } else {
      recheck();
    }

    function onAny() {
      recheck();
    }

    form.addEventListener('input', onAny, true);
    form.addEventListener('change', onAny, true);
    form.addEventListener('click', onAny, true);
    const mo = new MutationObserver(() => recheck());
    mo.observe(form, {
      attributes: true,
      attributeFilter: ['value', 'checked'],
      subtree: true,
    });

    return () => {
      form.removeEventListener('input', onAny, true);
      form.removeEventListener('change', onAny, true);
      form.removeEventListener('click', onAny, true);
      mo.disconnect();
    };
  }, [formRef, state.n, state.error, state.message, recheck]);

  useEffect(() => {
    return () => reportSettingsDirty(false);
  }, []);
}
