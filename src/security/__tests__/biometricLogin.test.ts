import { jwt, res, secureStore } from '../../api/__tests__/helpers';

jest.mock('../../api/config', () => ({
  API_BASE_URL: 'https://api.test/v1',
  USE_MOCK: false,
  DEFAULT_TIMEOUT_MS: 20_000,
  REFRESH_MARGIN_MS: 30_000,
}));

let bio: typeof import('../biometricLogin');
let tokens: typeof import('../../api/tokens');
let fetchMock: jest.Mock;
let SecureStore: { getItemAsync: jest.Mock; setItemAsync: jest.Mock };

beforeEach(() => {
  jest.resetModules();
  secureStore().clear();
  SecureStore = jest.requireMock('expo-secure-store');
  SecureStore.getItemAsync.mockClear();
  SecureStore.setItemAsync.mockClear();
  bio = require('../biometricLogin');
  tokens = require('../../api/tokens');
  fetchMock = jest.fn();
  globalThis.fetch = fetchMock as unknown as typeof fetch;
});

const PARKED = 'xc.bio.refresh';

describe('entrar con huella', () => {
  it('apagado por defecto; activar guarda solo la bandera y el correo, nunca la contraseña', async () => {
    expect(await bio.isEnabled()).toBe(false);
    await bio.enable('ana@empresa.com');
    expect(await bio.isEnabled()).toBe(true);
    expect(await bio.enabledEmail()).toBe('ana@empresa.com');
    expect([...secureStore().keys()]).not.toContain(PARKED);
    expect([...secureStore().values()].join()).not.toMatch(/Clave|password/i);
  });

  it('al cerrar sesión estaciona el refresh ACTUAL detrás de la biometría y borra la sesión local', async () => {
    await bio.enable('ana@empresa.com');
    await tokens.saveSession({ access_token: jwt(600), refresh_token: 'refresh-vivo', token_type: 'bearer' });
    expect(await bio.parkSession()).toBe(true);
    expect(secureStore().get(PARKED)).toBe('refresh-vivo');
    const [, , options] = SecureStore.setItemAsync.mock.calls.find(([k]) => k === PARKED)!;
    expect(options).toMatchObject({
      requireAuthentication: true,
      keychainAccessible: 'WHEN_PASSCODE_SET_THIS_DEVICE_ONLY',
    });
    expect(await tokens.loadSession()).toBeNull();
  });

  it('sin la opción activada no estaciona nada (el logout normal sigue su curso)', async () => {
    await tokens.saveSession({ access_token: jwt(600), refresh_token: 'r', token_type: 'bearer' });
    expect(await bio.parkSession()).toBe(false);
    expect(await tokens.loadSession()).not.toBeNull();
  });

  it('canjea el token estacionado UNA vez y guarda el par nuevo', async () => {
    await bio.enable('ana@empresa.com');
    secureStore().set(PARKED, 'refresh-vivo');
    fetchMock.mockResolvedValue(
      res(200, { access_token: jwt(600), refresh_token: 'refresh-nuevo', token_type: 'bearer' }),
    );
    const r = await bio.signInWithBiometrics();
    expect(r.status).toBe('signed_in');
    expect(JSON.parse((fetchMock.mock.calls[0][1] as RequestInit).body as string)).toEqual({
      refresh_token: 'refresh-vivo',
    });
    expect((await tokens.loadSession())?.refreshToken).toBe('refresh-nuevo');
    expect(secureStore().has(PARKED)).toBe(false);
    expect(await bio.isEnabled()).toBe(true);
  });

  it('si el sistema invalidó la llave (cambio de huellas) se apaga sola', async () => {
    await bio.enable('ana@empresa.com');
    expect(await bio.signInWithBiometrics()).toEqual({ status: 'unavailable' });
    expect(await bio.isEnabled()).toBe(false);
  });

  it('huella cancelada: no cambia nada', async () => {
    await bio.enable('ana@empresa.com');
    secureStore().set(PARKED, 'refresh-vivo');
    const original = SecureStore.getItemAsync.getMockImplementation()!;
    SecureStore.getItemAsync.mockImplementation(async (k: string) => {
      if (k === PARKED) throw new Error('User canceled the authentication');
      return original(k);
    });
    expect(await bio.signInWithBiometrics()).toEqual({ status: 'cancelled' });
    expect(secureStore().get(PARKED)).toBe('refresh-vivo');
    expect(await bio.isEnabled()).toBe(true);
    SecureStore.getItemAsync.mockImplementation(original);
  });

  it('sesión revocada en el servidor: se apaga y se borra', async () => {
    await bio.enable('ana@empresa.com');
    secureStore().set(PARKED, 'refresh-viejo');
    fetchMock.mockResolvedValue(res(401, { code: 'unauthorized', extra: { reason: 'session_revoked' } }));
    expect(await bio.signInWithBiometrics()).toEqual({ status: 'expired' });
    expect(secureStore().has(PARKED)).toBe(false);
    expect(await bio.isEnabled()).toBe(false);
  });

  it('sin red: el token no se gastó y sigue estacionado', async () => {
    await bio.enable('ana@empresa.com');
    secureStore().set(PARKED, 'refresh-vivo');
    fetchMock.mockRejectedValue(new TypeError('Network request failed'));
    expect(await bio.signInWithBiometrics()).toEqual({ status: 'cancelled' });
    expect(secureStore().get(PARKED)).toBe('refresh-vivo');
  });

  it('desactivar borra la bandera y la sesión estacionada', async () => {
    await bio.enable('ana@empresa.com');
    secureStore().set(PARKED, 'refresh-vivo');
    await bio.disable();
    expect(await bio.isEnabled()).toBe(false);
    expect(secureStore().has(PARKED)).toBe(false);
  });
});
