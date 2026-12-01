import { Ionicons } from '@expo/vector-icons';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { appApi } from '../../api/endpoints';
import { messageFor } from '../../api/errors';
import type { CalendarInstallment, InstallmentsCalendar } from '../../api/types';
import { buildWeek, ProgressBar, WeekStrip } from '../../components/rial';
import {
  cuotas,
  dayMonth,
  dueLabel,
  groupByDate,
  longDate,
  monthName,
  monthTab,
  soonWord,
  todayLine,
} from '../../components/rial/linea/model';
import { RialMark, ScreenTitle, StatusChip, TONES } from '../../components/rial/linea/parts';
import { formatBs, formatUsd } from '../../lib/money';
import { fonts, palette } from '../../theme';

const URGENT_DAYS = 3;

function InstallmentItem({ it }: { it: CalendarInstallment }) {
  const paid = it.status === 'paid';
  const urgent = !paid && it.days_until_due <= URGENT_DAYS;
  const chip = paid
    ? { label: 'Pagada', tone: 'success' as const }
    : { label: dueLabel(it.days_until_due), tone: urgent ? ('warning' as const) : ('info' as const) };
  const icon = paid ? TONES.success : TONES.info;
  const amountBs = paid ? it.total_amount_bs : it.outstanding_bs;
  const amountUsd = paid ? it.total_amount_usd : it.outstanding_usd;
  return (
    <Pressable
      disabled={paid}
      onPress={() =>
        router.push({
          pathname: '/pay',
          params: { loanId: it.loan_id, amountUsd: it.outstanding_usd, title: `Pagar cuota ${it.sequence_number}` },
        })
      }
      accessibilityRole={paid ? undefined : 'button'}
      accessibilityLabel={`Crédito del ${dayMonth(it.loan_disbursed_on)}, cuota ${it.sequence_number} de ${it.installments_count}, ${formatBs(amountBs)}, ${chip.label}`}
      style={({ pressed }) => [
        styles.item,
        { borderColor: urgent ? palette.azul : 'transparent', opacity: paid ? 0.6 : pressed ? 0.85 : 1 },
      ]}
    >
      <View style={styles.itemHead}>
        <View style={[styles.itemIcon, { backgroundColor: icon.bg }]}>
          {paid ? (
            <Ionicons name="checkmark" size={18} color={icon.fg} />
          ) : (
            <Text style={[styles.itemIconText, { color: icon.fg }]}>½</Text>
          )}
        </View>
        <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
          <Text style={styles.itemName}>Crédito del {dayMonth(it.loan_disbursed_on)}</Text>
          <Text style={styles.small}>
            Cuota {it.sequence_number} de {it.installments_count}
            {it.is_last ? ' · última' : ''}
          </Text>
        </View>
        <View style={{ alignItems: 'flex-end', gap: 2 }}>
          <Text style={[styles.itemAmount, paid && styles.strike]}>{formatBs(amountBs)}</Text>
          <Text style={styles.usd}>{formatUsd(amountUsd)}</Text>
        </View>
      </View>
      <View style={styles.itemFoot}>
        <ProgressBar
          percent={it.loan_paid_percent}
          style={{ flex: 1, height: 4 }}
          accessibilityLabel={`Llevas pagado el ${Math.round(Number(it.loan_paid_percent))} % del crédito`}
        />
        <StatusChip label={chip.label} tone={chip.tone} />
      </View>
    </Pressable>
  );
}

/**
 * «Tus pagos» (prototipo `INFO.pagos`, `GET /app/installments`): la semana con el día de pago en
 * naranja, pestañas por mes con el total en Bs y «Pagar todo», y cada cuota con los días que faltan,
 * el avance del crédito y el pago a un toque. Las pagadas quedan tachadas.
 */
export default function Schedule() {
  const [cal, setCal] = useState<InstallmentsCalendar | null>(null);
  const [month, setMonth] = useState<string | null>(null);
  const [totOpen, setTotOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    try {
      setError(null);
      const c = await appApi.installments();
      setCal(c);
      setMonth((m) => {
        if (m && c.months.some((x) => x.month === m)) return m;
        const current = c.today.slice(0, 7);
        return (
          c.months.find((x) => x.month === current)?.month ??
          c.months.find((x) => x.pending_count)?.month ??
          c.months[0]?.month ??
          null
        );
      });
    } catch (e) {
      setError(messageFor(e));
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  const week = useMemo(
    () =>
      cal
        ? buildWeek(
            cal.today,
            cal.items.filter((i) => i.status !== 'paid').map((i) => i.due_date),
          )
        : [],
    [cal],
  );
  const mo = cal?.months.find((m) => m.month === month) ?? null;
  const monthItems = useMemo(
    () => (cal && month ? cal.items.filter((i) => i.due_date.startsWith(month)) : []),
    [cal, month],
  );
  const groups = groupByDate(monthItems);
  const loanName = (loanId: string) => {
    const it = cal?.items.find((i) => i.loan_id === loanId);
    return it ? `Crédito del ${dayMonth(it.loan_disbursed_on)}` : 'Crédito';
  };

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
        <View style={styles.head}>
          <ScreenTitle style={{ paddingTop: 6, paddingHorizontal: 2 }}>Tus pagos</ScreenTitle>
          <RialMark height={18} style={{ paddingBottom: 6 }} />
        </View>

        {error ? <Text style={styles.error}>{error}</Text> : null}
        {!cal && !error ? <ActivityIndicator color={palette.azul} style={{ marginTop: 24 }} /> : null}

        {cal ? (
          <>
            <View style={styles.weekCard}>
              <View style={styles.weekHead}>
                <Text style={styles.weekTitle}>Esta semana</Text>
                <Text style={styles.small}>{todayLine(cal.today)}</Text>
              </View>
              <WeekStrip days={week} />
            </View>

            {cal.months.length ? (
              <View style={styles.tabs} accessibilityRole="tablist">
                {cal.months.map((m) => {
                  const on = m.month === month;
                  return (
                    <Pressable
                      key={m.month}
                      onPress={() => setMonth(m.month)}
                      accessibilityRole="tab"
                      accessibilityLabel={`${monthName(m.month)}, ${cuotas(m.pending_count)} por pagar`}
                      accessibilityState={{ selected: on }}
                      style={[styles.tab, { borderBottomColor: on ? palette.azul : 'transparent' }]}
                    >
                      <Text style={[styles.tabName, { color: on ? palette.tinta : palette.apagado }]}>
                        {monthTab(m.month)}
                      </Text>
                      <Text style={[styles.tabCount, { color: on ? palette.tinta : palette.apagado }]}>
                        {cuotas(m.pending_count)}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            ) : (
              <View style={styles.empty}>
                <Text style={styles.emptyText}>
                  No tienes cuotas en estos meses. Cuando uses tu línea, aquí verás cuándo y cuánto pagar.
                </Text>
              </View>
            )}

            {mo && mo.pending_count > 0 ? (
              <View style={styles.total}>
                <Pressable
                  onPress={() => setTotOpen((v) => !v)}
                  accessibilityRole="button"
                  accessibilityState={{ expanded: totOpen }}
                  style={styles.totalHead}
                >
                  <View style={{ flex: 1, gap: 2 }}>
                    <Text style={styles.totalCaption}>Total a pagar en {monthName(mo.month)}</Text>
                    <Text style={styles.totalAmount}>{formatBs(mo.total_due_bs)}</Text>
                    <Text style={styles.totalCaption}>
                      ≈ {formatUsd(mo.total_due_usd)} · {mo.pending_count}{' '}
                      {mo.pending_count === 1 ? 'cuota pendiente' : 'cuotas pendientes'}
                    </Text>
                  </View>
                  <Ionicons name={totOpen ? 'chevron-up' : 'chevron-down'} size={18} color="#C4D0EE" />
                </Pressable>
                {totOpen ? (
                  <View style={{ paddingHorizontal: 16, paddingBottom: 12 }}>
                    {mo.by_loan.map((b) => (
                      <View key={b.loan_id} style={styles.byLoan}>
                        <Text style={styles.byLoanName}>{loanName(b.loan_id)}</Text>
                        <Text style={styles.byLoanAmount}>{formatBs(b.outstanding_bs)}</Text>
                      </View>
                    ))}
                  </View>
                ) : null}
                <Pressable
                  onPress={() => router.push({ pathname: '/pay', params: { kind: 'through_month', month: mo.month } })}
                  accessibilityRole="button"
                  style={({ pressed }) => [styles.payAll, pressed && { opacity: 0.85 }]}
                >
                  <Text style={styles.payAllText}>Pagar todo {monthName(mo.month)}</Text>
                </Pressable>
              </View>
            ) : null}

            {groups.map((g) => {
              const days = g.items[0].days_until_due;
              const soon = soonWord(days);
              return (
                <View key={g.date} style={{ gap: 6 }}>
                  <Text style={styles.date}>
                    {longDate(g.date)}
                    {soon ? ` · ${soon}` : ''}
                  </Text>
                  {g.items.map((it) => (
                    <InstallmentItem key={it.installment_id} it={it} />
                  ))}
                </View>
              );
            })}
          </>
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  content: { gap: 14, paddingHorizontal: 16, paddingTop: 6, paddingBottom: 32 },
  head: { flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between' },
  error: { fontFamily: fonts.semibold, fontSize: 14, color: palette.rojoTexto },
  weekCard: { gap: 10, padding: 14, borderRadius: 22, backgroundColor: palette.blanco },
  weekHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  weekTitle: { fontFamily: fonts.bold, fontSize: 14, color: palette.tinta },
  small: { fontFamily: fonts.regular, fontSize: 12.5, color: palette.texto },
  tabs: { flexDirection: 'row', borderBottomWidth: 1, borderBottomColor: palette.linea },
  tab: {
    flex: 1,
    alignItems: 'center',
    gap: 2,
    paddingTop: 8,
    paddingBottom: 10,
    borderBottomWidth: 3,
    marginBottom: -1,
  },
  tabName: { fontFamily: fonts.bold, fontSize: 14, letterSpacing: 0.56 },
  tabCount: { fontFamily: fonts.regular, fontSize: 12.5 },
  total: { borderRadius: 20, backgroundColor: palette.tinta, overflow: 'hidden' },
  totalHead: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 14, paddingHorizontal: 16 },
  totalCaption: { fontFamily: fonts.regular, fontSize: 12.5, color: '#C4D0EE' },
  totalAmount: {
    fontFamily: fonts.extrabold,
    fontSize: 22,
    letterSpacing: -0.44,
    color: palette.blanco,
    fontVariant: ['tabular-nums'],
  },
  byLoan: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 8,
    borderTopWidth: 1,
    borderTopColor: 'rgba(255,255,255,0.12)',
  },
  byLoanName: { fontFamily: fonts.regular, fontSize: 13, color: palette.sobreTarjeta },
  byLoanAmount: { fontFamily: fonts.bold, fontSize: 13, color: palette.blanco, fontVariant: ['tabular-nums'] },
  payAll: {
    marginHorizontal: 16,
    marginBottom: 16,
    height: 44,
    borderRadius: 999,
    backgroundColor: palette.verde,
    alignItems: 'center',
    justifyContent: 'center',
  },
  payAllText: { fontFamily: fonts.extrabold, fontSize: 14, color: palette.tinta },
  date: { paddingTop: 2, paddingHorizontal: 2, fontFamily: fonts.bold, fontSize: 13, color: palette.texto },
  item: { gap: 10, padding: 14, borderWidth: 1.5, borderRadius: 20, backgroundColor: palette.blanco },
  itemHead: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  itemIcon: { width: 40, height: 40, borderRadius: 13, alignItems: 'center', justifyContent: 'center' },
  itemIconText: { fontFamily: fonts.extrabold, fontSize: 16 },
  itemName: { fontFamily: fonts.bold, fontSize: 14, color: palette.tinta },
  itemAmount: { fontFamily: fonts.extrabold, fontSize: 15, color: palette.tinta, fontVariant: ['tabular-nums'] },
  strike: { textDecorationLine: 'line-through' },
  usd: { fontFamily: fonts.regular, fontSize: 12, color: palette.texto, fontVariant: ['tabular-nums'] },
  itemFoot: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  empty: { padding: 16, borderRadius: 20, backgroundColor: palette.blanco },
  emptyText: { fontFamily: fonts.regular, fontSize: 14, lineHeight: 20, color: palette.texto },
});
