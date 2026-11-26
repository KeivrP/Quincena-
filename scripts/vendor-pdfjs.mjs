// Copia pdf.js (pdfjs-dist, build «legacy» para WebViews viejos) a src/vendor/pdfjs.generated.ts
// como texto, para que el visor del contrato lo cargue dentro de un WebView SIN red (QA M1).
// Uso: npm run vendor:pdfjs   (al actualizar pdfjs-dist; el archivo generado se versiona).
import { readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const pkg = require('pdfjs-dist/package.json');
const lib = readFileSync(require.resolve('pdfjs-dist/legacy/build/pdf.min.mjs'), 'utf8');
const worker = readFileSync(require.resolve('pdfjs-dist/legacy/build/pdf.worker.min.mjs'), 'utf8');

const out = `// GENERADO por scripts/vendor-pdfjs.mjs desde pdfjs-dist ${pkg.version} (Apache-2.0). No editar.
/* eslint-disable */
export const PDFJS_VERSION = ${JSON.stringify(pkg.version)};
export const PDFJS_LIB = ${JSON.stringify(lib)};
export const PDFJS_WORKER = ${JSON.stringify(worker)};
`;
writeFileSync(new URL('../src/vendor/pdfjs.generated.ts', import.meta.url), out);
console.log(`pdf.js ${pkg.version}: ${(out.length / 1024 / 1024).toFixed(2)} MB`);
