import type {
  CalendarInstallment,
  InstallmentsCalendar,
  LoanDetail,
  LoanInstallment,
  Movement,
} from '../../../../api/types';
import { sliderValue } from '../AmountSlider';
import {
  creditView,
  dayBox,
  dueLabel,
  groupByDate,
  lineAccess,
  longDate,
  monthTab,
  monthTitle,
  movementText,
  nextPayment,
  shortDate,
  todayLine,
  toBs,
} from '../model';

const inst = (over: Partial<LoanInstallment>): LoanInstallment => ({
  sequence_number: 1,
  due_date: '2026-11-30',
  period_key: '2026-11',
  principal_component_usd: '70.00',
  interest_or_fee_component_usd: '6.32',
  total_amount_usd: '76.32',
  status: 'scheduled',
  paid_principal_usd: '0.00',
  paid_fee_interest_usd: '0.00',
  mora_accrued_usd: '0.00',
  mora_paid_usd: '0.00',
  outstanding_usd: '76.32',
  overdue_since: null,
  paid_at: null,
  ...over,
});

const loan = (over: Partial<LoanDetail>): LoanDetail => ({
  id: 'l1',
  employee_id: 'e1',
  credit_product_id: 'p1',
  status: 'active',
  principal_usd: '150.00',
  installments_count: 2,
  total_payable_usd: '152.63',
  charge_model_snapshot: 'flat',
  rate_percent_snapshot: '5',
  payment_frequency_snapshot: 'monthly',
  fx_rate_at_disbursement: '46.82',
  fx_rate_date: '2026-11-24',
  requested_at: '2026-11-24T14:00:00Z',
  disbursed_at: '2026-11-24T14:00:05Z',
  paid_off_at: null,
  created_at: '2026-11-24T14:00:00Z',
  installments: [],
  receipt_download_url: null,
  ...over,
});

const calItem = (over: Partial<CalendarInstallment>): CalendarInstallment => ({
  installment_id: 'i1',
  loan_id: 'l1',
  loan_principal_usd: '150.00',
  loan_disbursed_on: '2026-11-24',
  sequence_number: 1,
  installments_count: 2,
  is_last: false,
  due_date: '2026-11-30',
  days_until_due: 1,
  total_amount_usd: '76.32',
  total_amount_bs: '3573.31',
  outstanding_usd: '76.32',
  outstanding_bs: '3573.31',
  mora_usd: '0.00',
  paid_usd: '0.00',
  status: 'scheduled',
  paid_at: null,
  loan_paid_percent: '0.000',
  ...over,
});

describe('montos y fechas', () => {
  it('pasa a Bs redondeando hacia arriba al céntimo', () => {
    expect(toBs('76.32', '46.82')).toBe('3573.31'); // 3573.3024 → 3573.31
    expect(toBs('10.00', '50.00')).toBe('500.00');
    expect(toBs('10.00', null)).toBeNull();
  });

  it('escribe las fechas como el prototipo', () => {
    expect(shortDate('2026-12-15')).toBe('15 dic');
    expect(longDate('2026-11-30')).toBe('30 de noviembre');
    expect(dayBox('2026-11-30')).toEqual({ day: '30', month: 'NOV' });
    expect(monthTab('2026-12')).toBe('DIC');
    expect(monthTitle('2026-11')).toBe('Noviembre 2026');
    expect(todayLine('2026-11-29')).toBe('Hoy es domingo 29');
  });

  it('dice cuándo vence en palabras', () => {
    expect(dueLabel(0)).toBe('Vence hoy');
    expect(dueLabel(1)).toBe('Vence mañana');
    expect(dueLabel(16)).toBe('En 16 días');
    expect(dueLabel(-1)).toBe('Venció ayer');
    expect(dueLabel(-3)).toBe('Venció hace 3 días');
  });
});

describe('creditView', () => {
  it('resume avance, próxima cuota y monto de «Pagar cuota»', () => {
    const v = creditView(
      loan({
        installments: [
          inst({
            sequence_number: 1,
            status: 'paid',
            paid_principal_usd: '70.00',
            paid_fee_interest_usd: '6.32',
            outstanding_usd: '0.00',
          }),
          inst({ sequence_number: 2, due_date: '2026-12-31', total_amount_usd: '76.31', outstanding_usd: '76.31' }),
        ],
      }),
    );
    expect(v.paidCount).toBe(1);
    expect(v.count).toBe(2);
    expect(v.pct).toBe(50);
    expect(v.next?.sequence_number).toBe(2);
    expect(v.payUsd).toBe('76.31');
    expect(v.chip).toEqual({ label: 'Al día', tone: 'success' });
    expect(v.requestedOn).toBe('24/11');
  });

  it('marca la revisión y no ofrece pagar', () => {
    const v = creditView(loan({ status: 'disbursing', disbursed_at: null, installments: [inst({})] }));
    expect(v.inReview).toBe(true);
    expect(v.next).toBeNull();
    expect(v.payUsd).toBeNull();
    expect(v.chip.label).toBe('En revisión');
  });
});

describe('nextPayment', () => {
  it('suma lo que vence en la fecha más antigua', () => {
    const cal: InstallmentsCalendar = {
      today: '2026-11-29',
      usd_to_bs_rate: '46.82',
      fx_rate_date: '2026-11-29',
      months: [],
      items: [
        calItem({ installment_id: 'a', status: 'paid', due_date: '2026-11-15' }),
        calItem({ installment_id: 'b', due_date: '2026-11-30', outstanding_usd: '76.32', outstanding_bs: '3573.31' }),
        calItem({
          installment_id: 'c',
          loan_id: 'l2',
          due_date: '2026-11-30',
          outstanding_usd: '25.43',
          outstanding_bs: '1190.64',
        }),
        calItem({ installment_id: 'd', due_date: '2026-12-31', days_until_due: 32 }),
      ],
    };
    expect(nextPayment(cal)).toEqual({ date: '2026-11-30', days: 1, usd: '101.75', bs: '4763.95', count: 2 });
    expect(nextPayment(null)).toBeNull();
  });

  it('agrupa por fecha en orden', () => {
    const g = groupByDate([
      calItem({ installment_id: 'x', due_date: '2026-12-31' }),
      calItem({ installment_id: 'y', due_date: '2026-12-15' }),
      calItem({ installment_id: 'z', due_date: '2026-12-31' }),
    ]);
    expect(g.map((x) => [x.date, x.items.length])).toEqual([
      ['2026-12-15', 1],
      ['2026-12-31', 2],
    ]);
  });
});

describe('movementText', () => {
  const base: Movement = {
    id: 'm',
    kind: 'direct_payment',
    direction: 'out',
    occurred_at: '2026-11-15T12:00:00Z',
    occurred_on: '2026-11-15',
    amount_usd: '25.44',
    amount_bs: '1191.10',
    status: 'validated',
    bank_code: '0134',
    bank_name: 'Banesco',
    reference: '615440',
    loans: [
      {
        loan_id: 'l',
        principal_usd: '50.00',
        disbursed_on: '2026-11-10',
        installments_count: 2,
        installment_sequences: [1],
      },
    ],
  };

  it('describe una cuota pagada y un desembolso', () => {
    expect(movementText(base)).toEqual({ title: 'Pagaste una cuota', subtitle: 'Cuota 1 de 2 · Crédito de $50,00' });
    expect(movementText({ ...base, kind: 'disbursement', direction: 'in' })).toEqual({
      title: 'Recibiste un crédito',
      subtitle: 'En tu pago móvil Banesco',
    });
  });

  it('un pago repartido en varios créditos', () => {
    const two = { ...base, loans: [base.loans[0], { ...base.loans[0], loan_id: 'l2' }] };
    expect(movementText(two)).toEqual({ title: 'Hiciste un pago', subtitle: 'Repartido en 2 créditos' });
  });
});

describe('sliderValue', () => {
  it('redondea al paso y no se sale del rango', () => {
    expect(sliderValue(0, 200, 10, 125, 5)).toBe(10);
    expect(sliderValue(200, 200, 10, 125, 5)).toBe(125);
    expect(sliderValue(100, 200, 10, 110, 5)).toBe(60);
    expect(sliderValue(-20, 200, 10, 110, 5)).toBe(10);
    expect(sliderValue(50, 0, 10, 110, 5)).toBe(10);
  });
});

describe('lineAccess: ¿puede usar la línea?', () => {
  const product = { min_amount_usd: '20.00', max_amount_usd: '500.00' } as never;

  it('con disponible por encima del mínimo, puede pedir hasta el tope', () => {
    const a = lineAccess({ credit_available_usd: '120.00', credit_product: product });
    expect(a).toMatchObject({ canRequest: true, reason: null, message: null, maxUsd: '120.00', minUsd: 20 });
    expect(lineAccess({ credit_available_usd: '900.00', credit_product: product }).maxUsd).toBe('500.00');
  });

  it('con disponible por debajo del mínimo, no puede y se explica con los dos montos', () => {
    const a = lineAccess({ credit_available_usd: '12.89', credit_product: product });
    expect(a.canRequest).toBe(false);
    expect(a.reason).toBe('below_min');
    expect(a.message).toBe(
      'Tienes $12,89 disponibles, pero el monto mínimo de un crédito es $20,00. Cuando pagues tus cuotas se libera más cupo.',
    );
  });

  it('con tasa, los montos van en bolívares con el dólar de referencia', () => {
    const a = lineAccess({ credit_available_usd: '12.89', credit_product: product }, '930.00');
    expect(a.message).toContain('Tienes Bs. 11.987,70 (≈ $12,89) disponibles');
    expect(a.message).toContain('es Bs. 18.600,00 (≈ $20,00)');
  });

  it('sin cupo o sin producto, cada caso con su motivo', () => {
    expect(lineAccess({ credit_available_usd: '0.00', credit_product: product }).reason).toBe('no_credit');
    expect(lineAccess({ credit_available_usd: '50.00', credit_product: null }).reason).toBe('no_product');
    expect(lineAccess(null)).toMatchObject({ canRequest: false, reason: null, message: null });
  });
});

describe('monto en bolívares enteros', () => {
  const { bsRange, bsToUsd } = jest.requireActual('../model') as typeof import('../model');

  it('convierte cualquier bolívar entero a dólares con dos decimales', () => {
    expect(bsToUsd(771, '38.50')).toBe('20.03');
    expect(bsToUsd(770, '38.50')).toBe('20.00');
    expect(bsToUsd(13398, '38.50')).toBe('348.00');
  });

  it('el rango nunca baja del mínimo ni pasa del cupo', () => {
    expect(bsRange(20, '348.00', '38.50')).toEqual({ min: 770, max: 13398 });
    // mínimo y cupo que no dan bolívares enteros: se redondea hacia adentro
    const r = bsRange(20, '100.37', '38.4567');
    expect(r).toEqual({ min: 770, max: 3859 });
    expect(Number(bsToUsd(r.min, '38.4567'))).toBeGreaterThanOrEqual(20);
    expect(Number(bsToUsd(r.max, '38.4567'))).toBeLessThanOrEqual(100.37);
  });
});

describe('availableUsd: el disponible nunca se muestra negativo', () => {
  const { availableUsd } = jest.requireActual('../model') as typeof import('../model');

  it('deja pasar un cupo positivo y lleva a cero el negativo o el que falta', () => {
    expect(availableUsd({ credit_available_usd: '348.00' })).toBe('348.00');
    expect(availableUsd({ credit_available_usd: '-213.04' })).toBe('0.00');
    expect(availableUsd(null)).toBe('0.00');
  });
});

describe('serverBsRange: el rango con los límites que manda el servidor', () => {
  const { serverBsRange } = jest.requireActual('../model') as typeof import('../model');

  it('usa el mínimo del producto y el menor entre el máximo y el cupo, en enteros hacia adentro', () => {
    expect(
      serverBsRange({ min_amount_bs: '722.40', max_amount_bs: '18060.00', credit_available_bs: '12570.33' }),
    ).toEqual({ min: 723, max: 12570 });
    expect(
      serverBsRange({ min_amount_bs: '770.00', max_amount_bs: '5000.00', credit_available_bs: '13398.00' }),
    ).toEqual({ min: 770, max: 5000 });
  });

  it('sin algún dato (BCV sin responder) o sin cupo para el mínimo, no hay rango del servidor', () => {
    expect(serverBsRange({ min_amount_bs: null, max_amount_bs: null, credit_available_bs: null })).toBeNull();
    expect(
      serverBsRange({ min_amount_bs: '770.00', max_amount_bs: '5000.00', credit_available_bs: '300.00' }),
    ).toBeNull();
    expect(serverBsRange(null)).toBeNull();
  });
});

describe('movementMonths: solo el mes actual y el anterior', () => {
  const { movementMonths } = jest.requireActual('../model') as typeof import('../model');

  it('devuelve el mes de Caracas y el anterior, también al cruzar de año', () => {
    expect(movementMonths(Date.parse('2026-12-11T15:00:00Z'))).toEqual(['2026-12', '2026-11']);
    expect(movementMonths(Date.parse('2027-01-20T15:00:00Z'))).toEqual(['2027-01', '2026-12']);
  });

  it('usa el día de Caracas: a las 02:00 UTC del día 1 todavía es el mes anterior', () => {
    expect(movementMonths(Date.parse('2026-12-01T02:00:00Z'))).toEqual(['2026-11', '2026-10']);
  });
});
