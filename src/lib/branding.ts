import { Directory, File, Paths } from 'expo-file-system';
import type { Branding, Promotion } from '../api/types';

/**
 * Caché de la marca de la empresa y de las promociones de bienvenida (guía Rial §1 y §2, decisión D3).
 *
 * - Las URLs de logo, isotipo e imágenes vencen en 24 h, así que se guardan los BYTES en archivos y
 *   solo se vuelven a bajar cuando cambia `version` (o la empresa).
 * - Las pantallas anteriores al login no tienen API pública: usan lo que se guardó la última vez.
 * - No hay nada secreto aquí (colores, logos y anuncios): va en archivos de la app, no en el llavero.
 */

export interface CachedBranding {
  branding: Branding;
  /** `file://` del logo y del isotipo guardados, o `null` si la empresa no tiene. */
  logoUri: string | null;
  markUri: string | null;
}

export interface CachedPromotion extends Promotion {
  /** `file://` de la imagen guardada, o `null`. */
  imageUri: string | null;
}

const dir = () => new Directory(Paths.document, 'rial-brand');
const metaFile = () => new File(dir(), 'branding.json');
const promosFile = () => new File(dir(), 'promotions-onboarding.json');

function ensureDir() {
  const d = dir();
  if (!d.exists) d.create({ intermediates: true, idempotent: true });
  return d;
}

function readJson<T>(file: File): T | null {
  try {
    return file.exists ? (JSON.parse(file.textSync()) as T) : null;
  } catch {
    return null;
  }
}

function writeJson(file: File, value: unknown) {
  ensureDir();
  file.writeSync(JSON.stringify(value));
}

/** Baja una imagen a `name` dentro de la carpeta de la marca; `null` si falla o no hay URL. */
async function download(url: string | null, name: string): Promise<string | null> {
  if (!url) return null;
  try {
    const target = new File(ensureDir(), name);
    const file = await File.downloadFileAsync(url, target, { idempotent: true });
    return file.uri;
  } catch {
    return null;
  }
}

function removeFile(uri: string | null | undefined) {
  if (!uri) return;
  try {
    const f = new File(uri);
    if (f.exists) f.delete();
  } catch {
    // Ya no estaba
  }
}

/** Lo que se guardó la última vez (para Login y la bienvenida). */
export function cachedBranding(): CachedBranding | null {
  return readJson<CachedBranding>(metaFile());
}

/**
 * Pone al día la caché con la marca que trae el perfil. Si `version` y empresa no cambiaron y los
 * archivos siguen ahí, no baja nada. Con `null`, se usa la marca Rial ½ y se borra la caché.
 */
export async function syncBranding(branding: Branding | null | undefined): Promise<CachedBranding | null> {
  const previous = cachedBranding();
  if (!branding) {
    if (previous) {
      removeFile(previous.logoUri);
      removeFile(previous.markUri);
      try {
        metaFile().delete();
      } catch {
        // Nada que borrar
      }
    }
    return null;
  }
  const same =
    previous &&
    previous.branding.tenant_id === branding.tenant_id &&
    previous.branding.version === branding.version &&
    (!previous.logoUri || new File(previous.logoUri).exists) &&
    (!previous.markUri || new File(previous.markUri).exists);
  if (same) {
    // Mismos archivos; se guarda el objeto nuevo (las URLs firmadas cambian aunque no cambie la versión)
    const next = { ...previous, branding };
    writeJson(metaFile(), next);
    return next;
  }
  const tag = `${branding.tenant_id.slice(0, 8)}-v${branding.version}`;
  const [logoUri, markUri] = await Promise.all([
    download(branding.logo_url, `logo-${tag}.png`),
    download(branding.mark_url, `mark-${tag}.png`),
  ]);
  if (previous) {
    if (previous.logoUri !== logoUri) removeFile(previous.logoUri);
    if (previous.markUri !== markUri) removeFile(previous.markUri);
  }
  const next: CachedBranding = { branding, logoUri, markUri };
  writeJson(metaFile(), next);
  return next;
}

/** Promociones de bienvenida guardadas en el último inicio de sesión. */
export function cachedOnboardingPromotions(): CachedPromotion[] {
  return readJson<CachedPromotion[]>(promosFile()) ?? [];
}

/**
 * Guarda las promociones de `onboarding` (con sus imágenes) para mostrarlas antes del login la
 * próxima vez. Las que ya no vienen se borran.
 */
export async function cacheOnboardingPromotions(promotions: Promotion[]): Promise<CachedPromotion[]> {
  const previous = cachedOnboardingPromotions();
  const next = await Promise.all(
    promotions
      .filter((p) => p.placement === 'onboarding')
      .map(async (p) => ({ ...p, imageUri: await download(p.image_url, `promo-${p.id}.img`) })),
  );
  const kept = new Set(next.map((p) => p.imageUri));
  previous.forEach((p) => !kept.has(p.imageUri) && removeFile(p.imageUri));
  writeJson(promosFile(), next);
  return next;
}
