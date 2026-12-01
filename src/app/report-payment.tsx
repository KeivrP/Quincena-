import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { messageFor } from '../api/errors';
import { appApi } from '../api/endpoints';
import type { Loan, PaymentOptions } from '../api/types';
import { useAuth } from '../auth/AuthProvider';
import { formatBs, formatUsd, Toast, useToast } from '../components/rial';
import { bsToUsd, doneFromAbono, loanLabel, payErrorView, usdToBsCeil } from '../components/rial/pagar/logic';
import { PaymentDone, type DoneData } from '../components/rial/pagar/PaymentDone';
import { BigInput, InfoNote, PillButton, RialMark, ScreenTitle, partStyles } from '../components/rial/pagar/parts';
import { TransferForm, type TransferSubmit } from '../components/rial/pagar/TransferForm';
import { usePayer } from '../components/rial/pagar/usePayer';
import { formatAmount, isValidAmount, normalizeAmountInput, toBig } from '../lib/money';
import { loanOutstanding } from '../lib/schedule';
import { todayInCaracas } from '../lib/validators';
import { fonts, palette } from '../theme';

/**
 * Abono a UN crédito (guía Rial §3.4). «Pagar cuota» llega con `amount` (USD de lo pendiente) y
 * «Abonar otro monto» sin él. Se envía `amount_bs`, que es lo que valida el banco; el backend deriva
 * el USD a la tasa del día del pago. El pago va a la cuenta receptora de `GET /app/payment-options`.
 */
export default function ReportPayment() {
  const params = useLocalSearchParams<{ loanId?: string; amount?: string; mode?: string }>();
  const { refreshProfile } = useAuth();
  const payer = usePayer();
  const toast = useToast();
  const [options, setOptions] = useState<PaymentOptions | null>(null);
  const [loans, setLoans] = useState<Loan[] | null>(null);
  const [loanId, setLoanId] = useState(params.loanId ?? '');
  const [debtOf, setDebtOf] = useState<{ loanId: string; usd: string } | null>(null);
  const [amount, setAmount] = useState('');
  const [amountError, setAmountError] = useState<string | null>(null);
  const [step, setStep] = useState<'amount' | 'transfer'>('amount');
  const [loadError, setLoadError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [err, setErr] = useState<ReturnType<typeof payErrorView> | null>(null);
  const [done, setDone] = useState<DoneData | null>(null);

  const rate = options?.usd_to_bs_rate ?? null;
  const debtUsd = debtOf && debtOf.loanId === loanId ? debtOf.usd : null;
  const debtBs = debtUsd && rate ? usdToBsCeil(debtUsd, rate) : null;
  const loan = loans?.find((l) => l.id === loanId);

  useEffect(() => {
    let cancelled = false;
    appApi
      .paymentOptions()
      .then((o) => {
        if (cancelled) return;
        setOptions(o);
        // «Pagar cuota»: el monto pendiente en USD pasa a Bs a la tasa de hoy, redondeado hacia arriba
        if (params.amount && toBig(params.amount).gt(0)) {
          setAmount(formatAmount(usdToBsCeil(params.amount, o.usd_to_bs_rate)));
        }
      })
      .catch((e) => {
        if (!cancelled) setLoadError(messageFor(e));
      });
    appApi
      .loans()
      .then((list) => {
        if (cancelled) return;
        // Solo se abona a créditos activos: los «en revisión» todavía no son deuda (guía §9.1)
        const active = list.filter((l) => l.status === 'active');
        setLoans(active);
        setLoanId((id) => (active.some((l) => l.id === id) ? id : (active[0]?.id ?? '')));
      })
      .catch((e) => {
        if (!cancelled) {
          setLoans([]);
          setLoadError(messageFor(e));
        }
      });
    return () => {
      cancelled = true;
    };
  }, [params.amount]);

  // Lo que se debe en el crédito elegido: es el máximo del abono
  useEffect(() => {
    if (!loanId) return;
    let cancelled = false;
    appApi
      .loan(loanId)
      .then((d) => {
        if (!cancelled) setDebtOf({ loanId, usd: loanOutstanding(d.installments) });
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [loanId]);

  const amountBs = normalizeAmountInput(amount);
  const amountOk = isValidAmount(amountBs);

  const toTransfer = () => {
    if (!amountOk) return setAmountError('Escribe cuánto vas a abonar.');
    if (debtBs && toBig(amountBs).gt(debtBs)) {
      return setAmountError(`Lo máximo es ${formatBs(debtBs)}, lo que debes en este crédito.`);
    }
    setAmountError(null);
    setErr(null);
    setStep('transfer');
  };

  const submit = async (body: TransferSubmit) => {
    if (!rate) return;
    setErr(null);
    setSubmitting(true);
    try {
      const tx = await appApi.reportPayment(loanId, { amount_bs: amountBs, payment_date: todayInCaracas(), ...body });
      setDone(doneFromAbono(tx, { amountBs, rate, loan, debtUsd }));
      refreshProfile().catch(() => undefined);
    } catch (e) {
      setErr(payErrorView(e));
    } finally {
      setSubmitting(false);
    }
  };

  if (done) {
    return (
      <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
        <ScrollView contentContainerStyle={{ flexGrow: 1 }}>
          <PaymentDone data={done} onDone={() => router.replace('/home')} />
        </ScrollView>
      </SafeAreaView>
    );
  }

  const title = params.mode === 'installment' ? 'Pagar cuota' : 'Abonar a un crédito';
  const ready = !!options && !!loans;

  return (
    <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
      <ScrollView contentContainerStyle={partStyles.screen} keyboardShouldPersistTaps="handled">
        <RialMark />
        <ScreenTitle
          title={step === 'transfer' ? 'Haz tu pago móvil' : title}
          onBack={step === 'transfer' ? () => setStep('amount') : undefined}
        />

        {loadError ? <InfoNote tone="error">{loadError}</InfoNote> : null}
        {!ready && !loadError ? <ActivityIndicator color={palette.azul} style={{ marginTop: 32 }} /> : null}

        {options && loans && !options.receiving_account ? (
          <InfoNote tone="warning">
            Todavía no hay una cuenta para recibir pagos. Tus cuotas se siguen descontando de tu nómina; si quieres
            adelantar un pago, consulta con RRHH.
          </InfoNote>
        ) : null}

        {options?.receiving_account && loans && loans.length === 0 ? (
          <View style={{ gap: 10, paddingVertical: 24 }}>
            <Text style={styles.emptyTitle}>No tienes créditos por pagar</Text>
            <Text style={styles.text}>Cuando uses tu línea, aquí podrás adelantar tus cuotas.</Text>
          </View>
        ) : null}

        {options?.receiving_account && loans && loans.length > 0 && step === 'amount' ? (
          <>
            <View style={{ gap: 8 }} accessibilityRole="radiogroup" accessibilityLabel="A qué crédito va el pago">
              <Text style={styles.label}>A qué crédito va</Text>
              {loans.map((l) => {
                const on = l.id === loanId;
                return (
                  <Pressable
                    key={l.id}
                    onPress={() => setLoanId(l.id)}
                    accessibilityRole="radio"
                    accessibilityState={{ selected: on }}
                    style={[styles.loan, { borderColor: on ? palette.azul : 'transparent' }]}
                  >
                    <View style={[styles.radio, { borderColor: on ? palette.azul : palette.lineaCampo }]}>
                      {on ? <View style={styles.dot} /> : null}
                    </View>
                    <View style={{ flex: 1, gap: 1 }}>
                      <Text style={styles.loanName}>{loanLabel(l)}</Text>
                      <Text style={styles.loanSub}>
                        {on && debtBs ? `Debes ${formatBs(debtBs)}` : `${l.installments_count} cuotas`}
                      </Text>
                    </View>
                  </Pressable>
                );
              })}
            </View>

            <BigInput
              label="Monto a abonar (Bs.)"
              value={amount}
              onChangeText={(v) => {
                setAmount(v.replace(/[^\d.,]/g, ''));
                setAmountError(null);
              }}
              keyboardType="decimal-pad"
              inputMode="decimal"
              placeholder="0,00"
              autoFocus={!params.amount}
              error={amountError}
              hint={amountOk && rate ? `≈ ${formatUsd(bsToUsd(amountBs, rate))} · tasa BCV de hoy` : undefined}
            />
            {debtBs && amountBs !== debtBs ? (
              <Pressable onPress={() => setAmount(formatAmount(debtBs))} accessibilityRole="button" hitSlop={8}>
                <Text style={styles.link}>Pagar todo lo de este crédito · {formatBs(debtBs)}</Text>
              </Pressable>
            ) : null}

            <Text style={styles.text}>Se aplica primero a la cuota más antigua: mora, interés y luego capital.</Text>

            <PillButton
              title={amountOk ? `Continuar · ${formatBs(amountBs)}` : 'Continuar'}
              disabled={!amountOk || !loanId}
              onPress={toTransfer}
              style={{ marginTop: 'auto' }}
            />
          </>
        ) : null}

        {options?.receiving_account && step === 'transfer' ? (
          <>
            {loan ? <Text style={styles.forLoan}>Va a: {loanLabel(loan)}</Text> : null}
            <TransferForm
              amountBs={amountBs}
              amountUsd={rate ? bsToUsd(amountBs, rate) : '0'}
              receiving={options.receiving_account}
              payer={payer}
              submitting={submitting}
              error={err?.message}
              errorField={err?.field}
              suggestBs={err?.suggestBs}
              onUseSuggested={(bs) => {
                setAmount(formatAmount(bs));
                setErr(null);
                toast.show('Ajustamos el monto a lo que debes');
              }}
              onCopied={() => toast.show('Copiado')}
              onSubmit={submit}
            />
          </>
        ) : null}
      </ScrollView>
      <Toast message={toast.message} />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: palette.fondo },
  label: { fontFamily: fonts.semibold, fontSize: 13, color: palette.texto },
  loan: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 14,
    borderRadius: 18,
    borderWidth: 2,
    backgroundColor: palette.blanco,
    minHeight: 60,
  },
  radio: { width: 22, height: 22, borderRadius: 99, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
  dot: { width: 10, height: 10, borderRadius: 99, backgroundColor: palette.azul },
  loanName: { fontFamily: fonts.bold, fontSize: 14, color: palette.tinta },
  loanSub: { fontFamily: fonts.regular, fontSize: 12.5, color: palette.texto, fontVariant: ['tabular-nums'] },
  link: { fontFamily: fonts.extrabold, fontSize: 13, color: palette.azul, fontVariant: ['tabular-nums'] },
  text: { fontFamily: fonts.regular, fontSize: 12.5, lineHeight: 17.5, color: palette.texto },
  forLoan: { fontFamily: fonts.semibold, fontSize: 13, color: palette.texto, marginTop: -6 },
  emptyTitle: { fontFamily: fonts.extrabold, fontSize: 20, letterSpacing: -0.02 * 20, color: palette.tinta },
});
