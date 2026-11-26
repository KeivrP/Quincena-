/**
 * Nombre del producto: el ÚNICO lugar del código con el nombre que ven los usuarios. Es la misma
 * marca del portal web (Displata-Portal, src/config/brand.ts): Rial ½ (informe de QA, C1).
 */
export const BRAND = {
  /** Nombre comercial visible. El «½» (U+00BD) está en Poppins. */
  name: 'Rial ½',
  /** Lo que leen los lectores de pantalla donde se muestra el nombre con el símbolo. */
  spokenName: 'Rial medio',
  /** Línea del producto. */
  tagline: 'Crédito de nómina',
} as const;
