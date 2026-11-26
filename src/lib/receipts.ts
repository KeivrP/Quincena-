import { Directory, File, Paths } from 'expo-file-system';
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import { Platform } from 'react-native';
import { BRAND } from '../config/brand';

/**
 * Recibos en PDF: el comprobante del crédito (URL prefirmada del backend, vence en 1 hora) y el
 * comprobante de un abono (se arma aquí con sus datos). Siempre se trabaja con una copia en la
 * caché de la app; compartir o guardar sale de esa copia.
 */

export const PDF_MIME = 'application/pdf';

/** Error con un mensaje ya listo para mostrarle al usuario. */
export class ReceiptError extends Error {}

/** Nombre de archivo seguro: sin caracteres que Android o iOS rechacen. */
export function safeFileName(name: string): string {
  const base = name
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^A-Za-z0-9._-]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');
  const withExt = base.toLowerCase().endsWith('.pdf') ? base : `${base || 'recibo'}.pdf`;
  return withExt.slice(-80);
}

function cacheFile(name: string): File {
  const file = new File(Paths.cache, safeFileName(name));
  if (file.exists) file.delete();
  return file;
}

/** Descarga un PDF (URL prefirmada) a la caché de la app. */
export async function downloadPdf(url: string, name: string): Promise<File> {
  return File.downloadFileAsync(url, cacheFile(name), { idempotent: true });
}

/** Convierte un HTML en PDF (expo-print) y lo deja en la caché con ese nombre. */
export async function htmlToPdf(html: string, name: string): Promise<File> {
  const { uri } = await Print.printToFileAsync({ html });
  const printed = new File(uri);
  const target = cacheFile(name);
  await printed.copy(target);
  printed.delete();
  return target;
}

/** Guarda bytes de un PDF (p. ej. el estado de cuenta) en la caché privada de la app. */
export async function bytesToPdf(bytes: Uint8Array, name: string): Promise<File> {
  const file = cacheFile(name);
  file.create();
  await file.write(bytes);
  return file;
}

/** Abre la hoja de compartir del sistema (WhatsApp, correo, Drive…). */
export async function sharePdf(file: File, title: string): Promise<void> {
  if (!(await Sharing.isAvailableAsync())) {
    throw new ReceiptError('Este teléfono no permite compartir archivos desde la app.');
  }
  await Sharing.shareAsync(file.uri, { mimeType: PDF_MIME, dialogTitle: title, UTI: 'com.adobe.pdf' });
}

export type SaveResult = 'saved' | 'cancelled';

/**
 * Guarda el PDF en el teléfono. En Android el usuario elige la carpeta (p. ej. Descargas) con el
 * selector del sistema, sin pedir permisos de almacenamiento. En iOS no hay carpetas públicas: se
 * abre la hoja de compartir, que trae «Guardar en Archivos».
 */
export async function savePdfToDevice(file: File, title: string): Promise<SaveResult> {
  if (Platform.OS !== 'android') {
    await sharePdf(file, title);
    return 'saved';
  }
  let folder: Directory;
  try {
    folder = await Directory.pickDirectoryAsync();
  } catch {
    // El usuario cerró el selector sin elegir carpeta
    return 'cancelled';
  }
  const out = folder.createFile(file.name, PDF_MIME);
  await out.write(await file.bytes());
  return 'saved';
}

const escapeHtml = (value: string) =>
  value.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

/** HTML del comprobante de un abono: filas etiqueta/valor, con la marca del producto. */
export function paymentReceiptHtml(options: {
  title: string;
  amount: string;
  date: string;
  rows: { label: string; value: string; strong?: boolean }[];
  footnote?: string;
}): string {
  const rows = options.rows
    .map(
      (r) => `<tr><td>${escapeHtml(r.label)}</td><td class="v${r.strong ? ' s' : ''}">${escapeHtml(r.value)}</td></tr>`,
    )
    .join('');
  return `<!doctype html><html lang="es"><head><meta charset="utf-8"><title>${escapeHtml(options.title)}</title>
<style>
  body{font-family:-apple-system,Roboto,Helvetica,Arial,sans-serif;color:#111827;margin:32px}
  .brand{font-size:22px;font-weight:800;color:#0F3D85}
  h1{font-size:18px;margin:24px 0 4px}
  .amount{font-size:32px;font-weight:800;margin:8px 0 2px}
  .muted{color:#6B7280;font-size:12px}
  table{width:100%;border-collapse:collapse;margin-top:20px}
  td{padding:10px 0;border-bottom:1px solid #E5E7EB;font-size:14px}
  td.v{text-align:right}
  td.s{font-weight:700}
  .foot{margin-top:24px;color:#6B7280;font-size:11px}
</style></head><body>
  <div class="brand">${escapeHtml(BRAND.name)}</div>
  <h1>${escapeHtml(options.title)}</h1>
  <div class="amount">${escapeHtml(options.amount)}</div>
  <div class="muted">${escapeHtml(options.date)}</div>
  <table>${rows}</table>
  ${options.footnote ? `<div class="foot">${escapeHtml(options.footnote)}</div>` : ''}
</body></html>`;
}
