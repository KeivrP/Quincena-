import { authApi } from '../../../api/endpoints';
import { clearSession, loadSession } from '../../../api/tokens';
import { cacheOnboardingPromotions, syncBranding } from '../../../lib/branding';
import * as biometricLogin from '../../../security/biometricLogin';
import { forgetTemporaryPassword } from './pendingActivation';

export interface SignOutOptions {
  /** «Cerrar sesión en este teléfono»: revoca en el servidor, apaga la huella y borra la marca. */
  forget?: boolean;
}

/** `signOut` puede llegar como callback de un botón (recibe el evento): solo cuenta `{ forget: true }`. */
export function wantsForget(options: unknown): boolean {
  return typeof options === 'object' && options !== null && (options as SignOutOptions).forget === true;
}

export type SignOutResult = 'parked' | 'revoked';

/**
 * Lo que pasa en el teléfono y en el servidor al cerrar sesión (el estado de React lo actualiza
 * `AuthProvider`):
 *
 * - Sin `forget` y con la huella activa: la sesión se ESTACIONA detrás de la biometría
 *   (`parkSession`), sin revocarla, para volver con «Entrar con huella». Si no se pudo (huella
 *   cancelada), cae al logout normal.
 * - Sin huella, o con `forget`: `/auth/logout` (aunque falle la red, se cierra localmente).
 * - Con `forget`, además: se apaga la huella y se borran la marca y las promociones guardadas.
 */
export async function signOutFlow(options?: unknown): Promise<SignOutResult> {
  const forget = wantsForget(options);
  forgetTemporaryPassword();
  const parked = !forget && (await biometricLogin.parkSession());
  if (!parked) {
    const s = await loadSession();
    try {
      if (s) await authApi.logout(s.refreshToken);
    } catch {
      // Cerramos localmente aunque el servidor no responda (guía §4.3).
    }
    await clearSession();
  }
  if (forget) {
    await biometricLogin.disable();
    await syncBranding(null).catch(() => null);
    await cacheOnboardingPromotions([]).catch(() => null);
  }
  return parked ? 'parked' : 'revoked';
}
