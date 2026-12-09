// Genera el ícono de la app, el ícono adaptable de Android, la pantalla de arranque y el favicon a
// partir del logo oficial de Rial ½ (assets/rial/rial-r-blanco.png, sin la línea del RIF).
// Uso: node scripts/generar-iconos.mjs
import fs from 'node:fs';
import { createRequire } from 'node:module';
const { PNG } = createRequire(import.meta.url)('pngjs');

const src = PNG.sync.read(fs.readFileSync('assets/rial/rial-r-blanco.png'));
// Caja del logotipo «Rial ½» dentro del archivo (la franja de abajo es el RIF y no entra al ícono).
const BOX = { x: 17, y: 18, w: 637, h: 192 };
const AZUL = [0x25, 0x56, 0xe2];
const PROFUNDO = [0x12, 0x2f, 0x92];

/** Opacidad del logo en un punto (coordenadas del archivo fuente), con interpolación bilineal. */
function alphaAt(fx, fy) {
  const x0 = Math.floor(fx), y0 = Math.floor(fy);
  const tx = fx - x0, ty = fy - y0;
  const a = (x, y) =>
    x < 0 || y < 0 || x >= src.width || y >= src.height ? 0 : src.data[(y * src.width + x) * 4 + 3];
  return (
    (a(x0, y0) * (1 - tx) + a(x0 + 1, y0) * tx) * (1 - ty) +
    (a(x0, y0 + 1) * (1 - tx) + a(x0 + 1, y0 + 1) * tx) * ty
  ) / 255;
}

/**
 * size: lado del lienzo. logoWidth: ancho del logotipo como fracción del lienzo.
 * background: 'gradient' | null (transparente). ink: color del logotipo.
 */
function render(file, { size, logoWidth, background, ink = [255, 255, 255], onlyBackground = false }) {
  const out = new PNG({ width: size, height: size });
  const w = size * logoWidth;
  const scale = BOX.w / w; // píxeles fuente por píxel destino
  const h = BOX.h / scale;
  const left = (size - w) / 2;
  const top = (size - h) / 2;
  const SS = 4; // submuestras por lado, para que al reducir no queden dientes
  for (let y = 0; y < size; y++) {
    const t = y / (size - 1);
    const bg = background === 'gradient' ? AZUL.map((c, i) => c + (PROFUNDO[i] - c) * t) : null;
    for (let x = 0; x < size; x++) {
      let cover = 0;
      if (!onlyBackground) {
        for (let sy = 0; sy < SS; sy++)
          for (let sx = 0; sx < SS; sx++) {
            const px = x + (sx + 0.5) / SS, py = y + (sy + 0.5) / SS;
            if (px < left || px > left + w || py < top || py > top + h) continue;
            cover += alphaAt(BOX.x + (px - left) * scale - 0.5, BOX.y + (py - top) * scale - 0.5);
          }
        cover /= SS * SS;
      }
      const i = (y * size + x) * 4;
      if (bg) {
        for (let c = 0; c < 3; c++) out.data[i + c] = Math.round(bg[c] + (ink[c] - bg[c]) * cover);
        out.data[i + 3] = 255;
      } else {
        out.data[i] = ink[0]; out.data[i + 1] = ink[1]; out.data[i + 2] = ink[2];
        out.data[i + 3] = Math.round(cover * 255);
      }
    }
  }
  fs.writeFileSync(file, PNG.sync.write(out));
  console.log(file);
}

// Ícono cuadrado (iOS y respaldo): el sistema solo le redondea las esquinas.
render('assets/icon.png', { size: 1024, logoWidth: 0.72, background: 'gradient' });
// Ícono adaptable de Android: el lanzador recorta el lienzo a un círculo de ~2/3, así que el
// logotipo va más pequeño para quedar entero dentro de la zona segura.
render('assets/android-icon-background.png', { size: 1024, logoWidth: 0, background: 'gradient', onlyBackground: true });
render('assets/android-icon-foreground.png', { size: 1024, logoWidth: 0.56, background: null });
render('assets/android-icon-monochrome.png', { size: 1024, logoWidth: 0.56, background: null });
// Pantalla de arranque: solo el logotipo; el fondo lo pone app.json.
render('assets/splash-icon.png', { size: 1024, logoWidth: 0.94, background: null });
render('assets/favicon.png', { size: 96, logoWidth: 0.8, background: 'gradient' });
