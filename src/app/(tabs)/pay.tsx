import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { messageFor } from '../../api/errors';
import { appApi } from '../../api/endpoints';
import type { PaymentOptions } from '../../api/types';
import { formatBs, formatUsd } from '../../components/rial';
import { bsToUsd, isOptionKind, monthOf, optionCopy } from '../../components/rial/pagar/logic';
import { BigInput, InfoNote, PillButton, RialMark, ScreenTitle, partStyles } from '../../components/rial/pagar/parts';
import { payFlow } from '../../components/rial/pagar/payFlow';
import { isValidAmount, normalizeAmountInput, toBig } from '../../lib/money';
import { fonts, palette } from '../../theme';

type Choice = 'next_due' | 'through_month' | 'total' | 'other';

/**
 * Pagar, paso 1 (prototipo «¿Cuánto quieres pagar?», guía Rial §3.1): próxima cuota, todo el mes,
 * todo lo que debo u otro monto, cada uno en Bs con su referencia en dólares. Un solo pago móvil se
 * reparte entre todos los créditos, empezando por la cuota más antigua.
 */
export default function Pay() {
  const params = useLocalSearchParams<{ kind?: string; month?: string }>();
  const month = typeof params.month === 'string' && /^\d{4}-\d{2}$/.test(params.month) ? params.month : undefined;
  const [data, setData] = useState<PaymentOptions | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [choice, setChoice] = useState<Choice | null>(isOptionKind(params.kind) ? params.kind : null);
  const [other, setOther] = useState('');
  const [otherError, setOtherError] = useState<string | null>(null);

  // Cada vez que se vuelve a la pestaña: los montos cambian con cada pago y con la tasa del día.
  useFocusEffect(
    useCallback(() => {
      let cancelled = false;
      setError(null);
      appApi
        .paymentOptions(month)
        .then((d) => {
          if (cancelled) return;
          setData(d);
          setChoice((c) => c ?? d.options[0]?.kind ?? 'other');
        })
        .catch((e) => {
          if (!cancelled) setError(messageFor(e));
        });
      return () => {
        cancelled = true;
      };
    }, [month]),
  );

  // Si llegan params nuevos (p. ej. «Pagar todo diciembre» desde Tus pagos), se elige esa opción
  const [lastKind, setLastKind] = useState(params.kind);
  if (params.kind !== lastKind) {
    setLastKind(params.kind);
    if (isOptionKind(params.kind)) setChoice(params.kind);
  }

  const today = data?.fx_rate_date ?? '';
  const total = data?.options.find((o) => o.kind === 'total');
  const picked = data?.options.find((o) => o.kind === choice) ?? null;
  const otherBs = normalizeAmountInput(other);
  const amountBs = choice === 'other' ? (isValidAmount(otherBs) ? otherBs : null) : (picked?.amount_bs ?? null);

  const next = () => {
    if (!data?.receiving_account || !amountBs) {
      if (choice === 'other') setOtherError('Escribe cuánto vas a pagar.');
      return;
    }
    if (choice === 'other' && total && toBig(amountBs).gt(total.amount_bs)) {
      setOtherError(`Lo máximo es ${formatBs(total.amount_bs)}, lo que debes en total.`);
      return;
    }
    const usd = choice === 'other' || !picked ? bsToUsd(amountBs, data.usd_to_bs_rate) : picked.amount_usd;
    payFlow.setDraft({
      amountBs,
      amountUsd: usd,
      rate: data.usd_to_bs_rate,
      receiving: data.receiving_account,
      label: choice === 'other' || !picked ? 'Otro monto' : optionCopy(picked, today, month ?? monthOf(today)).title,
    });
    router.push('/pay/transfer');
  };

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <ScrollView contentContainerStyle={partStyles.screen} keyboardShouldPersistTaps="handled">
        <RialMark />
        <ScreenTitle title="¿Cuánto quieres pagar?" />

        {error ? <InfoNote tone="error">{error}</InfoNote> : null}
        {!data && !error ? <ActivityIndicator color={palette.azul} style={{ marginTop: 32 }} /> : null}

        {data && !data.options.length ? (
          <View style={styles.empty}>
            <Text style={styles.emptyTitle}>No debes nada</Text>
            <Text style={styles.emptyText}>Cuando uses tu línea, aquí verás cuánto te toca pagar.</Text>
            <PillButton title="Usar mi línea" variant="primary" height={48} onPress={() => router.push('/request')} />
          </View>
        ) : null}

        {data && data.options.length > 0 && !data.receiving_account ? (
          <InfoNote tone="warning">
            Todavía no hay una cuenta para recibir pagos. Mientras tanto, tus cuotas se descuentan de tu nómina. Si
            quieres adelantar un pago, consulta con RRHH.
          </InfoNote>
        ) : null}

        {data && data.options.length > 0 && data.receiving_account ? (
          <>
            <View style={{ gap: 8 }} accessibilityRole="radiogroup" accessibilityLabel="Cuánto quieres pagar">
              {data.options.map((o) => {
                const copy = optionCopy(o, today, month ?? monthOf(today));
                return (
                  <OptionRow
                    key={o.kind}
                    on={choice === o.kind}
                    title={copy.title}
                    sub={copy.sub}
                    amount={formatBs(o.amount_bs)}
                    usd={`≈ ${formatUsd(o.amount_usd)}`}
                    onPress={() => setChoice(o.kind)}
                  />
                );
              })}
              <OptionRow
                on={choice === 'other'}
                title="Otro monto"
                sub="Abona lo que quieras"
                onPress={() => setChoice('other')}
              />
            </View>

            {choice === 'other' ? (
              <BigInput
                label="Monto a abonar (Bs.)"
                value={other}
                onChangeText={(v) => {
                  setOther(v.replace(/[^\d.,]/g, ''));
                  setOtherError(null);
                }}
                keyboardType="decimal-pad"
                inputMode="decimal"
                placeholder="0,00"
                autoFocus
                error={otherError}
                hint={
                  isValidAmount(otherBs)
                    ? `≈ ${formatUsd(bsToUsd(otherBs, data.usd_to_bs_rate))} · tasa BCV de hoy`
                    : undefined
                }
              />
            ) : null}

            <Text style={styles.note}>Se aplica primero a la cuota más antigua: mora, interés y luego capital.</Text>

            <PillButton
              title={amountBs ? `Continuar · ${formatBs(amountBs)}` : 'Continuar'}
              disabled={!amountBs}
              onPress={next}
              style={{ marginTop: 'auto' }}
            />
          </>
        ) : null}
      </ScrollView>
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
  note: { fontFamily: fonts.regular, fontSize: 12.5, lineHeight: 17.5, color: palette.texto },
  empty: { gap: 10, paddingVertical: 24 },
  emptyTitle: { fontFamily: fonts.extrabold, fontSize: 20, letterSpacing: -0.02 * 20, color: palette.tinta },
  emptyText: { fontFamily: fonts.regular, fontSize: 14, lineHeight: 21, color: palette.texto, marginBottom: 6 },
});
