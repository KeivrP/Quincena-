import { Ionicons } from '@expo/vector-icons';
import * as Crypto from 'expo-crypto';
import { router } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { USE_MOCK } from '../../api/config';
import { ApiError, messageFor } from '../../api/errors';
import { appApi } from '../../api/endpoints';
import type { CreditAgreement } from '../../api/types';
import { useAuth } from '../../auth/AuthProvider';
import { PdfViewer } from '../../components/PdfViewer';
import { confirmHaptic } from '../../components/rial';
import { InlineError } from '../../components/rial/entrada/AuthForms';
import { CONTRACT_POINTS, PillButton, StepHeader } from '../../components/rial/entrada';
import { BackButton, RialMark } from '../../components/rial/linea/parts';
import { formatInstantDate } from '../../lib/validators';
import { downloadPdf } from '../../lib/receipts';
import { authenticateWithDevice, canUseDeviceLock } from '../../security/device';
import { fonts, palette } from '../../theme';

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

/**
 * Paso 2 de 3, «Firma tu contrato» (INFO.reg): el contrato se lee DENTRO de la app (informe de QA,
 * M1) y se firma con la huella. La huella confirma que firma el dueño del teléfono; lo que se envía
 * al servidor no cambia (el hash del PDF mostrado). Sin huella ni PIN configurados, se firma con el
 * botón solo.
 */
export default function ContractScreen() {
  const insets = useSafeAreaInsets();
  const { profile, refreshProfile } = useAuth();
  const [contract, setContract] = useState<CreditAgreement | null>(null);
  const [accepted, setAccepted] = useState(false);
  const [signing, setSigning] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [viewed, setViewed] = useState<Viewed | null>(null);
  const [viewerOpen, setViewerOpen] = useState(false);
  const [opening, setOpening] = useState(false);
  const [hasLock, setHasLock] = useState(true);

  useEffect(() => {
    canUseDeviceLock()
      .then(setHasLock)
      .catch(() => setHasLock(false));
  }, []);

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

  // Cada apertura pide una URL fresca y descarga el PDF.
  const open = async () => {
    setOpening(true);
    setError(null);
    try {
      const c = (await load()) ?? contract;
      if (!c) return;
      setViewed(await downloadContract(c.download_url));
      setViewerOpen(true);
    } catch (e) {
      setError(e instanceof ApiError ? messageFor(e) : 'No pudimos descargar el contrato. Revisa tu conexión.');
    } finally {
      setOpening(false);
    }
  };

  const sign = async () => {
    if (!accepted) return;
    setError(null);
    if (hasLock) {
      setVerifying(true);
      const ok = await authenticateWithDevice('Firma tu contrato con tu huella');
      setVerifying(false);
      if (!ok) return;
    }
    setSigning(true);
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
      confirmHaptic();
      await refreshProfile();
      router.replace('/');
    } catch (e) {
      // Los dos 409 (ya firmado / el documento cambió) llegan sin reason: se relee el contrato.
      if (e instanceof ApiError && e.status === 409) {
        const now = await load();
        if (now?.signed) {
          await refreshProfile();
          router.replace('/');
          return;
        }
        // El PDF cambió: no es un error del usuario. Se muestra la versión nueva (QA M1).
        setViewed(null);
        setNotice('El contrato se actualizó. Te mostramos la versión nueva: revísala y vuelve a firmar.');
        if (now) {
          try {
            setViewed(await downloadContract(now.download_url));
            setViewerOpen(true);
          } catch {
            // Si no baja, queda «Leer contrato aquí»
          }
        }
        return;
      }
      setError(e instanceof Error && !('problem' in e) ? e.message : messageFor(e));
    } finally {
      setSigning(false);
    }
  };

  // Desde Perfil se llega aquí con el contrato ya firmado: se consulta, no se vuelve a firmar.
  const signed = contract ? contract.signed : !!profile?.credit_agreement_signed;
  const signedOn = contract?.accepted_at ? formatInstantDate(contract.accepted_at) : null;

  const signLabel = verifying ? 'Verificando huella…' : hasLock ? 'Firmar con huella' : 'Firmar contrato';

  return (
    <View style={{ flex: 1, backgroundColor: palette.fondo }}>
      {signed ? (
        <View style={[styles.signedHead, { paddingTop: insets.top + 6 }]}>
          <RialMark height={18} />
          <View style={styles.signedTitleRow}>
            <BackButton />
            <Text style={styles.signedTitle} accessibilityRole="header">
              Contrato marco
            </Text>
          </View>
        </View>
      ) : (
        <StepHeader step={2} />
      )}
      <ScrollView contentContainerStyle={[styles.body, { paddingBottom: insets.bottom + 18 }]}>
        {error ? <InlineError message={error} /> : null}
        {notice ? (
          <View style={styles.notice}>
            <Text style={styles.noticeText}>{notice}</Text>
          </View>
        ) : null}

        <View style={styles.doc}>
          <View style={styles.docHead}>
            <View style={styles.docIcon}>
              <Ionicons name="document-text-outline" size={21} color={palette.azul} />
            </View>
            <View style={{ flex: 1, gap: 2 }}>
              <Text style={styles.docTitle}>Contrato marco de crédito</Text>
              <Text style={styles.docSub}>
                {signed
                  ? signedOn
                    ? `Lo firmaste el ${signedOn}`
                    : 'Ya lo firmaste'
                  : 'Otorgante: Soluciones Financieras 2024'}
              </Text>
            </View>
            {!contract ? <ActivityIndicator color={palette.azul} /> : null}
          </View>
          {CONTRACT_POINTS.map((p) => (
            <View key={p} style={styles.point}>
              <Text style={styles.pointMark}>✓</Text>
              <Text style={styles.pointText}>{p}</Text>
            </View>
          ))}
          <PillButton
            title={signed ? 'Ver contrato' : 'Leer contrato aquí'}
            variant="outline"
            height={42}
            loading={opening}
            disabled={!contract}
            onPress={open}
          />
        </View>

        {signed ? null : (
          <>
            <Pressable
              onPress={() => setAccepted((a) => !a)}
              accessibilityRole="checkbox"
              accessibilityState={{ checked: accepted }}
              style={styles.agree}
            >
              <View style={[styles.box, accepted && styles.boxOn]}>
                {accepted ? <Text style={styles.boxMark}>✓</Text> : null}
              </View>
              <Text style={styles.agreeText}>He leído el contrato y acepto sus condiciones</Text>
            </Pressable>

            <PillButton
              title={signLabel}
              icon={hasLock ? 'finger-print' : undefined}
              disabled={!accepted || !contract || verifying}
              loading={signing}
              onPress={sign}
              style={{ marginTop: 'auto' }}
            />
          </>
        )}
      </ScrollView>

      <Modal visible={viewerOpen && !!viewed} animationType="slide" onRequestClose={() => setViewerOpen(false)}>
        <SafeAreaView style={{ flex: 1, backgroundColor: palette.fondo }} edges={['top', 'bottom']}>
          <View style={styles.viewerHead}>
            <Text style={styles.viewerTitle}>Contrato marco de crédito</Text>
            <Pressable
              onPress={() => setViewerOpen(false)}
              accessibilityRole="button"
              accessibilityLabel="Cerrar contrato"
              hitSlop={10}
            >
              <Text style={styles.viewerClose}>Cerrar</Text>
            </Pressable>
          </View>
          {viewed ? <PdfViewer base64={viewed.base64} /> : null}
        </SafeAreaView>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  signedHead: { gap: 16, paddingHorizontal: 18, paddingBottom: 4, alignItems: 'stretch' },
  signedTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  signedTitle: { fontFamily: fonts.extrabold, fontSize: 16, color: palette.tinta },
  body: { flexGrow: 1, gap: 12, paddingTop: 14, paddingHorizontal: 16 },
  notice: { padding: 12, borderRadius: 14, backgroundColor: palette.azulSuave },
  noticeText: { fontFamily: fonts.semibold, fontSize: 13, lineHeight: 18, color: palette.tinta },
  doc: { gap: 12, padding: 16, borderRadius: 20, backgroundColor: palette.blanco },
  docHead: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  docIcon: {
    width: 44,
    height: 44,
    borderRadius: 14,
    backgroundColor: palette.azulSuave,
    alignItems: 'center',
    justifyContent: 'center',
  },
  docTitle: { fontFamily: fonts.bold, fontSize: 14, color: palette.tinta },
  docSub: { fontFamily: fonts.regular, fontSize: 12.5, color: palette.texto },
  point: { flexDirection: 'row', gap: 8 },
  pointMark: { fontFamily: fonts.black, fontSize: 13.5, color: palette.verde },
  pointText: { flex: 1, fontFamily: fonts.regular, fontSize: 13.5, lineHeight: 19.5, color: palette.tinta },
  agree: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 4, paddingHorizontal: 2 },
  box: {
    width: 22,
    height: 22,
    borderRadius: 7,
    borderWidth: 2,
    borderColor: palette.lineaCampo,
    backgroundColor: palette.blanco,
    alignItems: 'center',
    justifyContent: 'center',
  },
  boxOn: { borderColor: palette.azul, backgroundColor: palette.azul },
  boxMark: { color: palette.blanco, fontFamily: fonts.black, fontSize: 13 },
  agreeText: { flex: 1, fontFamily: fonts.regular, fontSize: 14, color: palette.tinta },
  viewerHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  viewerTitle: { fontFamily: fonts.bold, fontSize: 16, color: palette.tinta },
  viewerClose: { fontFamily: fonts.bold, fontSize: 14, color: palette.azul },
});
