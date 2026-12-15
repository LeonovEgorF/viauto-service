'use client';

import { useState } from 'react';
import type { Faq } from '@/data/services';
import { Icon, type IconName } from '@/components/Icon';
import { bindMany } from '@/lib/cx';
import ui from '@/styles/ui.module.css';
import svc from './service.module.css';

const cls = bindMany(ui, svc);

export function FaqGrid({ items }: { items: (Faq & { icon: IconName })[] }) {
  const [open, setOpen] = useState<number>(0);
  return (
    <div className={cls('faqg')}>
      {items.map((it, i) => (
        <div key={it.q} className={cls('fq')}>
          <button
            type="button"
            className={cls('q')}
            aria-expanded={open === i}
            aria-controls={`svc-faq-${i}`}
            onClick={() => setOpen(open === i ? -1 : i)}
          >
            <Icon name={it.icon} className={cls('i')} />
            <span>{it.q}</span>
            <Icon name="chev" className={cls('chev', open === i && 'up')} />
          </button>
          {open === i && (
            <div className={cls('a')} id={`svc-faq-${i}`}>
              {it.a}
            </div>
          )}
        </div>
      ))}
    </div>
  );
}
