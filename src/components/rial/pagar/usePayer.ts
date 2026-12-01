import { useEffect, useState } from 'react';
import { appApi } from '../../../api/endpoints';
import type { Bank } from '../../../api/types';
import { splitPhone } from './logic';

/**
 * Desde dónde pagó el trabajador (banco y teléfono del pago móvil de origen). Se precarga con su
 * cuenta de cobro principal como sugerencia editable: casi siempre paga desde la misma.
 */
export function usePayer() {
  const [banks, setBanks] = useState<Bank[]>([]);
  const [bank, setBank] = useState<string | null>(null);
  const [prefix, setPrefix] = useState('0414');
  const [digits, setDigits] = useState('');
  const [suggested, setSuggested] = useState(false);

  useEffect(() => {
    let cancelled = false;
    appApi
      .banks()
      .then((b) => {
        if (!cancelled) setBanks(b);
      })
      .catch(() => undefined);
    appApi
      .payoutAccounts()
      .then((list) => {
        const primary = list.find((a) => a.is_primary) ?? list[0];
        if (cancelled || !primary) return;
        const p = splitPhone(primary.phone);
        setBank((b) => b ?? primary.bank_code);
        setPrefix(p.prefix);
        setDigits((d) => d || p.digits);
        setSuggested(true);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, []);

  const bankName = banks.find((b) => b.code === bank)?.name ?? null;
  return { banks, bank, setBank, prefix, setPrefix, digits, setDigits, bankName, suggested };
}

export type Payer = ReturnType<typeof usePayer>;
