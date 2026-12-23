'use client';

import { useEffect } from 'react';

/**
 * Блокирует pinch-to-zoom в iOS Safari / PWA (gesturestart / gesturechange).
 * Обычный скролл одним пальцем не трогает.
 */
export default function DisablePinchZoom() {
  useEffect(() => {
    const block = (e: Event) => {
      e.preventDefault();
    };

    document.addEventListener('gesturestart', block, { passive: false });
    document.addEventListener('gesturechange', block, { passive: false });

    return () => {
      document.removeEventListener('gesturestart', block);
      document.removeEventListener('gesturechange', block);
    };
  }, []);

  return null;
}
