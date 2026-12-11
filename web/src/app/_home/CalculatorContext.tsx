'use client';

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import type { AddonId, CalculatorState, CarType, Estimate, Radius } from '@/types/viauto';
import { DEFAULT_STATE, calculateEstimate, findPromo, normalizePromo } from '@/data/pricing';
import { loadCalc, saveCalc } from '@/lib/storage';

interface CalculatorApi {
  state: CalculatorState;
  estimate: Estimate;
  setCarType: (t: CarType) => void;
  setRadius: (r: Radius) => void;
  toggleAddon: (id: AddonId) => void;
  setPromoCode: (code: string | null) => void;
  /** Клик по акции: подставить код, включить нужный доп и прокрутить к калькулятору */
  applyPromoFromCard: (code: string) => void;
  persist: () => void;
}

const CalculatorContext = createContext<CalculatorApi | null>(null);

export function CalculatorProvider({ children }: { children: React.ReactNode }) {
  const [state, setState] = useState<CalculatorState>(DEFAULT_STATE);

  // Вернувшийся клиент видит свой прошлый выбор (после гидрации, чтобы SSR совпал)
  useEffect(() => {
    setState(loadCalc());
  }, []);

  const setCarType = useCallback((carType: CarType) => setState((s) => ({ ...s, carType })), []);
  const setRadius = useCallback((radius: Radius) => setState((s) => ({ ...s, radius })), []);
  const toggleAddon = useCallback(
    (id: AddonId) =>
      setState((s) => ({
        ...s,
        addons: s.addons.includes(id) ? s.addons.filter((a) => a !== id) : [...s.addons, id],
      })),
    [],
  );
  const setPromoCode = useCallback(
    (code: string | null) =>
      setState((s) => ({
        ...s,
        promoCode: code ? normalizePromo(code) : null,
      })),
    [],
  );

  const applyPromoFromCard = useCallback((code: string) => {
    const promo = findPromo(code);
    setState((s) => {
      const need = promo?.requiresAddon;
      const hasNeeded = !need || need.some((id) => s.addons.includes(id));
      return {
        ...s,
        promoCode: normalizePromo(code),
        addons: hasNeeded || !need ? s.addons : [...s.addons, need[0]],
      };
    });
    document.getElementById('calc')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, []);

  const persist = useCallback(() => saveCalc(state), [state]);
  const estimate = useMemo(() => calculateEstimate(state), [state]);

  const api = useMemo(
    () => ({
      state,
      estimate,
      setCarType,
      setRadius,
      toggleAddon,
      setPromoCode,
      applyPromoFromCard,
      persist,
    }),
    [
      state,
      estimate,
      setCarType,
      setRadius,
      toggleAddon,
      setPromoCode,
      applyPromoFromCard,
      persist,
    ],
  );

  return <CalculatorContext.Provider value={api}>{children}</CalculatorContext.Provider>;
}

export function useCalculator(): CalculatorApi {
  const ctx = useContext(CalculatorContext);
  if (!ctx) throw new Error('useCalculator must be used inside CalculatorProvider');
  return ctx;
}
