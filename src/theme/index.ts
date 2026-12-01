import type { TextStyle, ViewStyle } from 'react-native';

/**
 * Tokens de «Vive la experiencia Rial», copiados del prototipo (dirección de diseño, 30/11/2026).
 * La tarjeta de marca es el único elemento llamativo: todo lo demás es fondo claro, superficies
 * blancas y texto sobrio. Los nombres viejos (`primary`, `accent`, `navy`…) se conservan para que las
 * pantallas existentes sigan compilando; apuntan a los valores nuevos.
 */
export const palette = {
  /** Acción primaria, enlaces y selección. */
  azul: '#2556E2',
  azulProfundo: '#122F92',
  /** Chip seleccionado y fondos de aviso. */
  azulSuave: '#EEF3FF',
  /** Montos grandes y títulos. */
  tinta: '#081530',
  /** Texto normal. */
  texto: '#3A4356',
  /** Texto secundario. */
  apagado: '#626B7E',
  /** Bordes y separadores. */
  linea: '#DFE3EA',
  /** Bordes de campos. */
  lineaCampo: '#CFD6E4',
  /** Fondo de pantalla. */
  fondo: '#F3F5FA',
  /** Fondo de controles segmentados y pistas de barras. */
  fondoControl: '#EEF0F4',
  blanco: '#FFFFFF',
  /** Pagado, validado, al día. */
  verde: '#1EC795',
  verdeOscuro: '#0F8A63',
  verdeSuave: '#E3F8F0',
  /** Día de pago y «por vencer». */
  naranja: '#FFB05A',
  naranjaOscuro: '#A85D12',
  naranjaSuave: '#FFF0E1',
  rojo: '#DC3A4B',
  rojoTexto: '#B3261E',
  rojoLinea: '#F3C7CC',
  rojoSuave: '#FDECEE',
  /** Texto apagado sobre la tarjeta. */
  sobreTarjeta: '#CFE0FF',
} as const;

export const colors = {
  primary: palette.azul,
  primaryDark: palette.azulProfundo,
  primarySoft: palette.azulSuave,
  onPrimaryMuted: palette.sobreTarjeta,
  accent: palette.verde,
  accentDark: palette.verdeOscuro,
  accentSoft: palette.verdeSuave,
  navy: palette.tinta,
  navySoft: palette.azulProfundo,
  bg: palette.fondo,
  card: palette.blanco,
  /** Títulos y montos. Para el texto corrido, `body`. */
  text: palette.tinta,
  body: palette.texto,
  textMuted: palette.apagado,
  border: palette.linea,
  fieldBorder: palette.lineaCampo,
  track: palette.fondoControl,
  success: palette.verde,
  successDark: palette.verdeOscuro,
  successSoft: palette.verdeSuave,
  warning: palette.naranja,
  warningDark: palette.naranjaOscuro,
  warningSoft: palette.naranjaSuave,
  danger: palette.rojo,
  dangerText: palette.rojoTexto,
  dangerBorder: palette.rojoLinea,
  dangerSoft: palette.rojoSuave,
  white: palette.blanco,
};

/** Geist, una sola familia. 900 solo para el monto principal. */
export const fonts = {
  regular: 'Geist_400Regular',
  medium: 'Geist_500Medium',
  semibold: 'Geist_600SemiBold',
  bold: 'Geist_700Bold',
  extrabold: 'Geist_800ExtraBold',
  black: 'Geist_900Black',
};

/** Escala del prototipo: 12,5 / 13 / 14 (cuerpo) / 15 / 18 / 20 / 24; el monto grande aparte. */
export const type = {
  caption: 12.5,
  small: 13,
  body: 14,
  button: 15,
  title: 18,
  heading: 20,
  display: 24,
};

/** Montos: cifras tabulares e interletrado negativo (−0,02 a −0,03 em). */
export const amountText = (size: number): TextStyle => ({
  fontVariant: ['tabular-nums'],
  letterSpacing: -0.03 * size,
});

/**
 * Radios con jerarquía:
 * - `pill` (999): píldoras y chips;
 * - `sheet` (22): tarjeta de marca y hojas inferiores;
 * - `block` y `blockLg` (16 a 20): bloques de contenido;
 * - `field` (14): campos;
 * - `xs` (9): elementos pequeños.
 */
export const radius = {
  xs: 9,
  sm: 10,
  field: 14,
  md: 14,
  block: 16,
  blockLg: 20,
  lg: 20,
  sheet: 22,
  xl: 28,
  pill: 999,
};
export const space = { xs: 4, sm: 8, md: 16, lg: 24, xl: 32 };

/**
 * Sombras con color de tinta. La mayoría de los bloques NO llevan sombra: se separan por fondo o
 * línea. `shadow` (los bloques que flotan) se conserva por compatibilidad.
 */
export const shadows: Record<'float' | 'sheet' | 'card' | 'primaryButton', ViewStyle> = {
  /** 0 8px 18px rgba(8,21,48,.10) */
  float: {
    shadowColor: palette.tinta,
    shadowOpacity: 0.1,
    shadowRadius: 18,
    shadowOffset: { width: 0, height: 8 },
    elevation: 4,
  },
  /** 0 16px 30px rgba(8,21,48,.18) */
  sheet: {
    shadowColor: palette.tinta,
    shadowOpacity: 0.18,
    shadowRadius: 30,
    shadowOffset: { width: 0, height: 16 },
    elevation: 12,
  },
  /** Tarjeta de marca: 0 18px 34px rgba(8,21,48,.30) (+ brillo interno en el componente). */
  card: {
    shadowColor: palette.tinta,
    shadowOpacity: 0.3,
    shadowRadius: 34,
    shadowOffset: { width: 0, height: 18 },
    elevation: 14,
  },
  /** Botón principal: 0 10px 20px rgba(37,86,226,.30) */
  primaryButton: {
    shadowColor: palette.azul,
    shadowOpacity: 0.3,
    shadowRadius: 20,
    shadowOffset: { width: 0, height: 10 },
    elevation: 6,
  },
};

export const shadow = shadows.float;
