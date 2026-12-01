import { ApiError } from '../../../../api/errors';
import type { EmployeePayment, Loan, PaymentOption, PaymentTransaction } from '../../../../api/types';
import { accountErrorView, changeErrorView, changeValueError } from '../../perfil/logic';
import {
  bsToUsd,
  doneFromAbono,
  doneFromPayment,
  formatCedula,
  formatPhoneDisplay,
  initials,
  installmentsLabel,
  isOptionKind,
  joinPhone,
  loanLabel,
  monthName,
  optionCopy,
  payErrorView,
  referenceDigits,
  splitPhone,
  usdToBsCeil,
} from '../logic';

const opt = (o: Partial<PaymentOption>): PaymentOption => ({
  kind: 'next_due',
  amount_usd: '102.00',
  amount_bs: '5314.20',
  installments_count: 2,
  loans_count: 2,
  due_date: '2026-12-05',
  ...o,
});

const loan = (o: Partial<Loan>): Loan =>
  ({
    id: 'c1',
    principal_usd: '200.00',
    disbursed_at: '2026-11-10T14:00:00Z',
    requested_at: '2026-11-10T13:00:00Z',
    status: 'active',
    installments_count: 3,
    ...o,
  }) as Loan;

const problem = (status: number, extra: Record<string, unknown>, detail = 'detalle del servidor') =>
  new ApiError(status, { detail, code: 'business_rule_violation', extra });

describe('opciones de pago', () => {
  it('usa las palabras del prototipo', () => {
    expect(optionCopy(opt({}), '2026-11-30', '2026-11')).toEqual({ title: 'Próxima cuota', sub: 'Vence el 5 dic' });
    expect(optionCopy(opt({ due_date: '2026-11-28' }), '2026-11-30', '2026-11').sub).toBe('Venció el 28 nov');
    expect(optionCopy(opt({ kind: 'through_month', due_date: null }), '2026-11-30', '2026-12')).toEqual({
      title: 'Cuotas de diciembre',
      sub: '2 cuotas',
    });
    expect(optionCopy(opt({ kind: 'total', loans_count: 1 }), '2026-11-30', '2026-11').sub).toBe('Cancelas tu crédito');
    expect(optionCopy(opt({ kind: 'total' }), '2026-11-30', '2026-11').sub).toBe('Cancelas tus 2 créditos');
  });

  it('reconoce los tipos válidos', () => {
    expect(isOptionKind('through_month')).toBe(true);
    expect(isOptionKind('otro')).toBe(false);
    expect(monthName('2026-01')).toBe('enero');
  });
});

describe('montos', () => {
  it('USD a Bs redondea hacia arriba al céntimo', () => {
    expect(usdToBsCeil('76.32', '52.10')).toBe('3976.28');
    expect(usdToBsCeil('0.001', '1')).toBe('0.01');
    expect(usdToBsCeil('10', '52.10')).toBe('521.00');
  });

  it('Bs a USD de referencia', () => {
    expect(bsToUsd('5314.20', '52.10')).toBe('102.00');
    expect(bsToUsd('100', '0')).toBe('0.00');
  });

  it('la referencia guarda solo 6 dígitos', () => {
    expect(referenceDigits('00-1263 615440')).toBe('001263');
    expect(referenceDigits('abc')).toBe('');
  });
});

describe('formatos', () => {
  it('teléfono y cédula como en el prototipo', () => {
    expect(formatPhoneDisplay('584142713005')).toBe('0414-271.3005');
    expect(formatPhoneDisplay('0412-5550199')).toBe('0412-555.0199');
    expect(splitPhone('584141234567')).toEqual({ prefix: '0414', digits: '1234567' });
    expect(splitPhone('123')).toEqual({ prefix: '0414', digits: '' });
    expect(joinPhone('0424', '1234567')).toBe('0424-1234567');
    expect(formatCedula('V12392007')).toBe('V-12.392.007');
    expect(formatCedula('j-123456789')).toBe('J-123.456.789');
    expect(initials('Ray Blanco Pérez')).toBe('RB');
    expect(initials('')).toBe('·');
  });

  it('dice a qué crédito y a qué cuotas fue el pago', () => {
    expect(loanLabel(loan({}))).toBe('Crédito de $200 · del 10/11');
    expect(loanLabel(loan({ principal_usd: '150.50' }))).toBe('Crédito de $150,50 · del 10/11');
    expect(loanLabel(undefined)).toBe('Crédito');
    expect(installmentsLabel([2, 1])).toBe('Cuotas 1 y 2');
    expect(installmentsLabel([3])).toBe('Cuota 3');
    expect(installmentsLabel([])).toBe('Adelanto');
  });
});

describe('errores del pago', () => {
  it('amount_exceeds_debt propone lo que se debe', () => {
    const v = payErrorView(problem(422, { reason: 'amount_exceeds_debt', outstanding_bs: '15630.00' }));
    expect(v.suggestBs).toBe('15630.00');
    expect(v.message).toContain('Bs. 15.630,00');
    expect(v.field).toBe('amount');
  });

  it('marca la referencia cuando ya se usó o el banco no la encuentra', () => {
    expect(payErrorView(problem(409, { reason: 'reference_already_used' })).field).toBe('reference');
    expect(payErrorView(problem(422, { reason: 'payment_not_validated' })).field).toBe('reference');
  });

  it('un 422 sin reason muestra el detail del servidor', () => {
    expect(payErrorView(problem(422, {}, 'El teléfono declarado no es válido.')).message).toBe(
      'El teléfono declarado no es válido.',
    );
  });
});

describe('comprobante', () => {
  const payment: EmployeePayment = {
    id: 'p',
    amount_usd: '102.00',
    amount_bs: '5314.20',
    usd_to_bs_rate: '52.10',
    provider_reference: '615440',
    bank_reference: '001263615440',
    confirmed_at: '2026-11-30T15:04:05Z',
    applied: { principal_usd: '90.00', interest_or_fee_usd: '12.00', mora_usd: '0.00' },
    loans: [
      {
        loan_id: 'c1',
        principal_applied_usd: '60.00',
        interest_or_fee_applied_usd: '8.00',
        mora_applied_usd: '0.00',
        installments_touched: [1],
        outstanding_usd: '131.00',
        paid_off: false,
      },
      {
        loan_id: 'c2',
        principal_applied_usd: '30.00',
        interest_or_fee_applied_usd: '4.00',
        mora_applied_usd: '0.00',
        installments_touched: [1],
        outstanding_usd: '0.00',
        paid_off: true,
      },
    ],
    remaining_outstanding_usd: '198.00',
    remaining_outstanding_bs: '10315.80',
  };

  it('pago a varios créditos: montos en Bs y desglose', () => {
    const d = doneFromPayment(payment, [loan({}), loan({ id: 'c2', principal_usd: '100.00' })]);
    expect(d.paidBs).toBe('5314.20');
    expect(d.interestBs).toBe('625.20');
    expect(d.capitalBs).toBe('4689.00');
    expect(d.leftBs).toBe('10315.80');
    expect(d.loans.map((l) => [l.label, l.installments, l.paidOff])).toEqual([
      ['Crédito de $200 · del 10/11', 'Cuota 1', false],
      ['Crédito de $100 · del 10/11', 'Cuota 1', true],
    ]);
  });

  it('abono a un crédito: lo que queda sale de la deuda menos lo aplicado', () => {
    const t: PaymentTransaction = {
      id: 't',
      loan_id: 'c1',
      amount_usd: '50.00',
      provider_reference: '123456',
      bank_reference: null,
      confirmed_at: '2026-11-30T15:04:05Z',
      applied: { principal_usd: '45.00', interest_or_fee_usd: '5.00', mora_usd: '0.00' },
    };
    const d = doneFromAbono(t, { amountBs: '2605.00', rate: '52.10', loan: loan({}), debtUsd: '50.00' });
    expect(d.leftUsd).toBe('0.00');
    expect(d.leftBs).toBe('0.00');
    expect(d.loans[0].paidOff).toBe(true);
    expect(doneFromAbono(t, { amountBs: '2605.00', rate: '52.10' }).leftBs).toBeNull();
  });
});

describe('perfil', () => {
  it('la contraseña incorrecta va en su campo', () => {
    const e = new ApiError(422, {
      code: 'validation_error',
      extra: { errors: [{ loc: ['body', 'current_password'], type: 'invalid_current_password', msg: 'x' }] },
    });
    expect(accountErrorView(e)).toEqual({ password: 'La contraseña no es correcta.' });
  });

  it('el límite de 3 cuentas es un aviso', () => {
    const v = accountErrorView(problem(422, { reason: 'payout_account_limit_reached' }));
    expect(v.message).toBe('Puedes tener hasta 3 cuentas de pago móvil.');
  });

  it('pedir un cambio: valor inválido en el campo y validación previa', () => {
    const e = new ApiError(422, {
      code: 'validation_error',
      extra: {
        errors: [{ loc: ['body', 'requested_value'], type: 'invalid_value', msg: 'Ingresa un correo válido.' }],
      },
    });
    expect(changeErrorView(e)).toEqual({ value: 'Ingresa un correo válido.' });
    expect(changeErrorView(problem(409, { reason: 'change_request_pending' })).message).toBe(
      'Ya tienes una solicitud pendiente para este dato.',
    );
    expect(changeValueError('email', 'ray@empresa.com')).toBeUndefined();
    expect(changeValueError('email', 'ray@')).toBeDefined();
    expect(changeValueError('full_name', 'Ray')).toBeDefined();
    expect(changeValueError('full_name', 'Ray Blanco')).toBeUndefined();
  });
});
