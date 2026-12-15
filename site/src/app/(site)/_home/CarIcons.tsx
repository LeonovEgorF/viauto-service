import type { CarType } from '@/types/viauto';

/** Силуэты типов авто из утверждённого макета (viewBox 48×24). */
export function CarIcon({ type }: { type: CarType }) {
  switch (type) {
    case 'sedan':
      return (
        <svg viewBox="0 0 48 24" aria-hidden="true">
          <path d="M5.5 17H2.5v-3.5L8 11l5.5-5H27l6 5 9.5 1.5 3 2V17H43M36 17H12.5" />
          <circle cx="9" cy="17" r="3.5" />
          <circle cx="39.5" cy="17" r="3.5" />
        </svg>
      );
    case 'crossover':
      return (
        <svg viewBox="0 0 48 24" aria-hidden="true">
          <path d="M5.5 18H2.5v-5L7 10.5 12 5h18l5 5.5 8 1 2.5 2V18H43M36 18H12.5" />
          <circle cx="9" cy="18" r="3.5" />
          <circle cx="39.5" cy="18" r="3.5" />
        </svg>
      );
    case 'suv':
      return (
        <svg viewBox="0 0 48 24" aria-hidden="true">
          <path d="M5.5 18H2.5v-6.5L5 10l4-5.5h24l4 5.5 7 .5 1.5 1.5V18H43M36 18H12.5" />
          <circle cx="9" cy="18" r="3.5" />
          <circle cx="39.5" cy="18" r="3.5" />
          <path d="M45.5 13h-2" />
        </svg>
      );
    case 'minibus':
      return (
        <svg viewBox="0 0 48 24" aria-hidden="true">
          <path d="M5.5 18H2.5V7l3.5-3h34l5.5 6.5V18H43M36 18H12.5" />
          <path d="M8 8h24M36 4v6.5h9.5" />
          <circle cx="9" cy="18" r="3.5" />
          <circle cx="39.5" cy="18" r="3.5" />
        </svg>
      );
  }
}
