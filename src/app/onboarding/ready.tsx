import { LinearGradient } from 'expo-linear-gradient';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Image, StyleSheet, Text } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { appApi } from '../../api/endpoints';
import { useAuth } from '../../auth/AuthProvider';
import { MiniBrandCard } from '../../components/rial/entrada/MiniBrandCard';
import { PillButton, usdToBs } from '../../components/rial/entrada';
import { availableUsd } from '../../components/rial/linea/model';
import { formatAmount } from '../../lib/money';
import { fonts, palette } from '../../theme';

const RIAL_BLANCO = require('../../../assets/rial/rial-blanco.png');

/**
 * Cierre de la activación: «¡Tu línea está lista!» con la tarjeta de la empresa y el cupo en
 * bolívares a la tasa de hoy (la tasa sale del calendario de cuotas, que la trae aunque todavía no
 * haya créditos). Sin tasa, se muestra el cupo en dólares.
 */
export default function Ready() {
  const insets = useSafeAreaInsets();
  const { profile, brand } = useAuth();
  const [rate, setRate] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    appApi
      .installments()
      .then((c) => alive && setRate(c.usd_to_bs_rate))
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, []);

  const company =
    brand?.branding.display_name ?? profile?.company_short_name ?? profile?.company_legal_name ?? 'tu empresa';
  const available = profile ? availableUsd(profile) : null;
  const bs = usdToBs(available, rate);
  const amount = bs ? `Bs. ${formatAmount(bs)}` : available ? `$${formatAmount(available)}` : null;

  return (
    <LinearGradient
      colors={[palette.azul, palette.azulProfundo]}
      start={{ x: 0.2, y: 0 }}
      end={{ x: 0.8, y: 1 }}
      style={[styles.root, { paddingTop: insets.top + 28, paddingBottom: insets.bottom + 28 }]}
    >
      <Image source={RIAL_BLANCO} style={styles.logo} resizeMode="contain" accessibilityLabel="Rial ½" />
      <MiniBrandCard brand={brand} companyName={company} holderName={profile?.full_name ?? ''} />
      <Text style={styles.title} accessibilityRole="header">
        ¡Tu línea está lista!
      </Text>
      {amount ? (
        <Text style={styles.text}>
          Ya puedes pedir hasta <Text style={styles.amount}>{amount}</Text> con tu línea Nómina {company}.
        </Text>
      ) : (
        <Text style={styles.text}>Ya puedes usar tu línea Nómina {company}.</Text>
      )}
      <PillButton
        title="Ir al inicio"
        variant="light"
        height={50}
        style={styles.cta}
        onPress={() => router.replace('/home')}
      />
    </LinearGradient>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 14, paddingHorizontal: 28 },
  logo: { height: 26, width: 90, marginBottom: 8 },
  title: {
    marginTop: 18,
    fontFamily: fonts.extrabold,
    fontSize: 26,
    letterSpacing: -0.78,
    color: palette.blanco,
    textAlign: 'center',
  },
  text: {
    fontFamily: fonts.regular,
    fontSize: 14,
    lineHeight: 21,
    color: '#DFE5FF',
    textAlign: 'center',
    maxWidth: 300,
  },
  amount: { fontFamily: fonts.bold, color: palette.blanco, fontVariant: ['tabular-nums'] },
  cta: { marginTop: 12, paddingHorizontal: 28 },
});
