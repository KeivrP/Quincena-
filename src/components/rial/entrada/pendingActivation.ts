/**
 * Contraseña temporal de la activación, SOLO en memoria (nunca en disco, en la URL ni en logs).
 *
 * «Activar mi cuenta» inicia sesión con la contraseña temporal del correo; el paso 1 la necesita
 * como `current_password` para crear la nueva, sin volver a pedirla («Contraseña temporal
 * verificada»). Se borra apenas se crea la contraseña nueva o se cierra la sesión. Si la app se
 * cerró en medio, el paso 1 la pide de nuevo.
 */
let temporary: string | null = null;

export function rememberTemporaryPassword(value: string): void {
  temporary = value;
}

/** La temporal guardada, o `null` si hay que pedirla. */
export function temporaryPassword(): string | null {
  return temporary;
}

export function forgetTemporaryPassword(): void {
  temporary = null;
}
