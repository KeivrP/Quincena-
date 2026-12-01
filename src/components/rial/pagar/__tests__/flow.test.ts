import type { LoanDetail, LoanInstallment, PaymentOption, PaymentOptions } from '../../../../api/types';
import {
  firstStep,
  globalChoices,
  knownAmount,
  loanChoices,
  maxPayableBs,
  otherAmountError,
  parsePayParams,
  payTarget,
} from '../flow';

const opt = (o: Partial<PaymentOption>): PaymentOption => ({
  kind: 'next_due',
  amount_usd: '102.00',
  amount_bs: '5314.20',
  installments_count: 2,
  loans_count: 2,
  due_date: '2026-12-05',
  ...o,
});

const options = (o: Partial<PaymentOptions> = {}): PaymentOptions => ({
  usd_to_bs_rate: '52.10',
  fx_rate_date: '2026-11-30',
  options: [
    opt({}),
    opt({ kind: 'through_month', due_date: null }),
    opt({ kind: 'total', amount_usd: '300.00', amount_bs: '15630.00', installments_count: 6, due_date: null }),
  ],
  receiving_account: {
    bank_code: '0102',
    bank_name: 'Banco de Venezuela',
    holder_name: 'Soluciones Financieras',
    holder_tax_id: 'J123456789',
    pago_movil_phone: '584141234567',
    account_number: null,
    source: 'platform',
  },
  ...o,
});

const cuota = (o: Partial<LoanInstallment>): LoanInstallment => ({
  sequence_number: 1,
  due_date: '2026-12-05',
  period_key: '2026-12',
  principal_component_usd: '60.00',
  interest_or_fee_component_usd: '8.00',
  total_amount_usd: '68.00',
  status: 'scheduled',
  paid_principal_usd: '0.00',
  paid_fee_interest_usd: '0.00',
  mora_accrued_usd: '0.00',
  mora_paid_usd: '0.00',
  outstanding_usd: '68.00',
  overdue_since: null,
  paid_at: null,
  ...o,
});

const credito = (installments: LoanInstallment[]): LoanDetail =>
  ({
    id: 'c1',
    status: 'active',
    principal_usd: '200.00',
    disbursed_at: '2026-11-10T14:00:00Z',
    requested_at: '2026-11-10T13:00:00Z',
    installments_count: installments.length,
    installments,
  }) as unknown as LoanDetail;

describe('parámetros de /pay', () => {
  it('lee crédito, monto, tipo, mes y título, y descarta lo inválido', () => {
    expect(
      parsePayParams({ loanId: 'c1', amountUsd: '68.00', kind: 'total', month: '2026-12', title: 'Pagar cuota 2' }),
    ).toEqual({ loanId: 'c1', amountUsd: '68.00', kind: 'total', month: '2026-12', title: 'Pagar cuota 2' });
    expect(parsePayParams({ amountUsd: 'abc', kind: 'raro', month: '12-2026' })).toEqual({
      loanId: null,
      amountUsd: null,
      kind: null,
      month: null,
      title: null,
    });
    expect(parsePayParams({ amountUsd: '0' }).amountUsd).toBeNull();
  });
});

describe('qué paso se abre', () => {
  it('con un monto ya conocido va directo al pago móvil', () => {
    expect(firstStep(parsePayParams({ loanId: 'c1', amountUsd: '68.00' }), options())).toBe('transfer');
    expect(firstStep(parsePayParams({ kind: 'next_due' }), options())).toBe('transfer');
    expect(firstStep(parsePayParams({ kind: 'through_month', month: '2026-12' }), options())).toBe('transfer');
  });

  it('pregunta el monto cuando no se sabe', () => {
    expect(firstStep(parsePayParams({}), options())).toBe('choose');
    expect(firstStep(parsePayParams({ loanId: 'c1' }), options())).toBe('choose');
    // El tipo pedido no existe (no debe nada): no hay monto que adivinar
    expect(firstStep(parsePayParams({ kind: 'next_due' }), options({ options: [] }))).toBe('choose');
  });

  it('convierte el monto conocido a Bs a la tasa de hoy, hacia arriba', () => {
    expect(knownAmount(parsePayParams({ amountUsd: '68.00' }), options())).toEqual({
      amountBs: '3542.80',
      amountUsd: '68.00',
    });
    expect(knownAmount(parsePayParams({ kind: 'total' }), options())).toEqual({
      amountBs: '15630.00',
      amountUsd: '300.00',
    });
  });
});

describe('a qué endpoint va', () => {
  it('con crédito, al abono de ese crédito; sin crédito, al pago repartido', () => {
    expect(payTarget(parsePayParams({ loanId: 'c1' }))).toBe('loan');
    expect(payTarget(parsePayParams({ kind: 'next_due' }))).toBe('all');
  });
});

describe('opciones de un crédito', () => {
  it('ponerse al día con las vencidas y la próxima, y todo lo del crédito', () => {
    const c = credito([
      cuota({ sequence_number: 1, due_date: '2026-11-05', status: 'overdue', outstanding_usd: '70.00' }),
      cuota({ sequence_number: 2, due_date: '2026-12-05' }),
      cuota({ sequence_number: 3, due_date: '2027-01-05' }),
    ]);
    const [next, total] = loanChoices(c, '52.10');
    expect(next).toMatchObject({ key: 'loan_next', title: 'Ponerte al día', amountUsd: '138.00' });
    expect(next.sub).toBe('La vencida y la próxima');
    expect(total).toMatchObject({ key: 'loan_total', amountUsd: '206.00', amountBs: '10732.60' });
  });

  it('si queda una sola cuota, una sola opción', () => {
    const c = credito([cuota({ status: 'paid', outstanding_usd: '0.00' }), cuota({ sequence_number: 2 })]);
    const list = loanChoices(c, '52.10');
    expect(list.map((x) => x.key)).toEqual(['loan_total']);
  });

  it('nombra la cuota cuando no hay vencidas', () => {
    const c = credito([cuota({ sequence_number: 2 }), cuota({ sequence_number: 3, due_date: '2027-01-05' })]);
    expect(loanChoices(c, '52.10')[0]).toMatchObject({ title: 'Cuota 2', sub: 'Vence el 5 dic' });
  });
});

describe('tope del monto', () => {
  it('con crédito, lo que debe ese crédito; sin crédito, lo que debe en total', () => {
    const c = credito([cuota({}), cuota({ sequence_number: 2, due_date: '2027-01-05' })]);
    expect(maxPayableBs(parsePayParams({ loanId: 'c1' }), options(), c)).toBe('7085.60');
    expect(maxPayableBs(parsePayParams({}), options(), null)).toBe('15630.00');
  });

  it('«Otro monto» no puede pasar del tope', () => {
    expect(otherAmountError(null, '100.00', false)).toBe('Escribe cuánto vas a pagar.');
    expect(otherAmountError('150.00', '100.00', true)).toBe('Es más de lo que debes en este crédito.');
    expect(otherAmountError('150.00', '100.00', false)).toBe('Es más de lo que debes en total.');
    expect(otherAmountError('100.00', '100.00', true)).toBeNull();
  });

  it('las opciones globales salen de payment-options', () => {
    expect(globalChoices(options(), null).map((c) => c.key)).toEqual(['next_due', 'through_month', 'total']);
  });
});
