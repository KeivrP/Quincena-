import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { appApi } from '../../api/endpoints';
import { messageFor } from '../../api/errors';
import type { LoanDetail } from '../../api/types';
import { SegmentedControl } from '../../components/rial';
import { CreditAccordion } from '../../components/rial/linea/CreditAccordion';
import { Movements } from '../../components/rial/linea/Movements';
import { PillButton, RialMark, ScreenTitle } from '../../components/rial/linea/parts';
import { type Money } from '../../lib/money';
import { fonts, palette } from '../../theme';

type View_ = 'credits' | 'movements';
const MAX_DETAILS = 12;

/**
 * «Mi línea» (prototipo `INFO.creditos`): créditos y movimientos en la misma pantalla, con un selector
 * arriba. Cada crédito se despliega con sus cuotas.
 */
export default function Credits() {
  const params = useLocalSearchParams<{ tab?: string }>();
  const [tab, setTab] = useState<View_>(params.tab === 'movimientos' ? 'movements' : 'credits');
  const [details, setDetails] = useState<LoanDetail[] | null>(null);
  const [rate, setRate] = useState<Money | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    try {
      setError(null);
      const [loans, cal] = await Promise.all([appApi.loans(), appApi.installments().catch(() => null)]);
      // Primero los que tienen saldo; luego los pagados, del más nuevo al más viejo.
      const order = (s: string) => (s === 'active' || s === 'disbursing' || s === 'disbursement_failed' ? 0 : 1);
      const sorted = [...loans]
        .filter((l) => l.status !== 'cancelled')
        .sort((a, b) => order(a.status) - order(b.status) || b.requested_at.localeCompare(a.requested_at));
      setDetails(await Promise.all(sorted.slice(0, MAX_DETAILS).map((l) => appApi.loan(l.id))));
      setRate(cal?.usd_to_bs_rate ?? null);
    } catch (e) {
      setError(messageFor(e));
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  return (
    <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: palette.fondo }}>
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
        <RialMark />
        <ScreenTitle style={{ paddingTop: 6, paddingHorizontal: 2 }}>
          {tab === 'credits' ? 'Mis créditos' : 'Movimientos'}
        </ScreenTitle>
        <SegmentedControl
          options={[
            { key: 'credits', label: 'Mis créditos' },
            { key: 'movements', label: 'Movimientos' },
          ]}
          value={tab}
          onChange={setTab}
        />

        {tab === 'movements' ? (
          <Movements />
        ) : (
          <>
            {error ? <Text style={styles.error}>{error}</Text> : null}
            {details === null && !error ? (
              <ActivityIndicator color={palette.azul} style={{ marginTop: 24 }} />
            ) : details && details.length === 0 ? (
              <View style={styles.empty}>
                <Text style={styles.emptyText}>
                  Todavía no tienes créditos. Usa tu línea cuando lo necesites y aquí verás sus cuotas.
                </Text>
                <PillButton title="Usar mi línea" height={46} onPress={() => router.push('/request')} />
              </View>
            ) : (
              details?.map((d) => (
                <CreditAccordion
                  key={d.id}
                  detail={d}
                  rate={rate}
                  open={open === d.id}
                  onToggle={() => setOpen((o) => (o === d.id ? null : d.id))}
                />
              ))
            )}
            <PillButton
              title="Descargar estado de cuenta"
              variant="outline"
              height={46}
              onPress={() => router.push('/statement')}
            />
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  content: { gap: 14, paddingHorizontal: 16, paddingTop: 6, paddingBottom: 32 },
  error: { fontFamily: fonts.semibold, fontSize: 14, color: palette.rojoTexto },
  empty: { gap: 12, padding: 16, borderRadius: 20, backgroundColor: palette.blanco },
  emptyText: { fontFamily: fonts.regular, fontSize: 14, lineHeight: 20, color: palette.texto },
});
