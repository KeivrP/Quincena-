import { useMemo, useState } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import WebView, { type WebViewMessageEvent } from 'react-native-webview';
import { pdfViewerHtml } from '../lib/pdfViewerHtml';
import { colors, space } from '../theme';
import { Banner } from './ui';

/** pdf.js (~1,8 MB) se carga recién al abrir un documento, no al arrancar la app. */
function viewerHtml(base64: string): string {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { PDFJS_LIB, PDFJS_WORKER } =
    require('../vendor/pdfjs.generated') as typeof import('../vendor/pdfjs.generated');
  return pdfViewerHtml(PDFJS_LIB, PDFJS_WORKER, base64);
}

/**
 * Visor de PDF dentro de la app (informe de QA, M1): el PDF ya descargado (base64) se dibuja con
 * pdf.js en un WebView aislado. El WebView no navega a ningún lado, no lee archivos y no tiene red
 * (CSP del HTML): solo pinta el documento que se le pasa.
 */
export function PdfViewer({ base64 }: { base64: string }) {
  const html = useMemo(() => viewerHtml(base64), [base64]);
  const [state, setState] = useState<'loading' | 'done' | 'error'>('loading');

  const onMessage = (e: WebViewMessageEvent) => {
    let msg: { type?: string } = {};
    try {
      msg = JSON.parse(e.nativeEvent.data);
    } catch {
      return;
    }
    if (msg.type === 'done') setState('done');
    else if (msg.type === 'error') setState('error');
  };

  return (
    <View style={styles.root}>
      <WebView
        source={{ html, baseUrl: 'about:blank' }}
        originWhitelist={['about:blank']}
        onMessage={onMessage}
        onShouldStartLoadWithRequest={(req: { url: string }) => req.url === 'about:blank'}
        javaScriptEnabled
        domStorageEnabled={false}
        allowFileAccess={false}
        allowFileAccessFromFileURLs={false}
        allowUniversalAccessFromFileURLs={false}
        setSupportMultipleWindows={false}
        mixedContentMode="never"
        cacheEnabled={false}
        incognito
        style={styles.web}
      />
      {state === 'loading' ? (
        <View style={styles.overlay} pointerEvents="none">
          <ActivityIndicator color={colors.primary} />
        </View>
      ) : null}
      {state === 'error' ? (
        <View style={[styles.overlay, { padding: space.md }]}>
          <Banner tone="error" message="No pudimos mostrar el documento. Cierra y ábrelo de nuevo." />
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  web: { flex: 1, backgroundColor: 'transparent' },
  overlay: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center' },
});
