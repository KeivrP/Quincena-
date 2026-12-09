import Big from 'big.js';
import * as Crypto from 'expo-crypto';
import type {
  AmortizationMethod,
  Branding,
  CalendarInstallment,
  CalendarMonth,
  DataChangeField,
  DataChangeRequest,
  ExtraCreditRequest,
  Loan,
  LoanDetail,
  LoanInstallment,
  Movement,
  PaymentOption,
  PayoutAccountItem,
  Profile,
  Promotion,
} from './types';

// Servidor simulado en memoria para ver la app sin credenciales (EXPO_PUBLIC_USE_MOCK=1).
// Reproduce los valores mágicos del banco simulado del backend:
//   monto terminado en .14 → rechazo del banco (502) · .13 → en revisión (202) ·
//   referencia SIMFAIL… → el banco no concilia el abono (422).
// Método de amortización del producto: .21 → french (cuota fija + comisiones en la 1) ·
//   .22 → german (cuota decreciente) · otro → flat_prorated (comisión prorrateada).
// Extra-crédito: la solicitud queda «pendiente» unos segundos y luego RRHH (simulado) la resuelve:
//   monto terminado en .14 → rechazada · .12 → aprobada por la mitad · otro → aprobada completa.
// Gracia de mora: monto terminado en .31 → crédito con 3 días de gracia y la cuota 1 ya vencida,
//   todavía dentro de la gracia (chip "En gracia hasta…").
// Abonos (guía §10): cada referencia por banco se usa una sola vez (409 reference_already_used);
//   un monto mayor a la deuda da 422 con extra.outstanding_usd.
// Pago único (POST /app/payments, guía Rial §3): se reparte entre todos los créditos activos, de la
//   cuota más antigua a la más nueva; referencia SIMFAIL… → 422 payment_not_validated.
// Datos de demo («Vive la experiencia Rial»): fuera de las pruebas, el mock arranca con una cuenta ya
//   activada, 2 créditos activos, 2 cuentas de cobro, pagos y promociones (EXPO_PUBLIC_MOCK_SCENARIO=nuevo
//   arranca vacío para recorrer la activación). Las pruebas llaman a `seedDemoData()` a mano.
// Formas calcadas de `src/disglobal/modules/*/schemas.py` del backend real.

const RATE = '38.50';
const delay = (ms: number) => new Promise((r) => setTimeout(r, ms));

const state = {
  password: 'Temporal123',
  mustChange: true,
  agreementSigned: false,
  /** Hasta 3 cuentas de pago móvil; la `is_primary` es la de los endpoints viejos /app/payout-account. */
  payoutAccounts: [] as (PayoutAccountItem & { national_id: string })[],
  /** Pagos aplicados (abonos y pago único), para /app/movements. */
  payments: [] as {
    id: string;
    occurred_at: string;
    amount_usd: string;
    amount_bs: string;
    bank_code: string;
    reference: string;
    loans: { loan_id: string; installment_sequences: number[] }[];
  }[],
  dataChanges: [] as DataChangeRequest[],
  phone: '584142713005',
  fullName: 'María Fernanda Pérez',
  email: 'maria.perez@demo.com',
  limit: '600.00',
  loans: [] as LoanDetail[],
  extraCredits: [] as ExtraCreditRequest[],
  seenKeys: new Map<string, { status: number; body: unknown }>(),
  usedReferences: new Set<string>(),
  otherSessions: 1,
};

const GRACE_DAYS = 3;

/** PDF mínimo válido de una página: el estado de cuenta del modo demo. */
const MOCK_STATEMENT_PDF = [
  '%PDF-1.4',
  '1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj',
  '2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj',
  '3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 612 792]>>endobj',
  'trailer<</Root 1 0 R>>',
  '%%EOF',
].join(String.fromCharCode(10));

function json(status: number, body: unknown, problem = false): Response {
  return new Response(body === undefined ? null : JSON.stringify(body), {
    status,
    headers: { 'Content-Type': problem ? 'application/problem+json' : 'application/json' },
  });
}

const problem = (status: number, title: string, detail: string, code: string, extra?: Record<string, unknown>) =>
  json(
    status,
    { type: `https://disglobal.dev/errors/${code}`, title, status, code, detail, ...(extra ? { extra } : {}) },
    true,
  );

/** 422 validation_error con un error de campo, como los arma el backend. */
const fieldProblem = (field: string, type: string, msg: string, where: 'body' | 'query' = 'body') =>
  json(
    422,
    {
      type: 'https://disglobal.dev/errors/validation_error',
      title: 'Error de validación',
      status: 422,
      code: 'validation_error',
      detail: 'Uno o más campos no son válidos.',
      extra: { errors: [{ loc: [where, field], msg, type }] },
    },
    true,
  );

function fakeJwt(): string {
  const payload = globalThis.btoa(JSON.stringify({ exp: Math.floor(Date.now() / 1000) + 15 * 60 }));
  return `x.${payload}.y`;
}

const used = () =>
  state.loans.reduce(
    (acc, l) =>
      acc.plus(l.status === 'active' ? l.installments.reduce((a, i) => a.plus(i.outstanding_usd), new Big(0)) : 0),
    new Big(0),
  );

function addDays(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return d.toISOString().slice(0, 10);
}

const today = () => new Date().toISOString().slice(0, 10);
const BIG_ROUND_UP = 3;
/** USD → Bs a la tasa de hoy, redondeado HACIA ARRIBA al céntimo (guía Rial, convenciones). */
const bsOf = (usd: Big | string) => new Big(usd).times(RATE).round(2, BIG_ROUND_UP).toFixed(2);

/** Bancos con pago móvil (códigos de SUDEBAN), como los devuelve `GET /app/banks`. */
const BANKS: { code: string; name: string }[] = [
  { code: '0102', name: 'Banco de Venezuela' },
  { code: '0104', name: 'Venezolano de Crédito' },
  { code: '0105', name: 'Banco Mercantil' },
  { code: '0108', name: 'BBVA Provincial' },
  { code: '0114', name: 'Bancaribe' },
  { code: '0115', name: 'Banco Exterior' },
  { code: '0128', name: 'Banco Caroní' },
  { code: '0134', name: 'Banesco' },
  { code: '0137', name: 'Sofitasa' },
  { code: '0138', name: 'Banco Plaza' },
  { code: '0146', name: 'Bangente' },
  { code: '0151', name: 'BFC Banco Fondo Común' },
  { code: '0156', name: '100% Banco' },
  { code: '0157', name: 'DelSur' },
  { code: '0163', name: 'Banco del Tesoro' },
  { code: '0166', name: 'Banco Agrícola de Venezuela' },
  { code: '0168', name: 'Bancrecer' },
  { code: '0169', name: 'R4 Banco Microfinanciero' },
  { code: '0171', name: 'Banco Activo' },
  { code: '0172', name: 'Bancamiga' },
  { code: '0173', name: 'Banco Internacional de Desarrollo' },
  { code: '0174', name: 'Banplus' },
  { code: '0175', name: 'Banco Digital de los Trabajadores' },
  { code: '0177', name: 'Banfanb' },
  { code: '0178', name: 'N58 Banco Digital' },
  { code: '0191', name: 'BNC' },
];
const BANK_NAMES: Record<string, string> = Object.fromEntries(BANKS.map((b) => [b.code, b.name]));

const primaryAccount = () => state.payoutAccounts.find((a) => a.is_primary) ?? null;
const publicAccount = ({ national_id: _n, ...a }: PayoutAccountItem & { national_id: string }): PayoutAccountItem => a;
const accountList = () =>
  [...state.payoutAccounts].sort((a, b) => Number(b.is_primary) - Number(a.is_primary)).map(publicAccount);

/** Lo pendiente de un crédito (cuotas no pagadas). */
const owedOf = (loan: LoanDetail) =>
  loan.installments.reduce((a, i) => a.plus(i.status === 'paid' ? 0 : i.outstanding_usd), new Big(0));

/**
 * Aplica un monto a UN crédito como el backend: cuota más antigua primero; dentro de la cuota,
 * interés/comisión → capital (en el mock no hay mora). Marca cuotas y crédito pagados.
 */
function applyToLoan(loan: LoanDetail, amount: Big): { principal: Big; interest: Big; touched: number[] } {
  let remaining = amount;
  let principalTotal = new Big(0);
  let interestTotal = new Big(0);
  const touched: number[] = [];
  for (const inst of loan.installments) {
    if (remaining.lte(0)) break;
    if (inst.status === 'paid') continue;
    const instOutstanding = new Big(inst.outstanding_usd);
    const apply = remaining.lt(instOutstanding) ? remaining : instOutstanding;
    const interestDue = new Big(inst.interest_or_fee_component_usd).minus(inst.paid_fee_interest_usd);
    const interest = apply.lt(interestDue) ? apply : interestDue;
    const principal = apply.minus(interest);
    inst.paid_fee_interest_usd = new Big(inst.paid_fee_interest_usd).plus(interest).toFixed(2);
    inst.paid_principal_usd = new Big(inst.paid_principal_usd).plus(principal).toFixed(2);
    interestTotal = interestTotal.plus(interest);
    principalTotal = principalTotal.plus(principal);
    inst.outstanding_usd = new Big(inst.outstanding_usd).minus(apply).toFixed(2);
    inst.outstanding_interest_or_fee_usd = new Big(inst.interest_or_fee_component_usd)
      .minus(inst.paid_fee_interest_usd)
      .toFixed(2);
    inst.outstanding_principal_usd = new Big(inst.principal_component_usd).minus(inst.paid_principal_usd).toFixed(2);
    remaining = remaining.minus(apply);
    touched.push(inst.sequence_number);
    if (new Big(inst.outstanding_usd).eq(0)) {
      inst.status = 'paid';
      inst.paid_at = new Date().toISOString();
    }
  }
  if (loan.installments.every((i) => i.status === 'paid')) {
    loan.status = 'paid_off';
    loan.paid_off_at = new Date().toISOString();
  }
  return { principal: principalTotal, interest: interestTotal, touched };
}

/** Cuotas pendientes de todos los créditos activos, de la más antigua a la más nueva. */
function pendingInstallments() {
  return state.loans
    .filter((l) => l.status === 'active')
    .flatMap((loan) => loan.installments.filter((i) => i.status !== 'paid').map((inst) => ({ loan, inst })))
    .sort((a, b) => a.inst.due_date.localeCompare(b.inst.due_date) || a.loan.id.localeCompare(b.loan.id));
}

const lastDayOfMonth = (month: string) => {
  const [y, m] = month.split('-').map(Number);
  return new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);
};

function paymentOptionsFor(month?: string): PaymentOption[] {
  const pending = pendingInstallments();
  if (!pending.length) return [];
  const sumOf = (rows: typeof pending) => rows.reduce((a, r) => a.plus(r.inst.outstanding_usd), new Big(0));
  const option = (kind: PaymentOption['kind'], rows: typeof pending, due: string | null): PaymentOption => ({
    kind,
    amount_usd: sumOf(rows).toFixed(2),
    amount_bs: bsOf(sumOf(rows)),
    installments_count: rows.length,
    loans_count: new Set(rows.map((r) => r.loan.id)).size,
    due_date: due,
  });
  const nextDate = pending[0].inst.due_date;
  const end = lastDayOfMonth(month ?? today().slice(0, 7));
  return [
    option(
      'next_due',
      pending.filter((r) => r.inst.due_date <= nextDate),
      nextDate,
    ),
    option(
      'through_month',
      pending.filter((r) => r.inst.due_date <= end),
      null,
    ),
    option('total', pending, null),
  ];
}

const daysBetween = (from: string, to: string) =>
  Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);

function calendar(from: string, to: string) {
  const now = today();
  const items: CalendarInstallment[] = state.loans
    .filter((l) => l.status === 'active' || l.status === 'paid_off')
    .flatMap((loan) => {
      const total = new Big(loan.total_payable_usd);
      const paidAll = loan.installments.reduce(
        (a, i) => a.plus(i.paid_principal_usd).plus(i.paid_fee_interest_usd),
        new Big(0),
      );
      const percent = total.gt(0) ? paidAll.div(total).times(100).toFixed(3) : '0.000';
      return loan.installments
        .filter((i) => i.status !== 'cancelled' && i.due_date >= from && i.due_date <= to)
        .map((i) => {
          const paid = new Big(i.paid_principal_usd).plus(i.paid_fee_interest_usd).plus(i.mora_paid_usd);
          const status: CalendarInstallment['status'] =
            i.status === 'paid' ? 'paid' : i.due_date < now ? 'overdue' : 'scheduled';
          return {
            installment_id: `${loan.id}-${i.sequence_number}`,
            loan_id: loan.id,
            loan_principal_usd: loan.principal_usd,
            loan_disbursed_on: loan.disbursed_at?.slice(0, 10) ?? null,
            sequence_number: i.sequence_number,
            installments_count: loan.installments_count,
            is_last: i.sequence_number === loan.installments_count,
            due_date: i.due_date,
            days_until_due: daysBetween(now, i.due_date),
            total_amount_usd: i.total_amount_usd,
            total_amount_bs: bsOf(i.total_amount_usd),
            outstanding_usd: i.outstanding_usd,
            outstanding_bs: bsOf(i.outstanding_usd),
            mora_usd: i.outstanding_mora_usd ?? '0.00',
            paid_usd: paid.toFixed(2),
            status,
            paid_at: i.paid_at,
            loan_paid_percent: percent,
          };
        });
    })
    .sort((a, b) => a.due_date.localeCompare(b.due_date));
  const months = new Map<string, CalendarMonth>();
  for (const it of items) {
    const key = it.due_date.slice(0, 7);
    const m = months.get(key) ?? {
      month: key,
      total_due_usd: '0.00',
      total_due_bs: '0.00',
      pending_count: 0,
      paid_count: 0,
      by_loan: [],
    };
    if (it.status === 'paid') m.paid_count += 1;
    else {
      m.pending_count += 1;
      m.total_due_usd = new Big(m.total_due_usd).plus(it.outstanding_usd).toFixed(2);
      m.total_due_bs = bsOf(m.total_due_usd);
      const row = m.by_loan.find((b) => b.loan_id === it.loan_id);
      if (row) {
        row.outstanding_usd = new Big(row.outstanding_usd).plus(it.outstanding_usd).toFixed(2);
        row.outstanding_bs = bsOf(row.outstanding_usd);
      } else
        m.by_loan.push({ loan_id: it.loan_id, outstanding_usd: it.outstanding_usd, outstanding_bs: it.outstanding_bs });
    }
    months.set(key, m);
  }
  return { today: now, usd_to_bs_rate: RATE, fx_rate_date: now, items, months: [...months.values()] };
}

function movementsFor(type: string | null, month: string | null, limit: number, offset: number) {
  const disbursements: Movement[] = state.loans
    .filter((l) => l.disbursed_at || l.status === 'disbursement_failed')
    .map((l) => ({
      id: l.id,
      kind: 'disbursement',
      direction: 'in',
      occurred_at: l.disbursed_at ?? l.requested_at,
      occurred_on: (l.disbursed_at ?? l.requested_at).slice(0, 10),
      amount_usd: l.principal_usd,
      amount_bs: l.principal_bs ?? null,
      status: l.status === 'disbursement_failed' ? 'in_review' : 'received',
      bank_code: primaryAccount()?.bank_code ?? null,
      bank_name: primaryAccount()?.bank_name ?? null,
      reference: l.disbursed_at ? `0012${l.id.slice(0, 4)}` : null,
      loans: [
        {
          loan_id: l.id,
          principal_usd: l.principal_usd,
          disbursed_on: l.disbursed_at?.slice(0, 10) ?? null,
          installments_count: l.installments_count,
          installment_sequences: [],
        },
      ],
    }));
  const paid: Movement[] = state.payments.map((pay) => ({
    id: pay.id,
    kind: 'direct_payment',
    direction: 'out',
    occurred_at: pay.occurred_at,
    occurred_on: pay.occurred_at.slice(0, 10),
    amount_usd: pay.amount_usd,
    amount_bs: pay.amount_bs,
    status: 'validated',
    bank_code: pay.bank_code,
    bank_name: BANK_NAMES[pay.bank_code] ?? null,
    reference: pay.reference,
    loans: pay.loans.map((r) => {
      const l = state.loans.find((x) => x.id === r.loan_id);
      return {
        loan_id: r.loan_id,
        principal_usd: l?.principal_usd ?? '0.00',
        disbursed_on: l?.disbursed_at?.slice(0, 10) ?? null,
        installments_count: l?.installments_count ?? 0,
        installment_sequences: r.installment_sequences,
      };
    }),
  }));
  const all = [...disbursements, ...paid]
    .filter((m) => !type || (type === 'received' ? m.kind === 'disbursement' : m.kind !== 'disbursement'))
    .filter((m) => !month || m.occurred_on.startsWith(month))
    .sort((a, b) => b.occurred_at.localeCompare(a.occurred_at));
  const summaryMonth = month ?? today().slice(0, 7);
  const inMonth = [...disbursements, ...paid].filter((m) => m.occurred_on.startsWith(summaryMonth));
  const sum = (rows: Movement[], f: (m: Movement) => string | null) =>
    rows.reduce((a, m) => a.plus(f(m) ?? '0'), new Big(0)).toFixed(2);
  const received = inMonth.filter((m) => m.kind === 'disbursement' && m.status === 'received');
  const out = inMonth.filter((m) => m.kind !== 'disbursement');
  return {
    month: summaryMonth,
    summary: {
      received_usd: sum(received, (m) => m.amount_usd),
      received_bs: sum(received, (m) => m.amount_bs),
      paid_usd: sum(out, (m) => m.amount_usd),
      paid_bs: sum(out, (m) => m.amount_bs),
    },
    items: all.slice(offset, offset + limit),
    total: all.length,
    limit,
    offset,
  };
}

/** Marca de una empresa demo (la del prototipo, Tranred). Sin logo: la app usa la marca Rial ½. */
const DEMO_BRANDING: Branding = {
  tenant_id: '00000000-0000-0000-0000-00000000000a',
  display_name: 'Distribuidora Demo',
  short_name: 'Distribuidora Demo',
  legal_name: 'Distribuidora Demo QA, C.A.',
  logo_url: null,
  mark_url: null,
  colors: {
    primary: '#1D4590',
    secondary: '#53BFC4',
    card_gradient: { start: '#1D4590', mid: '#0B1D45', end: '#050D22' },
    card_glow: '#53BFC4',
  },
  version: 1,
  updated_at: '2026-11-30T12:00:00Z',
};

const DEMO_PROMOTIONS: Promotion[] = [
  {
    id: 'promo-onb-1',
    placement: 'onboarding',
    tag: 'PUBLICIDAD',
    tag_color: '#2556E2',
    headline: null,
    title: 'Jornada visual para el equipo Distribuidora Demo',
    subtitle: 'Examen de la vista en tu oficina. Tus lentes los pagas en cuotas con Rial ½.',
    cta_label: null,
    cta_action: 'none',
    cta_url: null,
    image_url: null,
    image_focus: null,
    exclusive_for_company: true,
    ends_at: null,
  },
  {
    id: 'promo-onb-2',
    placement: 'onboarding',
    tag: 'PUBLICIDAD',
    tag_color: '#2556E2',
    headline: '50 %',
    title: 'Lunch Fest: el 2do plato al 50 %',
    subtitle: 'Lunes, miércoles y viernes en El Corte Fino, de 11:00 a. m. a 3:00 p. m.',
    cta_label: null,
    cta_action: 'none',
    cta_url: null,
    image_url: null,
    image_focus: null,
    exclusive_for_company: false,
    ends_at: null,
  },
  {
    id: 'promo-home-1',
    placement: 'home',
    tag: 'PUBLICIDAD',
    tag_color: '#2556E2',
    headline: '20% dcto.',
    title: 'Beneficio para Distribuidora Demo',
    subtitle: 'Solo este mes',
    cta_label: 'Ver más',
    cta_action: 'open_url',
    cta_url: 'https://rial.example/promo',
    image_url: null,
    image_focus: '70% 60%',
    exclusive_for_company: true,
    ends_at: '2026-12-31T23:59:59Z',
  },
  {
    id: 'promo-home-2',
    placement: 'home',
    tag: 'RIAL ½',
    tag_color: '#1EC795',
    headline: null,
    title: 'Usa tu línea y recibe en segundos',
    subtitle: 'El dinero llega a tu pago móvil.',
    cta_label: 'Usar mi línea',
    cta_action: 'request_loan',
    cta_url: null,
    image_url: null,
    image_focus: null,
    exclusive_for_company: false,
    ends_at: null,
  },
];

const PHONE_RE = /^(?:58|0)?(412|414|416|424|426)(\d{7})$/;
/** "0414-1234567" → "584141234567"; null si no es un móvil venezolano. */
const normalizePhone = (raw: string) => {
  const m = PHONE_RE.exec(String(raw ?? '').replace(/\D/g, ''));
  return m ? `58${m[1]}${m[2]}` : null;
};

const INSTALLMENTS_COUNT = 3;
const SAMPLE_PDF = 'https://www.w3.org/WAI/ER/tests/xhtml/testfiles/resources/pdf/dummy.pdf';

// En modo demo la app calcula la huella sobre la URL, no sobre el PDF (onboarding/contract.tsx): el
// servidor simulado tiene que devolver esa misma huella o la firma falla con «El documento cambió».
const samplePdfSha256 = () => Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, SAMPLE_PDF);

/** Monto terminado en .21 → producto "french" con comisiones · .22 → "german" · otro → "flat_prorated". */
function methodFor(principal: string): AmortizationMethod {
  if (principal.endsWith('.21')) return 'french';
  if (principal.endsWith('.22')) return 'german';
  return 'flat_prorated';
}

const RATE_PER_INSTALLMENT = new Big('0.02');
const PRODUCT_FEES = [
  { name: 'Comisión bancaria', percent: '5.000' },
  { name: 'Comisión flat', percent: '1.000' },
];

/** Capital + interés por cuota (sin comisiones). La última cuota absorbe el redondeo. */
function amortize(a: Big, method: AmortizationMethod): { principal: Big; interest: Big }[] {
  const n = INSTALLMENTS_COUNT;
  if (method === 'flat_prorated') {
    const p = a.div(n).round(2);
    return Array.from({ length: n }, (_, i) => ({
      principal: i === n - 1 ? a.minus(p.times(n - 1)) : p,
      interest: new Big(0),
    }));
  }
  const r = RATE_PER_INSTALLMENT;
  const g = r.plus(1).pow(n);
  const payment = a.times(r).times(g).div(g.minus(1)).round(2);
  const fixedPrincipal = a.div(n).round(2);
  let balance = a;
  return Array.from({ length: n }, (_, i) => {
    const interest = balance.times(r).round(2);
    const principal = i === n - 1 ? balance : method === 'french' ? payment.minus(interest) : fixedPrincipal;
    balance = balance.minus(principal);
    return { principal, interest };
  });
}

function buildQuote(principal: string) {
  const a = new Big(principal || '0');
  const method = methodFor(a.toFixed(2));
  const available = new Big(state.limit).minus(used());
  const over = a.gt(available);
  // flat_prorated: una sola comisión del 8 % repartida en todas las cuotas.
  // french/german: comisiones concentradas en la cuota 1.
  const fees =
    method === 'flat_prorated'
      ? [{ name: 'Comisión', percent: '8.000', amount_usd: a.times('0.08').round(2).toFixed(2) }]
      : PRODUCT_FEES.map((f) => ({ ...f, amount_usd: a.times(f.percent).div(100).round(2).toFixed(2) }));
  const totalFees = fees.reduce((s, f) => s.plus(f.amount_usd), new Big(0));
  const proratedFee = totalFees.div(INSTALLMENTS_COUNT).round(2);
  const rows = amortize(a, method);
  const installments = rows.map((row, i) => {
    const last = i === rows.length - 1;
    const fee =
      method === 'flat_prorated'
        ? last
          ? totalFees.minus(proratedFee.times(INSTALLMENTS_COUNT - 1))
          : proratedFee
        : i === 0
          ? totalFees
          : new Big(0);
    const charge = row.interest.plus(fee);
    const total = row.principal.plus(charge);
    return {
      sequence_number: i + 1,
      due_date: addDays((i + 1) * 15),
      period_key: `2026-Q${i + 1}`,
      principal_component_usd: row.principal.toFixed(2),
      interest_component_usd: row.interest.toFixed(2),
      fee_component_usd: fee.toFixed(2),
      interest_or_fee_component_usd: charge.toFixed(2),
      total_amount_usd: total.toFixed(2),
      total_amount_bs: total.times(RATE).toFixed(2),
    };
  });
  const totalInterest = rows.reduce((s, r) => s.plus(r.interest), new Big(0));
  const total = a.plus(totalInterest).plus(totalFees);
  return {
    principal_usd: a.toFixed(2),
    installments_count: INSTALLMENTS_COUNT,
    total_payable_usd: total.toFixed(2),
    total_charge_usd: total.minus(a).toFixed(2),
    amortization_method: method,
    total_interest_usd: totalInterest.toFixed(2),
    total_fees_usd: totalFees.toFixed(2),
    fees,
    fx_rate_date: new Date().toISOString().slice(0, 10),
    usd_to_bs_rate: RATE,
    total_payable_bs: total.times(RATE).toFixed(2),
    installments,
    would_be_rejected: over,
    exceeds_credit_limit: over,
    rejection_reason: over ? `El monto supera tu cupo disponible ($${available.toFixed(2)}).` : null,
    fx_rate_is_stale: false,
    fx_rate_age_days: 0,
    fx_rate_confirmation_required: false,
  };
}

type Quote = ReturnType<typeof buildQuote> & { principal_bs: string };

/** Hay que mandar exactamente uno de `principal_bs` o `principal_usd` (422 si van los dos o ninguno). */
function principalProblem(body: Record<string, any>) {
  const hasBs = body.principal_bs != null;
  const hasUsd = body.principal_usd != null;
  return hasBs === hasUsd
    ? fieldProblem('principal_bs', 'value_error', 'Indica el monto en bolívares o en dólares, no los dos.')
    : null;
}

/**
 * Cotiza por bolívares exactos o por dólares. Pidiendo en Bs, la deuda queda en dólares al centavo
 * (`principal_bs ÷ tasa`) y `principal_bs` vuelve tal cual: es lo que sale por pago móvil.
 */
function quoteFor(body: Record<string, any>): Quote {
  if (body.principal_bs != null) {
    const usd = new Big(body.principal_bs).div(RATE).round(2).toFixed(2);
    return { ...buildQuote(usd), principal_bs: new Big(body.principal_bs).toFixed(2) };
  }
  const q = buildQuote(body.principal_usd);
  return { ...q, principal_bs: bsOf(q.principal_usd) };
}

function createLoan(
  q: ReturnType<typeof buildQuote> & { principal_bs?: string },
  opts: { inReview?: boolean } = {},
): LoanDetail {
  const withGrace = q.principal_usd.endsWith('.31');
  const id = `${state.loans.length + 1}`.padStart(8, '0') + '-0000-0000-0000-000000000000';
  const now = new Date().toISOString();
  const installments: LoanInstallment[] = q.installments.map((i) => ({
    sequence_number: i.sequence_number,
    due_date: i.due_date,
    period_key: i.period_key,
    principal_component_usd: i.principal_component_usd,
    interest_or_fee_component_usd: i.interest_or_fee_component_usd,
    interest_component_usd: i.interest_component_usd,
    fee_component_usd: i.fee_component_usd,
    total_amount_usd: i.total_amount_usd,
    status: withGrace && i.sequence_number === 1 ? 'overdue' : 'scheduled',
    paid_principal_usd: '0.00',
    paid_fee_interest_usd: '0.00',
    mora_accrued_usd: '0.00',
    mora_paid_usd: '0.00',
    outstanding_usd: i.total_amount_usd,
    outstanding_principal_usd: i.principal_component_usd,
    outstanding_interest_or_fee_usd: i.interest_or_fee_component_usd,
    outstanding_mora_usd: '0.00',
    overdue_since: withGrace && i.sequence_number === 1 ? addDays(-1) : null,
    paid_at: null,
    mora_grace_ends_on: withGrace ? (i.sequence_number === 1 ? addDays(GRACE_DAYS - 1) : i.due_date) : null,
    in_mora_grace_period: withGrace && i.sequence_number === 1,
  }));
  if (withGrace) installments[0].due_date = addDays(-1);
  const loan: LoanDetail = {
    id,
    employee_id: '00000000-0000-0000-0000-000000000001',
    credit_product_id: '00000000-0000-0000-0000-000000000002',
    status: opts.inReview ? 'disbursement_failed' : 'active',
    principal_usd: q.principal_usd,
    installments_count: q.installments_count,
    total_payable_usd: q.total_payable_usd,
    charge_model_snapshot: q.amortization_method === 'flat_prorated' ? 'flat_fee' : 'declining_interest',
    amortization_method_snapshot: q.amortization_method,
    rate_period_months_snapshot: q.amortization_method === 'flat_prorated' ? null : 1,
    total_interest_usd: q.total_interest_usd,
    total_fees_usd: q.total_fees_usd,
    fees: q.fees.map((f) => ({ ...f, applied_on_installment: q.amortization_method === 'flat_prorated' ? null : 1 })),
    rate_percent_snapshot: q.amortization_method === 'flat_prorated' ? '8.000' : '2.000',
    payment_frequency_snapshot: 'monthly',
    fx_rate_at_disbursement: opts.inReview ? null : RATE,
    principal_bs: opts.inReview ? null : (q.principal_bs ?? bsOf(q.principal_usd)),
    fx_rate_date: opts.inReview ? null : q.fx_rate_date,
    requested_at: now,
    disbursed_at: opts.inReview ? null : now,
    paid_off_at: null,
    created_at: now,
    grace_period_days_snapshot: withGrace ? GRACE_DAYS : 0,
    installments,
    receipt_download_url: opts.inReview ? null : SAMPLE_PDF,
  };
  state.loans.unshift(loan);
  return loan;
}

const RESOLVE_AFTER_MS = 8000;

/** RRHH simulado: resuelve las solicitudes pendientes que ya llevan un rato esperando. */
function resolveExtraCredits() {
  const now = Date.now();
  for (const r of state.extraCredits) {
    if (r.status !== 'pending' || now - Date.parse(r.created_at) < RESOLVE_AFTER_MS) continue;
    const resolvedAt = new Date().toISOString();
    r.resolved_at = resolvedAt;
    r.updated_at = resolvedAt;
    r.resolved_by = { id: 'rrhh', full_name: 'Roberto Recursos', email: 'rrhh@demo.com' };
    if (r.requested_amount_usd.endsWith('.14')) {
      r.status = 'rejected';
      r.rejection_reason = 'Tu nivel de endeudamiento actual no permite un monto adicional este mes.';
      continue;
    }
    const approved = r.requested_amount_usd.endsWith('.12')
      ? new Big(r.requested_amount_usd).div(2).round(2).toFixed(2)
      : r.requested_amount_usd;
    // Aprobado completo y pedido en Bs: se desembolsa exactamente lo pedido
    const exact = approved === r.requested_amount_usd ? (r.requested_amount_bs ?? undefined) : undefined;
    const loan = createLoan({ ...buildQuote(approved), principal_bs: exact ?? bsOf(approved) });
    r.status = 'approved';
    r.approved_amount_usd = approved;
    r.approved_amount_bs = loan.principal_bs ?? null;
    r.loan_id = loan.id;
  }
}

function profile(): Profile {
  const u = used();
  // Como el servidor real: si la deuda supera el límite, el disponible es cero, nunca negativo
  const left = new Big(state.limit).minus(u);
  const availableUsd = left.gt(0) ? left : new Big(0);
  const today = new Date(Date.now() - 4 * 3_600_000).toISOString().slice(0, 10);
  return {
    full_name: state.fullName,
    national_id: 'V18765432',
    phone: state.phone,
    email: state.email,
    company_legal_name: 'Distribuidora Demo QA, C.A.',
    company_short_name: DEMO_BRANDING.display_name,
    branding: DEMO_BRANDING,
    pending_change_requests: state.dataChanges.filter((r) => r.status === 'pending').map((r) => r.field),
    employment_status: 'active',
    payment_frequency: 'monthly',
    salary_per_period_usd: '400.00',
    installments_count: INSTALLMENTS_COUNT,
    credit_limit_usd: state.limit,
    credit_used_usd: u.toFixed(2),
    credit_available_usd: availableUsd.toFixed(2),
    min_amount_bs: new Big(PRODUCT.min_amount_usd).times(RATE).round(2, BIG_ROUND_UP).toFixed(2),
    max_amount_bs: new Big(PRODUCT.max_amount_usd).times(RATE).round(2, 0).toFixed(2),
    credit_available_bs: availableUsd.times(RATE).round(2, 0).toFixed(2),
    usd_to_bs_rate: RATE,
    fx_rate_date: today,
    fx_rate_source: 'bcv',
    fx_rate_source_date: today,
    fx_rate_is_stale: false,
    fx_rate_age_days: 0,
    fx_rate_max_staleness_days: 5,
    credit_agreement_signed: state.agreementSigned,
    payout_registered: !!primaryAccount(),
    payment_destination: { bank_code: '0171', phone: '584141234567', national_id: 'J401234567' },
    credit_product: PRODUCT,
  };
}

const PRODUCT = {
  id: '00000000-0000-0000-0000-000000000002',
  tenant_id: '00000000-0000-0000-0000-00000000000a',
  name: 'Crédito de nómina',
  funding_source: 'employer',
  charge_model: 'flat_fee',
  amortization_method: 'flat_prorated' as AmortizationMethod,
  rate_percent: '8.000',
  rate_period_months: null,
  allowed_installments: [INSTALLMENTS_COUNT],
  min_amount_usd: '20.00',
  max_amount_usd: '500.00',
  default_interest_percent: '24.000',
  fees: [],
  version: 1,
  is_active: true,
};

const caracasDay = (instant: string | null) =>
  instant ? new Date(Date.parse(instant) - 4 * 3_600_000).toISOString().slice(0, 10) : null;

/** Campos que el servidor calcula al responder: el día de Caracas del crédito. */
const withDays = <T extends Loan>(l: T): T => ({
  ...l,
  requested_on: caracasDay(l.requested_at),
  disbursed_on: caracasDay(l.disbursed_at),
});

function toLoan(l: LoanDetail): Loan {
  const { installments: _installments, receipt_download_url: _r, ...loan } = l;
  return withDays(loan);
}

/** Detalle como lo responde el servidor: cada cuota con su total y su saldo en Bs a la tasa de hoy. */
function toLoanDetail(l: LoanDetail): LoanDetail {
  return {
    ...withDays(l),
    usd_to_bs_rate: RATE,
    usd_to_bs_rate_date: new Date().toISOString().slice(0, 10),
    installments: l.installments.map((i) => ({
      ...i,
      total_amount_bs: i.status === 'cancelled' ? null : bsOf(i.total_amount_usd),
      outstanding_bs: i.status === 'cancelled' ? null : bsOf(i.outstanding_usd),
    })),
  };
}

/** Corre fechas de un crédito sembrado: desembolso hace `daysAgo` días y cuotas cada 30 días. */
function backdate(loan: LoanDetail, daysAgo: number, firstDueInDays: number) {
  const disbursed = new Date(Date.now() - daysAgo * 86_400_000).toISOString();
  loan.requested_at = loan.created_at = loan.disbursed_at = disbursed;
  loan.fx_rate_date = disbursed.slice(0, 10);
  loan.installments.forEach((i, k) => {
    i.due_date = addDays(firstDueInDays + k * 30);
    i.mora_grace_ends_on = null;
  });
}

/**
 * Escenario de demo de «Vive la experiencia Rial»: cuenta activada y con contrato, 2 cuentas de cobro,
 * 2 créditos activos con cuotas en varios meses y un pago ya aplicado. Idempotente.
 */
export function seedDemoData() {
  if (state.loans.length || state.payoutAccounts.length) return;
  state.mustChange = false;
  state.agreementSigned = true;
  const created = new Date(Date.now() - 40 * 86_400_000).toISOString();
  state.payoutAccounts.push(
    {
      id: 'acc-demo-1',
      bank_code: '0102',
      bank_name: BANK_NAMES['0102'],
      phone: '584142713005',
      national_id: 'V18765432',
      is_primary: true,
      created_at: created,
    },
    {
      id: 'acc-demo-2',
      bank_code: '0134',
      bank_name: BANK_NAMES['0134'],
      phone: '584241230099',
      national_id: 'V18765432',
      is_primary: false,
      created_at: created,
    },
  );
  const older = createLoan(buildQuote('200.00'));
  backdate(older, 35, -5);
  const newer = createLoan(buildQuote('100.00'));
  backdate(newer, 10, 20);
  // La primera cuota del crédito viejo ya se pagó con un abono.
  const first = older.installments[0];
  const applied = applyToLoan(older, new Big(first.outstanding_usd));
  state.payments.push({
    id: 'pay-demo-1',
    occurred_at: new Date(Date.now() - 6 * 86_400_000).toISOString(),
    amount_usd: first.total_amount_usd,
    amount_bs: bsOf(first.total_amount_usd),
    bank_code: '0134',
    reference: '615440',
    loans: [{ loan_id: older.id, installment_sequences: applied.touched }],
  });
  state.usedReferences.add('0134:615440');
}

// Fuera de las pruebas, el modo demo arranca con datos (EXPO_PUBLIC_MOCK_SCENARIO=nuevo: vacío).
if (!process.env.JEST_WORKER_ID && process.env.EXPO_PUBLIC_MOCK_SCENARIO !== 'nuevo') seedDemoData();

export async function mockRequest(
  method: string,
  path: string,
  body: any,
  headers: Record<string, string>,
): Promise<Response> {
  await delay(path === '/app/loans' && method === 'POST' ? 1800 : 350);
  const idem = headers['Idempotency-Key'];
  if (idem && state.seenKeys.has(idem)) {
    const cached = state.seenKeys.get(idem)!;
    return json(cached.status, cached.body, cached.status >= 400);
  }
  const remember = (status: number, payload: unknown, isProblem = false) => {
    if (idem) state.seenKeys.set(idem, { status, body: payload });
    return json(status, payload, isProblem);
  };

  const route = `${method} ${path}`;
  // Igual que el backend: con la contraseña temporal solo se puede leer el perfil.
  if (path.startsWith('/app/') && state.mustChange && route !== 'GET /app/profile')
    return json(
      403,
      {
        type: 'https://disglobal.dev/errors/permission_denied',
        title: 'Permiso denegado',
        status: 403,
        code: 'permission_denied',
        detail: 'Antes de continuar tienes que cambiar tu contraseña temporal.',
        extra: { reason: 'password_change_required' },
      },
      true,
    );
  switch (true) {
    case route === 'POST /auth/login': {
      if (body.password !== state.password && body.password !== 'Demo1234')
        return problem(401, 'No autenticado', 'Correo o contraseña inválidos.', 'unauthorized', {
          reason: 'invalid_credentials',
        });
      return json(200, { access_token: fakeJwt(), refresh_token: 'r', token_type: 'bearer' });
    }
    case route === 'GET /auth/me':
      return json(200, {
        id: '00000000-0000-0000-0000-000000000001',
        tenant_id: '00000000-0000-0000-0000-00000000000a',
        email: 'maria.perez@demo.com',
        full_name: 'María Fernanda Pérez',
        role: 'employee',
        mfa_enabled: false,
        must_change_password: state.mustChange,
      });
    case route === 'POST /auth/refresh':
      return json(200, { access_token: fakeJwt(), refresh_token: 'r2', token_type: 'bearer' });
    case route === 'POST /auth/logout':
      return json(204, undefined);
    case route === 'POST /auth/change-password':
      if (body.current_password !== state.password && body.current_password !== 'Demo1234')
        return fieldProblem('current_password', 'invalid_current_password', 'La contraseña actual no es correcta.');
      state.password = body.new_password;
      state.mustChange = false;
      return json(204, undefined);
    case route === 'POST /auth/activation/resend':
      return json(202, {
        message:
          'Si tu cuenta aún no está activada, te enviamos un correo nuevo con una contraseña temporal. Si ya la activaste, usa «Olvidé mi contraseña».',
      });
    case route === 'POST /auth/password-reset/request':
      return json(202, { message: 'Si el correo está registrado, enviamos un código de 6 dígitos.' });
    case route === 'POST /auth/password-reset/confirm':
      if (body.code && body.code !== '123456')
        return fieldProblem('code', 'invalid_or_expired_code', 'El código es inválido o expiró.');
      if (body.new_password) state.password = body.new_password;
      return json(204, undefined);
    case route === 'GET /app/profile':
      return json(200, profile());
    case route === 'GET /app/credit-products':
      return json(200, [PRODUCT]);
    case route.startsWith('GET /app/statement'): {
      const asOf = /as_of=(\d{4}-\d{2}-\d{2})/.exec(path)?.[1];
      if (asOf && asOf > new Date().toISOString().slice(0, 10))
        return fieldProblem('as_of', 'value_error', 'La fecha de corte no puede ser posterior a hoy.', 'query');
      return new Response(MOCK_STATEMENT_PDF, {
        status: 200,
        headers: {
          'Content-Type': 'application/pdf',
          'Content-Disposition': 'attachment; filename="estado_cuenta_maria_perez_' + (asOf ?? 'hoy') + '.pdf"',
        },
      });
    }
    case route === 'GET /app/sessions': {
      const now = Date.now();
      return json(200, [
        {
          family_id: 'f'.repeat(32),
          ip: '190.202.10.4',
          user_agent: headers['User-Agent'] ?? 'RialMedio/1.0.0 (Android 14; Demo)',
          last_seen_at: new Date(now).toISOString(),
          is_current: true,
        },
        ...Array.from({ length: state.otherSessions }, (_, k) => ({
          family_id: `${k}`.padStart(32, 'a'),
          ip: '186.24.7.91',
          user_agent: 'RialMedio/1.0.0 (Android 13; Moto G)',
          last_seen_at: new Date(now - 6 * 24 * 3600 * 1000).toISOString(),
          is_current: false,
        })),
      ]);
    }
    case route === 'POST /app/sessions/revoke-others': {
      const revoked = state.otherSessions;
      state.otherSessions = 0;
      return json(200, { revoked_count: revoked });
    }
    case route === 'GET /app/credit-agreement':
      return json(200, {
        signed: state.agreementSigned,
        pdf_sha256: await samplePdfSha256(),
        download_url: SAMPLE_PDF,
        accepted_at: state.agreementSigned ? new Date().toISOString() : null,
      });
    case route === 'POST /app/credit-agreement/accept':
      state.agreementSigned = true;
      return remember(200, {
        signed: true,
        pdf_sha256: await samplePdfSha256(),
        download_url: SAMPLE_PDF,
        accepted_at: new Date().toISOString(),
      });
    case route === 'GET /app/banks':
      return json(200, BANKS);
    case route === 'GET /app/payout-account': {
      const p = primaryAccount();
      return json(200, {
        registered: !!p,
        bank_code: p?.bank_code ?? null,
        phone: p?.phone ?? null,
        national_id: p?.national_id ?? null,
        registered_at: p?.created_at ?? null,
      });
    }
    case route === 'PUT /app/payout-account': {
      const p = primaryAccount();
      const changed =
        !!p && (p.bank_code !== body.bank_code || p.phone !== body.phone || p.national_id !== body.national_id);
      // Cambiar una cuenta ya registrada pide la contraseña actual (como el backend).
      if (changed && body.current_password !== state.password) {
        const missing = !body.current_password;
        return json(
          422,
          {
            type: 'https://disglobal.dev/errors/validation_error',
            title: 'Error de validación',
            status: 422,
            code: 'validation_error',
            detail: 'Uno o más campos no son válidos.',
            extra: {
              errors: [
                {
                  loc: ['body', 'current_password'],
                  msg: missing
                    ? 'Para cambiar tus datos de cobro confirma tu contraseña actual.'
                    : 'La contraseña actual no es correcta.',
                  type: missing ? 'current_password_required' : 'invalid_current_password',
                },
              ],
            },
          },
          true,
        );
      }
      const fields = {
        bank_code: body.bank_code,
        bank_name: BANK_NAMES[body.bank_code] ?? body.bank_code,
        phone: body.phone,
        national_id: body.national_id,
      };
      if (p) Object.assign(p, fields);
      else
        state.payoutAccounts.push({
          id: `acc-${Date.now()}`,
          is_primary: true,
          created_at: new Date().toISOString(),
          ...fields,
        });
      const saved = primaryAccount()!;
      return json(200, {
        registered: true,
        bank_code: saved.bank_code,
        phone: saved.phone,
        national_id: saved.national_id,
        registered_at: saved.created_at,
      });
    }
    case route === 'POST /app/loans/quote': {
      const bad = principalProblem(body);
      return bad ?? json(200, quoteFor(body));
    }
    case route === 'POST /app/loans': {
      const bad = principalProblem(body);
      if (bad) return bad;
      // Sin huella ni PIN en el teléfono, el servidor exige la contraseña de la cuenta
      if (body.device_confirmation === 'none') {
        if (!body.current_password)
          return fieldProblem('current_password', 'current_password_required', 'Confirma tu contraseña actual.');
        if (body.current_password !== state.password && body.current_password !== 'Demo1234')
          return fieldProblem('current_password', 'invalid_current_password', 'La contraseña actual no es correcta.');
      }
      const q = quoteFor(body);
      if (state.loans.some((l) => l.status === 'disbursement_failed'))
        return problem(
          409,
          'Conflicto',
          'Tienes un desembolso en revisión; espera a que se resuelva antes de pedir otro.',
          'conflict',
          { reason: 'disbursement_pending_review' },
        );
      if (q.would_be_rejected)
        return problem(422, 'Regla de negocio violada', q.rejection_reason!, 'business_rule_violation', {
          credit_limit_usd: state.limit,
          existing_principal_usd: used().toFixed(2),
          requested_usd: q.principal_usd,
        });
      if (q.principal_usd.endsWith('.14'))
        return problem(
          502,
          'El banco no pudo procesar el desembolso',
          'El banco rechazó la transferencia. No se descontó nada de tu cupo.',
          'disbursement_failed',
        );
      if (q.principal_usd.endsWith('.13')) {
        const pending = createLoan(q, { inReview: true });
        return remember(
          202,
          {
            type: 'https://disglobal.dev/errors/disbursement_pending_review',
            title: 'Desembolso en revisión',
            status: 202,
            code: 'disbursement_pending_review',
            detail:
              'No pudimos confirmar tu desembolso con el banco a tiempo. Tu solicitud quedó registrada y un administrador la revisará en breve; no vuelvas a solicitar el mismo monto hasta que se resuelva.',
            extra: { loan_id: pending.id },
          },
          true,
        );
      }
      const loan = createLoan(q);
      return remember(200, {
        loan: toLoan(loan),
        receipt_download_url: SAMPLE_PDF,
        receipt_pdf_sha256: 'b'.repeat(64),
      });
    }
    case route === 'GET /app/loans':
      return json(200, state.loans.map(toLoan));
    case /^GET \/app\/loans\/[^/]+$/.test(route): {
      const l = state.loans.find((x) => x.id === decodeURIComponent(path.split('/').pop()!));
      return l
        ? json(200, toLoanDetail(l))
        : problem(404, 'Recurso no encontrado', 'El préstamo no existe.', 'not_found');
    }
    case /^POST \/app\/loans\/[^/]+\/payments$/.test(route): {
      const loanId = decodeURIComponent(path.split('/')[3]);
      const refKey = `${body.payer_bank_code}:${body.reference}`;
      if (state.usedReferences.has(refKey))
        return problem(
          409,
          'Conflicto',
          'Esta referencia de pago ya fue utilizada para aplicar un abono.',
          'conflict',
          { reason: 'reference_already_used' },
        );
      const fail = String(body.reference).toUpperCase().startsWith('SIMFAIL');
      if (fail)
        return problem(
          422,
          'Regla de negocio violada',
          'El banco no pudo validar este pago con los datos reportados. Verifica la referencia, el monto y la fecha e intenta de nuevo.',
          'business_rule_violation',
        );
      const loan = state.loans.find((x) => x.id === loanId);
      if (!loan) return problem(404, 'Recurso no encontrado', 'Préstamo no encontrado.', 'not_found');
      if (loan.status !== 'active')
        return problem(409, 'Conflicto', 'Solo se puede abonar a un préstamo activo.', 'conflict');
      const owed = owedOf(loan);
      const hasUsd = body.amount_usd !== undefined && body.amount_usd !== null && body.amount_usd !== '';
      const hasBs = body.amount_bs !== undefined && body.amount_bs !== null && body.amount_bs !== '';
      if (hasUsd === hasBs)
        return problem(
          422,
          'Regla de negocio violada',
          hasUsd ? 'Manda solo un monto.' : 'Falta el monto.',
          'business_rule_violation',
          {
            reason: hasUsd ? 'amount_ambiguous' : 'amount_required',
          },
        );
      if (hasBs) {
        // Con Bs, el USD sale a la tasa del día del pago; hasta un céntimo de más se ajusta a la deuda.
        const usd = new Big(body.amount_bs as string).div(RATE).round(2);
        body.amount_usd = usd.gt(owed) && usd.minus(owed).lte('0.01') ? owed.toFixed(2) : usd.toFixed(2);
      }
      if (new Big(body.amount_usd as string).gt(owed))
        return problem(
          422,
          'Regla de negocio violada',
          'El monto del abono supera la deuda total del préstamo.',
          'business_rule_violation',
          {
            outstanding_usd: owed.toFixed(2),
            amount_usd: new Big(body.amount_usd as string).toFixed(2),
          },
        );
      state.usedReferences.add(refKey);
      // Orden del backend: mora → interés/comisión → capital (aquí no hay mora).
      const applied = applyToLoan(loan, new Big(body.amount_usd as string));
      const toPrincipal = applied.principal;
      const toInterest = applied.interest;
      state.payments.unshift({
        id: `pay-${Date.now()}`,
        occurred_at: new Date().toISOString(),
        amount_usd: new Big(body.amount_usd as string).toFixed(2),
        amount_bs: hasBs ? new Big(body.amount_bs as string).toFixed(2) : bsOf(body.amount_usd as string),
        bank_code: body.payer_bank_code,
        reference: String(body.reference),
        loans: [{ loan_id: loan.id, installment_sequences: applied.touched }],
      });
      return remember(200, {
        id: `${Date.now()}`,
        loan_id: loanId,
        amount_usd: body.amount_usd,
        provider_reference: body.reference,
        // El banco devuelve su referencia canónica (puede diferir de la declarada; guía §10.2).
        bank_reference: `0012${String(body.reference).padStart(8, '0')}`,
        confirmed_at: new Date().toISOString(),
        applied: {
          principal_usd: toPrincipal.toFixed(2),
          interest_or_fee_usd: toInterest.toFixed(2),
          mora_usd: '0.00',
        },
      });
    }
    // ---------- «Vive la experiencia Rial» ----------
    case route === 'GET /app/branding':
      return json(200, DEMO_BRANDING);
    case route.startsWith('GET /app/promotions'): {
      const placement = new URLSearchParams(path.split('?')[1] ?? '').get('placement') ?? 'home';
      return json(
        200,
        DEMO_PROMOTIONS.filter((x) => x.placement === placement),
      );
    }
    case route.startsWith('GET /app/payment-options'): {
      const month = new URLSearchParams(path.split('?')[1] ?? '').get('month');
      if (month && !/^\d{4}-(0[1-9]|1[0-2])$/.test(month))
        return fieldProblem('month', 'invalid_month', 'Usa el formato AAAA-MM.', 'query');
      return json(200, {
        usd_to_bs_rate: RATE,
        fx_rate_date: today(),
        options: paymentOptionsFor(month ?? undefined),
        receiving_account: {
          bank_code: '0102',
          bank_name: 'Banco de Venezuela',
          holder_name: 'Soluciones Financieras',
          holder_tax_id: 'J123456789',
          pago_movil_phone: '584141234567',
          account_number: null,
          source: 'platform',
        },
      });
    }
    case route === 'POST /app/payments': {
      const hasUsd = body.amount_usd !== undefined && body.amount_usd !== null && body.amount_usd !== '';
      const hasBs = body.amount_bs !== undefined && body.amount_bs !== null && body.amount_bs !== '';
      if (hasUsd === hasBs)
        return problem(
          422,
          'Regla de negocio violada',
          hasUsd ? 'Manda solo un monto.' : 'Falta el monto.',
          'business_rule_violation',
          {
            reason: hasUsd ? 'amount_ambiguous' : 'amount_required',
          },
        );
      if (String(body.payment_date) > today())
        return problem(
          422,
          'Regla de negocio violada',
          'La fecha del pago no puede ser posterior a hoy.',
          'business_rule_violation',
          {
            reason: 'payment_date_in_future',
          },
        );
      const refKey = `${body.payer_bank_code}:${body.reference}`;
      if (state.usedReferences.has(refKey))
        return problem(
          409,
          'Conflicto',
          'Esta referencia de pago ya fue utilizada para aplicar un abono.',
          'conflict',
          {
            reason: 'reference_already_used',
          },
        );
      if (String(body.reference).toUpperCase().startsWith('SIMFAIL'))
        return problem(
          422,
          'Regla de negocio violada',
          'El banco no pudo validar este pago con los datos reportados. Verifica la referencia, el monto y la fecha e intenta de nuevo.',
          'business_rule_violation',
          { reason: 'payment_not_validated' },
        );
      const pending = pendingInstallments();
      if (!pending.length)
        return problem(
          422,
          'Regla de negocio violada',
          'No tienes créditos con saldo pendiente.',
          'business_rule_violation',
          {
            reason: 'employee_has_no_active_loans',
          },
        );
      const owed = pending.reduce((a, r) => a.plus(r.inst.outstanding_usd), new Big(0));
      let usd = hasBs ? new Big(body.amount_bs).div(RATE).round(2) : new Big(body.amount_usd);
      if (usd.gt(owed) && usd.minus(owed).lte('0.01')) usd = owed;
      if (usd.gt(owed))
        return problem(422, 'Regla de negocio violada', 'El monto supera lo que debes.', 'business_rule_violation', {
          reason: 'amount_exceeds_debt',
          outstanding_usd: owed.toFixed(2),
          outstanding_bs: bsOf(owed),
        });
      state.usedReferences.add(refKey);
      // Cuota más antigua de CUALQUIER crédito primero: se reparte cuota por cuota.
      let remaining = usd;
      const perLoan = new Map<string, { principal: Big; interest: Big; touched: number[] }>();
      for (const { loan, inst } of pending) {
        if (remaining.lte(0)) break;
        if (inst.status === 'paid') continue;
        const chunk = remaining.lt(inst.outstanding_usd) ? remaining : new Big(inst.outstanding_usd);
        const r = applyToLoan(loan, chunk);
        const acc = perLoan.get(loan.id) ?? { principal: new Big(0), interest: new Big(0), touched: [] };
        acc.principal = acc.principal.plus(r.principal);
        acc.interest = acc.interest.plus(r.interest);
        r.touched.forEach((n) => !acc.touched.includes(n) && acc.touched.push(n));
        perLoan.set(loan.id, acc);
        remaining = remaining.minus(chunk);
      }
      const loansOut = [...perLoan.entries()].map(([loanId, a]) => {
        const loan = state.loans.find((l) => l.id === loanId)!;
        return {
          loan_id: loanId,
          principal_applied_usd: a.principal.toFixed(2),
          interest_or_fee_applied_usd: a.interest.toFixed(2),
          mora_applied_usd: '0.00',
          installments_touched: a.touched,
          outstanding_usd: owedOf(loan).toFixed(2),
          paid_off: loan.status === 'paid_off',
        };
      });
      const totalPrincipal = loansOut.reduce((a, l) => a.plus(l.principal_applied_usd), new Big(0));
      const totalInterest = loansOut.reduce((a, l) => a.plus(l.interest_or_fee_applied_usd), new Big(0));
      const remainingOwed = state.loans
        .filter((l) => l.status === 'active')
        .reduce((a, l) => a.plus(owedOf(l)), new Big(0));
      const amountBs = hasBs ? new Big(body.amount_bs).toFixed(2) : bsOf(usd);
      const payment = {
        id: `pay-${Date.now()}`,
        occurred_at: new Date().toISOString(),
        amount_usd: usd.toFixed(2),
        amount_bs: amountBs,
        bank_code: body.payer_bank_code,
        reference: String(body.reference),
        loans: loansOut.map((l) => ({ loan_id: l.loan_id, installment_sequences: l.installments_touched })),
      };
      state.payments.unshift(payment);
      return remember(200, {
        id: payment.id,
        amount_usd: payment.amount_usd,
        amount_bs: amountBs,
        usd_to_bs_rate: RATE,
        provider_reference: String(body.reference),
        bank_reference: `0012${String(body.reference).padStart(8, '0')}`,
        confirmed_at: payment.occurred_at,
        applied: {
          principal_usd: totalPrincipal.toFixed(2),
          interest_or_fee_usd: totalInterest.toFixed(2),
          mora_usd: '0.00',
        },
        loans: loansOut,
        remaining_outstanding_usd: remainingOwed.toFixed(2),
        remaining_outstanding_bs: bsOf(remainingOwed),
      });
    }
    case route.startsWith('GET /app/movements'): {
      const q = new URLSearchParams(path.split('?')[1] ?? '');
      const month = q.get('month');
      if (month && !/^\d{4}-(0[1-9]|1[0-2])$/.test(month))
        return fieldProblem('month', 'invalid_month', 'Usa el formato AAAA-MM.', 'query');
      const limit = Math.min(100, Math.max(1, Number(q.get('limit') ?? 20)));
      return json(200, movementsFor(q.get('type'), month, limit, Number(q.get('offset') ?? 0)));
    }
    case route.startsWith('GET /app/installments'): {
      const q = new URLSearchParams(path.split('?')[1] ?? '');
      const t = today();
      const [y, m] = t.split('-').map(Number);
      const from = q.get('from') ?? new Date(Date.UTC(y, m - 2, 1)).toISOString().slice(0, 10);
      const to = q.get('to') ?? new Date(Date.UTC(y, m + 1, 0)).toISOString().slice(0, 10);
      if (from > to) return fieldProblem('from', 'invalid_range', 'Debe ser anterior o igual a `to`.', 'query');
      if (daysBetween(from, to) > 400)
        return fieldProblem('to', 'range_too_large', 'El rango no puede superar 400 días.', 'query');
      return json(200, calendar(from, to));
    }
    case route === 'GET /app/payout-accounts':
      return json(200, accountList());
    case route === 'POST /app/payout-accounts': {
      const first = state.payoutAccounts.length === 0;
      if (!first) {
        if (!body.current_password)
          return fieldProblem('current_password', 'current_password_required', 'Confirma tu contraseña actual.');
        if (body.current_password !== state.password)
          return fieldProblem('current_password', 'invalid_current_password', 'La contraseña actual no es correcta.');
      }
      if (state.payoutAccounts.length >= 3)
        return problem(
          422,
          'Regla de negocio violada',
          'Puedes tener hasta 3 cuentas de pago móvil.',
          'business_rule_violation',
          {
            reason: 'payout_account_limit_reached',
          },
        );
      const phone = normalizePhone(body.phone);
      if (!phone) return fieldProblem('phone', 'invalid_phone', 'Ingresa un teléfono móvil venezolano válido.');
      if (state.payoutAccounts.some((a) => a.bank_code === body.bank_code && normalizePhone(a.phone) === phone))
        return problem(409, 'Conflicto', 'Ya tienes registrada esta cuenta.', 'conflict', {
          reason: 'payout_account_duplicate',
        });
      const makePrimary = first || !!body.make_primary;
      if (makePrimary) state.payoutAccounts.forEach((a) => (a.is_primary = false));
      const acc = {
        id: `acc-${Date.now()}-${state.payoutAccounts.length}`,
        bank_code: body.bank_code,
        bank_name: BANK_NAMES[body.bank_code] ?? body.bank_code,
        phone,
        national_id: body.national_id,
        is_primary: makePrimary,
        created_at: new Date().toISOString(),
      };
      state.payoutAccounts.push(acc);
      return json(201, publicAccount(acc));
    }
    case /^POST \/app\/payout-accounts\/[^/]+\/(make-primary|remove)$/.test(route): {
      const [, , , id, action] = path.split('/');
      if (!body?.current_password)
        return fieldProblem('current_password', 'current_password_required', 'Confirma tu contraseña actual.');
      if (body.current_password !== state.password)
        return fieldProblem('current_password', 'invalid_current_password', 'La contraseña actual no es correcta.');
      const acc = state.payoutAccounts.find((a) => a.id === decodeURIComponent(id));
      if (!acc)
        return problem(404, 'Recurso no encontrado', 'La cuenta no existe.', 'not_found', {
          reason: 'payout_account_not_found',
        });
      if (action === 'make-primary') {
        state.payoutAccounts.forEach((a) => (a.is_primary = a.id === acc.id));
      } else {
        if (acc.is_primary)
          return problem(409, 'Conflicto', 'Elige otra cuenta como principal antes de eliminar esta.', 'conflict', {
            reason: 'cannot_remove_primary',
          });
        state.payoutAccounts = state.payoutAccounts.filter((a) => a.id !== acc.id);
      }
      return json(200, accountList());
    }
    case route === 'POST /app/data-change-requests': {
      const field = body.field as DataChangeField;
      const current = { full_name: state.fullName, phone: state.phone, email: state.email }[field];
      let value = String(body.requested_value ?? '').trim();
      if (field === 'phone') {
        const n = normalizePhone(value);
        if (!n) return fieldProblem('requested_value', 'invalid_value', 'Ingresa un teléfono móvil venezolano válido.');
        value = n;
      } else if (field === 'email' && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(value)) {
        return fieldProblem('requested_value', 'invalid_value', 'Ingresa un correo válido.');
      } else if (field === 'full_name' && value.length < 3) {
        return fieldProblem('requested_value', 'invalid_value', 'Ingresa tu nombre completo.');
      }
      if (value === current)
        return problem(
          422,
          'Regla de negocio violada',
          'El valor pedido es igual al actual.',
          'business_rule_violation',
          {
            reason: 'no_change',
          },
        );
      if (state.dataChanges.some((r) => r.field === field && r.status === 'pending'))
        return problem(409, 'Conflicto', 'Ya tienes una solicitud pendiente para este dato.', 'conflict', {
          reason: 'change_request_pending',
        });
      const r: DataChangeRequest = {
        id: `dcr-${state.dataChanges.length + 1}`,
        employee_id: '00000000-0000-0000-0000-000000000001',
        field,
        requested_value: value,
        employee_note: body.note ?? null,
        status: 'pending',
        resolution_note: null,
        created_at: new Date().toISOString(),
        resolved_at: null,
      };
      state.dataChanges.unshift(r);
      return json(201, r);
    }
    case route.startsWith('GET /app/data-change-requests'):
      return json(200, state.dataChanges);
    case /^POST \/app\/data-change-requests\/[^/]+\/cancel$/.test(route): {
      const r = state.dataChanges.find((x) => x.id === decodeURIComponent(path.split('/')[3]));
      if (!r)
        return problem(404, 'Recurso no encontrado', 'La solicitud no existe.', 'not_found', {
          reason: 'data_change_not_found',
        });
      if (r.status !== 'pending')
        return problem(409, 'Conflicto', 'Esa solicitud ya fue resuelta.', 'conflict', {
          reason: 'request_not_pending',
        });
      r.status = 'cancelled';
      r.resolved_at = new Date().toISOString();
      return json(200, r);
    }
    case route === 'POST /app/extra-credit-requests': {
      resolveExtraCredits();
      // En Bs se guarda el monto exacto pedido; la deuda va en dólares a la tasa del día
      const askedBs: string | null = body.requested_amount_bs ?? null;
      const amount = askedBs ? new Big(askedBs).div(RATE).round(2) : new Big(body.requested_amount_usd || '0');
      const available = new Big(state.limit).minus(used());
      if (amount.lte(available))
        return json(
          422,
          {
            type: 'https://disglobal.dev/errors/business_rule_violation',
            title: 'Regla de negocio',
            status: 422,
            code: 'business_rule_violation',
            detail: 'Este monto está dentro de tu cupo disponible; solicítalo como un crédito normal.',
            extra: {
              reason: 'within_credit_limit',
              credit_limit_usd: state.limit,
              existing_principal_usd: used().toFixed(2),
              requested_usd: amount.toFixed(2),
            },
          },
          true,
        );
      if (state.extraCredits.some((r) => r.status === 'pending'))
        return json(
          409,
          {
            type: 'https://disglobal.dev/errors/conflict',
            title: 'Conflicto',
            status: 409,
            code: 'conflict',
            detail: 'Ya tienes una solicitud de extra-crédito pendiente.',
            extra: { reason: 'extra_credit_request_pending' },
          },
          true,
        );
      const now = new Date().toISOString();
      const r: ExtraCreditRequest = {
        id: `ec-${state.extraCredits.length + 1}`,
        employee_id: '00000000-0000-0000-0000-000000000001',
        employee_full_name: 'María Fernanda Pérez',
        employee_national_id: 'V18765432',
        requested_amount_usd: amount.toFixed(2),
        requested_amount_bs: askedBs ? new Big(askedBs).toFixed(2) : bsOf(amount),
        approved_amount_bs: null,
        snapshot_credit_limit_usd: state.limit,
        snapshot_outstanding_principal_usd: used().toFixed(2),
        employee_note: body.note ?? null,
        status: 'pending',
        approved_amount_usd: null,
        rejection_reason: null,
        loan_id: null,
        requested_by_user_id: '00000000-0000-0000-0000-000000000001',
        resolved_at: null,
        resolved_by: null,
        created_at: now,
        updated_at: now,
      };
      state.extraCredits.unshift(r);
      return remember(201, r);
    }
    case /^POST \/app\/extra-credit-requests\/[^/]+\/cancel$/.test(route): {
      resolveExtraCredits();
      const r = state.extraCredits.find((x) => x.id === decodeURIComponent(path.split('/')[3]));
      if (!r) return problem(404, 'Recurso no encontrado', 'La solicitud no existe.', 'not_found');
      if (r.status !== 'pending')
        return problem(409, 'Conflicto', 'Solo se puede cancelar una solicitud pendiente.', 'conflict');
      r.status = 'cancelled';
      r.resolved_at = r.updated_at = new Date().toISOString();
      return remember(200, r);
    }
    case route.startsWith('GET /app/extra-credit-requests'): {
      resolveExtraCredits();
      const [p, qs] = path.split('?');
      const id = p.split('/')[3];
      if (id) {
        const r = state.extraCredits.find((x) => x.id === decodeURIComponent(id));
        return r ? json(200, r) : problem(404, 'Recurso no encontrado', 'La solicitud no existe.', 'not_found');
      }
      const status = new URLSearchParams(qs ?? '').get('status');
      return json(
        200,
        state.extraCredits.filter((r) => !status || r.status === status),
      );
    }
    default:
      return problem(404, 'No encontrado', `Ruta simulada inexistente: ${route}`, 'not_found');
  }
}
