import { LinearGradient } from 'expo-linear-gradient';
import { Image, StyleSheet, Text, View } from 'react-native';
import type { CachedBranding } from '../../../lib/branding';
import { fonts, palette, shadows } from '../../../theme';
import { cardColors } from '../cardColors';

const RIAL_BLANCO = require('../../../../assets/rial/rial-blanco.png');

/**
 * Tarjeta pequeña e inclinada de «¡Tu línea está lista!» (230 de ancho, −4°): la misma tarjeta de la
 * empresa, quieta y sin el ojo. Es la primera vez que el trabajador ve su tarjeta.
 */
export function MiniBrandCard({
  brand,
  companyName,
  holderName,
}: {
  brand: CachedBranding | null;
  companyName: string;
  holderName: string;
}) {
  const colors = cardColors(brand?.branding);
  return (
    <View style={[styles.card, shadows.card]}>
      <View style={styles.clip}>
        <LinearGradient
          colors={colors.front}
          locations={[0, 0.55, 1]}
          start={{ x: 0.1, y: 0 }}
          end={{ x: 0.9, y: 1 }}
          style={StyleSheet.absoluteFill}
        />
        <LinearGradient
          colors={[colors.glow, colors.glowClear]}
          start={{ x: 1, y: 0 }}
          end={{ x: 0.35, y: 0.75 }}
          style={StyleSheet.absoluteFill}
        />
        {brand?.markUri ? <Image source={{ uri: brand.markUri }} style={styles.mark} resizeMode="contain" /> : null}
        <View style={styles.highlight} />
        <View style={styles.top}>
          {brand?.logoUri ? (
            <Image
              source={{ uri: brand.logoUri }}
              style={styles.logo}
              resizeMode="contain"
              accessibilityLabel={companyName}
            />
          ) : (
            <Text style={styles.company} numberOfLines={1}>
              {companyName}
            </Text>
          )}
          <Text style={styles.virtual}>VIRTUAL</Text>
        </View>
        <View style={styles.bottom}>
          <Text style={styles.holder} numberOfLines={1}>
            {holderName.toUpperCase()}
          </Text>
          <View style={styles.lineRow}>
            <Image source={RIAL_BLANCO} style={styles.rial} resizeMode="contain" accessibilityLabel="Rial ½" />
            <Text style={styles.line}>LÍNEA DE CRÉDITO · NÓMINA</Text>
          </View>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    width: 230,
    aspectRatio: 1.586,
    borderRadius: 16,
    transform: [{ rotate: '-4deg' }],
    backgroundColor: palette.tinta,
  },
  clip: { flex: 1, borderRadius: 16, overflow: 'hidden' },
  highlight: { position: 'absolute', top: 0, left: 0, right: 0, height: 1, backgroundColor: 'rgba(255,255,255,0.35)' },
  mark: { position: 'absolute', right: -20, top: -14, height: '125%', aspectRatio: 1, opacity: 0.14 },
  top: {
    position: 'absolute',
    left: 14,
    right: 14,
    top: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  logo: { height: 20, width: 96 },
  company: { flexShrink: 1, color: palette.blanco, fontFamily: fonts.extrabold, fontSize: 13 },
  virtual: {
    paddingVertical: 2,
    paddingHorizontal: 7,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.7)',
    color: palette.blanco,
    fontFamily: fonts.bold,
    fontSize: 8.5,
    letterSpacing: 1.4,
  },
  bottom: { position: 'absolute', left: 14, bottom: 11, right: 14, gap: 4 },
  holder: { color: palette.blanco, fontFamily: fonts.bold, fontSize: 12, letterSpacing: 1.7 },
  lineRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  rial: { height: 13, width: 44 },
  line: { color: palette.sobreTarjeta, fontFamily: fonts.semibold, fontSize: 7, letterSpacing: 1.3 },
});
