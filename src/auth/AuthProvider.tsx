import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { router } from 'expo-router';
import { onPasswordChangeRequired, onSessionExpired } from '../api/client';
import { authApi, appApi } from '../api/endpoints';
import { ApiError } from '../api/errors';
import { clearSession, loadSession, saveSession } from '../api/tokens';
import type { Profile } from '../api/types';
import { forgetTemporaryPassword } from '../components/rial/entrada/pendingActivation';
import { signOutFlow, wantsForget, type SignOutOptions } from '../components/rial/entrada/signOutFlow';
import { cacheOnboardingPromotions, cachedBranding, syncBranding, type CachedBranding } from '../lib/branding';
import { secureStorage } from '../lib/storage';
import * as biometricLogin from '../security/biometricLogin';
import type { SessionOrigin } from '../security/inactivity';

type Status = 'loading' | 'signedOut' | 'signedIn';

/**
 * Cerrar sesión (contrato para Perfil y el resto de la app):
 *
 * - `signOut()`: «Cerrar sesión». Con la huella activa, la sesión se ESTACIONA detrás de la biometría
 *   (`biometricLogin.parkSession`) para volver con «Entrar con huella»; sin huella, o si no se pudo
 *   estacionar, hace el logout normal (`/auth/logout`).
 * - `signOut({ forget: true })`: «Cerrar sesión en este teléfono». SIEMPRE revoca la sesión en el
 *   servidor, apaga la huella y borra la marca y las promociones guardadas.
 */
export type { SignOutOptions };

export type BiometricSignInStatus = 'signed_in' | 'cancelled' | 'unavailable' | 'expired';

interface AuthState {
  status: Status;
  profile: Profile | null;
  mustChangePassword: boolean;
  /** Cómo empezó la sesión actual (ver security/inactivity.ts). */
  sessionOrigin: SessionOrigin;
  /** Marca de la empresa guardada en el teléfono (logo e isotipo como archivos locales). */
  brand: CachedBranding | null;
  /** Devuelve si el servidor exige cambiar la contraseña (activación con la temporal). */
  signIn(email: string, password: string): Promise<{ mustChangePassword: boolean }>;
  /** «Entrar con huella»: canjea la sesión estacionada. Solo `signed_in` deja la sesión abierta. */
  signInWithBiometrics(): Promise<BiometricSignInStatus>;
  signOut(options?: SignOutOptions): Promise<void>;
  refreshProfile(): Promise<Profile | null>;
  passwordChanged(): Promise<void>;
}

const MUST_CHANGE_KEY = 'xc.mustChange';
const Ctx = createContext<AuthState | null>(null);

/** Error de login para una cuenta que no es de trabajador (guía §4.1: "Solo para trabajadores"). */
export const notEmployeeError = () =>
  new ApiError(403, {
    title: 'Solo para trabajadores',
    status: 403,
    code: 'permission_denied',
    detail: 'Esta app es solo para trabajadores.',
    extra: { reason: 'not_employee' },
  });

export function AuthProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<Status>('loading');
  const [profile, setProfile] = useState<Profile | null>(null);
  const [mustChangePassword, setMustChange] = useState(false);
  const [sessionOrigin, setSessionOrigin] = useState<SessionOrigin>('restored');
  const [brand, setBrand] = useState<CachedBranding | null>(() => cachedBranding());

  /**
   * Pone al día la marca de la empresa y las promociones de bienvenida para las pantallas de antes
   * del login (decisión D3). Las promociones exigen la contraseña ya cambiada. Nunca bloquea ni
   * falla: si no hay red, queda lo guardado.
   */
  const syncBrandAssets = useCallback((p: Profile, must: boolean) => {
    syncBranding(p.branding)
      .then(setBrand)
      .catch(() => undefined);
    if (!must)
      appApi
        .promotions('onboarding')
        .then(cacheOnboardingPromotions)
        .catch(() => undefined);
  }, []);

  const refreshProfile = useCallback(async () => {
    const p = await appApi.profile();
    setProfile(p);
    return p;
  }, []);

  const setMust = useCallback(async (must: boolean) => {
    await secureStorage.set(MUST_CHANGE_KEY, must ? '1' : '0');
    setMustChange(must);
  }, []);

  // Arranque (guía §5.1): tokens → /auth/me (rol y must_change_password) → /app/profile.
  useEffect(() => {
    (async () => {
      const s = await loadSession();
      if (!s) return setStatus('signedOut');
      setMustChange((await secureStorage.get(MUST_CHANGE_KEY)) === '1');
      try {
        const me = await authApi.me();
        if (me.role !== 'employee') {
          await clearSession();
          return setStatus('signedOut');
        }
        await setMust(me.must_change_password);
        const p = await refreshProfile();
        syncBrandAssets(p, me.must_change_password);
        setStatus('signedIn');
      } catch {
        // Sin red al abrir: si hay sesión guardada seguimos; la pantalla mostrará el error.
        setStatus((await loadSession()) ? 'signedIn' : 'signedOut');
      }
    })();
  }, [refreshProfile, setMust, syncBrandAssets]);

  useEffect(
    () =>
      onSessionExpired(() => {
        forgetTemporaryPassword();
        setProfile(null);
        setStatus('signedOut');
      }),
    [],
  );

  // Red de seguridad: el servidor exige cambiar la contraseña temporal (403 password_change_required).
  useEffect(
    () =>
      onPasswordChangeRequired(() => {
        setMust(true).then(() => router.replace('/onboarding/change-password'));
      }),
    [setMust],
  );

  /** Lo común a los dos inicios de sesión, una vez guardados los tokens. */
  const finishSignIn = useCallback(
    async (refreshToken: string | undefined) => {
      // El login NO trae must_change_password ni el rol: salen de /auth/me (guía §4.1).
      const me = await authApi.me();
      if (me.role !== 'employee') {
        try {
          await authApi.logout(refreshToken ?? '');
        } catch {
          // igual se cierra localmente
        }
        await clearSession();
        throw notEmployeeError();
      }
      await setMust(me.must_change_password);
      const p = await refreshProfile();
      syncBrandAssets(p, me.must_change_password);
      setSessionOrigin('login');
      setStatus('signedIn');
      return { mustChangePassword: me.must_change_password };
    },
    [refreshProfile, setMust, syncBrandAssets],
  );

  const signIn = useCallback(
    async (email: string, password: string) => {
      const pair = await authApi.login(email.trim().toLowerCase(), password);
      await saveSession(pair);
      return finishSignIn(pair.refresh_token ?? undefined);
    },
    [finishSignIn],
  );

  const signInWithBiometrics = useCallback(async (): Promise<BiometricSignInStatus> => {
    const result = await biometricLogin.signInWithBiometrics();
    if (result.status !== 'signed_in') return result.status;
    await finishSignIn(result.session.refreshToken);
    return 'signed_in';
  }, [finishSignIn]);

  const signOut = useCallback(async (options?: SignOutOptions) => {
    await signOutFlow(options);
    if (wantsForget(options)) setBrand(null);
    await secureStorage.remove(MUST_CHANGE_KEY);
    setProfile(null);
    setStatus('signedOut');
  }, []);

  const passwordChanged = useCallback(async () => {
    await setMust(false);
    const p = await refreshProfile();
    syncBrandAssets(p, false);
  }, [refreshProfile, setMust, syncBrandAssets]);

  const value = useMemo(
    () => ({
      status,
      profile,
      mustChangePassword,
      sessionOrigin,
      brand,
      signIn,
      signInWithBiometrics,
      signOut,
      refreshProfile,
      passwordChanged,
    }),
    [
      status,
      profile,
      mustChangePassword,
      sessionOrigin,
      brand,
      signIn,
      signInWithBiometrics,
      signOut,
      refreshProfile,
      passwordChanged,
    ],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useAuth(): AuthState {
  const v = useContext(Ctx);
  if (!v) throw new Error('useAuth fuera de AuthProvider');
  return v;
}

/** Siguiente paso obligatorio del onboarding, o null si ya puede usar la app. */
export function nextOnboardingStep(profile: Profile | null, mustChange: boolean) {
  if (mustChange) return '/onboarding/change-password' as const;
  if (profile && !profile.credit_agreement_signed) return '/onboarding/contract' as const;
  if (profile && !profile.payout_registered) return '/onboarding/payout' as const;
  return null;
}
