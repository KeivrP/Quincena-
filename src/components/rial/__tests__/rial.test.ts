import type { Branding } from '../../../api/types';
import { cardColors, RIAL_CARD, withAlpha } from '../cardColors';
import { spokenBs, spokenUsd } from '../format';
import { clampPercent } from '../ProgressBar';
import { buildWeek } from '../WeekStrip';

const branding = (
  colors: Partial<Branding['colors']>,
  gradient: Partial<Branding['colors']['card_gradient']> = {},
): Branding => ({
  tenant_id: 't',
  display_name: 'Mi Empresa',
  short_name: null,
  legal_name: 'Mi Empresa, C.A.',
  logo_url: null,
  mark_url: null,
  colors: {
    primary: null,
    secondary: null,
    card_glow: null,
    ...colors,
    card_gradient: { start: null, mid: null, end: null, ...gradient },
  },
  version: 1,
  updated_at: null,
});

describe('colores de la tarjeta', () => {
  it('sin marca usa la de Rial ½', () => {
    expect(cardColors(null).front).toEqual([RIAL_CARD.start, RIAL_CARD.mid, RIAL_CARD.end]);
    expect(cardColors(null).back).toEqual([RIAL_CARD.mid, RIAL_CARD.end]);
  });

  it('usa los de la empresa y rellena los null con los de Rial ½', () => {
    const c = cardColors(branding({ card_glow: '#FFFFFF' }, { start: '#112233', end: '#334455' }));
    expect(c.front).toEqual(['#112233', RIAL_CARD.mid, '#334455']);
    expect(c.back).toEqual([RIAL_CARD.mid, '#334455']);
    expect(c.glow).toBe('rgba(255,255,255,0.5)');
    expect(c.glowClear).toBe('rgba(255,255,255,0)');
  });

  it('un color inválido no rompe la tarjeta', () => {
    expect(cardColors(branding({}, { start: 'azul' })).front[0]).toBe(RIAL_CARD.start);
    expect(withAlpha('nope', 1, '#1EC795')).toBe('rgba(30,199,149,1)');
  });
});

describe('lectura de montos', () => {
  it('bolívares con céntimos, sin céntimos y negativos', () => {
    expect(spokenBs('3542.80')).toBe('3.542 bolívares con 80');
    expect(spokenBs('200')).toBe('200 bolívares');
    expect(spokenBs('-23400.22')).toBe('menos 23.400 bolívares con 22');
    expect(spokenUsd('76.32')).toBe('76 dólares con 32');
  });
});

describe('barra de avance', () => {
  it('siempre entre 0 y 100', () => {
    expect(clampPercent('33.333')).toBeCloseTo(33.333);
    expect(clampPercent(140)).toBe(100);
    expect(clampPercent(-3)).toBe(0);
    expect(clampPercent('abc')).toBe(0);
    expect(clampPercent(undefined)).toBe(0);
  });
});

describe('tira de la semana', () => {
  it('7 días desde hoy, con hoy y los días de pago marcados', () => {
    const week = buildWeek('2026-11-29', ['2026-11-30', '2026-12-15']);
    expect(week).toHaveLength(7);
    expect(week.map((d) => d.short)).toEqual(['DOM', 'LUN', 'MAR', 'MIÉ', 'JUE', 'VIE', 'SÁB']);
    expect(week.map((d) => d.day)).toEqual([29, 30, 1, 2, 3, 4, 5]);
    expect(week[0].isToday).toBe(true);
    expect(week.filter((d) => d.isPayDay).map((d) => d.date)).toEqual(['2026-11-30']);
  });
});
