/**
 * HTML del visor de PDF dentro de la app (informe de QA, M1): pdf.js corre en un WebView SIN red
 * (CSP `default-src 'none'`), carga su código y su worker desde blobs y dibuja cada página en un
 * canvas. El PDF va incrustado en base64.
 *
 * Se arma aparte del componente para poder probar el escapado: el código de pdf.js va dentro de un
 * `<script>` y una secuencia `</script>` lo cortaría.
 */

/** Texto JS seguro para incrustar dentro de un `<script>` (sin `</`, `<!--` ni separadores U+2028/9). */
export function scriptLiteral(value: string): string {
  return JSON.stringify(value)
    .replace(/<\//g, '<\\/')
    .replace(/<!--/g, '<\\!--')
    .replace(new RegExp(String.fromCharCode(0x2028), 'g'), '\\u2028')
    .replace(new RegExp(String.fromCharCode(0x2029), 'g'), '\\u2029');
}

export function pdfViewerHtml(lib: string, worker: string, pdfBase64: string): string {
  return `<!doctype html><html lang="es"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=4, user-scalable=yes">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline' blob:; worker-src blob:; img-src blob: data:; style-src 'unsafe-inline'; font-src blob: data:; connect-src blob: data:">
<style>
  html,body{margin:0;padding:0;background:#E5E7EB}
  #pages{display:flex;flex-direction:column;align-items:center;gap:8px;padding:8px 0}
  canvas{background:#fff;box-shadow:0 1px 3px rgba(0,0,0,.2);max-width:100%}
</style></head><body><div id="pages"></div>
<script>
(function(){
  var LIB = ${scriptLiteral(lib)};
  var WORKER = ${scriptLiteral(worker)};
  var PDF = ${scriptLiteral(pdfBase64)};
  function post(m){ if (window.ReactNativeWebView) window.ReactNativeWebView.postMessage(JSON.stringify(m)); }
  var blob = function(src){ return URL.createObjectURL(new Blob([src], { type: 'text/javascript' })); };
  var lib = import(blob(LIB));
  (async function(b64){
    try {
      var pdfjs = await lib;
      pdfjs.GlobalWorkerOptions.workerSrc = blob(WORKER);
      var bin = atob(b64), bytes = new Uint8Array(bin.length);
      for (var i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      var doc = await pdfjs.getDocument({ data: bytes, isEvalSupported: false, enableXfa: false }).promise;
      var box = document.getElementById('pages');
      var width = Math.min(document.documentElement.clientWidth - 16, 900);
      var dpr = window.devicePixelRatio || 1;
      for (var n = 1; n <= doc.numPages; n++) {
        var page = await doc.getPage(n);
        var base = page.getViewport({ scale: 1 });
        var vp = page.getViewport({ scale: (width / base.width) * dpr });
        var c = document.createElement('canvas');
        c.width = Math.floor(vp.width); c.height = Math.floor(vp.height);
        c.style.width = width + 'px'; c.style.height = Math.floor(vp.height / dpr) + 'px';
        box.appendChild(c);
        await page.render({ canvas: c, canvasContext: c.getContext('2d'), viewport: vp }).promise;
      }
      post({ type: 'done', pages: doc.numPages });
    } catch (e) {
      post({ type: 'error', message: String((e && e.message) || e) });
    }
  })(PDF);
})();
</script></body></html>`;
}
