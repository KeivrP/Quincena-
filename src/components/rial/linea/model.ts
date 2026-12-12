import type {
  CalendarInstallment,
  InstallmentsCalendar,
  LoanDetail,
  LoanInstallment,
  Movement,
  MovementStatus,
  Profile,
} from '../../../api/types';
import { formatBs, formatUsd, toBig, type Money } from '../../../lib/money';
import { installmentPayAmount, nextDue } from '../../../lib/schedule';

/**
 * Lógica de presentación de Inicio, Mi línea y Tus pagos (prototipo «Vive la experiencia Rial»).
 * Sin React: se prueba aparte.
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
const WEEKDAYS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];

/**
 * USD → Bs a la tasa de hoy, redondeado HACIA ARRIBA al céntimo (guía Rial: así, convertir esos Bs
 * de vuelta da el USD mostrado). `null` sin tasa.
 */
export function toBs(usd: Money | null | undefined, rate: Money | null | undefined): Money | null {
  if (!rate || toBig(rate).lte(0)) return null;
  const cents = toBig(usd).times(toBig(rate)).times(100);
  return cents.round(0, 3 /* roundUp */).div(100).toFixed(2);
}

/**
 * Bolívares enteros → dólares con dos decimales (medio céntimo hacia arriba). El servidor recibe el
 * monto en dólares, así que lo que llega puede diferir en céntimos de bolívar del número elegido.
 */
export function bsToUsd(bs: number, rate: Money): Money {
  return toBig(String(bs)).div(toBig(rate)).round(2, 1 /* roundHalfUp */).toFixed(2);
}

/**
 * Rango de la barra con los límites que el servidor ya manda en bolívares (perfil): el mínimo del
 * producto y el menor entre el máximo del producto y el cupo. Se llevan a enteros hacia adentro,
 * así que cualquier valor del rango es válido para el servidor. `null` si falta algún dato (BCV sin
 * responder o servidor anterior): ahí se usa `bsRange` con la tasa.
 */
export function serverBsRange(
  profile: Pick<Profile, 'min_amount_bs' | 'max_amount_bs' | 'credit_available_bs'> | null | undefined,
): { min: number; max: number } | null {
  if (!profile?.min_amount_bs || !profile.max_amount_bs || !profile.credit_available_bs) return null;
  const top = toBig(profile.max_amount_bs).lt(toBig(profile.credit_available_bs))
    ? toBig(profile.max_amount_bs)
    : toBig(profile.credit_available_bs);
  const min = Number(toBig(profile.min_amount_bs).round(0, 3 /* roundUp */).toFixed(0));
  const max = Number(top.round(0, 0 /* roundDown */).toFixed(0));
  return max >= min ? { min, max } : null;
}

/** Rango de la barra en bolívares enteros: nunca por debajo del mínimo ni por encima del cupo. */
export function bsRange(minUsd: number, maxUsd: Money, rate: Money): { min: number; max: number } {
  const r = toBig(rate);
  const min = Number(toBig(String(minUsd)).times(r).round(0, 3 /* roundUp */).toFixed(0));
  const max = Number(toBig(maxUsd).times(r).round(0, 0 /* roundDown */).toFixed(0));
  return { min, max: Math.max(min, max) };
}

function parts(date: string): [number, number, number] | null {
  const m = date.match(/^(\d{4})-(\d{2})-(\d{2})/);
  return m ? [Number(m[1]), Number(m[2]), Number(m[3])] : null;
}

/** «15 dic» */
export function shortDate(date: string | null | undefined): string {
  const p = date ? parts(date) : null;
  return p ? `${p[2]} ${MONTHS_SHORT[p[1] - 1]}` : '—';
}

/** «15 de diciembre» */
export function longDate(date: string | null | undefined): string {
  const p = date ? parts(date) : null;
  return p ? `${p[2]} de ${MONTHS[p[1] - 1]}` : '—';
}

/** «24/11» (como «Crédito del 24/11» del prototipo). */
export function dayMonth(date: string | null | undefined): string {
  const p = date ? parts(date) : null;
  return p ? `${String(p[2]).padStart(2, '0')}/${String(p[1]).padStart(2, '0')}` : '—';
}

/** Día y mes en el recuadro del próximo pago: «30» y «NOV». */
export function dayBox(date: string): { day: string; month: string } {
  const p = parts(date);
  return p ? { day: String(p[2]), month: MONTHS_SHORT[p[1] - 1].toUpperCase() } : { day: '—', month: '' };
}

/** `AAAA-MM` → «noviembre». */
export function monthName(month: string): string {
  const n = Number(month.slice(5, 7));
  return MONTHS[n - 1] ?? month;
}

/** `AAAA-MM` → «NOV» (pestañas de Tus pagos, como el prototipo). */
export function monthTab(month: string): string {
  const n = Number(month.slice(5, 7));
  return (MONTHS_SHORT[n - 1] ?? month).toUpperCase();
}

/** `AAAA-MM` → «Noviembre 2026». */
export function monthTitle(month: string): string {
  const name = monthName(month);
  return `${name.charAt(0).toUpperCase()}${name.slice(1)} ${month.slice(0, 4)}`;
}

/** «Hoy es domingo 29». */
export function todayLine(today: string): string {
  const p = parts(today);
  if (!p) return '';
  const weekday = WEEKDAYS[new Date(Date.UTC(p[0], p[1] - 1, p[2])).getUTCDay()];
  return `Hoy es ${weekday} ${p[2]}`;
}

/** Cuándo vence, en palabras: «Vence hoy», «Vence mañana», «En 5 días», «Venció hace 3 días». */
export function dueLabel(days: number): string {
  if (days === 0) return 'Vence hoy';
  if (days === 1) return 'Vence mañana';
  if (days > 1) return `En ${days} días`;
  if (days === -1) return 'Venció ayer';
  return `Venció hace ${-days} días`;
}

/** «hoy», «mañana» o nada: el agregado de «Próximo pago · mañana» y de las fechas de Tus pagos. */
export function soonWord(days: number): string | null {
  if (days === 0) return 'hoy';
  if (days === 1) return 'mañana';
  return null;
}

export type Tone = 'success' | 'warning' | 'danger' | 'info' | 'neutral';

export interface CreditView {
  id: string;
  /** «Crédito de $150,00» */
  principalUsd: Money;
  /** «24/11», fecha en que lo pidió (o recibió). */
  requestedOn: string;
  chip: { label: string; tone: Tone };
  count: number;
  paidCount: number;
  /** Avance de todo el crédito, 0 a 100. */
  pct: number;
  totalUsd: Money;
  paidUsd: Money;
  /** Cuota con el vencimiento más próximo; `null` si no queda nada. */
  next: LoanInstallment | null;
  /** Monto de «Pagar cuota»: las vencidas más la próxima (QA C4). */
  payUsd: Money | null;
  inReview: boolean;
  active: boolean;
}

/**
 * Cupo disponible para mostrar: nunca negativo. Con un extra-crédito aprobado la deuda supera el
 * límite y el servidor manda el disponible en negativo; para el trabajador eso es «no tienes cupo».
 */
export function availableUsd(profile: Pick<Profile, 'credit_available_usd'> | null | undefined): Money {
  const v = toBig(profile?.credit_available_usd);
  return (v.gt(0) ? v : toBig('0')).toFixed(2);
}

/**
 * Los meses que se pueden consultar en Movimientos: el actual y el anterior (`AAAA-MM`, día de
 * Caracas). Lo más viejo se consulta en el estado de cuenta.
 */
export function movementMonths(now: number = Date.now()): [string, string] {
  const d = new Date(now - 4 * 60 * 60 * 1000);
  const month = (y: number, m: number) => new Date(Date.UTC(y, m, 1)).toISOString().slice(0, 7);
  return [month(d.getUTCFullYear(), d.getUTCMonth()), month(d.getUTCFullYear(), d.getUTCMonth() - 1)];
}

/** Fecha civil (Caracas) de un instante, sin depender de la zona del teléfono. */
export function civil(instant: string | null | undefined): string | null {
  if (!instant) return null;
  const t = Date.parse(instant);
  if (Number.isNaN(t)) return instant.slice(0, 10);
  return new Date(t - 4 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

/** Resumen de un crédito para Inicio y Mi línea, a partir de su detalle. */
export function creditView(d: LoanDetail): CreditView {
  const inst = d.installments.filter((i) => i.status !== 'cancelled');
  const total = inst.reduce((a, i) => a.plus(toBig(i.total_amount_usd)), toBig('0'));
  const paid = inst.reduce(
    (a, i) => a.plus(toBig(i.paid_principal_usd)).plus(toBig(i.paid_fee_interest_usd)),
    toBig('0'),
  );
  const inReview = d.status === 'disbursing' || d.status === 'disbursement_failed';
  const overdue = inst.some((i) => i.status === 'overdue');
  const next = inReview ? null : nextDue(inst);
  const chip: CreditView['chip'] = inReview
    ? { label: 'En revisión', tone: 'warning' }
    : d.status === 'paid_off'
      ? { label: 'Pagado', tone: 'success' }
      : d.status === 'cancelled'
        ? { label: 'Anulado', tone: 'neutral' }
        : overdue
          ? { label: 'Vencida', tone: 'danger' }
          : { label: 'Al día', tone: 'success' };
  return {
    id: d.id,
    principalUsd: d.principal_usd,
    requestedOn: dayMonth(d.disbursed_on ?? civil(d.disbursed_at) ?? d.requested_on ?? civil(d.requested_at)),
    chip,
    count: inst.length,
    paidCount: inst.filter((i) => i.status === 'paid').length,
    pct: total.gt(0) ? Math.min(100, Math.round(paid.div(total).times(100).toNumber())) : 0,
    totalUsd: total.toFixed(2),
    paidUsd: paid.toFixed(2),
    next,
    payUsd: d.status === 'active' ? installmentPayAmount(inst) : null,
    inReview,
    active: d.status === 'active',
  };
}

/** Estado de una cuota en la lista desplegable de Mi línea. */
export function installmentChip(i: LoanInstallment): { label: string; tone: Tone } {
  if (i.status === 'paid') return { label: 'Pagada', tone: 'success' };
  if (i.status === 'cancelled') return { label: 'Anulada', tone: 'neutral' };
  if (i.in_mora_grace_period) return { label: 'En gracia', tone: 'warning' };
  if (i.status === 'overdue') return { label: 'Vencida', tone: 'danger' };
  return { label: 'Por vencer', tone: 'info' };
}

export interface NextPayment {
  date: string;
  days: number;
  usd: Money;
  bs: Money;
  count: number;
}

/**
 * Próximo pago del Inicio: todo lo pendiente que vence en la fecha más antigua (incluye vencidas),
 * igual que la opción `next_due` de Pagar.
 */
export function nextPayment(cal: InstallmentsCalendar | null): NextPayment | null {
  if (!cal) return null;
  const open = cal.items
    .filter((i) => i.status !== 'paid' && toBig(i.outstanding_usd).gt(0))
    .sort((a, b) => a.due_date.localeCompare(b.due_date));
  if (!open.length) return null;
  const first = open[0];
  const same = open.filter((i) => i.due_date === first.due_date);
  return {
    date: first.due_date,
    days: first.days_until_due,
    usd: same.reduce((a, i) => a.plus(toBig(i.outstanding_usd)), toBig('0')).toFixed(2),
    bs: same.reduce((a, i) => a.plus(toBig(i.outstanding_bs)), toBig('0')).toFixed(2),
    count: same.length,
  };
}

/** Cuotas de un mes, agrupadas por fecha de vencimiento (Tus pagos). */
export function groupByDate(items: CalendarInstallment[]): { date: string; items: CalendarInstallment[] }[] {
  const groups: { date: string; items: CalendarInstallment[] }[] = [];
  for (const it of [...items].sort((a, b) => a.due_date.localeCompare(b.due_date))) {
    const last = groups[groups.length - 1];
    if (last && last.date === it.due_date) last.items.push(it);
    else groups.push({ date: it.due_date, items: [it] });
  }
  return groups;
}

/** «1 cuota» / «3 cuotas». */
export const cuotas = (n: number) => `${n} ${n === 1 ? 'cuota' : 'cuotas'}`;

export const MOVEMENT_STATUS: Record<MovementStatus, { label: string; tone: Tone }> = {
  received: { label: 'Recibido', tone: 'success' },
  in_review: { label: 'En revisión', tone: 'warning' },
  validated: { label: 'Pago validado', tone: 'success' },
  applied: { label: 'Aplicado', tone: 'success' },
};

/** Título y subtítulo de un movimiento, como en el prototipo. */
export function movementText(m: Movement): { title: string; subtitle: string } {
  const loans = m.loans ?? [];
  const one = loans.length === 1 ? loans[0] : null;
  if (m.kind === 'disbursement') {
    return {
      title: 'Recibiste un crédito',
      subtitle: m.bank_name ? `En tu pago móvil ${m.bank_name}` : 'En tu pago móvil',
    };
  }
  const about = one
    ? `${
        one.installment_sequences.length === 1
          ? `Cuota ${one.installment_sequences[0]} de ${one.installments_count}`
          : one.installment_sequences.length > 1
            ? `Cuotas ${one.installment_sequences.join(', ')} de ${one.installments_count}`
            : 'Abono'
      } · Crédito de ${formatUsd(one.principal_usd)}`
    : loans.length > 1
      ? `Repartido en ${loans.length} créditos`
      : '';
  if (m.kind === 'payroll_deduction') return { title: 'Descuento de nómina', subtitle: about };
  const single = one && one.installment_sequences.length === 1;
  return { title: single ? 'Pagaste una cuota' : 'Hiciste un pago', subtitle: about };
}

// ---------- ¿Puede usar la línea? ----------

/** Paso de la barra de monto de «Usar mi línea»: de dólar en dólar (antes iba de 5 en 5 y el monto saltaba). */
export const AMOUNT_STEP = 1;

export interface LineAccess {
  canRequest: boolean;
  /** Por qué no: sin producto, sin cupo, o con cupo pero por debajo del mínimo de un crédito. */
  reason: 'no_product' | 'no_credit' | 'below_min' | null;
  /** Lo más que puede pedir: min(máximo del producto, cupo disponible) (guía §7.1). */
  maxUsd: Money;
  minUsd: number;
  /** Explicación para el trabajador cuando no puede pedir; null si puede. */
  message: string | null;
}

/**
 * Decide si el trabajador puede pedir un crédito AHORA con lo que ya trae `GET /app/profile`
 * (`credit_available_usd` y `credit_product.min_amount_usd`). Inicio y «Usar mi línea» usan la misma
 * regla: si Inicio muestra un disponible que no alcanza al mínimo, lo dice ahí mismo en vez de dejar
 * entrar y rechazar después.
 */
export function lineAccess(
  profile: Pick<Profile, 'credit_available_usd' | 'credit_product'> | null | undefined,
  rate?: Money | null,
): LineAccess {
  const product = profile?.credit_product;
  const available = toBig(profile?.credit_available_usd);
  const productMax = product ? toBig(product.max_amount_usd) : available;
  const maxUsd = (productMax.lt(available) ? productMax : available).toFixed(2);
  const minUsd = product ? Math.max(AMOUNT_STEP, Math.ceil(Number(product.min_amount_usd))) : AMOUNT_STEP;
  const base = { maxUsd, minUsd };
  if (!profile) return { ...base, canRequest: false, reason: null, message: null };
  if (product === null)
    return {
      ...base,
      canRequest: false,
      reason: 'no_product',
      message: 'Todavía no tienes un producto de crédito asignado. Habla con RRHH de tu empresa.',
    };
  if (Number(maxUsd) >= minUsd) return { ...base, canRequest: true, reason: null, message: null };
  if (!available.gt(0))
    return {
      ...base,
      canRequest: false,
      reason: 'no_credit',
      message: 'Ahora no tienes cupo disponible. Cuando pagues tus cuotas, se libera.',
    };
  const money = (usd: Money) => {
    const b = toBs(usd, rate);
    return b ? `${formatBs(b)} (≈ ${formatUsd(usd)})` : formatUsd(usd);
  };
  return {
    ...base,
    canRequest: false,
    reason: 'below_min',
    message: `Tienes ${money(available.toFixed(2))} disponibles, pero el monto mínimo de un crédito es ${money(
      minUsd.toFixed(2),
    )}. Cuando pagues tus cuotas se libera más cupo.`,
  };
}
