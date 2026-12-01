import { jwt, res } from './helpers';

jest.mock('../config', () => ({
  API_BASE_URL: 'https://api.test/v1',
  USE_MOCK: false,
  DEFAULT_TIMEOUT_MS: 20_000,
  DISBURSE_TIMEOUT_MS: 90_000,
  PAYMENT_TIMEOUT_MS: 45_000,
  REFRESH_MARGIN_MS: 30_000,
}));

let api: typeof import('../endpoints');
let fetchMock: jest.Mock;

beforeEach(async () => {
  jest.resetModules();
  api = require('../endpoints');
  await require('../tokens').saveSession({ access_token: jwt(600), refresh_token: 'r', token_type: 'bearer' });
  fetchMock = jest.fn();
  globalThis.fetch = fetchMock as unknown as typeof fetch;
});

const last = () => {
  const [url, init] = fetchMock.mock.calls[fetchMock.mock.calls.length - 1];
  return {
    path: (url as string).replace('https://api.test/v1', ''),
    method: (init as RequestInit).method,
    body: (init as RequestInit).body ? JSON.parse((init as RequestInit).body as string) : undefined,
    key: ((init as RequestInit).headers as Record<string, string>)['Idempotency-Key'],
  };
};

describe('«Vive la experiencia Rial»: rutas y cuerpos (guía del 30/11)', () => {
  it.each<[string, () => Promise<unknown>, string, string, unknown]>([
    ['marca', () => api.appApi.branding(), 'GET', '/app/branding', undefined],
    [
      'promociones del inicio (por defecto)',
      () => api.appApi.promotions(),
      'GET',
      '/app/promotions?placement=home',
      undefined,
    ],
    [
      'promociones de bienvenida',
      () => api.appApi.promotions('onboarding'),
      'GET',
      '/app/promotions?placement=onboarding',
      undefined,
    ],
    ['opciones de pago', () => api.appApi.paymentOptions(), 'GET', '/app/payment-options', undefined],
    [
      'opciones de pago de un mes',
      () => api.appApi.paymentOptions('2026-12'),
      'GET',
      '/app/payment-options?month=2026-12',
      undefined,
    ],
    [
      'movimientos filtrados',
      () => api.appApi.movements({ type: 'paid', month: '2026-11', limit: 20, offset: 0 }),
      'GET',
      '/app/movements?type=paid&month=2026-11&limit=20&offset=0',
      undefined,
    ],
    ['movimientos sin filtros', () => api.appApi.movements(), 'GET', '/app/movements', undefined],
    [
      'calendario con rango',
      () => api.appApi.installments({ from: '2026-11-01', to: '2026-12-31' }),
      'GET',
      '/app/installments?from=2026-11-01&to=2026-12-31',
      undefined,
    ],
    ['cuentas de cobro', () => api.appApi.payoutAccounts(), 'GET', '/app/payout-accounts', undefined],
    [
      'agregar cuenta',
      () =>
        api.appApi.addPayoutAccount({
          bank_code: '0134',
          phone: '0414-1234567',
          national_id: 'V1',
          current_password: 'x',
        }),
      'POST',
      '/app/payout-accounts',
      { bank_code: '0134', phone: '0414-1234567', national_id: 'V1', current_password: 'x' },
    ],
    [
      'cuenta principal (id escapado)',
      () => api.appApi.makePrimaryPayoutAccount('a/b', 'x'),
      'POST',
      '/app/payout-accounts/a%2Fb/make-primary',
      { current_password: 'x' },
    ],
    [
      'eliminar cuenta',
      () => api.appApi.removePayoutAccount('acc', 'x'),
      'POST',
      '/app/payout-accounts/acc/remove',
      { current_password: 'x' },
    ],
    [
      'pedir un cambio sin nota',
      () => api.appApi.requestDataChange('phone', '0414-5556677'),
      'POST',
      '/app/data-change-requests',
      { field: 'phone', requested_value: '0414-5556677' },
    ],
    [
      'pedir un cambio con nota',
      () => api.appApi.requestDataChange('email', 'a@b.com', 'Cambié de correo'),
      'POST',
      '/app/data-change-requests',
      { field: 'email', requested_value: 'a@b.com', note: 'Cambié de correo' },
    ],
    [
      'cancelar solicitud',
      () => api.appApi.cancelDataChange('dcr-1'),
      'POST',
      '/app/data-change-requests/dcr-1/cancel',
      undefined,
    ],
  ])('%s', async (_name, call, method, path, body) => {
    fetchMock.mockResolvedValue(res(200, {}));
    await call();
    expect(last()).toMatchObject({ method, path, body });
  });

  it('el pago único manda Idempotency-Key y SOLO el monto en Bs', async () => {
    fetchMock.mockResolvedValue(res(200, { id: 'p1' }));
    await api.appApi.pay({
      amount_bs: '5314.20',
      reference: '615440',
      payment_date: '2026-11-30',
      payer_bank_code: '0134',
      payer_account: '0414-1234567',
    });
    expect(last()).toMatchObject({ method: 'POST', path: '/app/payments', key: expect.any(String) });
    expect(last().body).toEqual({
      amount_bs: '5314.20',
      reference: '615440',
      payment_date: '2026-11-30',
      payer_bank_code: '0134',
      payer_account: '0414-1234567',
    });
  });

  it('el abono a un crédito acepta amount_bs', async () => {
    fetchMock.mockResolvedValue(res(200, {}));
    await api.appApi.reportPayment('L1', {
      amount_bs: '385.00',
      reference: 'R9',
      payment_date: '2026-11-30',
      payer_bank_code: '0102',
      payer_account: '04141234567',
    });
    expect(last()).toMatchObject({ path: '/app/loans/L1/payments', key: expect.any(String) });
    expect(last().body.amount_bs).toBe('385.00');
    expect(last().body.amount_usd).toBeUndefined();
  });

  it('la lista de solicitudes acepta respuesta plana o paginada', async () => {
    fetchMock.mockResolvedValueOnce(res(200, [{ id: 'a' }]));
    await expect(api.appApi.dataChangeRequests()).resolves.toEqual([{ id: 'a' }]);
    fetchMock.mockResolvedValueOnce(res(200, { items: [{ id: 'b' }], total: 1, limit: 50, offset: 0 }));
    await expect(api.appApi.dataChangeRequests()).resolves.toEqual([{ id: 'b' }]);
  });
});
