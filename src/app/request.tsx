import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ApiError, messageFor } from '../api/errors';
import { appApi } from '../api/endpoints';
import type { LoanQuote } from '../api/types';
import { useAuth } from '../auth/AuthProvider';
import { Chips, confirmHaptic } from '../components/rial';
import { AmountSlider } from '../components/rial/linea/AmountSlider';
import { AMOUNT_STEP, lineAccess, shortDate, toBs } from '../components/rial/linea/model';
import { BackButton, PillButton, RialMark, SummaryRow } from '../components/rial/linea/parts';
import { Banner } from '../components/ui';
import { formatBs, formatUsd, toBig, type Money } from '../lib/money';
import { scheduleShape, shapeHint } from '../lib/schedule';
import { formatCivilDate } from '../lib/validators';
import { confirmSensitiveAction } from '../security/device';
import { fonts, palette } from '../theme';

// Reasones de negocio que mandan a otra pantalla en vez de mostrarse como error genérico.
const ONBOARDING_REASONS: Record<string, string> = {
  credit_agreement_not_signed: '/onboarding/contract',
  payout_account_not_registered: '/onboarding/payout',
};

const STEP = AMOUNT_STEP;
const SHORTCUTS = [25, 50, 100];

/** Etiqueta del cargo según el método: interés, comisión o ambos. */
function chargeLabel(q: LoanQuote): string {
  const interest = toBig(q.total_interest_usd).gt(0);
  const fees = toBig(q.total_fees_usd).gt(0);
  if (fees && !interest) return 'Comisión';
  if (fees && interest) return 'Intereses y comisiones';
  return 'Intereses';
}

/**
 * «Usar mi línea» (prototipo `INFO.pedir`): una sola pantalla. Monto con atajos y barra; cuota,
 * intereses y total se recalculan solos; la cantidad de cuotas la decide el backend (decisión D1);
 * se confirma con la huella en la misma pantalla.
 */
export default function RequestCredit() {
  const { profile } = useAuth();
  const product = profile?.credit_product;
  const noProduct = profile ? product === null : false;

  // Tope práctico y mínimo: la misma regla que usa Inicio para habilitar «Usar mi línea».
  const access = useMemo(() => lineAccess(profile), [profile]);
  const maxAmount: Money = access.maxUsd;
  const minAmount = access.minUsd;
  const maxNumber = Number(maxAmount);
  const canRequest = access.canRequest;

  const [amount, setAmountState] = useState<Money>(() =>
    toBig(maxAmount).gte(50) ? '50.00' : toBig(maxAmount).toFixed(2),
  );
  const [quote, setQuote] = useState<LoanQuote | null>(null);
  const [rate, setRate] = useState<Money | null>(null);
  const [quoting, setQuoting] = useState(false);
  const [quoteError, setQuoteError] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState<{ msg: string; retryable: boolean } | null>(null);
  // Tasa de respaldo (BCV no respondió): el trabajador tiene que aceptarla explícitamente (§7.2).
  const [acceptedStaleRate, setAcceptedStaleRate] = useState(false);
  const [destination, setDestination] = useState<string | null>(null);
  const seq = useRef(0);
  // Mientras se arrastra la barra del monto, la pantalla no se desplaza (si no, se roban el gesto)
  const [sliding, setSliding] = useState(false);

  // Al cambiar el monto, la cotización anterior deja de valer.
  const setAmount = (value: Money) => {
    setAmountState(value);
    setQuote(null);
    setQuoteError(null);
    setSendError(null);
    setAcceptedStaleRate(false);
  };

  // Cuenta de destino: la principal (los desembolsos nuevos van ahí).
  useEffect(() => {
    let cancelled = false;
    appApi
      .payoutAccounts()
      .then((list) => {
        const p = list.find((a) => a.is_primary) ?? list[0];
        if (!cancelled && p) setDestination(`${p.bank_code} · •••• ${p.phone.slice(-4)}`);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, []);

  // Cotizar es sin efectos: se recalcula al cambiar el monto (con debounce).
  useEffect(() => {
    if (!canRequest || !toBig(amount).gt(0)) return;
    const id = ++seq.current;
    const t = setTimeout(async () => {
      setQuoting(true);
      try {
        const q = await appApi.quote(amount);
        if (id === seq.current) {
          setQuote(q);
          setRate(q.usd_to_bs_rate);
        }
      } catch (e) {
        // Precondición sin cumplir (contrato o datos de cobro): llevar a esa pantalla (§7.2 forma B).
        const reason = e instanceof ApiError ? e.reason : undefined;
        if (reason && ONBOARDING_REASONS[reason]) {
          router.replace(ONBOARDING_REASONS[reason] as never);
          return;
        }
        if (id === seq.current) setQuoteError(messageFor(e));
      } finally {
        if (id === seq.current) setQuoting(false);
      }
    }, 350);
    return () => clearTimeout(t);
  }, [amount, canRequest]);

  const amountBs = toBs(amount, rate);
  const shape = quote?.installments.length ? scheduleShape(quote.installments) : null;
  const first = quote?.installments[0] ?? null;
  const qRate = quote?.usd_to_bs_rate ?? null;

  const submit = async () => {
    if (!quote || quote.would_be_rejected) return;
    if (quote.fx_rate_confirmation_required && !acceptedStaleRate) {
      setSendError({ msg: 'Para continuar, acepta usar la tasa de respaldo indicada arriba.', retryable: false });
      return;
    }
    setSendError(null);
    setConfirming(true);
    const check = await confirmSensitiveAction(
      `Confirma que quieres recibir ${formatBs(toBs(quote.principal_usd, qRate))}`,
    );
    setConfirming(false);
    if (!check.ok) return setSendError({ msg: check.message, retryable: false });
    confirmHaptic();
    setSending(true);
    try {
      // Siempre la tasa que el trabajador vio, tal cual (§7.3): si cambió, el servidor responde
      // 409 fx_rate_changed en vez de desembolsar a otra tasa.
      const res = await appApi.requestCredit(amount, {
        accepted_fx_rate_source_date: quote.fx_rate_source_date ?? quote.fx_rate_date,
        accepted_usd_to_bs_rate: quote.usd_to_bs_rate,
      });
      if (res.status === 'disbursed') {
        router.replace({
          pathname: '/result',
          params: {
            status: 'disbursed',
            id: res.loan.id,
            amount: res.loan.principal_usd,
            // C2: lo que RECIBIÓ en Bs (principal × tasa), no el total a pagar de la cotización
            amount_bs: res.loan.principal_bs ?? '',
            first_due: first?.due_date ?? '',
            first_bs: first ? (toBs(first.total_amount_usd, qRate) ?? '') : '',
          },
        });
      } else {
        // 'in_review' (202): el banco no confirmó a tiempo. NUNCA se reintenta (§7.4).
        router.replace({
          pathname: '/result',
          params: { status: 'in_review', message: res.message, ...(res.loanId ? { id: res.loanId } : {}) },
        });
      }
    } catch (e) {
      if (e instanceof ApiError) {
        const reason = e.reason;
        if (reason === 'disbursement_failed') {
          router.replace({ pathname: '/result', params: { status: 'rejected', message: messageFor(e) } });
          return;
        }
        if (reason && ONBOARDING_REASONS[reason]) {
          router.replace(ONBOARDING_REASONS[reason] as never);
          return;
        }
        // 409 con otra clave mientras hay un desembolso sin resolver: misma pantalla de revisión.
        if (reason === 'disbursement_pending_review') {
          router.replace({ pathname: '/result', params: { status: 'in_review', message: messageFor(e) } });
          return;
        }
        if (reason === 'fx_rate_confirmation_required' || reason === 'fx_rate_changed') {
          setQuote(null);
          setSendError({
            msg:
              reason === 'fx_rate_changed'
                ? 'La tasa cambió desde que viste el monto. Revisa el monto nuevo y vuelve a confirmar.'
                : 'La tasa del día no está disponible y se usaría una de respaldo. Revísala y acéptala para seguir.',
            retryable: false,
          });
          // Se vuelve a cotizar con el mismo monto para mostrar la tasa nueva.
          seq.current += 1;
          appApi
            .quote(amount)
            .then((q) => {
              setQuote(q);
              setRate(q.usd_to_bs_rate);
            })
            .catch(() => undefined);
          return;
        }
      }
      setSendError({ msg: messageFor(e), retryable: e instanceof ApiError && e.retryable });
    } finally {
      setSending(false);
    }
  };

  const chipOptions = [
    ...SHORTCUTS.filter((v) => v >= minAmount && v <= maxNumber).map((v) => ({
      key: v.toFixed(2),
      label: rate ? `${Math.round((v * Number(rate)) / 1000)} mil` : `$${v}`,
      accessibilityLabel: rate ? formatBs(toBs(v.toFixed(2), rate)) : formatUsd(v.toFixed(2)),
    })),
    ...(maxNumber >= minAmount
      ? [{ key: maxAmount, label: 'Máx', accessibilityLabel: 'El máximo que puedes pedir' }]
      : []),
  ];

  const receiveLabel = quote ? `Recibir ${formatBs(toBs(quote.principal_usd, qRate))}` : 'Recibir';

  return (
    <SafeAreaView edges={['top', 'bottom']} style={{ flex: 1, backgroundColor: palette.fondo }}>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled" scrollEnabled={!sliding}>
        <RialMark height={18} />
        <View style={styles.head}>
          <BackButton />
          <Text style={styles.headTitle}>Usar mi línea</Text>
        </View>

        {noProduct ? (
          <Banner
            tone="warning"
            title="Sin producto de crédito"
            message="Todavía no tienes un producto de crédito asignado. Habla con RRHH de tu empresa."
          />
        ) : !canRequest ? (
          <Banner
            tone="info"
            message={
              lineAccess(profile, rate).message ??
              'Ahora no tienes cupo disponible. Cuando pagues tus cuotas, se libera.'
            }
          />
        ) : (
          <>
            <View
              style={styles.amountBlock}
              accessible
              accessibilityLabel={amountBs ? formatBs(amountBs) : formatUsd(amount)}
            >
              <Text style={styles.amount} numberOfLines={1} adjustsFontSizeToFit>
                {amountBs ? formatBs(amountBs) : formatUsd(amount)}
              </Text>
              <Text style={styles.amountNote}>
                {amountBs ? `≈ ${formatUsd(amount)} · tasa BCV de hoy` : 'Calculando en bolívares…'}
              </Text>
            </View>

            <AmountSlider
              value={Number(amount)}
              min={minAmount}
              max={maxNumber}
              step={STEP}
              onSlidingChange={setSliding}
              onChange={(v) => setAmount((v >= maxNumber ? toBig(maxAmount) : toBig(String(v))).toFixed(2))}
              formatValue={(v) => formatUsd(v.toFixed(2))}
            />
            <Chips variant="amount" options={chipOptions} value={amount} onChange={setAmount} />

            <View style={styles.summary}>
              {quoting && !quote ? (
                <ActivityIndicator color={palette.azul} />
              ) : quoteError ? (
                <Text style={styles.error}>{quoteError}</Text>
              ) : quote ? (
                <>
                  <SummaryRow
                    label={shape?.kind === 'even' ? 'Cuota' : 'Primera cuota'}
                    value={
                      shape?.kind === 'even'
                        ? `${quote.installments_count} × ${formatBs(toBs(shape.amount, qRate))}`
                        : formatBs(toBs(first?.total_amount_usd, qRate))
                    }
                  />
                  {shape && shapeHint(shape, quote.installments_count) ? (
                    <Text style={styles.hint}>{shapeHint(shape, quote.installments_count)}</Text>
                  ) : null}
                  <SummaryRow label={chargeLabel(quote)} value={formatBs(toBs(quote.total_charge_usd, qRate))} />
                  {first ? <SummaryRow label="Primera cuota" value={shortDate(first.due_date)} /> : null}
                  <SummaryRow
                    top
                    label="Total a pagar"
                    value={
                      <Text style={styles.total}>
                        {formatBs(quote.total_payable_bs)}
                        <Text style={styles.totalUsd}> · {formatUsd(quote.total_payable_usd)}</Text>
                      </Text>
                    }
                  />
                </>
              ) : (
                <ActivityIndicator color={palette.azul} />
              )}
            </View>

            {quote && (quote.fx_rate_is_stale || quote.fx_rate_confirmation_required) ? (
              <View style={{ gap: 8 }}>
                <Banner
                  tone="warning"
                  title="Tasa de respaldo"
                  message={`El BCV no respondió: se usa la tasa del ${formatCivilDate(
                    quote.fx_rate_source_date ?? quote.fx_rate_date,
                  )} (${quote.fx_rate_age_days} día${quote.fx_rate_age_days === 1 ? '' : 's'} de antigüedad).`}
                />
                {quote.fx_rate_confirmation_required ? (
                  <Pressable
                    onPress={() => setAcceptedStaleRate((v) => !v)}
                    style={styles.check}
                    accessibilityRole="checkbox"
                    accessibilityState={{ checked: acceptedStaleRate }}
                  >
                    <Ionicons name={acceptedStaleRate ? 'checkbox' : 'square-outline'} size={22} color={palette.azul} />
                    <Text style={[styles.hint, { flex: 1, fontSize: 14 }]}>
                      Acepto usar esta tasa ({formatBs(quote.usd_to_bs_rate)} por dólar)
                    </Text>
                  </Pressable>
                ) : null}
              </View>
            ) : null}

            {quote?.would_be_rejected && quote.exceeds_credit_limit ? (
              // Lo único que falla es el cupo: en vez de un error, se ofrece el extra-crédito.
              <View style={{ gap: 8 }}>
                <Banner
                  tone="info"
                  title="Supera tu cupo disponible"
                  message="Puedes pedirlo como extra-crédito: RRHH de tu empresa lo revisa y puede aprobarlo completo o por un monto menor."
                />
                <PillButton
                  title="Pedir como extra-crédito"
                  variant="outline"
                  height={46}
                  onPress={() => router.push({ pathname: '/extra-credit/new', params: { amount } })}
                />
              </View>
            ) : quote?.would_be_rejected ? (
              <Banner
                tone="warning"
                title="No podemos aprobar este monto"
                message={quote.rejection_reason ?? 'Prueba con un monto menor.'}
              />
            ) : null}

            {destination ? <Text style={styles.destination}>Llega a tu pago móvil {destination}</Text> : null}

            {sendError ? (
              <Banner
                tone="error"
                title={sendError.retryable ? 'No pudimos confirmar' : undefined}
                message={sendError.retryable ? `${sendError.msg} Reintentar no duplica el crédito.` : sendError.msg}
              />
            ) : null}

            <PillButton
              title={confirming ? 'Verificando huella…' : sendError?.retryable ? 'Reintentar' : receiveLabel}
              height={56}
              icon={<Ionicons name="finger-print" size={20} color={palette.blanco} />}
              disabled={!quote || quote.would_be_rejected || quoting || confirming}
              onPress={() => void submit()}
              style={{ marginTop: 4 }}
            />
          </>
        )}
      </ScrollView>

      <Modal visible={sending} transparent animationType="fade">
        <View style={styles.overlay}>
          <View style={styles.overlayCard}>
            <ActivityIndicator color={palette.azul} size="large" />
            <Text style={styles.overlayTitle}>Enviando tu dinero</Text>
            <Text style={[styles.hint, { textAlign: 'center' }]}>Puede tardar unos segundos. No cierres la app.</Text>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  content: { flexGrow: 1, gap: 16, paddingHorizontal: 18, paddingTop: 6, paddingBottom: 20 },
  head: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  headTitle: { fontFamily: fonts.extrabold, fontSize: 16, color: palette.tinta },
  amountBlock: { alignItems: 'center', gap: 2, paddingTop: 10 },
  amount: {
    fontFamily: fonts.extrabold,
    fontSize: 38,
    lineHeight: 42,
    letterSpacing: -1.9,
    color: palette.tinta,
    fontVariant: ['tabular-nums'],
  },
  amountNote: { fontFamily: fonts.regular, fontSize: 14, color: palette.texto },
  summary: {
    gap: 8,
    padding: 14,
    borderRadius: 18,
    backgroundColor: palette.blanco,
    minHeight: 60,
    justifyContent: 'center',
  },
  total: { fontFamily: fonts.extrabold, fontSize: 14, color: palette.tinta, fontVariant: ['tabular-nums'] },
  totalUsd: { fontFamily: fonts.medium, color: palette.texto },
  hint: { fontFamily: fonts.regular, fontSize: 12.5, color: palette.texto },
  error: { fontFamily: fonts.semibold, fontSize: 14, color: palette.rojoTexto },
  check: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 44 },
  destination: { textAlign: 'center', fontFamily: fonts.regular, fontSize: 12.5, color: palette.texto },
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(8,21,48,0.45)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  overlayCard: {
    backgroundColor: palette.blanco,
    borderRadius: 22,
    padding: 24,
    alignItems: 'center',
    gap: 10,
    width: '100%',
  },
  overlayTitle: { fontFamily: fonts.extrabold, fontSize: 18, color: palette.tinta },
});
