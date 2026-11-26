import { Ionicons } from '@expo/vector-icons';
import * as Crypto from 'expo-crypto';
import { router } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Modal, Pressable, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { USE_MOCK } from '../../api/config';
import { ApiError, messageFor } from '../../api/errors';
import { appApi } from '../../api/endpoints';
import type { CreditAgreement } from '../../api/types';
import { useAuth } from '../../auth/AuthProvider';
import { PdfViewer } from '../../components/PdfViewer';
import { Steps } from '../../components/Steps';
import { Banner, Button, Card, OrangeHeader, Screen, T } from '../../components/ui';
import { downloadPdf } from '../../lib/receipts';
import { colors, radius, space } from '../../theme';

function toHex(buf: ArrayBuffer): string {
  return Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, '0')).join('');
}

/** El PDF del contrato tal como lo vio el trabajador: su base64 (para el visor) y su SHA-256. */
type Viewed = { url: string; base64: string; sha256: string };

/**
 * Descarga el contrato en el momento (la URL prefirmada vence en ~1 h) a la caché de la app y
 * calcula el SHA-256 de ESOS bytes: se firma exactamente lo que se mostró (guía §6.1).
 */
async function downloadContract(url: string): Promise<Viewed> {
  const file = await downloadPdf(url, 'contrato-marco');
  const bytes = await file.bytes();
  const sha256 = USE_MOCK
    ? await Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, url)
    : toHex(await Crypto.digest(Crypto.CryptoDigestAlgorithm.SHA256, bytes.buffer as ArrayBuffer));
  const base64 = await file.base64();
  file.delete();
  return { url, base64, sha256 };
}

export default function ContractScreen() {
  const { refreshProfile } = useAuth();
  const [contract, setContract] = useState<CreditAgreement | null>(null);
  const [accepted, setAccepted] = useState(false);
  const [opened, setOpened] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [viewed, setViewed] = useState<Viewed | null>(null);
  const [viewerOpen, setViewerOpen] = useState(false);
  const [opening, setOpening] = useState(false);

  const load = useCallback(async () => {
    try {
      const c = await appApi.creditAgreement();
      setContract(c);
      setError(null);
      return c;
    } catch (e) {
      setError(messageFor(e));
      return null;
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    appApi
      .creditAgreement()
      .then((c) => {
        if (!cancelled) setContract(c);
      })
      .catch((e) => {
        if (!cancelled) setError(messageFor(e));
      });
    return () => {
      cancelled = true;
    };
  }, []);

  // M1: el contrato se lee DENTRO de la app. Cada apertura pide una URL fresca y descarga el PDF.
  const open = async () => {
    setOpening(true);
    setError(null);
    try {
      const c = (await load()) ?? contract;
      if (!c) return;
      setViewed(await downloadContract(c.download_url));
      setViewerOpen(true);
      setOpened(true);
    } catch (e) {
      setError(e instanceof ApiError ? messageFor(e) : 'No pudimos descargar el contrato. Revisa tu conexión.');
    } finally {
      setOpening(false);
    }
  };

  const sign = async () => {
    setLoading(true);
    setError(null);
    try {
      const fresh = (await load()) ?? contract;
      if (!fresh) return;
      // Se firma el hash de lo que se mostró; si no se abrió, se descarga ahora.
      const shown = viewed ?? (await downloadContract(fresh.download_url));
      const hash = shown.sha256;
      if (fresh.pdf_sha256 && fresh.pdf_sha256.toLowerCase() !== hash) {
        throw new Error('El documento cambió. Ábrelo de nuevo antes de firmar.');
      }
      await appApi.signCreditAgreement(hash);
      await refreshProfile();
      router.replace('/');
    } catch (e) {
      // Los dos 409 (ya firmado / el documento cambió) llegan sin reason: se relee el contrato.
      // Si ya está firmado se avanza; si no, hay que verlo de nuevo y firmar con clave nueva (§6.1).
      if (e instanceof ApiError && e.status === 409) {
        const now = await load();
        if (now?.signed) {
          await refreshProfile();
          router.replace('/');
          return;
        }
        // El PDF cambió (p. ej. tras una actualización del contrato): no es un error del usuario.
        // Se muestra la versión nueva para que la lea y firme (QA M1).
        setViewed(null);
        setOpened(false);
        setNotice('El contrato se actualizó. Te mostramos la versión nueva: revísala y vuelve a firmar.');
        if (now) {
          try {
            setViewed(await downloadContract(now.download_url));
            setViewerOpen(true);
            setOpened(true);
          } catch {
            // Si no baja, queda el botón «Leer contrato»
          }
        }
        return;
      }
      setError(e instanceof Error && !('problem' in e) ? e.message : messageFor(e));
    } finally {
      setLoading(false);
    }
  };

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <OrangeHeader title="Contrato marco" back={false} subtitle="Se firma una sola vez">
        <Steps current={1} />
      </OrangeHeader>
      <Screen edges={[]}>
        {error ? (
          <View style={{ marginBottom: space.md }}>
            <Banner tone="error" message={error} />
          </View>
        ) : null}
        {notice ? (
          <View style={{ marginBottom: space.md }}>
            <Banner tone="info" message={notice} />
          </View>
        ) : null}
        <Card>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}>
            <View
              style={{
                width: 52,
                height: 52,
                borderRadius: radius.md,
                backgroundColor: colors.primarySoft,
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <Ionicons name="document-text" size={26} color={colors.primary} />
            </View>
            <View style={{ flex: 1 }}>
              <T variant="h3">Contrato marco de crédito</T>
              <T variant="caption" color={colors.textMuted}>
                PDF · Regula todos tus créditos futuros
              </T>
            </View>
            {!contract ? <ActivityIndicator color={colors.primary} /> : null}
          </View>
          <Button
            title={opened ? 'Ver de nuevo' : 'Leer contrato'}
            variant="outline"
            icon="eye-outline"
            style={{ marginTop: space.md }}
            onPress={open}
            loading={opening}
            disabled={!contract}
          />
        </Card>

        <View style={{ marginTop: space.md, gap: space.sm }}>
          {[
            'Las cuotas se descuentan de tu nómina o las pagas por pago móvil.',
            'Ninguna cuota puede superar 1/3 de tu salario (LOTTT art. 154).',
            'Firmas una sola vez; cada crédito nuevo usa este mismo contrato.',
          ].map((t) => (
            <View key={t} style={{ flexDirection: 'row', gap: space.sm }}>
              <Ionicons name="checkmark-circle" size={18} color={colors.success} />
              <T style={{ flex: 1 }}>{t}</T>
            </View>
          ))}
        </View>

        <Pressable
          onPress={() => setAccepted((a) => !a)}
          style={{ flexDirection: 'row', gap: space.sm, alignItems: 'center', marginTop: space.lg }}
        >
          <Ionicons
            name={accepted ? 'checkbox' : 'square-outline'}
            size={22}
            color={accepted ? colors.primary : colors.textMuted}
          />
          <T style={{ flex: 1 }}>He leído el contrato y acepto sus condiciones.</T>
        </Pressable>

        <Button
          title="Firmar contrato"
          icon="create-outline"
          style={{ marginTop: space.lg }}
          disabled={!accepted || !contract}
          loading={loading}
          onPress={sign}
        />
        {!opened ? (
          <T variant="caption" color={colors.textMuted} style={{ textAlign: 'center', marginTop: space.sm }}>
            Te recomendamos leerlo completo antes de firmar.
          </T>
        ) : null}
      </Screen>
      <Modal visible={viewerOpen && !!viewed} animationType="slide" onRequestClose={() => setViewerOpen(false)}>
        <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }} edges={['top', 'bottom']}>
          <View
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: 'space-between',
              padding: space.md,
            }}
          >
            <T variant="h3">Contrato marco</T>
            <Button title="Cerrar" variant="ghost" onPress={() => setViewerOpen(false)} />
          </View>
          {viewed ? <PdfViewer base64={viewed.base64} /> : null}
        </SafeAreaView>
      </Modal>
    </View>
  );
}
