import type { Branding } from '../../api/types';

/**
 * Colores de la tarjeta de marca. Un `null` de la empresa usa el de Rial ½, el mismo del prototipo
 * («QA EMPRESA PRUEBAS»): degradado azul → azul profundo → tinta, con brillo verde arriba a la
 * derecha. El reverso usa `mid` → `end`.
 */
export const RIAL_CARD = {
  start: '#2556E2',
  mid: '#122F92',
  end: '#081530',
  glow: '#1EC795',
} as const;

export interface CardColors {
  /** Degradado lineal de 3 paradas del frente. */
  front: [string, string, string];
  /** Degradado del reverso (`mid` → `end`). */
  back: [string, string];
  /** Brillo radial (ya con su transparencia) y su versión apagada. */
  glow: string;
  glowClear: string;
}

const HEX = /^#([0-9a-f]{6})$/i;

/** `#RRGGBB` + alfa (0 a 1) → `rgba(r,g,b,a)`. Un color inválido usa el de respaldo. */
export function withAlpha(hex: string | null | undefined, alpha: number, fallback: string): string {
  const m = HEX.exec(hex ?? '') ?? HEX.exec(fallback);
  const v = m ? m[1] : '000000';
  const r = parseInt(v.slice(0, 2), 16);
  const g = parseInt(v.slice(2, 4), 16);
  const b = parseInt(v.slice(4, 6), 16);
  return `rgba(${r},${g},${b},${alpha})`;
}

const valid = (hex: string | null | undefined, fallback: string) => (hex && HEX.test(hex) ? hex : fallback);

export function cardColors(branding: Branding | null | undefined): CardColors {
  const g = branding?.colors?.card_gradient;
  const start = valid(g?.start, RIAL_CARD.start);
  const mid = valid(g?.mid, RIAL_CARD.mid);
  const end = valid(g?.end, RIAL_CARD.end);
  const glow = branding?.colors?.card_glow;
  return {
    front: [start, mid, end],
    back: [mid, end],
    glow: withAlpha(glow, 0.5, RIAL_CARD.glow),
    glowClear: withAlpha(glow, 0, RIAL_CARD.glow),
  };
}
