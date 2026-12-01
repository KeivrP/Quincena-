import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';
import { request } from '../api/client';
import { clearSession, loadSession, saveSession, type StoredSession } from '../api/tokens';
import type { TokenPair } from '../api/types';
import { secureStorage } from '../lib/storage';

/**
 * Entrar con huella (decisión D4 del plan). Nunca se guarda la contraseña.
 *
 * El refresh token es de UN solo uso: cambia en cada renovación y reusar uno gastado hace que el
 * servidor revoque la sesión. Por eso no se guarda una copia fija:
 *
 * 1. Mientras hay sesión, el token vive solo en el almacén normal (`api/tokens`).
 * 2. Al cerrar sesión con la huella activada, `parkSession()` mueve ESE token al llavero protegido con
 *    biometría (`requireAuthentication`) y NO llama a `/auth/logout`: la sesión del servidor queda viva
 *    hasta su tope de 30 días. En Android, guardarlo pide la huella una vez.
 * 3. `signInWithBiometrics()` lo lee (pide la huella), lo canjea UNA vez en `/auth/refresh`, guarda el
 *    par nuevo y borra el estacionado (ya está gastado).
 *
 * Si cambian las huellas del teléfono, el sistema invalida la llave: la lectura da `null` y la opción
 * se apaga sola. Para cerrar de verdad la sesión en el servidor (p. ej. «Cerrar sesión en este
 * teléfono»), se usa el logout normal, que no estaciona nada.
 */

const PARKED_KEY = 'xc.bio.refresh';
const ENABLED_KEY = 'xc.bio.enabled';
const EMAIL_KEY = 'xc.bio.email';

const isNative = Platform.OS === 'android' || Platform.OS === 'ios';

const protectedOptions = (prompt: string): SecureStore.SecureStoreOptions => ({
  requireAuthentication: true,
  authenticationPrompt: prompt,
  keychainAccessible: SecureStore.WHEN_PASSCODE_SET_THIS_DEVICE_ONLY,
});

export type BiometricSignInResult =
  | { status: 'signed_in'; session: StoredSession }
  /** No había sesión estacionada, o el sistema la invalidó (cambio de huellas). La opción se apagó. */
  | { status: 'unavailable' }
  /** El usuario canceló o falló la huella: no se cambia nada. */
  | { status: 'cancelled' }
  /** El servidor ya no acepta la sesión (vencida o revocada). La opción se apagó. */
  | { status: 'expired' };

/** El teléfono puede guardar datos protegidos con biometría. */
export function isSupported(): boolean {
  if (!isNative) return false;
  try {
    return SecureStore.canUseBiometricAuthentication();
  } catch {
    return false;
  }
}

export async function isEnabled(): Promise<boolean> {
  return (await secureStorage.get(ENABLED_KEY)) === '1';
}

/** Correo de la cuenta con la huella activada, para mostrar «Entrar con huella» en Login. */
export async function enabledEmail(): Promise<string | null> {
  return (await isEnabled()) ? secureStorage.get(EMAIL_KEY) : null;
}

/** Activa la opción para esta cuenta. El token se estaciona recién al cerrar sesión. */
export async function enable(email: string): Promise<void> {
  if (!isSupported()) throw new Error('Este teléfono no permite entrar con huella.');
  await secureStorage.set(ENABLED_KEY, '1');
  await secureStorage.set(EMAIL_KEY, email);
}

/** Apaga la opción y borra la sesión estacionada, si hay. */
export async function disable(): Promise<void> {
  await secureStorage.remove(ENABLED_KEY);
  await secureStorage.remove(EMAIL_KEY);
  if (isNative) await SecureStore.deleteItemAsync(PARKED_KEY).catch(() => undefined);
}

/**
 * Al cerrar sesión con la huella activada: guarda el refresh token ACTUAL detrás de la biometría y
 * borra la sesión local, sin revocarla en el servidor. Devuelve false si no se pudo (opción apagada,
 * sin sesión o huella cancelada): entonces quien llama hace el logout normal.
 */
export async function parkSession(): Promise<boolean> {
  if (!isNative || !(await isEnabled())) return false;
  const session = await loadSession();
  if (!session) return false;
  try {
    await SecureStore.setItemAsync(
      PARKED_KEY,
      session.refreshToken,
      protectedOptions('Confirma con tu huella para entrar así la próxima vez'),
    );
  } catch {
    return false;
  }
  await clearSession();
  return true;
}

/** Lee la sesión estacionada (pide la huella) y la canjea por un par nuevo. */
export async function signInWithBiometrics(): Promise<BiometricSignInResult> {
  if (!isNative || !(await isEnabled())) return { status: 'unavailable' };
  let refreshToken: string | null;
  try {
    refreshToken = await SecureStore.getItemAsync(PARKED_KEY, protectedOptions('Entra a Rial ½ con tu huella'));
  } catch {
    return { status: 'cancelled' };
  }
  if (!refreshToken) {
    // No había nada estacionado, o el sistema invalidó la llave al cambiar las huellas
    await disable();
    return { status: 'unavailable' };
  }
  try {
    const pair = await request<TokenPair>('/auth/refresh', {
      method: 'POST',
      auth: false,
      body: { refresh_token: refreshToken },
    });
    const session = await saveSession(pair);
    // Ya se gastó: no se puede volver a usar
    await SecureStore.deleteItemAsync(PARKED_KEY).catch(() => undefined);
    return { status: 'signed_in', session };
  } catch (e) {
    const status = (e as { status?: number })?.status;
    // Sin red o servidor caído: el token no se llegó a canjear y sigue estacionado para reintentar.
    if (status === 0 || (typeof status === 'number' && (status >= 500 || status === 429)))
      return { status: 'cancelled' };
    // El servidor lo rechazó (sesión vencida o revocada): se apaga la opción.
    await disable();
    return { status: 'expired' };
  }
}
