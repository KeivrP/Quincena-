import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { palette } from '../../theme';

/** 0 a 100 dentro del rango, sin `NaN`. */
export function clampPercent(value: number | string | null | undefined): number {
  const n = typeof value === 'string' ? Number(value) : (value ?? 0);
  if (!Number.isFinite(n)) return 0;
  return Math.min(100, Math.max(0, n));
}

/**
 * Barra de avance del prototipo: 5 de alto, radio 9, pista `#e6e9f0` y relleno `verde` (en la tarjeta,
 * pista `rgba(255,255,255,.18)`). Sin animación.
 */
export function ProgressBar({
  percent,
  onCard = false,
  accessibilityLabel,
  style,
}: {
  percent: number | string;
  /** Sobre la tarjeta de marca (pista clara translúcida). */
  onCard?: boolean;
  accessibilityLabel?: string;
  style?: StyleProp<ViewStyle>;
}) {
  const p = clampPercent(percent);
  return (
    <View
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel={accessibilityLabel}
      accessibilityValue={{ min: 0, max: 100, now: Math.round(p) }}
      style={[styles.track, { backgroundColor: onCard ? 'rgba(255,255,255,0.18)' : '#E6E9F0' }, style]}
    >
      <View style={[styles.fill, { width: `${p}%` }]} />
    </View>
  );
}

const styles = StyleSheet.create({
  track: { height: 5, borderRadius: 9, overflow: 'hidden' },
  fill: { height: 5, borderRadius: 9, backgroundColor: palette.verde },
});
