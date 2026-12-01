import { Redirect, router } from 'expo-router';
import { useState } from 'react';
import { ScrollView, StyleSheet } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { appApi } from '../../api/endpoints';
import { useAuth } from '../../auth/AuthProvider';
import { Toast, useToast } from '../../components/rial';
import { bsToUsd, payErrorView } from '../../components/rial/pagar/logic';
import { RialMark, ScreenTitle, partStyles } from '../../components/rial/pagar/parts';
import { payFlow } from '../../components/rial/pagar/payFlow';
import { TransferForm, type TransferSubmit } from '../../components/rial/pagar/TransferForm';
import { usePayer } from '../../components/rial/pagar/usePayer';
import { todayInCaracas } from '../../lib/validators';
import { palette } from '../../theme';

/**
 * Pagar, paso 2 (prototipo «Haz tu pago móvil», guía Rial §3.2): el trabajador hace el pago móvil
 * con los datos copiados, escribe la referencia y toca «Ya pagué». `POST /app/payments` con
 * `amount_bs` (lo que valida el banco), la fecha de hoy y su `Idempotency-Key`.
 */
export default function PayTransfer() {
  const draft = payFlow.draft();
  const { refreshProfile } = useAuth();
  const payer = usePayer();
  const toast = useToast();
  const [amountBs, setAmountBs] = useState(draft?.amountBs ?? '');
  const [submitting, setSubmitting] = useState(false);
  const [err, setErr] = useState<ReturnType<typeof payErrorView> | null>(null);

  if (!draft) return <Redirect href="/pay" />;
  const amountUsd = amountBs === draft.amountBs ? draft.amountUsd : bsToUsd(amountBs, draft.rate);

  const submit = async (body: TransferSubmit) => {
    setErr(null);
    setSubmitting(true);
    try {
      const result = await appApi.pay({ amount_bs: amountBs, payment_date: todayInCaracas(), ...body });
      payFlow.setResult(result);
      refreshProfile().catch(() => undefined);
      router.replace('/pay/done');
    } catch (e) {
      setErr(payErrorView(e));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
      <ScrollView contentContainerStyle={partStyles.screen} keyboardShouldPersistTaps="handled">
        <RialMark />
        <ScreenTitle title="Haz tu pago móvil" />
        <TransferForm
          amountBs={amountBs}
          amountUsd={amountUsd}
          receiving={draft.receiving}
          payer={payer}
          submitting={submitting}
          error={err?.message}
          errorField={err?.field}
          suggestBs={err?.suggestBs}
          onUseSuggested={(bs) => {
            setAmountBs(bs);
            setErr(null);
            toast.show('Ajustamos el monto a lo que debes');
          }}
          onCopied={() => toast.show('Copiado')}
          onSubmit={submit}
        />
      </ScrollView>
      <Toast message={toast.message} />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: palette.fondo },
});
