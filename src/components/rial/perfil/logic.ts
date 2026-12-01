import { ApiError, messageFor } from '../../../api/errors';
import type { DataChangeField, DataChangeStatus } from '../../../api/types';

/** Lógica pura de Perfil: errores de cuentas de cobro (guía Rial §5) y de «Pedir un cambio» (§6). */

export const FIELD_LABEL: Record<DataChangeField, string> = {
  full_name: 'Nombre',
  phone: 'Teléfono',
  email: 'Correo',
};

/** Estado de una solicitud con el tono del prototipo (chip). */
export const STATUS_VIEW: Record<
  DataChangeStatus,
  { label: string; tone: 'warning' | 'success' | 'danger' | 'muted' }
> = {
  pending: { label: 'En revisión', tone: 'warning' },
  approved: { label: 'Aprobado', tone: 'success' },
  rejected: { label: 'Rechazado', tone: 'danger' },
  cancelled: { label: 'Retirado', tone: 'muted' },
};

/**
 * Error de agregar, cambiar la principal o eliminar una cuenta. La contraseña va en su campo; el
 * resto, como aviso de la pantalla.
 */
export function accountErrorView(e: unknown): {
  password?: string;
  message?: string;
  field?: 'national_id' | 'phone' | 'bank';
} {
  if (!(e instanceof ApiError)) return { message: messageFor(e) };
  const pw = e.fieldError('current_password');
  if (pw) {
    return {
      password: pw.type === 'invalid_current_password' ? 'La contraseña no es correcta.' : 'Escribe tu contraseña.',
    };
  }
  if (e.fieldError('national_id')) {
    return { message: 'La cuenta tiene que estar a tu nombre, con tu cédula.', field: 'national_id' };
  }
  const phone = e.fieldError('phone');
  if (phone) return { message: phone.msg, field: 'phone' };
  if (e.fieldError('bank_code')) return { message: 'Elige un banco de la lista.', field: 'bank' };
  return { message: messageFor(e) };
}

/** Error de «Pedir un cambio»: el valor inválido va en su campo; el resto, como aviso. */
export function changeErrorView(e: unknown): { value?: string; message?: string } {
  if (!(e instanceof ApiError)) return { message: messageFor(e) };
  const v = e.fieldError('requested_value');
  if (v) return { value: v.msg };
  return { message: messageFor(e) };
}

/** Valida el valor pedido antes de enviarlo (el backend vuelve a validar y normaliza). */
export function changeValueError(field: DataChangeField, value: string): string | undefined {
  const v = value.trim();
  if (field === 'full_name') {
    if (v.split(/\s+/).filter(Boolean).length < 2) return 'Escribe tu nombre y apellido.';
    if (v.length > 120) return 'El nombre es muy largo.';
    return undefined;
  }
  if (field === 'email') {
    return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v) ? undefined : 'Escribe un correo válido.';
  }
  return undefined;
}
