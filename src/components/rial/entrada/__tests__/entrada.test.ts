import {
  cleanTel7,
  composePhone,
  exclusiveLabel,
  filterBanks,
  formatCedula,
  formatTel7,
  passwordRules,
  passwordStrength,
  passwordValid,
  phoneHint,
  phoneMark,
  splitPhone,
  usdToBs,
  welcomeSlides,
} from '../logic';
import { forgetTemporaryPassword, rememberTemporaryPassword, temporaryPassword } from '../pendingActivation';

const state = (pw: string, text: string) => passwordRules(pw).find((r) => r.text === text)?.state;

describe('reglas de la contraseña en vivo (D6/D7)', () => {
  it('antes de escribir, todas en gris', () => {
    expect(passwordRules('').every((r) => r.state === 'idle')).toBe(true);
    expect(passwordStrength('')).toBe(0);
  });

  it('marca en rojo SOLO lo que falla', () => {
    const rules = passwordRules('clave');
    expect(state('clave', 'Una minúscula')).toBe('ok');
    expect(state('clave', 'Una mayúscula')).toBe('fail');
    expect(state('clave', '8 caracteres o más')).toBe('fail');
    expect(state('clave', 'Sin 1111')).toBe('ok');
    expect(rules.filter((r) => r.state === 'fail').map((r) => r.text)).toEqual([
      '8 caracteres o más',
      'Una mayúscula',
      'Un número',
    ]);
  });

  it('rechaza 4 números repetidos o seguidos, igual que el backend', () => {
    expect(state('Clave1111x', 'Sin 1111')).toBe('fail');
    expect(state('Clave1111x', 'Sin 1234 ni 4321')).toBe('ok');
    expect(state('Clave1234x', 'Sin 1234 ni 4321')).toBe('fail');
    expect(state('Clave4321x', 'Sin 1234 ni 4321')).toBe('fail');
    expect(passwordValid('Clave123x')).toBe(true);
    expect(passwordValid('Clave1357x')).toBe(true);
    expect(passwordValid('Clave1243x')).toBe(true);
    expect(passwordValid('Clave1234x')).toBe(false);
  });

  it('los espacios al inicio o al final solo aparecen cuando fallan', () => {
    expect(passwordRules('Clave123x').map((r) => r.text)).not.toContain('Sin espacios al inicio ni al final');
    expect(state(' Clave123x', 'Sin espacios al inicio ni al final')).toBe('fail');
    expect(passwordValid(' Clave123x')).toBe(false);
  });

  it('fuerza con la fórmula del prototipo', () => {
    expect(passwordStrength('a')).toBe(1);
    expect(passwordStrength('Clave12')).toBe(2);
    expect(passwordStrength('Clave123x')).toBe(3);
    expect(passwordStrength('ClaveSegura123x')).toBe(4);
  });
});

describe('teléfono de pago móvil: operadora + 7 dígitos (C6/M8)', () => {
  it('solo acepta dígitos, como máximo 7, y los muestra 123.4567', () => {
    expect(cleanTel7('12a3-45678')).toBe('1234567');
    expect(formatTel7('1234567')).toBe('123.4567');
    expect(formatTel7('12')).toBe('12');
  });

  it('no arma un teléfono incompleto ni con una operadora inválida', () => {
    expect(composePhone('0414', '1234567')).toBe('0414-1234567');
    expect(composePhone('0414', '123456')).toBeNull();
    expect(composePhone('0212', '1234567')).toBeNull();
  });

  it('dice cuántos dígitos faltan y dónde llega el dinero', () => {
    expect(phoneMark('')).toBe('');
    expect(phoneMark('1234')).toBe('3 más');
    expect(phoneMark('1234567')).toBe('✓');
    expect(phoneHint('0414', '12')).toBe('Elige la operadora y escribe los 7 dígitos.');
    expect(phoneHint('0424', '1234567')).toBe('Recibirás tu dinero en 0424-123.4567');
  });

  it('separa el teléfono que trae el perfil', () => {
    expect(splitPhone('584141234567')).toEqual({ prefix: '0414', tel: '1234567' });
    expect(splitPhone('0426-7654321')).toEqual({ prefix: '0426', tel: '7654321' });
    expect(splitPhone(null)).toEqual({ prefix: '0414', tel: '' });
    expect(splitPhone('02125551234')).toEqual({ prefix: '0414', tel: '' });
  });
});

describe('cédula, bancos y montos', () => {
  it('cédula con letra y puntos de miles', () => {
    expect(formatCedula('V29900002')).toBe('V-29.900.002');
    expect(formatCedula('e-12.345.678')).toBe('E-12.345.678');
    expect(formatCedula('12392007')).toBe('V-12.392.007');
    expect(formatCedula(null)).toBe('');
  });

  it('busca bancos por nombre sin acentos o por código', () => {
    const banks = [
      { code: '0102', name: 'Banco de Venezuela' },
      { code: '0134', name: 'Banesco' },
      { code: '0175', name: 'Banco Digital de los Trabajadores' },
    ];
    expect(filterBanks(banks, '')).toHaveLength(3);
    expect(filterBanks(banks, 'banesco').map((b) => b.code)).toEqual(['0134']);
    expect(filterBanks(banks, '0102').map((b) => b.code)).toEqual(['0102']);
    expect(filterBanks(banks, 'TRABAJADORES').map((b) => b.code)).toEqual(['0175']);
  });

  it('cupo en Bs a la tasa de hoy, redondeado hacia arriba al céntimo', () => {
    expect(usdToBs('100.00', '52.10')).toBe('5210.00');
    expect(usdToBs('1.01', '33.333')).toBe('33.67');
    expect(usdToBs(null, '52.10')).toBeNull();
    expect(usdToBs('100.00', null)).toBeNull();
  });
});

describe('bienvenida (D3)', () => {
  const promo = (id: string) =>
    ({
      id,
      placement: 'onboarding',
      tag: 'PUBLICIDAD',
      tag_color: null,
      headline: null,
      title: `Promo ${id}`,
      subtitle: null,
      cta_label: null,
      cta_action: 'none',
      cta_url: null,
      image_url: null,
      image_focus: null,
      exclusive_for_company: true,
      ends_at: null,
      imageUri: null,
    }) as const;

  it('sin promociones guardadas (primera instalación), solo la lámina de Rial ½ y «¡Empecemos!»', () => {
    expect(welcomeSlides([]).map((s) => s.kind)).toEqual(['rial', 'start']);
  });

  it('con promociones, la 2 y la 3 son publicidad, y nunca más de 4 láminas', () => {
    const slides = welcomeSlides([promo('a'), promo('b'), promo('c')]);
    expect(slides.map((s) => s.kind)).toEqual(['rial', 'promo', 'promo', 'start']);
  });

  it('«Exclusivo {empresa}» solo si se conoce la empresa', () => {
    expect(exclusiveLabel('Tranred')).toBe('Exclusivo Tranred');
    expect(exclusiveLabel('  ')).toBeNull();
    expect(exclusiveLabel(null)).toBeNull();
  });
});

describe('contraseña temporal de la activación', () => {
  it('vive solo en memoria y se olvida', () => {
    expect(temporaryPassword()).toBeNull();
    rememberTemporaryPassword('Temporal123');
    expect(temporaryPassword()).toBe('Temporal123');
    forgetTemporaryPassword();
    expect(temporaryPassword()).toBeNull();
  });
});
