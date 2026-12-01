import { router } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { LinearGradient } from 'expo-linear-gradient';
import { useState } from 'react';
import { Image, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import type { Promotion } from '../../../api/types';
import { formatBs, formatUsd, type Money } from '../../../lib/money';
import { fonts, palette } from '../../../theme';
import { ProgressBar } from '../ProgressBar';
import { dayBox, soonWord, shortDate, toBs, type CreditView, type NextPayment } from './model';

/** «Próximo pago»: recuadro con día y mes, monto en Bs ≈ USD y «Pagar» en tinta. */
export function NextPaymentRow({ next, onPay }: { next: NextPayment; onPay: () => void }) {
  const box = dayBox(next.date);
  const soon = soonWord(next.days);
  const when = soon ?? (next.days < 0 ? 'vencido' : shortDate(next.date));
  return (
    <View style={styles.nextRow}>
      <View style={styles.dayBox} accessible accessibilityLabel={`Vence el ${shortDate(next.date)}`}>
        <Text style={styles.dayNum}>{box.day}</Text>
        <Text style={styles.dayMonth}>{box.month}</Text>
      </View>
      <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
        <Text style={styles.caption} numberOfLines={1}>
          Próximo pago · {when}
        </Text>
        <Text style={styles.nextAmount} numberOfLines={1} adjustsFontSizeToFit>
          {formatBs(next.bs)}
        </Text>
        <Text style={styles.caption}>≈ {formatUsd(next.usd)}</Text>
      </View>
      <Pressable
        onPress={onPay}
        accessibilityRole="button"
        accessibilityLabel={`Pagar ${formatBs(next.bs)}`}
        style={({ pressed }) => [styles.payBtn, pressed && { opacity: 0.85 }]}
      >
        <Text style={styles.payText}>Pagar</Text>
      </Pressable>
    </View>
  );
}

/** Un crédito en el Inicio: nombre, próxima cuota, monto, barra de avance y lo pagado. */
export function HomeCreditRow({ c, rate }: { c: CreditView; rate: Money | null }) {
  const amountBs = toBs(c.principalUsd, rate);
  const paidBs = toBs(c.paidUsd, rate);
  const totalBs = toBs(c.totalUsd, rate);
  const sub = c.inReview ? 'En revisión' : c.next ? `Próxima cuota: ${shortDate(c.next.due_date)}` : 'Pagado';
  return (
    <Pressable
      onPress={() => router.push({ pathname: '/credit/[id]', params: { id: c.id } })}
      accessibilityRole="button"
      style={({ pressed }) => [styles.credit, pressed && { opacity: 0.9 }]}
    >
      <View style={styles.creditHead}>
        <View style={{ flex: 1, gap: 1 }}>
          <Text style={styles.creditName}>Crédito del {c.requestedOn}</Text>
          <Text style={styles.caption}>{sub}</Text>
        </View>
        <Text style={styles.creditAmount}>{amountBs ? formatBs(amountBs) : formatUsd(c.principalUsd)}</Text>
      </View>
      <ProgressBar percent={c.pct} accessibilityLabel={`Llevas pagado el ${c.pct} %`} />
      <Text style={styles.caption}>
        {paidBs && totalBs
          ? `Pagado ${formatBs(paidBs)} de ${formatBs(totalBs)} · ≈ ${formatUsd(c.totalUsd)}`
          : `Pagado ${formatUsd(c.paidUsd)} de ${formatUsd(c.totalUsd)}`}
      </Text>
    </Pressable>
  );
}

/** Punto focal «70% 60%» → alineación aproximada de la imagen (RN no tiene object-position). */
function focusAlign(focus: string | null): { justifyContent: 'flex-start' | 'center' | 'flex-end' } {
  const x = Number(focus?.split(' ')[0]?.replace('%', ''));
  if (!Number.isFinite(x)) return { justifyContent: 'center' };
  return { justifyContent: x < 35 ? 'flex-start' : x > 65 ? 'flex-end' : 'center' };
}

async function runPromo(p: Promotion) {
  if (p.cta_action === 'request_loan') router.push('/request');
  else if (p.cta_action === 'open_url' && p.cta_url?.startsWith('https://'))
    await WebBrowser.openBrowserAsync(p.cta_url);
}

/**
 * «Para ti»: publicidad de la empresa y de la plataforma, una por página. Se pasa deslizando (sin
 * rotación automática: solo se mueve cuando el usuario lo hace).
 */
export function PromoCarousel({ promos, company }: { promos: Promotion[]; company: string }) {
  const [width, setWidth] = useState(0);
  const [page, setPage] = useState(0);
  if (!promos.length) return null;
  return (
    <View style={{ gap: 8 }} onLayout={(e) => setWidth(e.nativeEvent.layout.width)}>
      <View style={styles.promoClip}>
        <ScrollView
          horizontal
          pagingEnabled
          showsHorizontalScrollIndicator={false}
          onMomentumScrollEnd={(e) => width && setPage(Math.round(e.nativeEvent.contentOffset.x / width))}
        >
          {promos.map((p) => {
            const tag = p.exclusive_for_company
              ? `${p.tag ?? 'PUBLICIDAD'} · Exclusivo ${company}`
              : (p.tag ?? 'PUBLICIDAD');
            const actionable = p.cta_action !== 'none' && !!p.cta_label;
            return (
              <Pressable
                key={p.id}
                disabled={!actionable}
                onPress={() => void runPromo(p)}
                accessibilityRole={actionable ? 'button' : undefined}
                accessibilityLabel={[tag, p.headline, p.title, p.subtitle].filter(Boolean).join('. ')}
                style={[styles.promo, { width: width || 1 }]}
              >
                {p.image_url ? (
                  <View style={[StyleSheet.absoluteFill, { flexDirection: 'row' }, focusAlign(p.image_focus)]}>
                    <Image source={{ uri: p.image_url }} style={styles.promoImage} resizeMode="cover" />
                  </View>
                ) : null}
                <LinearGradient
                  colors={['rgba(8,21,48,0.92)', 'rgba(8,21,48,0.75)', 'rgba(8,21,48,0.15)']}
                  locations={[0, 0.5, 1]}
                  start={{ x: 0, y: 0.5 }}
                  end={{ x: 1, y: 0.5 }}
                  style={StyleSheet.absoluteFill}
                />
                <View style={{ gap: 4, maxWidth: '70%' }}>
                  <View style={styles.promoTags}>
                    <Text style={[styles.promoTag, { backgroundColor: p.tag_color ?? palette.naranja }]}>
                      {p.tag ?? 'PUBLICIDAD'}
                    </Text>
                    {p.exclusive_for_company && company ? (
                      <Text style={[styles.promoTag, styles.promoTagSoft]} numberOfLines={1}>
                        Exclusivo {company}
                      </Text>
                    ) : null}
                  </View>
                  {p.headline ? <Text style={styles.promoBig}>{p.headline}</Text> : null}
                  <Text style={styles.promoTitle}>{p.title}</Text>
                  {p.subtitle ? <Text style={styles.promoSub}>{p.subtitle}</Text> : null}
                </View>
                {actionable ? <Text style={styles.promoCta}>{p.cta_label} →</Text> : null}
              </Pressable>
            );
          })}
        </ScrollView>
      </View>
      {promos.length > 1 ? (
        <View style={styles.dots}>
          {promos.map((p, i) => (
            <View
              key={p.id}
              style={[
                styles.dot,
                { width: i === page ? 18 : 6, backgroundColor: i === page ? palette.azul : palette.lineaCampo },
              ]}
            />
          ))}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  caption: { fontFamily: fonts.regular, fontSize: 12.5, color: palette.texto },
  nextRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 14,
    borderRadius: 22,
    backgroundColor: palette.blanco,
  },
  dayBox: {
    width: 52,
    height: 56,
    borderRadius: 16,
    backgroundColor: palette.azulSuave,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dayNum: { fontFamily: fonts.extrabold, fontSize: 20, lineHeight: 22, color: palette.azul },
  dayMonth: { fontFamily: fonts.bold, fontSize: 12, color: palette.azul },
  nextAmount: {
    fontFamily: fonts.extrabold,
    fontSize: 20,
    letterSpacing: -0.4,
    color: palette.tinta,
    fontVariant: ['tabular-nums'],
  },
  payBtn: {
    height: 42,
    paddingHorizontal: 20,
    borderRadius: 999,
    backgroundColor: palette.tinta,
    justifyContent: 'center',
  },
  payText: { fontFamily: fonts.bold, fontSize: 14, color: palette.blanco },
  credit: { gap: 10, padding: 14, borderRadius: 20, backgroundColor: palette.blanco },
  creditHead: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: 10 },
  creditName: { fontFamily: fonts.bold, fontSize: 14, color: palette.tinta },
  creditAmount: { fontFamily: fonts.extrabold, fontSize: 15, color: palette.tinta, fontVariant: ['tabular-nums'] },
  promoClip: { borderRadius: 22, overflow: 'hidden' },
  promo: {
    minHeight: 168,
    paddingVertical: 16,
    paddingHorizontal: 18,
    backgroundColor: palette.tinta,
    justifyContent: 'space-between',
    gap: 10,
    overflow: 'hidden',
  },
  promoImage: { width: '100%', height: '100%' },
  promoTags: { flexDirection: 'row', flexWrap: 'wrap', gap: 5, marginBottom: 2 },
  promoTagSoft: { backgroundColor: 'rgba(255,255,255,0.16)', color: palette.blanco, flexShrink: 1 },
  promoTag: {
    alignSelf: 'flex-start',
    paddingVertical: 3,
    paddingHorizontal: 9,
    borderRadius: 999,
    overflow: 'hidden',
    color: palette.tinta,
    fontFamily: fonts.extrabold,
    fontSize: 11.5,
    letterSpacing: 0.7,
    textTransform: 'uppercase',
  },
  promoBig: { fontFamily: fonts.extrabold, fontSize: 26, lineHeight: 28, letterSpacing: -0.78, color: palette.blanco },
  promoTitle: { fontFamily: fonts.extrabold, fontSize: 15, lineHeight: 18, color: palette.blanco },
  promoSub: { fontFamily: fonts.regular, fontSize: 12.5, lineHeight: 17, color: '#E2E9FF' },
  promoCta: {
    alignSelf: 'flex-start',
    paddingVertical: 7,
    paddingHorizontal: 14,
    borderRadius: 999,
    overflow: 'hidden',
    backgroundColor: palette.blanco,
    color: palette.tinta,
    fontFamily: fonts.extrabold,
    fontSize: 13,
  },
  dots: { flexDirection: 'row', justifyContent: 'center', gap: 6 },
  dot: { height: 6, borderRadius: 9 },
});
