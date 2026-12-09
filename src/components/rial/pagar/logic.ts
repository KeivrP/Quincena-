import { Big } from 'big.js';
import { ApiError, messageFor } from '../../../api/errors';
import type { EmployeePayment, Loan, PaymentOption, PaymentOptionKind, PaymentTransaction } from '../../../api/types';
import type { DoneData } from './PaymentDone';
import { formatAmount, toBig, type Money } from '../../../lib/money';
import { MOBILE_PREFIXES, normalizePhone } from '../../../lib/validators';
import { civil } from '../linea/model';

/**
 * Lógica pura de «Pagar» y «Perfil» (guía Rial §3, §5 y §6): textos de las opciones, montos en Bs,
 * formatos de cédula y teléfono, y la traducción de los errores de pago a algo accionable.
 */

const MONTHS = [
  'enero',
  'febrero',
  'marzo',
  'abril',
  'mayo',
  'junio',
  'julio',
  'agosto',
  'septiembre',
  'octubre',
  'noviembre',
  'diciembre',
];
const MONTHS_SHORT = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];

/** "2026-12" → "diciembre". */
export function monthName(month: string): string {
  const m = Number(month.slice(5, 7));
  return MONTHS[m - 1] ?? month;
}

/** "2026-11-30" → "30 nov". */
export function shortDate(date: string): string {
  const [, m, d] = date.split('-').map(Number);
  return m && d ? `${d} ${MONTHS_SHORT[m - 1]}` : date;
}

/** Mes de una fecha civil: "2026-11-30" → "2026-11". */
export const monthOf = (date: string) => date.slice(0, 7);

/**
 * Título y subtítulo de cada opción, con las palabras del prototipo: «Próxima cuota · Vence el 30
 * nov», «Cuotas de diciembre · 2 cuotas», «Todo lo que debo · Cancelas tus 2 créditos».
 */
export function optionCopy(option: PaymentOption, today: string, month: string): { title: string; sub: string } {
  const cuotas = `${option.installments_count} ${option.installments_count === 1 ? 'cuota' : 'cuotas'}`;
  switch (option.kind) {
    case 'next_due': {
      if (!option.due_date) return { title: 'Próxima cuota', sub: cuotas };
      const verb = option.due_date < today ? 'Venció el' : 'Vence el';
      return { title: 'Próxima cuota', sub: `${verb} ${shortDate(option.due_date)}` };
    }
    case 'through_month':
      return { title: `Cuotas de ${monthName(month)}`, sub: cuotas };
    case 'total':
      return {
        title: 'Todo lo que debo',
        sub: option.loans_count === 1 ? 'Cancelas tu crédito' : `Cancelas tus ${option.loans_count} créditos`,
      };
  }
}

export const KIND_ORDER: PaymentOptionKind[] = ['next_due', 'through_month', 'total'];

export function isOptionKind(value: unknown): value is PaymentOptionKind {
  return typeof value === 'string' && (KIND_ORDER as string[]).includes(value);
}

/**
 * USD → Bs a la tasa de hoy, redondeado HACIA ARRIBA al céntimo (convención de la guía Rial): así,
 * los Bs que se transfieren convertidos de vuelta dan exactamente el USD mostrado.
 */
export function usdToBsCeil(usd: Money, rate: Money): Money {
  return toBig(usd).times(toBig(rate)).round(2, Big.roundUp).toFixed(2);
}

/** Bs → USD de referencia (solo para mostrar «≈ $X»). */
export function bsToUsd(bs: Money, rate: Money): Money {
  const r = toBig(rate);
  return r.gt(0) ? toBig(bs).div(r).round(2, Big.roundHalfUp).toFixed(2) : '0.00';
}

/** Referencia del pago: solo dígitos, máximo 6 (los últimos del comprobante). */
export function referenceDigits(input: string): string {
  return input.replace(/\D/g, '').slice(0, 6);
}

/** Teléfono del backend ("584141234567") o de la app ("0414-1234567") → "0414-271.3005". */
export function formatPhoneDisplay(phone: string | null | undefined): string {
  if (!phone) return '';
  const d = normalizePhone(phone);
  if (d.length !== 11) return phone;
  return `${d.slice(0, 4)}-${d.slice(4, 7)}.${d.slice(7)}`;
}

/** Separa un teléfono guardado en operadora + 7 dígitos (para precargar el selector). */
export function splitPhone(phone: string | null | undefined): { prefix: string; digits: string } {
  const d = normalizePhone(phone ?? '');
  const prefix = d.slice(0, 4);
  if (d.length === 11 && MOBILE_PREFIXES.includes(prefix)) return { prefix, digits: d.slice(4) };
  return { prefix: '0414', digits: '' };
}

/** Une operadora y 7 dígitos en el formato que acepta el backend: "0414-1234567". */
export function joinPhone(prefix: string, digits: string): string {
  return `${prefix}-${digits}`;
}

/** "V12392007" o "V-12392007" → "V-12.392.007". */
export function formatCedula(id: string | null | undefined): string {
  if (!id) return '';
  const raw = id.toUpperCase().replace(/[\s.-]/g, '');
  const m = raw.match(/^([VEJGPC])(\d+)$/);
  if (!m) return id;
  return `${m[1]}-${m[2].replace(/\B(?=(\d{3})+(?!\d))/g, '.')}`;
}

/** "Ray Blanco Pérez" → "RB". */
export function initials(name: string | null | undefined): string {
  const parts = (name ?? '').trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return '·';
  return ((parts[0][0] ?? '') + (parts.length > 1 ? (parts[1][0] ?? '') : '')).toUpperCase();
}

/**
 * Traduce un error de `POST /app/payments` o del abono a un crédito a lo que ve el usuario. El
 * `detail` del servidor ya viene redactado para el usuario: se usa cuando no hay un `reason` conocido.
 * `suggestBs` propone el máximo (amount_exceeds_debt), `field` marca qué corregir.
 */
export function payErrorView(e: unknown): {
  message: string;
  suggestBs?: Money;
  field?: 'reference' | 'amount' | 'phone' | 'bank' | 'date';
} {
  if (!(e instanceof ApiError)) return { message: messageFor(e) };
  switch (e.reason) {
    case 'amount_exceeds_debt': {
      const bs = e.extra<string>('outstanding_bs');
      return {
        message: bs
          ? `Pagaste más de lo que debes. Lo máximo es Bs. ${formatAmount(bs)}.`
          : 'El monto supera lo que debes.',
        suggestBs: bs ?? undefined,
        field: 'amount',
      };
    }
    case 'reference_already_used':
      return {
        message:
          'Esa referencia ya se usó para otro pago. Revisa el comprobante; si estás seguro de que es nueva, contacta a soporte.',
        field: 'reference',
      };
    case 'payment_not_validated':
      return {
        message:
          'El banco no encontró ese pago. Revisa la referencia, el monto, la fecha y el teléfono desde el que pagaste.',
        field: 'reference',
      };
    case 'payment_date_in_future':
      return { message: messageFor(e), field: 'date' };
    case 'employee_has_no_active_loans':
      return { message: 'No tienes créditos con saldo por pagar.' };
    default: {
      const phone = e.fieldError('payer_account');
      if (phone) return { message: phone.msg, field: 'phone' };
      const bank = e.fieldError('payer_bank_code');
      if (bank) return { message: 'Elige un banco válido.', field: 'bank' };
      // Los 422 sin reason caen en su `detail`, redactado para el usuario (guía §10.5)
      return { message: messageFor(e) };
    }
  }
}

/** «Crédito de $200 · del 10/11», para decir a qué crédito fue el pago (QA M7). */
export function loanLabel(
  loan:
    | (Pick<Loan, 'principal_usd' | 'disbursed_at' | 'requested_at'> &
        Pick<Partial<Loan>, 'disbursed_on' | 'requested_on'>)
    | undefined,
): string {
  if (!loan) return 'Crédito';
  // Fecha de Caracas, igual que en Inicio y Mi línea (con el corte en UTC, un crédito pedido de
  // noche salía con el día siguiente)
  const when = loan.disbursed_on ?? civil(loan.disbursed_at) ?? loan.requested_on ?? civil(loan.requested_at) ?? '';
  const [, m, d] = when.split('-');
  const usd = toBig(loan.principal_usd);
  const full = formatAmount(loan.principal_usd);
  const amount = usd.eq(usd.round(0)) ? `$${full.split(',')[0]}` : `$${full}`;
  return m && d ? `Crédito de ${amount} · del ${d}/${m}` : `Crédito de ${amount}`;
}

/** [1] → «Cuota 1»; [1, 2] → «Cuotas 1 y 2»; [] → «Adelanto». */
export function installmentsLabel(sequences: number[]): string {
  if (!sequences.length) return 'Adelanto';
  const s = [...sequences].sort((a, b) => a - b);
  if (s.length === 1) return `Cuota ${s[0]}`;
  return `Cuotas ${s.slice(0, -1).join(', ')} y ${s[s.length - 1]}`;
}

/** Comprobante de `POST /app/payments`: lo aplicado pasa de USD a Bs con la tasa del propio pago. */
export function doneFromPayment(p: EmployeePayment, loans: Loan[]): DoneData {
  const rate = p.usd_to_bs_rate;
  return {
    paidBs: p.amount_bs,
    paidUsd: p.amount_usd,
    interestBs: usdToBsCeil(p.applied.interest_or_fee_usd, rate),
    moraBs: usdToBsCeil(p.applied.mora_usd, rate),
    capitalBs: usdToBsCeil(p.applied.principal_usd, rate),
    leftBs: p.remaining_outstanding_bs,
    leftUsd: p.remaining_outstanding_usd,
    reference: p.provider_reference,
    bankReference: p.bank_reference,
    confirmedAt: p.confirmed_at,
    loans: p.loans.map((l) => ({
      label: loanLabel(loans.find((x) => x.id === l.loan_id)),
      installments: installmentsLabel(l.installments_touched),
      appliedBs: usdToBsCeil(
        toBig(l.principal_applied_usd)
          .plus(toBig(l.interest_or_fee_applied_usd))
          .plus(toBig(l.mora_applied_usd))
          .toFixed(2),
        rate,
      ),
      paidOff: l.paid_off,
    })),
  };
}

/**
 * Comprobante del abono a UN crédito (`POST /app/loans/{id}/payments`): la respuesta trae USD; los Bs
 * enviados y la tasa son los de la pantalla. Lo que queda = deuda antes del abono − lo aplicado.
 */
export function doneFromAbono(
  t: PaymentTransaction,
  ctx: { amountBs: Money; rate: Money; loan?: Loan; debtUsd?: Money | null },
): DoneData {
  const applied = t.applied ?? { principal_usd: '0', interest_or_fee_usd: '0', mora_usd: '0' };
  const rest = ctx.debtUsd != null ? toBig(ctx.debtUsd).minus(toBig(t.amount_usd)) : null;
  const leftUsd = rest === null ? null : (rest.lt(0) ? new Big(0) : rest).toFixed(2);
  return {
    paidBs: ctx.amountBs,
    paidUsd: t.amount_usd,
    interestBs: usdToBsCeil(applied.interest_or_fee_usd, ctx.rate),
    moraBs: usdToBsCeil(applied.mora_usd, ctx.rate),
    capitalBs: usdToBsCeil(applied.principal_usd, ctx.rate),
    leftBs: leftUsd === null ? null : usdToBsCeil(leftUsd, ctx.rate),
    leftUsd,
    reference: t.provider_reference,
    bankReference: t.bank_reference ?? null,
    confirmedAt: t.confirmed_at,
    loans: ctx.loan
      ? [{ label: loanLabel(ctx.loan), installments: 'Abono', appliedBs: ctx.amountBs, paidOff: leftUsd === '0.00' }]
      : [],
  };
}
