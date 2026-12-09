import { Ionicons } from '@expo/vector-icons';
import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Modal,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ApiError, messageFor } from '../../api/errors';
import { appApi } from '../../api/endpoints';
import type { LoanDetail } from '../../api/types';
import { useAuth } from '../../auth/AuthProvider';
import { PdfViewer } from '../../components/PdfViewer';
import { shortDate, toBs } from '../../components/rial/linea/model';
import { BackButton, PillButton, RialMark, SummaryRow } from '../../components/rial/linea/parts';
import { statusPill } from '../../components/CreditCard';
import { Banner, Pill } from '../../components/ui';
import { formatBs, formatUsd, toBig, type Money } from '../../lib/money';
import { downloadPdf, ReceiptError, savePdfToDevice, sharePdf } from '../../lib/receipts';
import {
  formatPercent,
  installmentAlert,
  installmentPayAmount,
  installmentRemaining,
  loanOutstanding,
  methodLabel,
} from '../../lib/schedule';
import { formatCivilDate, formatInstantDate } from '../../lib/validators';
import { fonts, palette } from '../../theme';

const INST_STATUS: Record<string, [string, string]> = {
  paid: ['Pagada', palette.verdeOscuro],
  scheduled: ['Por vencer', palette.apagado],
  overdue: ['Vencida', palette.rojoTexto],
  cancelled: ['Cancelada', palette.apagado],
};

/** 404: no existe o no es del trabajador → volver a la lista (Anexo A). */
function loanError(e: unknown): string {
  return e instanceof ApiError && e.status === 404 ? 'No encontramos este crédito. Vuelve a la lista.' : messageFor(e);
}

export default function CreditDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { profile } = useAuth();
  const [credit, setCredit] = useState<LoanDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [opening, setOpening] = useState(false);
  const [viewing, setViewing] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  // Tasa de hoy: la deuda está en dólares y se muestra en bolívares, como en Inicio y Mi línea.
  const [rate, setRate] = useState<Money | null>(null);
  const [busy, setBusy] = useState<'share' | 'save' | null>(null);

  useEffect(() => {
    let cancelled = false;
    appApi
      .installments()
      .then((cal) => {
        if (!cancelled) setRate(cal.usd_to_bs_rate ?? null);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, []);

  const load = useCallback(async () => {
    try {
      const detail = await appApi.loan(id);
      setCredit(detail);
      setError(null);
    } catch (e) {
      setError(loanError(e));
    }
  }, [id]);

  useEffect(() => {
    let cancelled = false;
    appApi
      .loan(id)
      .then((detail) => {
        if (!cancelled) setCredit(detail);
      })
      .catch((e) => {
        if (!cancelled) setError(loanError(e));
      });
    return () => {
      cancelled = true;
    };
  }, [id]);

  // En revisión: el banco no confirmó el desembolso; las cuotas NO son exigibles (guía §9.2).
  const inReview = credit?.status === 'disbursement_failed' || credit?.status === 'disbursing';
  const outstanding = credit ? loanOutstanding(credit.installments) : '0.00';
  const hasOverdue = !!credit?.installments.some((i) => i.status === 'overdue');
  const grace = credit?.grace_period_days_snapshot ?? 0;
  const payAmount = credit ? installmentPayAmount(credit.installments) : null;
  const canPay = credit?.status === 'active' && !!profile?.payment_destination;

  const openReceipt = async () => {
    setOpening(true);
    try {
      // La URL prefirmada vence en 1 hora: se pide el detalle de nuevo para traer una fresca (§3.6).
      const fresh = await appApi.loan(id);
      setCredit(fresh);
      if (!fresh.receipt_download_url) return;
      // M1: el comprobante se ve dentro de la app, sin guardarlo (la URL vence en 1 hora).
      const file = await downloadPdf(fresh.receipt_download_url, `comprobante-credito-${fresh.id.slice(0, 8)}`);
      setViewing(await file.base64());
      file.delete();
    } catch (e) {
      setError(
        e instanceof ApiError
          ? messageFor(e)
          : 'No pudimos abrir el contrato. Revisa tu conexión e inténtalo de nuevo.',
      );
    } finally {
      setOpening(false);
    }
  };

  // Compartir o descargar el comprobante: se pide una URL fresca (vence en 1 hora) y se baja el PDF.
  const receiptFile = async () => {
    const fresh = await appApi.loan(id);
    setCredit(fresh);
    if (!fresh.receipt_download_url) throw new ReceiptError('Este crédito todavía no tiene comprobante.');
    return downloadPdf(fresh.receipt_download_url, `comprobante-credito-${fresh.id.slice(0, 8)}`);
  };

  const shareOrSave = async (kind: 'share' | 'save') => {
    setBusy(kind);
    try {
      const file = await receiptFile();
      if (kind === 'share') await sharePdf(file, 'Contrato del crédito');
      else if ((await savePdfToDevice(file, 'Contrato del crédito')) === 'saved') {
        Alert.alert('Contrato guardado', `Guardamos «${file.name}» en tu teléfono.`);
      }
    } catch (e) {
      Alert.alert(
        'No pudimos preparar el contrato',
        e instanceof ApiError
          ? messageFor(e)
          : e instanceof ReceiptError
            ? e.message
            : 'Revisa tu conexión e inténtalo de nuevo.',
      );
    } finally {
      setBusy(null);
    }
  };

  /** Dólares del crédito en bolívares a la tasa de hoy; sin tasa todavía, en dólares. */
  // La tasa del propio detalle manda; la del calendario queda de respaldo (servidor anterior).
  const shownRate = credit?.usd_to_bs_rate ?? rate;
  const money = (usd: Money | null | undefined) => (shownRate ? formatBs(toBs(usd, shownRate)) : formatUsd(usd));
  const owedUsd = credit ? (inReview ? credit.principal_usd : outstanding) : '0.00';

  return (
    <View style={{ flex: 1, backgroundColor: palette.fondo }}>
      <SafeAreaView edges={['top']} style={styles.head}>
        <RialMark />
        <View style={styles.titleRow}>
          <BackButton />
          <Text style={styles.title} accessibilityRole="header">
            Detalle del crédito
          </Text>
        </View>
      </SafeAreaView>
      <ScrollView
        contentContainerStyle={styles.content}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            tintColor={palette.azul}
            onRefresh={async () => {
              setRefreshing(true);
              await load();
              setRefreshing(false);
            }}
          />
        }
      >
        {error ? <Banner tone="error" message={error} /> : null}
        {!credit && !error ? <ActivityIndicator color={palette.azul} style={{ marginTop: 32 }} /> : null}
        {credit ? (
          <>
            {inReview ? (
              <Banner
                tone="warning"
                title="En revisión"
                message="El banco no confirmó a tiempo si el dinero salió. Un administrador lo está revisando: si salió, el crédito quedará activo; si no, se cancelará y tu cupo se libera. No lo pidas de nuevo."
              />
            ) : null}

            {/* Lo que debe y cómo pagarlo: lo primero que viene a ver */}
            <View style={styles.owed}>
              <View style={styles.owedTop}>
                <Text style={styles.owedLabel}>{inReview ? 'Monto solicitado' : 'Lo que debes'}</Text>
                {statusPill(credit.status)}
              </View>
              <Text style={styles.owedAmount} numberOfLines={1} adjustsFontSizeToFit>
                {money(owedUsd)}
              </Text>
              {shownRate ? <Text style={styles.owedNote}>≈ {formatUsd(owedUsd)} · tasa BCV de hoy</Text> : null}
              {canPay ? (
                // C4: «Pagar cuota» lleva la próxima cuota (más las vencidas); «Pagar otro monto» lo
                // pide. El backend aplica cualquier monto: mora → interés → capital.
                <View style={styles.payBlock}>
                  <PillButton
                    title={payAmount ? `Pagar cuota ${money(payAmount)}` : 'Pagar otro monto'}
                    onPress={() =>
                      router.push(
                        payAmount
                          ? {
                              pathname: '/pay',
                              params: { loanId: credit.id, amountUsd: payAmount, title: 'Pagar cuota' },
                            }
                          : { pathname: '/pay', params: { loanId: credit.id } },
                      )
                    }
                  />
                  {payAmount ? (
                    <Pressable
                      onPress={() => router.push({ pathname: '/pay', params: { loanId: credit.id } })}
                      accessibilityRole="button"
                      hitSlop={8}
                      style={styles.otherLink}
                    >
                      <Text style={styles.link}>Pagar otro monto</Text>
                    </Pressable>
                  ) : null}
                </View>
              ) : null}
            </View>

            {hasOverdue && !inReview ? (
              <Banner
                tone="warning"
                message="Tienes cuotas vencidas: no podrás pedir otro crédito hasta ponerte al día, aunque estén en período de gracia."
              />
            ) : null}

            <View style={styles.block}>
              <SummaryRow
                label="Recibiste"
                value={credit.principal_bs ? formatBs(credit.principal_bs) : money(credit.principal_usd)}
              />
              <SummaryRow
                label={`Total en ${credit.installments_count} cuota${credit.installments_count === 1 ? '' : 's'}`}
                value={money(credit.total_payable_usd)}
              />
              {toBig(credit.total_interest_usd).gt(0) ? (
                <SummaryRow label="Intereses" value={money(credit.total_interest_usd)} />
              ) : null}
              {credit.fees?.map((fee) => (
                <View key={fee.name} style={{ gap: 2 }}>
                  <SummaryRow label={`${fee.name} (${formatPercent(fee.percent)})`} value={money(fee.amount_usd)} />
                  {fee.applied_on_installment ? (
                    <Text style={styles.small}>Se cobra en la cuota {fee.applied_on_installment}</Text>
                  ) : null}
                </View>
              ))}
              {!credit.fees?.length && toBig(credit.total_fees_usd).gt(0) ? (
                <SummaryRow label="Comisiones" value={money(credit.total_fees_usd)} />
              ) : null}
              {credit.amortization_method_snapshot ? (
                <SummaryRow
                  label="Modalidad"
                  value={methodLabel(credit.amortization_method_snapshot) ?? credit.amortization_method_snapshot}
                />
              ) : null}
              {credit.fx_rate_at_disbursement ? (
                <SummaryRow label="Tasa del día que lo pediste" value={formatBs(credit.fx_rate_at_disbursement)} />
              ) : null}
              {grace > 0 ? (
                <SummaryRow label="Días de gracia" value={`${grace} día${grace === 1 ? '' : 's'} sin mora`} />
              ) : null}
              <SummaryRow label="Pedido el" value={formatInstantDate(credit.requested_at)} />
            </View>

            {credit.receipt_download_url ? (
              <View style={[styles.block, styles.contract]}>
                <Pressable
                  onPress={openReceipt}
                  disabled={opening}
                  accessibilityRole="button"
                  accessibilityLabel="Ver el contrato del crédito"
                  style={({ pressed }) => [styles.contractMain, pressed && { opacity: 0.6 }]}
                >
                  <Ionicons name="document-text-outline" size={20} color={palette.azul} />
                  <View style={{ flex: 1 }}>
                    <Text style={styles.contractTitle}>Contrato del crédito</Text>
                    <Text style={styles.small}>{opening ? 'Abriendo…' : 'Toca para leerlo'}</Text>
                  </View>
                </Pressable>
                <Pressable
                  onPress={() => void shareOrSave('share')}
                  disabled={busy !== null}
                  accessibilityRole="button"
                  accessibilityLabel="Compartir el contrato"
                  hitSlop={4}
                  style={({ pressed }) => [styles.iconBtn, (pressed || busy === 'share') && { opacity: 0.5 }]}
                >
                  <Ionicons name="share-social-outline" size={19} color={palette.tinta} />
                </Pressable>
                <Pressable
                  onPress={() => void shareOrSave('save')}
                  disabled={busy !== null}
                  accessibilityRole="button"
                  accessibilityLabel="Descargar el contrato"
                  hitSlop={4}
                  style={({ pressed }) => [styles.iconBtn, (pressed || busy === 'save') && { opacity: 0.5 }]}
                >
                  <Ionicons name="download-outline" size={19} color={palette.tinta} />
                </Pressable>
              </View>
            ) : null}

            <Text style={styles.section}>Tus cuotas</Text>
            <View style={[styles.block, { gap: 0, paddingVertical: 4 }]}>
              {credit.installments.map((s, k) => {
                const [label, tint] = INST_STATUS[s.status] ?? [s.status, palette.apagado];
                const alert = inReview ? null : installmentAlert(s);
                const owed = s.status !== 'paid' && s.status !== 'cancelled' && toBig(s.outstanding_usd).gt(0);
                const remaining = inReview ? null : installmentRemaining(s);
                return (
                  <View key={s.sequence_number} style={[styles.inst, k > 0 && styles.instLine]}>
                    <View style={styles.instRow}>
                      <Ionicons
                        name={s.status === 'paid' ? 'checkmark-circle' : 'ellipse-outline'}
                        size={20}
                        color={s.status === 'paid' ? palette.verde : palette.lineaCampo}
                      />
                      <View style={{ flex: 1 }}>
                        <Text style={styles.instName}>Cuota {s.sequence_number}</Text>
                        <Text style={styles.small}>Vence el {shortDate(s.due_date)}</Text>
                      </View>
                      <View style={{ alignItems: 'flex-end' }}>
                        <Text style={styles.instAmount}>
                          {/* Los bolívares de la cuota los calcula el servidor (tasa completa): no se recalculan */}
                          {owed && !inReview
                            ? s.outstanding_bs
                              ? formatBs(s.outstanding_bs)
                              : money(s.outstanding_usd)
                            : s.total_amount_bs
                              ? formatBs(s.total_amount_bs)
                              : money(s.total_amount_usd)}
                        </Text>
                        <Text style={[styles.small, { color: tint }]}>
                          {owed && !inReview && s.status !== 'scheduled' ? 'Debes' : label}
                        </Text>
                      </View>
                    </View>
                    {remaining && toBig(remaining.paid).gt(0) ? (
                      <Text style={[styles.small, styles.instExtra, { color: palette.verdeOscuro }]}>
                        Ya abonaste {money(remaining.paid)}
                      </Text>
                    ) : null}
                    {alert?.kind === 'grace' ? (
                      <View style={[styles.instExtra, { alignItems: 'flex-start', gap: 2 }]}>
                        <Pill label={`En gracia hasta ${formatCivilDate(alert.until)}`} tone="warning" />
                        <Text style={styles.small}>Venció, pero puedes pagarla sin recargo hasta esa fecha.</Text>
                      </View>
                    ) : alert?.kind === 'mora' ? (
                      <Text style={[styles.small, styles.instExtra, { color: palette.rojoTexto }]}>
                        En mora: incluye {money(alert.mora)} de recargo.
                      </Text>
                    ) : null}
                  </View>
                );
              })}
            </View>
            {inReview ? (
              <Text style={styles.small}>Estas cuotas no se cobran mientras el crédito esté en revisión.</Text>
            ) : null}
          </>
        ) : null}
      </ScrollView>
      <Modal visible={!!viewing} animationType="slide" onRequestClose={() => setViewing(null)}>
        <SafeAreaView style={{ flex: 1, backgroundColor: palette.fondo }} edges={['top', 'bottom']}>
          <View style={styles.viewerHead}>
            <Text style={styles.title}>Contrato del crédito</Text>
            <Pressable onPress={() => setViewing(null)} accessibilityRole="button" hitSlop={10}>
              <Text style={styles.link}>Cerrar</Text>
            </Pressable>
          </View>
          {viewing ? <PdfViewer base64={viewing} /> : null}
        </SafeAreaView>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  head: { paddingHorizontal: 18, paddingTop: 6, gap: 8 },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  title: { fontFamily: fonts.extrabold, fontSize: 16, color: palette.tinta },
  content: { gap: 14, paddingHorizontal: 18, paddingTop: 14, paddingBottom: 32 },
  // El monto va suelto sobre el fondo, como en «Usar mi línea»: es el dato de la pantalla
  owed: { gap: 2 },
  owedTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  owedLabel: { fontFamily: fonts.regular, fontSize: 14, color: palette.texto },
  owedAmount: {
    fontFamily: fonts.extrabold,
    fontSize: 36,
    lineHeight: 42,
    letterSpacing: -1.6,
    color: palette.tinta,
    fontVariant: ['tabular-nums'],
  },
  owedNote: { fontFamily: fonts.regular, fontSize: 14, color: palette.texto },
  payBlock: { gap: 4, marginTop: 14 },
  otherLink: { alignSelf: 'center', paddingVertical: 10 },
  link: { fontFamily: fonts.bold, fontSize: 14, color: palette.azul },
  block: { gap: 10, padding: 16, borderRadius: 18, backgroundColor: palette.blanco },
  small: { fontFamily: fonts.regular, fontSize: 12.5, lineHeight: 17, color: palette.apagado },
  contract: { flexDirection: 'row', alignItems: 'center', paddingVertical: 12 },
  contractMain: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 12 },
  contractTitle: { fontFamily: fonts.bold, fontSize: 14, color: palette.tinta },
  iconBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: palette.fondo,
  },
  section: { fontFamily: fonts.extrabold, fontSize: 15, color: palette.tinta, marginTop: 6 },
  inst: { paddingVertical: 12, gap: 6 },
  instLine: { borderTopWidth: 1, borderTopColor: palette.linea },
  instRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  instName: { fontFamily: fonts.bold, fontSize: 14, color: palette.tinta },
  instAmount: { fontFamily: fonts.extrabold, fontSize: 14, color: palette.tinta, fontVariant: ['tabular-nums'] },
  instExtra: { marginLeft: 32 },
  viewerHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', padding: 18 },
});
