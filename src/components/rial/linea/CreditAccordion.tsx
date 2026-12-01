import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import type { LoanDetail } from '../../../api/types';
import { formatBs, formatUsd, toBig, type Money } from '../../../lib/money';
import { installmentAlert, installmentRemaining } from '../../../lib/schedule';
import { fonts, palette } from '../../../theme';
import { ProgressBar } from '../ProgressBar';
import { creditView, installmentChip, shortDate, toBs } from './model';
import { PillButton, StatusChip } from './parts';

/**
 * Un crédito de «Mi línea» (prototipo `INFO.creditos`): monto, fecha, estado y avance; la próxima
 * cuota con «Pagar Bs. X»; y, al desplegarlo, todas sus cuotas con su estado, el total y las acciones
 * «Abonar otro monto» y «Ver contrato».
 */
export function CreditAccordion({
  detail,
  rate,
  open,
  onToggle,
}: {
  detail: LoanDetail;
  rate: Money | null;
  open: boolean;
  onToggle: () => void;
}) {
  const c = creditView(detail);
  const bs = (usd: Money | null | undefined) => {
    const v = toBs(usd, rate);
    return v ? formatBs(v) : formatUsd(usd);
  };
  const nextOwed = c.next ? c.next.outstanding_usd : null;

  return (
    <View style={styles.card}>
      <Pressable
        onPress={onToggle}
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        style={styles.head}
      >
        <View style={styles.headRow}>
          <View style={{ flex: 1, gap: 2 }}>
            <Text style={styles.name}>Crédito de {formatUsd(c.principalUsd)}</Text>
            <Text style={styles.sub}>Pedido el {c.requestedOn}</Text>
          </View>
          <StatusChip label={c.chip.label} tone={c.chip.tone} />
        </View>
        <View style={{ gap: 6 }}>
          <ProgressBar percent={c.pct} accessibilityLabel={`Llevas pagado el ${c.pct} %`} />
          <Text style={styles.sub}>
            Pagaste{' '}
            <Text style={styles.subStrong}>
              {c.paidCount} de {c.count} cuotas
            </Text>
          </Text>
        </View>
      </Pressable>

      {c.inReview ? (
        <View style={styles.nextBox}>
          <Text style={styles.sub}>
            El banco no confirmó a tiempo si el dinero salió. Lo estamos revisando: estas cuotas no se cobran mientras
            tanto y no hace falta que lo pidas de nuevo.
          </Text>
        </View>
      ) : c.next && nextOwed ? (
        <View style={styles.nextBox}>
          <View style={styles.nextRow}>
            <View style={{ gap: 2 }}>
              <Text style={styles.small}>Próxima cuota</Text>
              <Text style={styles.nextAmount}>{bs(nextOwed)}</Text>
            </View>
            <View style={{ alignItems: 'flex-end', gap: 2 }}>
              <Text style={styles.small}>Vence el {shortDate(c.next.due_date)}</Text>
              <Text style={styles.small}>{formatUsd(nextOwed)}</Text>
            </View>
          </View>
          {c.active && c.payUsd ? (
            <PillButton
              title={`Pagar ${bs(c.payUsd)}`}
              variant="dark"
              height={48}
              onPress={() =>
                router.push({
                  pathname: '/pay',
                  params: {
                    loanId: detail.id,
                    amountUsd: c.payUsd!,
                    title: c.next ? `Pagar cuota ${c.next.sequence_number}` : 'Pagar cuota',
                  },
                })
              }
            />
          ) : null}
        </View>
      ) : null}

      <Pressable onPress={onToggle} accessibilityRole="button" style={styles.toggle}>
        <Text style={styles.toggleText}>{open ? 'Ocultar cuotas' : 'Ver todas las cuotas'}</Text>
        <Ionicons name={open ? 'chevron-up' : 'chevron-down'} size={16} color={palette.azul} />
      </Pressable>

      {open ? (
        <View style={styles.list}>
          {detail.installments.map((i) => {
            const chip = installmentChip(i);
            const owed = i.status !== 'paid' && i.status !== 'cancelled' && toBig(i.outstanding_usd).gt(0);
            const remaining = c.inReview ? null : installmentRemaining(i);
            const alert = c.inReview ? null : installmentAlert(i);
            return (
              <View key={i.sequence_number} style={styles.row}>
                <View style={{ flex: 1, gap: 2 }}>
                  <Text style={styles.rowTitle}>Cuota {i.sequence_number}</Text>
                  <Text style={styles.small}>Vence el {shortDate(i.due_date)}</Text>
                  {remaining ? (
                    <Text style={styles.small}>
                      {remaining.text}
                      {toBig(remaining.paid).gt(0) ? ` · Abonado ${formatUsd(remaining.paid)}` : ''}
                    </Text>
                  ) : null}
                  {alert?.kind === 'grace' ? (
                    <Text style={[styles.small, { color: palette.naranjaOscuro }]}>
                      En gracia hasta {shortDate(alert.until)}: puedes pagarla sin recargo.
                    </Text>
                  ) : alert?.kind === 'mora' ? (
                    <Text style={[styles.small, { color: palette.rojoTexto }]}>
                      Incluye {formatUsd(alert.mora)} de mora.
                    </Text>
                  ) : null}
                </View>
                <View style={{ alignItems: 'flex-end', gap: 4 }}>
                  <Text style={styles.rowAmount}>{bs(owed ? i.outstanding_usd : i.total_amount_usd)}</Text>
                  <StatusChip label={chip.label} tone={chip.tone} />
                </View>
              </View>
            );
          })}
          <View style={[styles.row, { alignItems: 'center' }]}>
            <Text style={[styles.sub, { flex: 1 }]}>Total a pagar</Text>
            <Text style={styles.rowAmount}>
              {bs(c.totalUsd)} · {formatUsd(c.totalUsd)}
            </Text>
          </View>
          <View style={styles.actions}>
            {c.active ? (
              <PillButton
                title="Abonar otro monto"
                variant="outline"
                height={44}
                style={{ flex: 1, paddingHorizontal: 8 }}
                onPress={() => router.push({ pathname: '/pay', params: { loanId: detail.id } })}
              />
            ) : null}
            <PillButton
              title="Ver contrato"
              variant="outline"
              height={44}
              style={{ flex: 1, paddingHorizontal: 8 }}
              onPress={() => router.push({ pathname: '/credit/[id]', params: { id: detail.id } })}
            />
          </View>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    borderRadius: 22,
    backgroundColor: palette.blanco,
    overflow: 'hidden',
    shadowColor: palette.tinta,
    shadowOpacity: 0.05,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 2 },
    elevation: 1,
  },
  head: { gap: 12, paddingTop: 18, paddingHorizontal: 18, paddingBottom: 14 },
  headRow: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: 10 },
  name: { fontFamily: fonts.extrabold, fontSize: 18, letterSpacing: -0.36, color: palette.tinta },
  sub: { fontFamily: fonts.regular, fontSize: 13.5, color: palette.texto },
  subStrong: { fontFamily: fonts.bold, color: palette.tinta },
  nextBox: { marginHorizontal: 18, padding: 14, borderRadius: 16, backgroundColor: palette.fondo, gap: 12 },
  nextRow: { flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between', gap: 10 },
  small: { fontFamily: fonts.regular, fontSize: 13, color: palette.texto },
  nextAmount: {
    fontFamily: fonts.extrabold,
    fontSize: 20,
    letterSpacing: -0.4,
    color: palette.tinta,
    fontVariant: ['tabular-nums'],
  },
  toggle: { height: 46, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6 },
  toggleText: { fontFamily: fonts.bold, fontSize: 13.5, color: palette.azul },
  list: { paddingHorizontal: 18, paddingBottom: 16 },
  row: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
    paddingVertical: 12,
    borderTopWidth: 1,
    borderTopColor: palette.fondoControl,
  },
  rowTitle: { fontFamily: fonts.extrabold, fontSize: 15, color: palette.tinta },
  rowAmount: { fontFamily: fonts.extrabold, fontSize: 15, color: palette.tinta, fontVariant: ['tabular-nums'] },
  actions: { flexDirection: 'row', gap: 8 },
});
