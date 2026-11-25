jest.mock('expo-file-system', () => ({ Directory: class {}, File: class {}, Paths: {} }));
jest.mock('expo-print', () => ({ printToFileAsync: jest.fn() }));
jest.mock('expo-sharing', () => ({ isAvailableAsync: jest.fn(), shareAsync: jest.fn() }));

import { paymentReceiptHtml, safeFileName } from '../receipts';

describe('safeFileName', () => {
  it('quita acentos y caracteres raros y agrega .pdf', () => {
    expect(safeFileName('Comprobante crédito #12/ñ')).toBe('Comprobante-credito-12-n.pdf');
  });

  it('respeta la extensión si ya viene', () => {
    expect(safeFileName('abono-615440.pdf')).toBe('abono-615440.pdf');
  });

  it('nunca queda vacío ni demasiado largo', () => {
    expect(safeFileName('***')).toBe('recibo.pdf');
    expect(safeFileName('a'.repeat(200)).length).toBeLessThanOrEqual(80);
  });
});

describe('paymentReceiptHtml', () => {
  it('incluye monto, fecha y filas, y escapa el HTML de los datos', () => {
    const html = paymentReceiptHtml({
      title: 'Comprobante de abono',
      amount: 'USD 71,35',
      date: '16/11/2026, 11:02 a. m.',
      rows: [
        { label: 'Referencia que reportaste', value: '<b>615440</b>' },
        { label: 'Capital (baja tu deuda)', value: 'USD 65,35', strong: true },
      ],
    });
    expect(html).toContain('USD 71,35');
    expect(html).toContain('16/11/2026');
    expect(html).toContain('&lt;b&gt;615440&lt;/b&gt;');
    expect(html).not.toContain('<b>615440</b>');
    expect(html).toContain('class="v s"');
  });
});
