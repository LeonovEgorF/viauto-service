'use client';

import {
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { createPortal } from 'react-dom';
import styles from './admin.module.css';

function useIsMobileHint() {
  const [mobile, setMobile] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia('(max-width: 760px)');
    const apply = () => setMobile(mq.matches);
    apply();
    mq.addEventListener('change', apply);
    return () => mq.removeEventListener('change', apply);
  }, []);
  return mobile;
}

export function FieldHint({ text, title = 'Подсказка' }: { text: string; title?: string }) {
  const tipId = useId();
  const titleId = useId();
  const wrap = useRef<HTMLSpanElement>(null);
  const bubble = useRef<HTMLSpanElement>(null);
  const pinned = useRef(false);
  const [open, setOpen] = useState(false);
  const [mounted, setMounted] = useState(false);
  const mobile = useIsMobileHint();

  useEffect(() => setMounted(true), []);

  function close() {
    pinned.current = false;
    setOpen(false);
  }

  useEffect(() => {
    if (!open) return;
    window.dispatchEvent(new CustomEvent('viauto-hint-open', { detail: tipId }));

    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') close();
    }
    function onOther(e: Event) {
      if ((e as CustomEvent<string>).detail !== tipId) close();
    }

    if (!mobile) {
      function onDoc(e: Event) {
        if (!wrap.current?.contains(e.target as Node)) close();
      }
      document.addEventListener('pointerdown', onDoc);
      document.addEventListener('click', onDoc);
      document.addEventListener('keydown', onKey);
      window.addEventListener('viauto-hint-open', onOther);
      return () => {
        document.removeEventListener('pointerdown', onDoc);
        document.removeEventListener('click', onDoc);
        document.removeEventListener('keydown', onKey);
        window.removeEventListener('viauto-hint-open', onOther);
      };
    }

    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    document.addEventListener('keydown', onKey);
    window.addEventListener('viauto-hint-open', onOther);
    return () => {
      document.body.style.overflow = prev;
      document.removeEventListener('keydown', onKey);
      window.removeEventListener('viauto-hint-open', onOther);
    };
  }, [open, tipId, mobile]);

  useLayoutEffect(() => {
    if (!open || mobile || !bubble.current || !wrap.current) return;
    const el = bubble.current;
    const pad = 12;
    el.style.setProperty('--tip-x', '0px');
    el.style.setProperty('--tip-y', '0px');
    el.dataset.flip = 'false';

    const wrapRect = wrap.current.getBoundingClientRect();
    let rect = el.getBoundingClientRect();
    el.dataset.flip = wrapRect.top >= rect.height + 16 ? 'true' : 'false';
    rect = el.getBoundingClientRect();

    let shiftX = 0;
    let shiftY = 0;
    if (rect.left < pad) shiftX = pad - rect.left;
    if (rect.right + shiftX > window.innerWidth - pad) {
      shiftX = window.innerWidth - pad - rect.right;
    }
    if (rect.top < pad) shiftY = pad - rect.top;
    if (rect.bottom + shiftY > window.innerHeight - pad) {
      shiftY = window.innerHeight - pad - rect.bottom;
    }
    el.style.setProperty('--tip-x', `${Math.round(shiftX)}px`);
    el.style.setProperty('--tip-y', `${Math.round(shiftY)}px`);
  }, [open, mobile]);

  const sheet =
    mounted &&
    open &&
    mobile &&
    createPortal(
      <div className={styles.hintSheetRoot}>
        <button
          type="button"
          className={styles.hintSheetDim}
          aria-label="Закрыть подсказку"
          onClick={close}
        />
        <div
          className={styles.hintSheet}
          role="dialog"
          aria-modal="true"
          aria-labelledby={titleId}
          id={tipId}
        >
          <div className={styles.hintSheetHandle} aria-hidden="true" />
          <h3 className={styles.hintSheetTitle} id={titleId}>
            {title}
          </h3>
          <p className={styles.hintSheetText}>{text}</p>
          <button type="button" className={styles.hintSheetBtn} onClick={close}>
            Понятно
          </button>
        </div>
      </div>,
      document.body,
    );

  return (
    <span
      className={styles.hintTip}
      ref={wrap}
      data-open={open ? 'true' : 'false'}
      onMouseEnter={() => {
        if (mobile) return;
        window.dispatchEvent(new CustomEvent('viauto-hint-open', { detail: tipId }));
        setOpen(true);
      }}
      onMouseLeave={() => {
        if (mobile) return;
        if (!pinned.current) setOpen(false);
      }}
    >
      <button
        type="button"
        className={styles.hintBtn}
        aria-label="Подсказка"
        aria-expanded={open}
        aria-controls={tipId}
        onFocus={() => {
          if (mobile) return;
          setOpen(true);
        }}
        onBlur={() => {
          if (mobile) return;
          if (!pinned.current) setOpen(false);
        }}
        onClick={(e) => {
          e.preventDefault();
          e.stopPropagation();
          if (mobile) {
            pinned.current = true;
            setOpen(true);
            return;
          }
          pinned.current = !pinned.current;
          setOpen(pinned.current);
        }}
      >
        <svg
          width="14"
          height="14"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
          focusable="false"
        >
          <path d="M12 10.6V16.4" />
          <path d="M12 7.3h.01" />
        </svg>
      </button>
      {open && !mobile && (
        <span className={styles.hintBubble} id={tipId} role="tooltip" ref={bubble}>
          {text}
        </span>
      )}
      {sheet}
    </span>
  );
}

function labelFromChildren(children: ReactNode): string {
  if (typeof children === 'string' || typeof children === 'number') return String(children);
  return 'Подсказка';
}

export function FieldTitle({
  children,
  hint,
  required,
  htmlFor,
}: {
  children: ReactNode;
  hint?: string;
  required?: boolean;
  htmlFor?: string;
}) {
  const title = (
    <>
      {children}
      {required && <span className={styles.setReq}> *</span>}
    </>
  );

  return (
    <div className={styles.setHead}>
      {htmlFor ? (
        <label className={styles.setTitle} htmlFor={htmlFor}>
          {title}
        </label>
      ) : (
        <span className={styles.setTitle}>{title}</span>
      )}
      {hint && <FieldHint text={hint} title={labelFromChildren(children)} />}
    </div>
  );
}
