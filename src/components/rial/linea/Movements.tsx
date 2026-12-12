import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { appApi } from '../../../api/endpoints';
import { messageFor } from '../../../api/errors';
import type { Movement, Movements as MovementsPage } from '../../../api/types';
import { formatBs, formatUsd } from '../../../lib/money';
import { fonts, palette } from '../../../theme';
import { Chips } from '../Chips';
import { longDate, monthName, monthTitle, MOVEMENT_STATUS, movementMonths, movementText } from './model';
import { PillButton, StatusChip, TONES } from './parts';

type Filter = 'all' | 'received' | 'paid';
const FILTERS: { key: Filter; label: string }[] = [
  { key: 'all', label: 'Todos' },
  { key: 'received', label: 'Recibido' },
  { key: 'paid', label: 'Pagado' },
];
const PAGE = 10;

const ICON: Record<Movement['kind'], { name: keyof typeof Ionicons.glyphMap; tone: keyof typeof TONES }> = {
  disbursement: { name: 'arrow-down', tone: 'success' },
  direct_payment: { name: 'arrow-up', tone: 'info' },
  payroll_deduction: { name: 'briefcase-outline', tone: 'warning' },
};

function MovementRow({ m }: { m: Movement }) {
  const { title, subtitle } = movementText(m);
  const icon = ICON[m.kind];
  const tone = TONES[icon.tone];
  const status = MOVEMENT_STATUS[m.status] ?? { label: m.status, tone: 'neutral' as const };
  const sign = m.direction === 'in' ? '+' : '−';
  const amount = m.amount_bs ? `${sign}${formatBs(m.amount_bs)}` : `${sign}${formatUsd(m.amount_usd)}`;
  return (
    <View style={styles.row}>
      <View style={[styles.icon, { backgroundColor: tone.bg }]}>
        <Ionicons name={icon.name} size={18} color={tone.fg} />
      </View>
      <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
        <Text style={styles.rowTitle}>{title}</Text>
        {subtitle ? <Text style={styles.small}>{subtitle}</Text> : null}
        <StatusChip label={status.label} tone={status.tone} style={{ marginTop: 3 }} />
      </View>
      <View style={{ alignItems: 'flex-end', gap: 2 }}>
        <Text style={[styles.amount, { color: m.direction === 'in' ? palette.verdeOscuro : palette.tinta }]}>
          {amount}
        </Text>
        {m.amount_bs ? <Text style={styles.usd}>{formatUsd(m.amount_usd)}</Text> : null}
      </View>
    </View>
  );
}

/**
 * Movimientos de «Mi línea» (`GET /app/movements`): resumen del mes (recibiste y pagaste), filtros en
 * chips, signo y color por tipo, y el estado de cuenta descargable. Se ven el mes actual y el
 * anterior, de a 10 movimientos; lo más viejo está en el estado de cuenta.
 */
export function Movements() {
  const [months] = useState(() => movementMonths());
  const [month, setMonth] = useState(months[0]);
  const [filter, setFilter] = useState<Filter>('all');
  const [page, setPage] = useState<MovementsPage | null>(null);
  const [items, setItems] = useState<Movement[]>([]);
  const [loading, setLoading] = useState(true);
  const [more, setMore] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // La primera página de cada filtro. El estado de «cargando» lo pone quien cambia el filtro.
  useEffect(() => {
    let cancelled = false;
    appApi
      .movements({ type: filter === 'all' ? undefined : filter, month, limit: PAGE, offset: 0 })
      .then((r) => {
        if (cancelled) return;
        setPage(r);
        setItems(r.items);
        setError(null);
      })
      .catch((e) => !cancelled && setError(messageFor(e)))
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, [filter, month]);

  const pickFilter = (f: Filter) => {
    if (f === filter) return;
    setLoading(true);
    setError(null);
    setFilter(f);
  };
  const otherMonth = month === months[0] ? months[1] : months[0];
  const switchMonth = () => {
    setLoading(true);
    setError(null);
    setItems([]);
    setMonth(otherMonth);
  };

  const loadMore = async () => {
    if (!page) return;
    setMore(true);
    try {
      const r = await appApi.movements({
        type: filter === 'all' ? undefined : filter,
        month,
        limit: PAGE,
        offset: items.length,
      });
      setItems((xs) => [...xs, ...r.items]);
      setPage(r);
    } catch (e) {
      setError(messageFor(e));
    } finally {
      setMore(false);
    }
  };

  const s = page?.summary;
  return (
    <View style={{ gap: 12 }}>
      {s && page ? (
        <View style={styles.summary}>
          <View style={styles.monthRow}>
            <Text style={styles.month}>{monthTitle(page.month)}</Text>
            <Pressable
              onPress={switchMonth}
              disabled={loading}
              hitSlop={10}
              accessibilityRole="button"
              accessibilityLabel={`Ver los movimientos de ${monthName(otherMonth)}`}
            >
              <Text style={styles.monthLink}>Ver {monthName(otherMonth)}</Text>
            </Pressable>
          </View>
          <View style={styles.summaryRow}>
            <Text style={styles.summaryLabel}>Recibiste</Text>
            <View style={{ alignItems: 'flex-end' }}>
              <Text style={[styles.summaryAmount, { color: palette.verdeOscuro }]}>+{formatBs(s.received_bs)}</Text>
              <Text style={styles.usd}>{formatUsd(s.received_usd)}</Text>
            </View>
          </View>
          <View style={styles.summaryRow}>
            <Text style={styles.summaryLabel}>Pagaste</Text>
            <View style={{ alignItems: 'flex-end' }}>
              <Text style={styles.summaryAmount}>−{formatBs(s.paid_bs)}</Text>
              <Text style={styles.usd}>{formatUsd(s.paid_usd)}</Text>
            </View>
          </View>
        </View>
      ) : null}

      <Chips options={FILTERS} value={filter} onChange={pickFilter} />

      {error ? <Text style={styles.error}>{error}</Text> : null}
      {loading ? (
        <ActivityIndicator color={palette.azul} style={{ marginTop: 12 }} />
      ) : items.length === 0 && !error ? (
        <Text style={styles.empty}>
          {filter === 'paid'
            ? `No pagaste nada en ${monthName(month)}.`
            : filter === 'received'
              ? `No recibiste créditos en ${monthName(month)}.`
              : `No tienes movimientos en ${monthName(month)}.`}
        </Text>
      ) : (
        items.map((m, i) => (
          <View key={`${m.kind}-${m.id}`} style={{ gap: 6 }}>
            {i === 0 || items[i - 1].occurred_on !== m.occurred_on ? (
              <Text style={styles.date}>{longDate(m.occurred_on)}</Text>
            ) : null}
            <MovementRow m={m} />
          </View>
        ))
      )}

      {page && !loading && items.length > 0 ? (
        <Text style={styles.count}>
          {items.length < page.total
            ? `Mostrando ${items.length} de ${page.total} movimientos de ${monthName(month)}`
            : `${page.total} movimiento${page.total === 1 ? '' : 's'} en ${monthName(month)}`}
        </Text>
      ) : null}
      {page && !loading && items.length < page.total ? (
        <PillButton
          title={more ? 'Cargando…' : `Ver ${Math.min(PAGE, page.total - items.length)} más`}
          variant="outline"
          height={44}
          disabled={more}
          onPress={() => void loadMore()}
        />
      ) : null}

      <PillButton
        title="Descargar estado de cuenta"
        variant="outline"
        height={46}
        onPress={() => router.push('/statement')}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  summary: { paddingVertical: 6, paddingHorizontal: 16, borderRadius: 20, backgroundColor: palette.blanco },
  monthRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  month: { paddingTop: 8, paddingBottom: 4, fontFamily: fonts.bold, fontSize: 13, color: palette.texto },
  monthLink: { paddingTop: 8, paddingBottom: 4, fontFamily: fonts.bold, fontSize: 13, color: palette.azul },
  count: { textAlign: 'center', fontFamily: fonts.regular, fontSize: 12.5, color: palette.apagado },
  summaryRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 10,
    borderTopWidth: 1,
    borderTopColor: palette.fondoControl,
  },
  summaryLabel: { fontFamily: fonts.regular, fontSize: 15, color: palette.tinta },
  summaryAmount: { fontFamily: fonts.extrabold, fontSize: 17, color: palette.tinta, fontVariant: ['tabular-nums'] },
  date: { paddingTop: 4, paddingHorizontal: 2, fontFamily: fonts.bold, fontSize: 13, color: palette.texto },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 13,
    paddingHorizontal: 14,
    borderRadius: 18,
    backgroundColor: palette.blanco,
  },
  icon: { width: 40, height: 40, borderRadius: 13, alignItems: 'center', justifyContent: 'center' },
  rowTitle: { fontFamily: fonts.extrabold, fontSize: 15, color: palette.tinta },
  small: { fontFamily: fonts.regular, fontSize: 13, color: palette.texto },
  amount: { fontFamily: fonts.extrabold, fontSize: 15, fontVariant: ['tabular-nums'] },
  usd: { fontFamily: fonts.regular, fontSize: 12, color: palette.texto, fontVariant: ['tabular-nums'] },
  error: { fontFamily: fonts.semibold, fontSize: 14, color: palette.rojoTexto },
  empty: {
    padding: 16,
    borderRadius: 18,
    backgroundColor: palette.blanco,
    fontFamily: fonts.regular,
    fontSize: 14,
    color: palette.texto,
  },
});
