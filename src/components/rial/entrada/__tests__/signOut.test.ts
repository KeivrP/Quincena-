const mockCalls: string[] = [];
let mockParks = false;
let mockSession: { refreshToken: string } | null = { refreshToken: 'r1' };
let mockSupported = true;
let mockEnabled = false;

jest.mock('../../../../api/endpoints', () => ({
  authApi: {
    logout: jest.fn(async (rt: string) => {
      mockCalls.push(`logout:${rt}`);
    }),
  },
}));
jest.mock('../../../../api/tokens', () => ({
  loadSession: jest.fn(async () => mockSession),
  clearSession: jest.fn(async () => {
    mockCalls.push('clearSession');
  }),
}));
jest.mock('../../../../lib/branding', () => ({
  syncBranding: jest.fn(async (b: unknown) => {
    mockCalls.push(`syncBranding:${b === null ? 'null' : 'x'}`);
    return null;
  }),
  cacheOnboardingPromotions: jest.fn(async (p: unknown[]) => {
    mockCalls.push(`promos:${p.length}`);
    return [];
  }),
}));
jest.mock('../../../../security/biometricLogin', () => ({
  parkSession: jest.fn(async () => {
    mockCalls.push('park');
    return mockParks;
  }),
  disable: jest.fn(async () => {
    mockCalls.push('bioDisable');
  }),
  isSupported: jest.fn(() => mockSupported),
  isEnabled: jest.fn(async () => mockEnabled),
}));

import { markBiometricsOffered, shouldOfferBiometrics } from '../biometricOffer';
import { rememberTemporaryPassword, temporaryPassword } from '../pendingActivation';
import { signOutFlow, wantsForget } from '../signOutFlow';

beforeEach(() => {
  mockCalls.length = 0;
  mockParks = false;
  mockSession = { refreshToken: 'r1' };
});

describe('contrato de signOut', () => {
  it('«Cerrar sesión» con la huella activa: estaciona la sesión y NO la revoca', async () => {
    mockParks = true;
    await expect(signOutFlow()).resolves.toBe('parked');
    expect(mockCalls).toEqual(['park']);
  });

  it('«Cerrar sesión» sin huella (o si no se pudo estacionar): logout normal', async () => {
    await expect(signOutFlow()).resolves.toBe('revoked');
    expect(mockCalls).toEqual(['park', 'logout:r1', 'clearSession']);
  });

  it('«Cerrar sesión en este teléfono»: SIEMPRE revoca, apaga la huella y borra la marca', async () => {
    mockParks = true;
    await expect(signOutFlow({ forget: true })).resolves.toBe('revoked');
    expect(mockCalls).toEqual(['logout:r1', 'clearSession', 'bioDisable', 'syncBranding:null', 'promos:0']);
  });

  it('si el servidor no responde, igual se cierra localmente', async () => {
    const { authApi } = jest.requireMock('../../../../api/endpoints');
    authApi.logout.mockRejectedValueOnce(new Error('sin red'));
    await expect(signOutFlow()).resolves.toBe('revoked');
    expect(mockCalls).toContain('clearSession');
  });

  it('usado como callback de un botón (recibe el evento), no olvida el teléfono', () => {
    expect(wantsForget({ nativeEvent: {} })).toBe(false);
    expect(wantsForget(undefined)).toBe(false);
    expect(wantsForget('Salir')).toBe(false);
    expect(wantsForget({ forget: true })).toBe(true);
  });

  it('borra la contraseña temporal de la memoria', async () => {
    rememberTemporaryPassword('Temporal123');
    await signOutFlow();
    expect(temporaryPassword()).toBeNull();
  });
});

describe('oferta de entrar con huella (una sola vez)', () => {
  beforeEach(() => {
    mockSupported = true;
    mockEnabled = false;
  });

  it('se ofrece una vez y no vuelve a aparecer', async () => {
    expect(await shouldOfferBiometrics()).toBe(true);
    await markBiometricsOffered();
    expect(await shouldOfferBiometrics()).toBe(false);
  });

  it('no se ofrece si el teléfono no lo permite o ya está activa', async () => {
    const { secureStorage } = require('../../../../lib/storage');
    await secureStorage.remove('xc.bio.offered');
    mockSupported = false;
    expect(await shouldOfferBiometrics()).toBe(false);
    mockSupported = true;
    mockEnabled = true;
    expect(await shouldOfferBiometrics()).toBe(false);
  });
});
