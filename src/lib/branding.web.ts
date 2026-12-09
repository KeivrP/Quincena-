import type { Branding, Promotion } from '../api/types';

/**
 * Variante para el navegador (`expo start --web`, que se usa para revisar pantallas con datos
 * simulados): ahí no hay sistema de archivos de la app, así que la marca y las promociones no se
 * guardan entre sesiones; se usan las que llegan del servidor en el momento.
 */

export interface CachedBranding {
  branding: Branding;
  logoUri: string | null;
  markUri: string | null;
}

export interface CachedPromotion extends Promotion {
  imageUri: string | null;
}

export function cachedBranding(): CachedBranding | null {
  return null;
}

export async function syncBranding(branding: Branding | null | undefined): Promise<CachedBranding | null> {
  return branding ? { branding, logoUri: branding.logo_url ?? null, markUri: null } : null;
}

export function cachedOnboardingPromotions(): CachedPromotion[] {
  return [];
}

export async function cacheOnboardingPromotions(promotions: Promotion[]): Promise<CachedPromotion[]> {
  return promotions
    .filter((p) => p.placement === 'onboarding')
    .map((p) => ({ ...p, imageUri: p.image_url ?? null }));
}
