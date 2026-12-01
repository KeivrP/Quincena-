import { Redirect, router } from 'expo-router';
import { useEffect, useState } from 'react';
import { ScrollView, StyleSheet } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { appApi } from '../../api/endpoints';
import type { Loan } from '../../api/types';
import { doneFromPayment } from '../../components/rial/pagar/logic';
import { PaymentDone } from '../../components/rial/pagar/PaymentDone';
import { payFlow } from '../../components/rial/pagar/payFlow';
import { palette } from '../../theme';

/**
 * Pagar, paso 3: el comprobante. Un pago = un comprobante aunque cubra varios créditos; el desglose
 * por crédito sale de `loans` de la respuesta (guía Rial §3.2).
 */
export default function PayDone() {
  const result = payFlow.result();
  const [loans, setLoans] = useState<Loan[]>([]);

  useEffect(() => {
    let cancelled = false;
    appApi
      .loans()
      .then((l) => {
        if (!cancelled) setLoans(l);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, []);

  if (!result) return <Redirect href="/pay" />;

  return (
    <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
      <ScrollView contentContainerStyle={{ flexGrow: 1 }}>
        <PaymentDone
          data={doneFromPayment(result, loans)}
          onDone={() => {
            payFlow.clear();
            router.replace('/home');
          }}
        />
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: palette.fondo },
});
