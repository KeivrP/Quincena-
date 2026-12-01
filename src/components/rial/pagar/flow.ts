import type { LoanDetail, PaymentOptionKind, PaymentOptions } from '../../../api/types';
import { toBig, type Money } from '../../../lib/money';
import { installmentPayAmount, loanOutstanding } from '../../../lib/schedule';
import { bsToUsd, isOptionKind, monthOf, optionCopy, shortDate, usdToBsCeil } from './logic';

/**
 * Un solo flujo para pagar (`/pay`): a todos los créditos (`POST /app/payments`) o a uno puntual
 * (`POST /app/loans/{id}/payments`). Lo que ya se sabe no se vuelve a pedir: si el monto viene
 * resuelto, se abre directo «Haz tu pago móvil».
 */

export interface PayParams {
  /** Abono a este crédito. Sin él, el pago se reparte entre todos (la cuota más antigua primero). */
  loanId: string | null;
  /** Monto ya conocido en USD (p. ej. el `outstanding_usd` de una cuota). */
  amountUsd: Money | null;
  kind: PaymentOptionKind | null;
  month: string | null;
  /** «Pagar cuota 2»: título del paso de elección cuando viene de un crédito. */
  title: string | null;
}

const one = (v: unknown): string | null => {
  const s = Array.isArray(v) ? v[0] : v;
  return typeof s === 'string' && s.trim() ? s.trim() : null;
};

export function parsePayParams(raw: Record<string, unknown>): PayParams {
  const amount = one(raw.amountUsd);
  const month = one(raw.month);
  const kind = one(raw.kind);
  return {
    loanId: one(raw.loanId),
    amountUsd: amount && /^\d+(\.\d{1,2})?$/.test(amount) && toBig(amount).gt(0) ? amount : null,
    kind: isOptionKind(kind) ? kind : null,
    month: month && /^\d{4}-\d{2}$/.test(month) ? month : null,
    title: one(raw.title),
  };
}

/** Una opción de «¿Cuánto quieres pagar?», ya en Bs (a la tasa de hoy, redondeado hacia arriba). */
export interface AmountChoice {
  key: string;
  title: string;
  sub: string;
  amountBs: Money;
  amountUsd: Money;
}

/** Opciones del pago a todos los créditos: las de `payment-options`, con las palabras del prototipo. */
export function globalChoices(data: PaymentOptions, month: string | null): AmountChoice[] {
  const today = data.fx_rate_date;
  return data.options.map((o) => {
    const copy = optionCopy(o, today, month ?? monthOf(today));
    return { key: o.kind, title: copy.title, sub: copy.sub, amountBs: o.amount_bs, amountUsd: o.amount_usd };
  });
}

/**
 * Opciones del abono a UN crédito: ponerse al día con la próxima cuota (las vencidas más la próxima)
 * y todo lo que debe ese crédito. Si son el mismo monto (queda una sola cuota), va una sola.
 */
export function loanChoices(detail: LoanDetail, rate: Money): AmountChoice[] {
  const inst = detail.installments.filter((i) => i.status !== 'cancelled');
  const totalUsd = loanOutstanding(inst);
  if (!toBig(totalUsd).gt(0)) return [];
  const out: AmountChoice[] = [];
  const nextUsd = installmentPayAmount(inst);
  if (nextUsd && toBig(nextUsd).lt(toBig(totalUsd))) {
    const open = inst
      .filter((i) => (i.status === 'scheduled' || i.status === 'overdue') && toBig(i.outstanding_usd).gt(0))
      .sort((a, b) => a.due_date.localeCompare(b.due_date));
    const overdue = open.filter((i) => i.status === 'overdue').length;
    const next = open.find((i) => i.status === 'scheduled') ?? open[0];
    out.push({
      key: 'loan_next',
      title: overdue ? 'Ponerte al día' : `Cuota ${next.sequence_number}`,
      sub: overdue
        ? `${overdue === 1 ? 'La vencida' : `Las ${overdue} vencidas`}${next.status === 'scheduled' ? ' y la próxima' : ''}`
        : `Vence el ${shortDate(next.due_date)}`,
      amountBs: usdToBsCeil(nextUsd, rate),
      amountUsd: nextUsd,
    });
  }
  out.push({
    key: 'loan_total',
    title: 'Todo lo de este crédito',
    sub: 'Lo cancelas completo',
    amountBs: usdToBsCeil(totalUsd, rate),
    amountUsd: totalUsd,
  });
  return out;
}

/** Lo máximo que se puede pagar en Bs: lo que debe ese crédito, o lo que debe en total. */
export function maxPayableBs(p: PayParams, data: PaymentOptions, detail: LoanDetail | null): Money | null {
  if (p.loanId) {
    if (!detail) return null;
    const usd = loanOutstanding(detail.installments.filter((i) => i.status !== 'cancelled'));
    return toBig(usd).gt(0) ? usdToBsCeil(usd, data.usd_to_bs_rate) : null;
  }
  return data.options.find((o) => o.kind === 'total')?.amount_bs ?? null;
}

/** El monto ya resuelto por quien abrió el flujo, o `null` si hay que preguntarlo. */
export interface KnownAmount {
  amountBs: Money;
  amountUsd: Money;
}

export function knownAmount(p: PayParams, data: PaymentOptions): KnownAmount | null {
  if (p.amountUsd) return { amountBs: usdToBsCeil(p.amountUsd, data.usd_to_bs_rate), amountUsd: p.amountUsd };
  if (!p.loanId && p.kind) {
    const o = data.options.find((x) => x.kind === p.kind);
    if (o) return { amountBs: o.amount_bs, amountUsd: o.amount_usd };
  }
  return null;
}

/** Primer paso: directo al pago móvil si el monto ya se sabe; si no, «¿Cuánto quieres pagar?». */
export function firstStep(p: PayParams, data: PaymentOptions): 'transfer' | 'choose' {
  return knownAmount(p, data) ? 'transfer' : 'choose';
}

/** A qué endpoint va el pago. */
export function payTarget(p: PayParams): 'loan' | 'all' {
  return p.loanId ? 'loan' : 'all';
}

/** «Otro monto»: valida contra el tope y devuelve el error a mostrar, o `null` si está bien. */
export function otherAmountError(amountBs: Money | null, maxBs: Money | null, forLoan: boolean): string | null {
  if (!amountBs || !toBig(amountBs).gt(0)) return 'Escribe cuánto vas a pagar.';
  if (maxBs && toBig(amountBs).gt(toBig(maxBs))) {
    return forLoan ? 'Es más de lo que debes en este crédito.' : 'Es más de lo que debes en total.';
  }
  return null;
}

/** Referencia en USD de un monto en Bs, para «≈ $X». */
export const usdOf = (bs: Money, rate: Money) => bsToUsd(bs, rate);
