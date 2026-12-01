import type { CachedPromotion } from '../../../lib/branding';
import { toBig } from '../../../lib/money';
import { hasWeakDigitRun, MOBILE_PREFIXES } from '../../../lib/validators';

/**
 * Lógica pura de la entrada (bienvenida, login y activación), sin React, para poder probarla.
 * Textos y reglas copiados del prototipo «Vive la experiencia Rial».
 */

// ---------- Contraseña: reglas en vivo (INFO.reg, informe de QA D6/D7) ----------

export type RuleState = 'ok' | 'fail' | 'idle';
export interface PasswordRule {
  text: string;
  state: RuleState;
}

/**
 * Las 6 reglas del prototipo, en su orden. `ok` en verde, `fail` en rojo (solo cuando ya hay algo
 * escrito) e `idle` en gris. «Sin 1111» y «Sin 1234 ni 4321» juntas son la misma regla del backend
 * (`hasWeakDigitRun`). Los espacios al inicio o al final solo aparecen cuando fallan: en rojo SOLO
 * lo que falla.
 */
export function passwordRules(pw: string): PasswordRule[] {
  const typed = pw.length > 0;
  const state = (ok: boolean): RuleState => (ok ? 'ok' : typed ? 'fail' : 'idle');
  const repeated = /(\d)\1{3}/.test(pw);
  const sequence = hasWeakDigitRun(pw) && !repeated;
  const rules: PasswordRule[] = [
    { text: '8 caracteres o más', state: state(pw.length >= 8 && pw.length <= 128) },
    { text: 'Una mayúscula', state: state(/[A-Z]/.test(pw)) },
    { text: 'Una minúscula', state: state(/[a-z]/.test(pw)) },
    { text: 'Un número', state: state(/\d/.test(pw)) },
    { text: 'Sin 1111', state: typed ? state(!repeated) : 'idle' },
    { text: 'Sin 1234 ni 4321', state: typed ? state(!sequence) : 'idle' },
  ];
  if (typed && pw !== pw.trim()) rules.push({ text: 'Sin espacios al inicio ni al final', state: 'fail' });
  return rules;
}

/** Cumple todas las reglas (las mismas que valida el servidor). */
export function passwordValid(pw: string): boolean {
  return passwordRules(pw).every((r) => r.state === 'ok');
}

/**
 * Fuerza en 4 barras, con la fórmula del prototipo: 0 vacía, 1 si cumple hasta 3 reglas, 2 hasta
 * 5, 3 si cumple todas y 4 si además tiene 12 caracteres o más.
 */
export function passwordStrength(pw: string): 0 | 1 | 2 | 3 | 4 {
  if (!pw) return 0;
  const ok = passwordRules(pw).filter((r) => r.state === 'ok').length;
  if (ok <= 3) return 1;
  if (!passwordValid(pw)) return 2;
  return pw.length >= 12 ? 4 : 3;
}

// ---------- Teléfono de pago móvil: operadora a un toque + 7 dígitos ----------

export const OPERATORS = MOBILE_PREFIXES;

/** Solo dígitos, como máximo 7. */
export const cleanTel7 = (input: string) => input.replace(/\D/g, '').slice(0, 7);

/** «1234567» → «123.4567», como lo muestra el prototipo mientras se escribe. */
export function formatTel7(tel: string): string {
  return tel.length > 3 ? `${tel.slice(0, 3)}.${tel.slice(3)}` : tel;
}

/** Lo que se envía al servidor: «0414-1234567». `null` si todavía no está completo. */
export function composePhone(prefix: string, tel: string): string | null {
  return OPERATORS.includes(prefix) && /^\d{7}$/.test(tel) ? `${prefix}-${tel}` : null;
}

/** Ayuda bajo el campo: confirma dónde llega el dinero o dice qué falta. */
export function phoneHint(prefix: string, tel: string): string {
  return tel.length === 7
    ? `Recibirás tu dinero en ${prefix}-${tel.slice(0, 3)}.${tel.slice(3)}`
    : 'Elige la operadora y escribe los 7 dígitos.';
}

/** A la derecha del campo: ✓ completo, «N más» mientras falten dígitos. */
export function phoneMark(tel: string): string {
  if (tel.length === 7) return '✓';
  return tel ? `${7 - tel.length} más` : '';
}

/** Separa un teléfono guardado («584141234567» o «0414-1234567») en operadora y 7 dígitos. */
export function splitPhone(phone: string | null | undefined): { prefix: string; tel: string } {
  let d = (phone ?? '').replace(/\D/g, '');
  if (d.startsWith('58')) d = `0${d.slice(2)}`;
  const prefix = d.slice(0, 4);
  return OPERATORS.includes(prefix) ? { prefix, tel: d.slice(4, 11) } : { prefix: '0414', tel: '' };
}

// ---------- Cédula: «V-29.900.002» ----------

export function formatCedula(id: string | null | undefined): string {
  const raw = (id ?? '').toUpperCase().replace(/[^VEJGPC0-9]/g, '');
  const letter = /^[VEJGPC]/.test(raw) ? raw[0] : 'V';
  const digits = raw.replace(/\D/g, '');
  if (!digits) return '';
  return `${letter}-${digits.replace(/\B(?=(\d{3})+(?!\d))/g, '.')}`;
}

// ---------- Bancos: buscador ----------

const fold = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

/** Filtra por nombre (sin acentos) o por código. */
export function filterBanks<B extends { code: string; name: string }>(banks: B[], query: string): B[] {
  const q = fold(query.trim());
  if (!q) return banks;
  return banks.filter((b) => fold(b.name).includes(q) || b.code.includes(q));
}

// ---------- Bienvenida: 4 láminas (INFO.bienv, decisión D3) ----------

export type WelcomeSlide =
  | { kind: 'rial'; title: string; text: string }
  | { kind: 'promo'; promo: CachedPromotion }
  | { kind: 'start'; title: string; text: string };

/**
 * La 1 presenta Rial ½; la 2 y la 3 son las promociones de bienvenida guardadas en el último inicio
 * de sesión (sin API pública antes del login); la 4 cierra con «¡Empecemos!». Sin promociones
 * guardadas (primera instalación), solo quedan la 1 y la 4.
 */
export function welcomeSlides(promos: CachedPromotion[]): WelcomeSlide[] {
  return [
    {
      kind: 'rial',
      title: 'Tu adelanto de nómina, al instante',
      text: 'Usa tu línea sobre tu salario y recibe el dinero en tu pago móvil en segundos.',
    },
    ...promos.slice(0, 2).map((promo) => ({ kind: 'promo' as const, promo })),
    { kind: 'start', title: '¡Empecemos!', text: 'Entra o activa tu cuenta en menos de 2 minutos.' },
  ];
}

/** «Exclusivo {empresa}» o, si no se sabe la empresa, nada. */
export function exclusiveLabel(companyName: string | null | undefined): string | null {
  const name = companyName?.trim();
  return name ? `Exclusivo ${name}` : null;
}

// ---------- Activación: pasos ----------

export const ACTIVATION_STEPS = [
  { short: '1 · Contraseña', title: 'Crea tu contraseña', sub: 'Reemplaza la temporal' },
  { short: '2 · Contrato', title: 'Firma tu contrato', sub: 'Se firma una sola vez' },
  { short: '3 · Cobro', title: '¿Dónde recibes tu dinero?', sub: 'Tu pago móvil' },
] as const;

/** Puntos del contrato marco que se muestran antes de leerlo completo. */
export const CONTRACT_POINTS = [
  'Las cuotas se descuentan de tu nómina o las pagas por pago móvil.',
  'Ninguna cuota supera 1/3 de tu salario (LOTTT, art. 154).',
  'Firmas una sola vez; cada crédito nuevo usa este contrato.',
] as const;

// ---------- «¡Tu línea está lista!» ----------

/**
 * Cupo en bolívares a la tasa de hoy, redondeado hacia arriba al céntimo (la misma regla de los Bs
 * del backend). `null` si falta la tasa o el cupo.
 */
export function usdToBs(usd: string | null | undefined, rate: string | null | undefined): string | null {
  if (!usd || !rate) return null;
  try {
    const value = toBig(usd).times(toBig(rate));
    return value.round(2, 3 /* Big.roundUp */).toFixed(2);
  } catch {
    return null;
  }
}
