import { useEffect, useState } from 'react';
import { appApi } from '../api/endpoints';
import { toBs } from '../components/rial/linea/model';
import { formatBs, formatUsd, type Money } from './money';

/**
 * Tasa BCV de hoy para mostrar en bolívares montos que el servidor da en dólares. `show(usd)`
 * devuelve «Bs. 1.234,56» y, mientras no hay tasa (o no respondió), «$32,07»: nunca un número sin
 * moneda.
 */
export function useBsRate(): { rate: Money | null; show: (usd: Money | null | undefined) => string } {
  const [rate, setRate] = useState<Money | null>(null);
  useEffect(() => {
    let cancelled = false;
    appApi
      .installments()
      .then((cal) => {
        if (!cancelled) setRate(cal.usd_to_bs_rate ?? null);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, []);
  return { rate, show: (usd) => (rate ? formatBs(toBs(usd, rate)) : formatUsd(usd)) };
}
