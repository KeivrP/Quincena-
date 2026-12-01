import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, BackHandler, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { messageFor } from '../../api/errors';
import { appApi } from '../../api/endpoints';
import type { LoanDetail, PaymentOptions } from '../../api/types';
import { useAuth } from '../../auth/AuthProvider';
import { formatBs, formatUsd, Toast, useToast } from '../../components/rial';
import {
  firstStep,
  globalChoices,
  knownAmount,
  loanChoices,
  maxPayableBs,
  otherAmountError,
  parsePayParams,
  payTarget,
  usdOf,
  type AmountChoice,
  type KnownAmount,
} from '../../components/rial/pagar/flow';
import { doneFromAbono, doneFromPayment, loanLabel, payErrorView } from '../../components/rial/pagar/logic';
import { PaymentDone, type DoneData } from '../../components/rial/pagar/PaymentDone';
import { BigInput, InfoNote, PillButton, RialMark, ScreenTitle, partStyles } from '../../components/rial/pagar/parts';
import { TransferForm, type TransferSubmit } from '../../components/rial/pagar/TransferForm';
import { usePayer } from '../../components/rial/pagar/usePayer';
import { formatAmountTyping, isValidAmount, typedAmountToMoney } from '../../lib/money';
import { loanOutstanding } from '../../lib/schedule';
import { todayInCaracas } from '../../lib/validators';
import { fonts, palette } from '../../theme';

type Step = 'choose' | 'transfer' | 'done';

/**
 * Pagar: un solo flujo para todo (a todos los créditos o a uno). Entradas:
 * - «Pagar» del Inicio, «Pagar todo {mes}», «Pagar Bs. X» de una cuota → monto ya conocido: directo
 *   a «Haz tu pago móvil» (con «Cambiar monto» por si quiere otro).
 * - Pestaña Pagar sin parámetros o «Abonar otro monto» → «¿Cuánto quieres pagar?».
 * Con `loanId` el pago va a ese crédito (`POST /app/loans/{id}/payments`); sin él se reparte entre
 * todos desde la cuota más antigua (`POST /app/payments`). Ambos con `amount_bs` e Idempotency-Key.
 */
export default function Pay() {
  // Los params se comparan por valor: el objeto puede cambiar de identidad en cada render
  const rawKey = JSON.stringify(useLocalSearchParams());
  const p = useMemo(() => parsePayParams(JSON.parse(rawKey) as Record<string, unknown>), [rawKey]);
  const target = payTarget(p);
  const { refreshProfile } = useAuth();
  const payer = usePayer();
  const toast = useToast();

  const [data, setData] = useState<PaymentOptions | null>(null);
  const [detail, setDetail] = useState<LoanDetail | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [step, setStep] = useState<Step | null>(null);
  // Si se entró directo al pago móvil, «Atrás» vuelve a la pantalla de origen, no a la elección
  const [choseHere, setChoseHere] = useState(false);
  const [chosen, setChoice] = useState<string | null>(null);
  const [other, setOther] = useState('');
  const [otherError, setOtherError] = useState<string | null>(null);
  const [amount, setAmount] = useState<KnownAmount | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [err, setErr] = useState<ReturnType<typeof payErrorView> | null>(null);
  const [done, setDone] = useState<DoneData | null>(null);

  // Una sola carga: tasa y cuenta receptora; el detalle del crédito solo si el pago es a uno
  useEffect(() => {
    let cancelled = false;
    Promise.all([appApi.paymentOptions(p.month ?? undefined), p.loanId ? appApi.loan(p.loanId) : null])
      .then(([options, loan]) => {
        if (cancelled) return;
        setData(options);
        setDetail(loan);
        const known = knownAmount(p, options);
        setAmount(known);
        setStep(firstStep(p, options));
      })
      .catch((e) => {
        if (!cancelled) setLoadError(messageFor(e));
      });
    return () => {
      cancelled = true;
    };
  }, [p]);

  const choices: AmountChoice[] = useMemo(() => {
    if (!data) return [];
    if (target === 'loan') return detail ? loanChoices(detail, data.usd_to_bs_rate) : [];
    return globalChoices(data, p.month);
  }, [data, detail, target, p.month]);

  const maxBs = data ? maxPayableBs(p, data, detail) : null;
  // Sin elección explícita, la primera opción (o «Otro monto» si no hay opciones)
  const choice = chosen ?? choices[0]?.key ?? 'other';
  const picked = choices.find((c) => c.key === choice) ?? null;
  const otherBs = typedAmountToMoney(other);
  const owesNothing = !!data && (target === 'loan' ? !!detail && !maxBs : data.options.length === 0);

  const goBack = useCallback(() => {
    if (step === 'transfer' && choseHere) {
      setErr(null);
      setStep('choose');
      return true;
    }
    if (router.canGoBack()) router.back();
    else router.replace('/home');
    return true;
  }, [step, choseHere]);

  // Atrás del sistema (Android) sigue la misma regla que la flecha de la pantalla
  useEffect(() => {
    if (step === 'done') return;
    const sub = BackHandler.addEventListener('hardwareBackPress', goBack);
    return () => sub.remove();
  }, [goBack, step]);

  const continueFromChoice = () => {
    if (!data) return;
    if (choice === 'other' || !picked) {
      const bs = isValidAmount(otherBs) ? otherBs : null;
      const error = otherAmountError(bs, maxBs, target === 'loan');
      if (error || !bs) return setOtherError(error);
      setAmount({ amountBs: bs, amountUsd: usdOf(bs, data.usd_to_bs_rate) });
    } else {
      setAmount({ amountBs: picked.amountBs, amountUsd: picked.amountUsd });
    }
    setErr(null);
    setChoseHere(true);
    setStep('transfer');
  };

  const submit = async (body: TransferSubmit) => {
    if (!data || !amount) return;
    setErr(null);
    setSubmitting(true);
    const request = { amount_bs: amount.amountBs, payment_date: todayInCaracas(), ...body };
    try {
      if (target === 'loan' && p.loanId) {
        const debtUsd = detail ? loanOutstanding(detail.installments.filter((i) => i.status !== 'cancelled')) : null;
        const tx = await appApi.reportPayment(p.loanId, request);
        setDone(
          doneFromAbono(tx, {
            amountBs: amount.amountBs,
            rate: data.usd_to_bs_rate,
            loan: detail ?? undefined,
            debtUsd,
          }),
        );
      } else {
        const result = await appApi.pay(request);
        // Los nombres de los créditos del desglose («Crédito de $200 · del 10/11»)
        const loans = await appApi.loans().catch(() => []);
        setDone(doneFromPayment(result, loans));
      }
      setStep('done');
      refreshProfile().catch(() => undefined);
    } catch (e) {
      setErr(payErrorView(e));
    } finally {
      setSubmitting(false);
    }
  };

  if (step === 'done' && done) {
    return (
      <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
        <ScrollView contentContainerStyle={{ flexGrow: 1 }}>
          <PaymentDone data={done} onDone={() => router.replace('/home')} />
        </ScrollView>
      </SafeAreaView>
    );
  }

  const forLoan = target === 'loan' && detail ? loanLabel(detail) : null;
  const title = step === 'transfer' ? 'Haz tu pago móvil' : (p.title ?? '¿Cuánto quieres pagar?');

  return (
    <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
      <ScrollView contentContainerStyle={partStyles.screen} keyboardShouldPersistTaps="handled">
        <RialMark />
        <ScreenTitle title={title} onBack={() => goBack()} />
        {forLoan ? <Text style={styles.forLoan}>Va a: {forLoan}</Text> : null}

        {loadError ? <InfoNote tone="error">{loadError}</InfoNote> : null}
        {!data && !loadError ? <ActivityIndicator color={palette.azul} style={{ marginTop: 32 }} /> : null}

        {owesNothing ? (
          <View style={styles.empty}>
            <Text style={styles.emptyTitle}>{target === 'loan' ? 'Este crédito no tiene saldo' : 'No debes nada'}</Text>
            <Text style={styles.text}>Cuando uses tu línea, aquí verás cuánto te toca pagar.</Text>
            <PillButton title="Usar mi línea" variant="primary" height={48} onPress={() => router.push('/request')} />
          </View>
        ) : null}

        {data && !owesNothing && !data.receiving_account ? (
          <InfoNote tone="warning">
            Todavía no hay una cuenta para recibir pagos. Tus cuotas se siguen descontando de tu nómina; si quieres
            adelantar un pago, consulta con RRHH.
          </InfoNote>
        ) : null}

        {data?.receiving_account && !owesNothing && step === 'choose' ? (
          <>
            <View style={{ gap: 8 }} accessibilityRole="radiogroup" accessibilityLabel="Cuánto quieres pagar">
              {choices.map((c) => (
                <OptionRow
                  key={c.key}
                  on={choice === c.key}
                  title={c.title}
                  sub={c.sub}
                  amount={formatBs(c.amountBs)}
                  usd={`≈ ${formatUsd(c.amountUsd)}`}
                  onPress={() => setChoice(c.key)}
                />
              ))}
              <OptionRow
                on={choice === 'other'}
                title="Otro monto"
                sub="Paga lo que quieras"
                onPress={() => setChoice('other')}
              />
            </View>

            {choice === 'other' ? (
              <BigInput
                label="Monto a pagar (Bs.)"
                value={other}
                onChangeText={(v) => {
                  setOther(formatAmountTyping(v));
                  setOtherError(null);
                }}
                keyboardType="decimal-pad"
                inputMode="decimal"
                placeholder="0,00"
                autoFocus
                error={otherError}
                hint={
                  isValidAmount(otherBs)
                    ? `≈ ${formatUsd(usdOf(otherBs, data.usd_to_bs_rate))} · tasa BCV de hoy`
                    : maxBs
                      ? `Hasta ${formatBs(maxBs)}`
                      : undefined
                }
              />
            ) : null}

            <Text style={styles.text}>Se aplica primero a la cuota más antigua: mora, interés y luego capital.</Text>

            <PillButton
              title={
                choice === 'other'
                  ? isValidAmount(otherBs)
                    ? `Pagar ${formatBs(otherBs)}`
                    : 'Pagar'
                  : picked
                    ? `Pagar ${formatBs(picked.amountBs)}`
                    : 'Pagar'
              }
              disabled={choice === 'other' ? !isValidAmount(otherBs) : !picked}
              onPress={continueFromChoice}
              style={{ marginTop: 'auto' }}
            />
          </>
        ) : null}

        {data?.receiving_account && !owesNothing && step === 'transfer' && amount ? (
          <>
            {!choseHere ? (
              <Pressable
                onPress={() => {
                  setErr(null);
                  setChoseHere(true);
                  setStep('choose');
                }}
                accessibilityRole="button"
                hitSlop={8}
              >
                <Text style={styles.link}>Cambiar monto</Text>
              </Pressable>
            ) : null}
            <TransferForm
              amountBs={amount.amountBs}
              amountUsd={amount.amountUsd}
              receiving={data.receiving_account}
              payer={payer}
              submitting={submitting}
              error={err?.message}
              errorField={err?.field}
              suggestBs={err?.suggestBs}
              onUseSuggested={(bs) => {
                setAmount({ amountBs: bs, amountUsd: usdOf(bs, data.usd_to_bs_rate) });
                setErr(null);
                toast.show(`Ajustamos el monto a ${formatBs(bs)}`);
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

function OptionRow({
  on,
  title,
  sub,
  amount,
  usd,
  onPress,
}: {
  on: boolean;
  title: string;
  sub: string;
  amount?: string;
  usd?: string;
  onPress: () => void;
}) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="radio"
      accessibilityState={{ selected: on }}
      accessibilityLabel={[title, sub, amount, usd].filter(Boolean).join(', ')}
      style={[styles.option, { borderColor: on ? palette.azul : 'transparent' }]}
    >
      <View style={[styles.radio, { borderColor: on ? palette.azul : palette.lineaCampo }]}>
        {on ? <View style={styles.dot} /> : null}
      </View>
      <View style={{ flex: 1, gap: 1 }}>
        <Text style={styles.optTitle}>{title}</Text>
        <Text style={styles.optSub}>{sub}</Text>
      </View>
      {amount ? (
        <View style={{ alignItems: 'flex-end' }}>
          <Text style={styles.optAmount}>{amount}</Text>
          <Text style={styles.optUsd}>{usd}</Text>
        </View>
      ) : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: palette.fondo },
  forLoan: { fontFamily: fonts.semibold, fontSize: 13, color: palette.texto, marginTop: -6 },
  link: { fontFamily: fonts.bold, fontSize: 13, color: palette.azul, alignSelf: 'flex-start' },
  option: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 14,
    borderRadius: 18,
    borderWidth: 2,
    backgroundColor: palette.blanco,
    minHeight: 64,
  },
  radio: { width: 22, height: 22, borderRadius: 99, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
  dot: { width: 10, height: 10, borderRadius: 99, backgroundColor: palette.azul },
  optTitle: { fontFamily: fonts.bold, fontSize: 14, color: palette.tinta },
  optSub: { fontFamily: fonts.regular, fontSize: 12.5, color: palette.texto },
  optAmount: { fontFamily: fonts.bold, fontSize: 15, color: palette.tinta, fontVariant: ['tabular-nums'] },
  optUsd: { fontFamily: fonts.regular, fontSize: 12, color: palette.texto, fontVariant: ['tabular-nums'] },
  text: { fontFamily: fonts.regular, fontSize: 12.5, lineHeight: 17.5, color: palette.texto },
  empty: { gap: 10, paddingVertical: 24 },
  emptyTitle: { fontFamily: fonts.extrabold, fontSize: 20, letterSpacing: -0.02 * 20, color: palette.tinta },
});
