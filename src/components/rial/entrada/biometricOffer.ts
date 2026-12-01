import { secureStorage } from '../../../lib/storage';
import * as biometricLogin from '../../../security/biometricLogin';

const OFFERED_KEY = 'xc.bio.offered';

/**
 * Después del primer login con contraseña se ofrece UNA sola vez «¿Entrar con tu huella la próxima
 * vez?», si el teléfono lo permite y todavía no está activada. Se ofrece una vez por teléfono, la
 * acepte o no; después se activa o apaga desde Perfil.
 */
export async function shouldOfferBiometrics(): Promise<boolean> {
  if (!biometricLogin.isSupported()) return false;
  if (await biometricLogin.isEnabled()) return false;
  return (await secureStorage.get(OFFERED_KEY)) !== '1';
}

export async function markBiometricsOffered(): Promise<void> {
  await secureStorage.set(OFFERED_KEY, '1');
}
