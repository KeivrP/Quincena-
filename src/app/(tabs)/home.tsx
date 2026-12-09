import { router, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Image, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { appApi } from '../../api/endpoints';
import { messageFor } from '../../api/errors';
import type { ExtraCreditRequest, InstallmentsCalendar, Loan, Promotion } from '../../api/types';
import { useAuth } from '../../auth/AuthProvider';
import { ExtraCreditCard } from '../../components/ExtraCreditCard';
import { BrandCard, ProgressBar } from '../../components/rial';
import { HomeCreditRow, NextPaymentRow, PromoCarousel } from '../../components/rial/linea/HomeParts';
import {
  creditView,
  lineAccess,
  nextPayment,
  shortDate,
  toBs,
  type CreditView,
  availableUsd,
} from '../../components/rial/linea/model';
import { PillButton, SectionHead } from '../../components/rial/linea/parts';
import { Banner } from '../../components/ui';
import { cachedBranding, syncBranding, type CachedBranding } from '../../lib/branding';
import { formatBs, formatUsd, ratio } from '../../lib/money';
import { authenticateWithDevice, canUseDeviceLock } from '../../security/device';
import { fonts, palette } from '../../theme';

const RIAL_R = require('../../../assets/rial/rial-r-negro.png');
const RECENT_MS = 7 * 24 * 60 * 60 * 1000;

/** La solicitud a destacar en el inicio: la que está en revisión, o una resuelta hace menos de 7 días. */
function recentExtraCredit(list: ExtraCreditRequest[]): ExtraCreditRequest | null {
  const pending = list.find((r) => r.status === 'pending');
  if (pending) return pending;
  const latest = list.find((r) => r.status === 'approved' || r.status === 'rejected');
  if (latest?.resolved_at && Date.now() - Date.parse(latest.resolved_at) < RECENT_MS) return latest;
  return null;
}

/**
 * Inicio (prototipo «Vive la experiencia Rial», `INFO.home`): la tarjeta con la marca de la empresa,
 * cuyo saldo se ve solo con huella; «Usar mi línea»; el próximo pago con «Pagar»; los créditos con su
 * avance y «Para ti». Todo en bolívares, con el dólar como referencia.
 */
export default function Home() {
  const { profile, refreshProfile } = useAuth();
  const [credits, setCredits] = useState<CreditView[]>([]);
  const [cal, setCal] = useState<InstallmentsCalendar | null>(null);
  const [promos, setPromos] = useState<Promotion[]>([]);
  const [extra, setExtra] = useState<ExtraCreditRequest | null>(null);
  const [brand, setBrand] = useState<CachedBranding | null>(() => cachedBranding());
  const [revealed, setRevealed] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setError(null);
      const [, loans, calendar, promoList, extraList] = await Promise.all([
        refreshProfile(),
        appApi.loans(),
        // Secundarios: si fallan (p. ej. sin tasa del día), el inicio se muestra igual.
        appApi.installments().catch(() => null),
        appApi.promotions('home').catch(() => [] as Promotion[]),
        appApi.extraCreditRequests().catch(() => [] as ExtraCreditRequest[]),
      ]);
      const open = loans.filter(
        (l: Loan) => l.status === 'active' || l.status === 'disbursing' || l.status === 'disbursement_failed',
      );
      const details = await Promise.all(open.slice(0, 3).map((l) => appApi.loan(l.id)));
      setCredits(details.map(creditView));
      setCal(calendar);
      setPromos(promoList);
      setExtra(recentExtraCredit(extraList));
    } catch (e) {
      setError(messageFor(e));
    }
  }, [refreshProfile]);

  useFocusEffect(
    useCallback(() => {
      void load();
      // Al volver a la pantalla el saldo se oculta otra vez: se ve solo tras la huella.
      return () => setRevealed(false);
    }, [load]),
  );

  // La marca de la empresa: se bajan logo e isotipo solo si cambió la versión.
  useEffect(() => {
    if (profile === null) return;
    let cancelled = false;
    syncBranding(profile.branding)
      .then((b) => !cancelled && setBrand(b))
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [profile]);

  // Sin huella ni PIN en el teléfono, el ojo muestra el saldo sin pedir nada
  const [hasLock, setHasLock] = useState(true);
  useEffect(() => {
    canUseDeviceLock()
      .then(setHasLock)
      .catch(() => setHasLock(false));
  }, []);

  const toggleEye = async () => {
    if (revealed) return setRevealed(false);
    // El saldo se ve solo con la huella (o el PIN del teléfono, si no hay huella).
    if (await canUseDeviceLock()) {
      if (!(await authenticateWithDevice('Confirma con tu huella para ver tu saldo'))) return;
    }
    setRevealed(true);
  };

  const rate = cal?.usd_to_bs_rate ?? profile?.usd_to_bs_rate ?? null;
  const firstName = profile?.full_name?.split(' ')[0] ?? '';
  const company = profile?.company_short_name ?? profile?.branding?.display_name ?? profile?.company_legal_name ?? '';
  const avail = availableUsd(profile);
  // El cupo en bolívares lo manda el servidor (tasa completa); la cuenta local es el respaldo
  const availBs = profile?.credit_available_bs ?? toBs(avail, rate);
  const usedBs = toBs(profile?.credit_used_usd, rate);
  const limitBs = toBs(profile?.credit_limit_usd, rate);
  const next = nextPayment(cal);
  const inReview = credits.some((c) => c.inReview);
  const noProduct = profile ? profile.credit_product === null : false;
  // Con cupo por debajo del mínimo (o sin cupo) no se deja entrar para rechazar después: se explica aquí
  const access = lineAccess(profile, rate);
  const blocked = !!profile && !access.canRequest;
  const bs = (usd: string | undefined, b: string | null) => (b ? formatBs(b) : formatUsd(usd));

  const back = (
    <View style={{ flex: 1, gap: 6 }}>
      <Text style={styles.onCardCaption}>{blocked ? 'Tu disponible' : 'Disponible para pedir'}</Text>
      <Text style={styles.onCardAmount} numberOfLines={1} adjustsFontSizeToFit>
        {bs(avail, availBs)}
      </Text>
      {availBs ? <Text style={styles.onCardCaption}>≈ {formatUsd(avail)} · tasa BCV de hoy</Text> : null}
      <ProgressBar onCard percent={ratio(profile?.credit_used_usd, profile?.credit_limit_usd)} />
      <View style={styles.onCardSplit}>
        <Text style={styles.onCardCaption}>Usado {bs(profile?.credit_used_usd, usedBs)}</Text>
        <Text style={styles.onCardCaption}>Límite {bs(profile?.credit_limit_usd, limitBs)}</Text>
      </View>
      {next ? (
        <View style={styles.onCardNext}>
          <Text style={styles.onCardNextLabel}>Próximo pago · {shortDate(next.date)}</Text>
          <Text style={styles.onCardNextValue}>{formatBs(next.bs)}</Text>
        </View>
      ) : null}
    </View>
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
        <View style={styles.top}>
          <Image source={RIAL_R} style={styles.logo} resizeMode="contain" accessibilityLabel="Rial ½" />
          <Pressable
            onPress={() => router.push('/profile')}
            accessibilityRole="button"
            accessibilityLabel="Perfil"
            style={styles.avatar}
          >
            <Text style={styles.avatarText}>{firstName.charAt(0) || 'R'}</Text>
          </Pressable>
        </View>
        <Text style={styles.hello}>Hola, {firstName}</Text>

        <BrandCard
          branding={profile?.branding}
          companyName={company}
          holderName={profile?.full_name ?? ''}
          logoUri={brand?.logoUri}
          markUri={brand?.markUri}
          revealed={revealed}
          onEyePress={() => void toggleEye()}
          back={back}
        />
        <Text style={styles.eyeHint}>
          {revealed
            ? 'Toca el ojo para ocultar tu saldo'
            : hasLock
              ? 'Toca el ojo y confirma con tu huella para ver tu saldo'
              : 'Toca el ojo para ver tu saldo'}
        </Text>

        {error ? <Banner tone="error" message={error} /> : null}
        {inReview ? (
          <Banner
            tone="warning"
            title="Crédito en revisión"
            message="El banco no confirmó a tiempo uno de tus desembolsos. Lo estamos revisando; mientras tanto no podrás pedir otro crédito."
          />
        ) : null}
        {noProduct ? (
          <Banner
            tone="info"
            message="Todavía no tienes un producto de crédito asignado. Habla con RRHH de tu empresa."
          />
        ) : null}

        <PillButton title="Usar mi línea" onPress={() => router.push('/request')} disabled={blocked} />
        {blocked && !noProduct && access.message ? <Text style={styles.lineNote}>{access.message}</Text> : null}

        {next ? (
          <NextPaymentRow next={next} onPay={() => router.push({ pathname: '/pay', params: { kind: 'next_due' } })} />
        ) : null}

        {extra ? (
          <>
            <SectionHead title="Extra-crédito" action="Ver todos" onAction={() => router.push('/extra-credit')} />
            <ExtraCreditCard request={extra} />
          </>
        ) : null}

        <SectionHead
          title="Tus créditos"
          action={credits.length ? 'Ver todos' : undefined}
          onAction={() => router.push('/credits')}
        />
        {credits.length ? (
          credits.map((c) => <HomeCreditRow key={c.id} c={c} rate={rate} />)
        ) : (
          <View style={styles.empty}>
            <Text style={styles.emptyText}>
              Todavía no tienes créditos.{' '}
              {access.canRequest ? `Puedes pedir hasta ${bs(avail, availBs)} cuando lo necesites.` : ''}
            </Text>
          </View>
        )}

        {promos.length ? (
          <>
            <Text style={styles.forYou}>Para ti</Text>
            <PromoCarousel promos={promos} company={company} />
          </>
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  content: { gap: 14, paddingHorizontal: 16, paddingTop: 6, paddingBottom: 32 },
  top: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 4,
    paddingHorizontal: 2,
  },
  logo: { height: 26, width: 68 },
  avatar: {
    width: 40,
    height: 40,
    borderRadius: 99,
    backgroundColor: palette.blanco,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: { fontFamily: fonts.extrabold, fontSize: 15, color: palette.azul },
  hello: { paddingHorizontal: 2, fontFamily: fonts.extrabold, fontSize: 20, letterSpacing: -0.4, color: palette.tinta },
  eyeHint: { marginTop: -4, textAlign: 'center', fontFamily: fonts.regular, fontSize: 12.5, color: palette.texto },
  onCardCaption: { fontFamily: fonts.regular, fontSize: 12, color: palette.sobreTarjeta },
  onCardAmount: {
    fontFamily: fonts.extrabold,
    fontSize: 24,
    lineHeight: 26,
    letterSpacing: -0.72,
    color: palette.blanco,
    fontVariant: ['tabular-nums'],
  },
  onCardSplit: { flexDirection: 'row', justifyContent: 'space-between', gap: 8 },
  onCardNext: {
    marginTop: 'auto',
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingTop: 6,
    borderTopWidth: 1,
    borderTopColor: 'rgba(255,255,255,0.16)',
  },
  onCardNextLabel: { fontFamily: fonts.regular, fontSize: 12.5, color: palette.sobreTarjeta },
  onCardNextValue: { fontFamily: fonts.bold, fontSize: 12.5, color: palette.blanco, fontVariant: ['tabular-nums'] },
  empty: { padding: 16, borderRadius: 20, backgroundColor: palette.blanco },
  lineNote: {
    fontFamily: fonts.regular,
    fontSize: 13,
    lineHeight: 19,
    color: palette.texto,
    textAlign: 'center',
    marginTop: -4,
  },
  emptyText: { fontFamily: fonts.regular, fontSize: 14, lineHeight: 20, color: palette.texto },
  forYou: { paddingTop: 6, paddingHorizontal: 2, fontFamily: fonts.extrabold, fontSize: 15, color: palette.tinta },
});
