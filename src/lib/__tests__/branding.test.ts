// expo-file-system en memoria: lo justo que usa lib/branding.
jest.mock('expo-file-system', () => {
  const files = new Map<string, string>();
  const dirs = new Set<string>();
  const join = (parts: unknown[]) =>
    parts
      .map((p) => (typeof p === 'string' ? p : (p as { uri: string }).uri))
      .join('/')
      .replace(/\/+/g, '/');
  class Directory {
    uri: string;
    constructor(...parts: unknown[]) {
      this.uri = join(parts);
    }
    get exists() {
      return dirs.has(this.uri);
    }
    create() {
      dirs.add(this.uri);
    }
  }
  class File {
    uri: string;
    constructor(...parts: unknown[]) {
      this.uri = join(parts);
    }
    get exists() {
      return files.has(this.uri);
    }
    textSync() {
      return files.get(this.uri)!;
    }
    writeSync(v: string) {
      files.set(this.uri, v);
    }
    delete() {
      files.delete(this.uri);
    }
    static downloadFileAsync = jest.fn(async (url: string, target: File) => {
      if (url.includes('falla')) throw new Error('red');
      files.set(target.uri, `bytes:${url}`);
      return target;
    });
  }
  return { __files: files, Directory, File, Paths: { document: new Directory('doc') } };
});

import type { Branding, Promotion } from '../../api/types';

let lib: typeof import('../branding');
let files: Map<string, string>;
let download: jest.Mock;

beforeEach(() => {
  jest.resetModules();
  lib = require('../branding');
  const fsMock = jest.requireMock('expo-file-system');
  files = fsMock.__files;
  files.clear();
  download = fsMock.File.downloadFileAsync;
  download.mockClear();
});

const brand = (version: number, extra: Partial<Branding> = {}): Branding => ({
  tenant_id: 'tenant-123456789',
  display_name: 'Mi Empresa',
  short_name: 'Mi Empresa',
  legal_name: 'Mi Empresa, C.A.',
  logo_url: `https://cdn/logo-${version}.png?firma=${Math.random()}`,
  mark_url: `https://cdn/mark-${version}.png?firma=x`,
  colors: { primary: null, secondary: null, card_gradient: { start: null, mid: null, end: null }, card_glow: null },
  version,
  updated_at: null,
  ...extra,
});

describe('caché de la marca', () => {
  it('baja las imágenes la primera vez y no las vuelve a bajar si no cambia la versión', async () => {
    const first = await lib.syncBranding(brand(3));
    expect(download).toHaveBeenCalledTimes(2);
    expect(first?.logoUri).toMatch(/logo-tenant-1-v3\.png$/);
    // Misma versión con URLs firmadas nuevas: no baja nada, pero guarda el objeto nuevo
    const second = await lib.syncBranding(brand(3));
    expect(download).toHaveBeenCalledTimes(2);
    expect(second?.logoUri).toBe(first?.logoUri);
    expect(lib.cachedBranding()?.branding.version).toBe(3);
  });

  it('una versión nueva baja de nuevo y borra los archivos viejos', async () => {
    const v1 = await lib.syncBranding(brand(1));
    const v2 = await lib.syncBranding(brand(2));
    expect(download).toHaveBeenCalledTimes(4);
    expect(files.has(v1!.logoUri!)).toBe(false);
    expect(files.has(v2!.logoUri!)).toBe(true);
  });

  it('sin logo o con la descarga caída queda en null (la tarjeta usa la marca Rial ½)', async () => {
    const r = await lib.syncBranding(brand(1, { logo_url: null, mark_url: 'https://cdn/falla.png' }));
    expect(r).toMatchObject({ logoUri: null, markUri: null });
  });

  it('marca null borra la caché', async () => {
    await lib.syncBranding(brand(1));
    expect(await lib.syncBranding(null)).toBeNull();
    expect(lib.cachedBranding()).toBeNull();
  });
});

describe('promociones de bienvenida para antes del login', () => {
  const promo = (id: string, placement: Promotion['placement'] = 'onboarding'): Promotion => ({
    id,
    placement,
    tag: 'PUBLICIDAD',
    tag_color: null,
    headline: null,
    title: `Promo ${id}`,
    subtitle: null,
    cta_label: null,
    cta_action: 'none',
    cta_url: null,
    image_url: `https://cdn/${id}.jpg`,
    image_focus: null,
    exclusive_for_company: true,
    ends_at: null,
  });

  it('guarda solo las de onboarding con su imagen, y borra las que ya no vienen', async () => {
    expect(lib.cachedOnboardingPromotions()).toEqual([]);
    await lib.cacheOnboardingPromotions([promo('a'), promo('b'), promo('h', 'home')]);
    let cached = lib.cachedOnboardingPromotions();
    expect(cached.map((p) => p.id)).toEqual(['a', 'b']);
    expect(cached[0].imageUri).toMatch(/promo-a\.img$/);
    const oldB = cached[1].imageUri!;
    await lib.cacheOnboardingPromotions([promo('a')]);
    cached = lib.cachedOnboardingPromotions();
    expect(cached.map((p) => p.id)).toEqual(['a']);
    expect(files.has(oldB)).toBe(false);
  });
});
