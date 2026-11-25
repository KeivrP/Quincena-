import type { File } from 'expo-file-system';
import { useState } from 'react';
import { Alert, View, type StyleProp, type ViewStyle } from 'react-native';
import { ApiError, messageFor } from '../api/errors';
import { ReceiptError, savePdfToDevice, sharePdf } from '../lib/receipts';
import { space } from '../theme';
import { Button } from './ui';

/**
 * Botones «Compartir» y «Descargar» de un recibo en PDF. `getFile` arma o descarga el PDF en la
 * caché de la app justo antes de usarlo (la URL del comprobante del crédito vence en 1 hora, así
 * que no se guarda de antes).
 */
export function ReceiptActions({
  getFile,
  title,
  style,
}: {
  getFile: () => Promise<File>;
  title: string;
  style?: StyleProp<ViewStyle>;
}) {
  const [busy, setBusy] = useState<'share' | 'save' | null>(null);

  const run = async (kind: 'share' | 'save') => {
    setBusy(kind);
    try {
      const file = await getFile();
      if (kind === 'share') {
        await sharePdf(file, title);
      } else if ((await savePdfToDevice(file, title)) === 'saved') {
        Alert.alert('Recibo guardado', `Guardamos «${file.name}» en tu teléfono.`);
      }
    } catch (e) {
      const msg =
        e instanceof ApiError
          ? messageFor(e)
          : e instanceof ReceiptError
            ? e.message
            : 'Revisa tu conexión e inténtalo de nuevo.';
      Alert.alert('No pudimos preparar el recibo', msg);
    } finally {
      setBusy(null);
    }
  };

  return (
    <View style={[{ flexDirection: 'row', gap: space.sm }, style]}>
      <Button
        title="Compartir"
        icon="share-social-outline"
        variant="outline"
        style={{ flex: 1 }}
        loading={busy === 'share'}
        disabled={busy !== null}
        onPress={() => void run('share')}
      />
      <Button
        title="Descargar"
        icon="download-outline"
        variant="outline"
        style={{ flex: 1 }}
        loading={busy === 'save'}
        disabled={busy !== null}
        onPress={() => void run('save')}
      />
    </View>
  );
}
