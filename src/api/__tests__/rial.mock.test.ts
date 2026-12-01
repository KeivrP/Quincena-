import Big from 'big.js';
import type {
  Branding,
  DataChangeRequest,
  EmployeePayment,
  InstallmentsCalendar,
  LoanDetail,
  Movements,
  PaymentOptions,
  PayoutAccountItem,
  Profile,
  Promotion,
} from '../types';

let mock: typeof import('../mock');

beforeEach(() => {
  jest.resetModules();
  jest.useFakeTimers({ now: new Date('2026-11-30T12:00:00Z') });
  mock = require('../mock');
  mock.seedDemoData();
});
afterEach(() => jest.useRealTimers());

async function call(method: string, path: string, body?: unknown, headers: Record<string, string> = {}) {
  const p = mock.mockRequest(method, path, body, headers);
  await jest.advanceTimersByTimeAsync(2000);
  const r = await p;
  const text = await r.text();
  return { status: r.status, body: text ? JSON.parse(text) : undefined };
}

const sum = (xs: string[]) => xs.reduce((s, x) => s.plus(x), new Big(0)).toFixed(2);

describe('escenario de demo', () => {
  it('cuenta activada, marca, teléfono y 2 créditos activos', async () => {
    const p = (await call('GET', '/app/profile')).body as Profile;
    expect(p.credit_agreement_signed).toBe(true);
    expect(p.payout_registered).toBe(true);
    expect(p.phone).toBe('584142713005');
    expect(p.company_short_name).toBe('Distribuidora Demo');
    expect(p.branding?.colors.card_gradient.start).toMatch(/^#[0-9A-F]{6}$/i);
    expect(p.pending_change_requests).toEqual([]);
    const loans = (await call('GET', '/app/loans')).body as LoanDetail[];
    expect(loans.filter((l) => l.status === 'active')).toHaveLength(2);
  });

  it('seedDemoData es idempotente', async () => {
    mock.seedDemoData();
    expect(((await call('GET', '/app/loans')).body as LoanDetail[]).length).toBe(2);
  });

  it('la marca y las promociones por ubicación', async () => {
    const b = (await call('GET', '/app/branding')).body as Branding;
    expect(b.version).toBe(1);
    const home = (await call('GET', '/app/promotions?placement=home')).body as Promotion[];
    const onb = (await call('GET', '/app/promotions?placement=onboarding')).body as Promotion[];
    expect(home.length).toBeGreaterThan(0);
    expect(onb.length).toBeGreaterThan(0);
    expect(home.every((x) => x.placement === 'home')).toBe(true);
    expect(onb.every((x) => x.placement === 'onboarding')).toBe(true);
    expect(home.filter((x) => x.cta_action === 'open_url').every((x) => x.cta_url?.startsWith('https://'))).toBe(true);
  });
});

describe('pagar: opciones y pago único repartido', () => {
  it('las 3 opciones cuadran con las cuotas pendientes, con Bs redondeados hacia arriba', async () => {
    const o = (await call('GET', '/app/payment-options')).body as PaymentOptions;
    expect(o.options.map((x) => x.kind)).toEqual(['next_due', 'through_month', 'total']);
    const total = o.options.find((x) => x.kind === 'total')!;
    const loans = (await call('GET', '/app/loans')).body as LoanDetail[];
    const details = await Promise.all(
      loans.map(async (l) => (await call('GET', `/app/loans/${l.id}`)).body as LoanDetail),
    );
    const owed = sum(
      details.flatMap((d) => d.installments.filter((i) => i.status !== 'paid').map((i) => i.outstanding_usd)),
    );
    expect(total.amount_usd).toBe(owed);
    expect(total.loans_count).toBe(2);
    // Bs = USD × tasa redondeado HACIA ARRIBA: volver a USD da el USD mostrado
    expect(new Big(total.amount_bs).gte(new Big(total.amount_usd).times(o.usd_to_bs_rate))).toBe(true);
    expect(new Big(total.amount_bs).minus(new Big(total.amount_usd).times(o.usd_to_bs_rate)).lt('0.01')).toBe(true);
    // La próxima cuota (vencida, del crédito más viejo) es lo menor
    const next = o.options.find((x) => x.kind === 'next_due')!;
    expect(new Big(next.amount_usd).lte(total.amount_usd)).toBe(true);
    expect(o.receiving_account?.source).toBe('platform');
    expect(o.receiving_account).not.toHaveProperty('gateway_merchant_id');
  });

  it('un pago en Bs se reparte entre créditos, de la cuota más antigua, y queda en movimientos', async () => {
    const o = (await call('GET', '/app/payment-options')).body as PaymentOptions;
    const total = o.options.find((x) => x.kind === 'total')!;
    const r = await call(
      'POST',
      '/app/payments',
      {
        amount_bs: total.amount_bs,
        reference: '700100',
        payment_date: '2026-11-30',
        payer_bank_code: '0134',
        payer_account: '0414-1234567',
      },
      { 'Idempotency-Key': 'k-1' },
    );
    expect(r.status).toBe(200);
    const pay = r.body as EmployeePayment;
    expect(pay.loans).toHaveLength(2);
    expect(pay.loans.every((l) => l.paid_off)).toBe(true);
    expect(pay.remaining_outstanding_usd).toBe('0.00');
    expect(sum([pay.applied.principal_usd, pay.applied.interest_or_fee_usd, pay.applied.mora_usd])).toBe(
      pay.amount_usd,
    );
    // Misma clave → misma respuesta, sin cobrar dos veces
    const again = await call('POST', '/app/payments', {}, { 'Idempotency-Key': 'k-1' });
    expect(again.body.id).toBe(pay.id);
    const paid = (await call('GET', '/app/movements?type=paid')).body as Movements;
    expect(paid.items[0]).toMatchObject({
      kind: 'direct_payment',
      direction: 'out',
      reference: '700100',
      status: 'validated',
    });
    expect(paid.items[0].loans).toHaveLength(2);
    expect((await call('GET', '/app/payment-options')).body.options).toEqual([]);
  });

  it('errores del pago único', async () => {
    const base = {
      reference: '700200',
      payment_date: '2026-11-30',
      payer_bank_code: '0134',
      payer_account: '0414-1234567',
    };
    expect((await call('POST', '/app/payments', base)).body.extra.reason).toBe('amount_required');
    expect((await call('POST', '/app/payments', { ...base, amount_bs: '1', amount_usd: '1' })).body.extra.reason).toBe(
      'amount_ambiguous',
    );
    expect(
      (await call('POST', '/app/payments', { ...base, amount_usd: '1.00', payment_date: '2026-12-01' })).body.extra
        .reason,
    ).toBe('payment_date_in_future');
    const big = await call('POST', '/app/payments', { ...base, amount_usd: '99999.00' });
    expect(big.body.extra).toMatchObject({
      reason: 'amount_exceeds_debt',
      outstanding_usd: expect.any(String),
      outstanding_bs: expect.any(String),
    });
    expect(
      (await call('POST', '/app/payments', { ...base, amount_usd: '1.00', reference: 'SIMFAIL1' })).body.extra.reason,
    ).toBe('payment_not_validated');
    // La referencia del pago sembrado ya se usó
    expect((await call('POST', '/app/payments', { ...base, amount_usd: '1.00', reference: '615440' })).status).toBe(
      409,
    );
  });

  it('el abono a un crédito acepta amount_bs', async () => {
    const [loan] = (await call('GET', '/app/loans')).body as LoanDetail[];
    const r = await call('POST', `/app/loans/${loan.id}/payments`, {
      amount_bs: '385.00',
      reference: '700300',
      payment_date: '2026-11-30',
      payer_bank_code: '0134',
      payer_account: '0414-1234567',
    });
    expect(r.status).toBe(200);
    expect(r.body.amount_usd).toBe('10.00');
  });
});

describe('movimientos y calendario', () => {
  it('desembolsos y pagos con el resumen del mes', async () => {
    const m = (await call('GET', '/app/movements?month=2026-11')).body as Movements;
    expect(m.month).toBe('2026-11');
    expect(m.items.some((x) => x.kind === 'disbursement' && x.direction === 'in')).toBe(true);
    expect(m.items.some((x) => x.kind === 'direct_payment')).toBe(true);
    expect(m.total).toBe(m.items.length);
    const received = (await call('GET', '/app/movements?type=received')).body as Movements;
    expect(received.items.every((x) => x.kind === 'disbursement')).toBe(true);
    expect((await call('GET', '/app/movements?month=2026-13')).status).toBe(422);
  });

  it('cuotas por mes, días que faltan y avance del crédito', async () => {
    const c = (await call('GET', '/app/installments')).body as InstallmentsCalendar;
    expect(c.today).toBe('2026-11-30');
    expect(c.items.length).toBeGreaterThan(0);
    const paid = c.items.find((i) => i.status === 'paid');
    expect(paid).toBeDefined();
    expect(Number(paid!.loan_paid_percent)).toBeGreaterThan(0);
    expect(c.items.every((i, k) => k === 0 || c.items[k - 1].due_date <= i.due_date)).toBe(true);
    for (const month of c.months) {
      const pending = c.items.filter((i) => i.due_date.startsWith(month.month) && i.status !== 'paid');
      expect(month.pending_count).toBe(pending.length);
      expect(month.total_due_usd).toBe(sum(pending.map((i) => i.outstanding_usd)));
    }
    expect((await call('GET', '/app/installments?from=2026-12-01&to=2026-11-01')).body.extra.errors[0].type).toBe(
      'invalid_range',
    );
    expect((await call('GET', '/app/installments?from=2025-01-01&to=2026-12-31')).body.extra.errors[0].type).toBe(
      'range_too_large',
    );
  });
});

describe('cuentas de cobro', () => {
  const add = (body: object) =>
    call('POST', '/app/payout-accounts', {
      bank_code: '0105',
      phone: '0416-1112233',
      national_id: 'V18765432',
      ...body,
    });

  it('agregar pide contraseña; hasta 3; sin duplicados', async () => {
    expect((await add({})).body.extra.errors[0].type).toBe('current_password_required');
    expect((await add({ current_password: 'mala' })).body.extra.errors[0].type).toBe('invalid_current_password');
    const r = await add({ current_password: 'Temporal123' });
    expect(r.status).toBe(201);
    expect(r.body).toMatchObject({ phone: '584161112233', is_primary: false });
    expect(r.body).not.toHaveProperty('national_id');
    expect((await add({ current_password: 'Temporal123', bank_code: '0108' })).body.extra.reason).toBe(
      'payout_account_limit_reached',
    );
  });

  it('duplicado, principal y borrar', async () => {
    const dup = await call('POST', '/app/payout-accounts', {
      bank_code: '0102',
      phone: '0414-2713005',
      national_id: 'V18765432',
      current_password: 'Temporal123',
    });
    expect(dup.body.extra.reason).toBe('payout_account_duplicate');
    let list = (await call('GET', '/app/payout-accounts')).body as PayoutAccountItem[];
    expect(list[0].is_primary).toBe(true);
    const other = list[1];
    expect(
      (await call('POST', `/app/payout-accounts/${list[0].id}/remove`, { current_password: 'Temporal123' })).body.extra
        .reason,
    ).toBe('cannot_remove_primary');
    list = (await call('POST', `/app/payout-accounts/${other.id}/make-primary`, { current_password: 'Temporal123' }))
      .body as PayoutAccountItem[];
    expect(list[0]).toMatchObject({ id: other.id, is_primary: true });
    expect(list.filter((a) => a.is_primary)).toHaveLength(1);
    // Los endpoints viejos leen la principal
    expect((await call('GET', '/app/payout-account')).body.bank_code).toBe(other.bank_code);
    list = (await call('POST', `/app/payout-accounts/${list[1].id}/remove`, { current_password: 'Temporal123' }))
      .body as PayoutAccountItem[];
    expect(list).toHaveLength(1);
    expect(
      (await call('POST', '/app/payout-accounts/no-existe/remove', { current_password: 'Temporal123' })).body.extra
        .reason,
    ).toBe('payout_account_not_found');
  });
});

describe('pedir un cambio de datos', () => {
  it('crea, normaliza, bloquea duplicados y cancela', async () => {
    const r = await call('POST', '/app/data-change-requests', {
      field: 'phone',
      requested_value: '0414-5556677',
      note: 'Cambié de línea',
    });
    expect(r.status).toBe(201);
    const req = r.body as DataChangeRequest;
    expect(req).toMatchObject({ requested_value: '584145556677', status: 'pending', employee_note: 'Cambié de línea' });
    expect((await call('GET', '/app/profile')).body.pending_change_requests).toEqual(['phone']);
    const dup = await call('POST', '/app/data-change-requests', { field: 'phone', requested_value: '0424-1112233' });
    expect(dup.body.extra.reason).toBe('change_request_pending');
    expect((await call('GET', '/app/data-change-requests')).body).toHaveLength(1);
    expect((await call('POST', `/app/data-change-requests/${req.id}/cancel`)).body.status).toBe('cancelled');
    expect((await call('POST', `/app/data-change-requests/${req.id}/cancel`)).body.extra.reason).toBe(
      'request_not_pending',
    );
  });

  it('valor inválido o igual al actual', async () => {
    expect(
      (await call('POST', '/app/data-change-requests', { field: 'phone', requested_value: '123' })).body.extra.errors[0]
        .type,
    ).toBe('invalid_value');
    expect(
      (await call('POST', '/app/data-change-requests', { field: 'email', requested_value: 'maria.perez@demo.com' }))
        .body.extra.reason,
    ).toBe('no_change');
  });
});
