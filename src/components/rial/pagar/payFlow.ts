import type { EmployeePayment, ReceivingAccount } from '../../../api/types';
import type { Money } from '../../../lib/money';

/**
 * Lo que «Pagar» le pasa de un paso al siguiente (opciones → pago móvil → comprobante). Vive en
 * memoria: si la app se cierra a mitad, se vuelve a empezar desde las opciones. La operación en sí
 * no se pierde: su `Idempotency-Key` sí se guarda (api/idempotency).
 */
export interface PayDraft {
  /** Lo que hay que transferir: ya a la tasa de hoy y redondeado hacia arriba. */
  amountBs: Money;
  /** Referencia en dólares, solo para mostrar. */
  amountUsd: Money;
  rate: Money;
  receiving: ReceivingAccount;
  /** «Próxima cuota», «Cuotas de diciembre»… para el resumen. */
  label: string;
}

let draft: PayDraft | null = null;
let result: EmployeePayment | null = null;

export const payFlow = {
  setDraft(d: PayDraft) {
    draft = d;
    result = null;
  },
  draft: () => draft,
  setResult(r: EmployeePayment) {
    result = r;
  },
  result: () => result,
  clear() {
    draft = null;
    result = null;
  },
};
