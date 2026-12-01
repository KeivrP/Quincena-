import { useState } from 'react';
import { StyleSheet, View, type GestureResponderEvent } from 'react-native';
import { palette } from '../../../theme';

/** Valor del deslizador para una posición x dentro del ancho, redondeado al paso y acotado. */
export function sliderValue(x: number, width: number, min: number, max: number, step: number): number {
  if (width <= 0 || max <= min) return min;
  const ratio = Math.min(1, Math.max(0, x / width));
  const raw = min + ratio * (max - min);
  const stepped = Math.round((raw - min) / step) * step + min;
  return Math.min(max, Math.max(min, stepped));
}

/**
 * Barra del monto de «Usar mi línea» (el `<input type="range">` del prototipo): pista `#e6e9f0` con
 * el tramo elegido en azul y una perilla blanca. Se arrastra o se toca; con el lector de pantalla se
 * ajusta con los gestos de incremento.
 */
export function AmountSlider({
  value,
  min,
  max,
  step,
  onChange,
  accessibilityLabel = 'Monto',
  formatValue,
}: {
  value: number;
  min: number;
  max: number;
  step: number;
  onChange: (value: number) => void;
  accessibilityLabel?: string;
  formatValue?: (value: number) => string;
}) {
  const [width, setWidth] = useState(0);
  const pick = (e: GestureResponderEvent) => onChange(sliderValue(e.nativeEvent.locationX, width, min, max, step));
  const pct = max > min ? Math.min(1, Math.max(0, (value - min) / (max - min))) : 0;

  return (
    <View
      onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
      onStartShouldSetResponder={() => true}
      onMoveShouldSetResponder={() => true}
      onResponderTerminationRequest={() => false}
      onResponderGrant={pick}
      onResponderMove={pick}
      style={styles.hit}
      accessible
      accessibilityRole="adjustable"
      accessibilityLabel={accessibilityLabel}
      accessibilityValue={{ text: formatValue ? formatValue(value) : String(value) }}
      onAccessibilityAction={(e) => {
        if (e.nativeEvent.actionName === 'increment') onChange(Math.min(max, value + step));
        if (e.nativeEvent.actionName === 'decrement') onChange(Math.max(min, value - step));
      }}
      accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
    >
      <View style={styles.track} pointerEvents="none">
        <View style={[styles.fill, { width: `${pct * 100}%` }]} />
      </View>
      <View pointerEvents="none" style={[styles.thumb, { left: Math.max(0, pct * width - 12) }]} />
    </View>
  );
}

const styles = StyleSheet.create({
  hit: { height: 44, justifyContent: 'center' },
  track: { height: 6, borderRadius: 9, backgroundColor: '#E6E9F0', overflow: 'hidden' },
  fill: { height: 6, borderRadius: 9, backgroundColor: palette.azul },
  thumb: {
    position: 'absolute',
    top: 10,
    width: 24,
    height: 24,
    borderRadius: 99,
    backgroundColor: palette.blanco,
    borderWidth: 2,
    borderColor: palette.azul,
    shadowColor: palette.tinta,
    shadowOpacity: 0.12,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 2 },
    elevation: 2,
  },
});
