// Correcciones del informe de QA de Rial ½ (2026-11-26): reglas puras de la app.
import { BRAND } from '../../config/brand';
import { shouldEvaluateOnSignIn } from '../../security/inactivity';
import { pdfViewerHtml, scriptLiteral } from '../pdfViewerHtml';
import { installmentPayAmount, installmentRemaining } from '../schedule';
import { DIGIT_RUN_RULE, hasWeakDigitRun, maskPhone, passwordIssues, PASSWORD_RULES, phoneError } from '../validators';

describe('C1: nombre del producto', () => {
  it('es «Rial ½»', () => {
    expect(BRAND.name).toBe('Rial ½');
    expect(BRAND.spokenName).toBe('Rial medio');
  });
});

describe('D7: 4 números repetidos o seguidos', () => {
  it.each(['Clave1111x', 'Clave0000x', 'Clave1234x', 'Clave6789x', 'Clave4321x', 'Clave9876x'])('rechaza %s', (pw) => {
    expect(hasWeakDigitRun(pw)).toBe(true);
    expect(passwordIssues(pw)).toContain(DIGIT_RUN_RULE);
  });

  it.each(['Clave123x', 'Clave1357x', 'Clave1243x', 'Abcd1a2b3c4'])('acepta %s', (pw) => {
    expect(hasWeakDigitRun(pw)).toBe(false);
    expect(passwordIssues(pw)).not.toContain(DIGIT_RUN_RULE);
  });

  it('la regla aparece en la lista que se marca en verde', () => {
    expect(PASSWORD_RULES).toContain(DIGIT_RUN_RULE);
  });
});

describe('C6/M8: teléfono de pago móvil', () => {
  it('enmascara a 0414-1234567 y corta en 11 dígitos', () => {
    expect(maskPhone('04141234567')).toBe('0414-1234567');
    expect(maskPhone('0414-1234567999')).toBe('0414-1234567');
    expect(maskPhone('+58 414 123 4567')).toBe('0414-1234567');
    expect(maskPhone('041')).toBe('041');
  });

  it('nombra el problema y no se va mientras siga mal', () => {
    expect(phoneError('')).toMatch(/Escribe/);
    expect(phoneError('0212-1234567')).toMatch(/0412, 0414/);
    expect(phoneError('0414-12345')).toMatch(/11 dígitos/);
    expect(phoneError('0414-1234567')).toBeUndefined();
    expect(phoneError('0426-9876543')).toBeUndefined();
  });
});

const inst = (over: Record<string, unknown>) => ({
  status: 'scheduled' as const,
  due_date: '2026-12-01',
  total_amount_usd: '25.43',
  outstanding_usd: '25.43',
  paid_principal_usd: '0.00',
  paid_fee_interest_usd: '0.00',
  mora_paid_usd: '0.00',
  outstanding_principal_usd: '25.14',
  outstanding_interest_or_fee_usd: '0.29',
  outstanding_mora_usd: '0.00',
  ...over,
});

describe('C3: lo que falta de una cuota con abonos', () => {
  it('caso del informe: cuota 2 con interés cubierto y $24,27 de capital abonado', () => {
    const r = installmentRemaining(
      inst({
        outstanding_usd: '0.87',
        paid_principal_usd: '24.27',
        paid_fee_interest_usd: '0.29',
        outstanding_principal_usd: '0.87',
        outstanding_interest_or_fee_usd: '0.00',
      }),
    );
    expect(r?.text).toBe('Falta: Capital $0,87 · Interés $0,00');
    expect(r?.paid).toBe('24.56');
  });

  it('una cuota sin abonos o pagada muestra el desglose original', () => {
    expect(installmentRemaining(inst({}))).toBeNull();
    expect(installmentRemaining(inst({ status: 'paid', outstanding_usd: '0.00' }))).toBeNull();
  });

  it('incluye la mora pendiente si la hay', () => {
    const r = installmentRemaining(inst({ paid_fee_interest_usd: '0.29', outstanding_mora_usd: '1.50' }));
    expect(r?.text).toContain('Mora $1,50');
  });
});

describe('C4: monto de «Pagar cuota»', () => {
  it('suma las vencidas más la próxima por vencer', () => {
    const xs = [
      { status: 'paid' as const, due_date: '2026-10-01', outstanding_usd: '0.00' },
      { status: 'overdue' as const, due_date: '2026-11-01', outstanding_usd: '10.00' },
      { status: 'scheduled' as const, due_date: '2026-12-01', outstanding_usd: '25.43' },
      { status: 'scheduled' as const, due_date: '2027-01-01', outstanding_usd: '25.43' },
    ];
    expect(installmentPayAmount(xs)).toBe('35.43');
  });

  it('sin nada pendiente no hay «Pagar cuota»', () => {
    expect(installmentPayAmount([{ status: 'paid', due_date: '2026-10-01', outstanding_usd: '0.00' }])).toBeNull();
  });
});

describe('C7: bloqueo al entrar', () => {
  it('solo al abrir la app con una sesión guardada, nunca justo después del login', () => {
    expect(shouldEvaluateOnSignIn('restored')).toBe(true);
    expect(shouldEvaluateOnSignIn('login')).toBe(false);
  });
});

describe('M1: visor de PDF', () => {
  it('escapa lo que cortaría el <script>', () => {
    const lit = scriptLiteral('a</script><!--b c');
    expect(lit).not.toContain('</script>');
    expect(lit).not.toContain('<!--');
    expect(lit).not.toContain(' ');
  });

  it('el HTML no tiene red y lleva el PDF incrustado', () => {
    const html = pdfViewerHtml('export const x=1;</script>', 'w', 'JVBERi0=');
    expect(html).toContain("default-src 'none'");
    expect(html).toContain('"JVBERi0="');
    expect(html.match(/<\/script>/g)).toHaveLength(1);
  });
});
