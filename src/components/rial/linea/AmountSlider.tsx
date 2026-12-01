import { useRef, useState, type ComponentRef } from 'react';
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

const THUMB = 28;

/**
 * Barra del monto de «Usar mi línea» (el `<input type="range">` del prototipo): pista `#e6e9f0` con
 * el tramo elegido en azul y una perilla blanca. Se arrastra o se toca; con el lector de pantalla se
 * ajusta con los gestos de incremento.
 *
 * La posición se mide contra la PANTALLA (`pageX` menos el borde izquierdo de la barra), no con
 * `locationX`: ese valor salta mientras se arrastra y la perilla se quedaba pegada o caía en otro
 * monto. Mientras se arrastra, la perilla sigue al dedo de forma continua y el monto cambia por
 * pasos; al soltar, se acomoda en el paso elegido. `onSlidingChange` avisa para que la pantalla no
 * se desplace a la vez.
 */
export function AmountSlider({
  value,
  min,
  max,
  step,
  onChange,
  onSlidingChange,
  accessibilityLabel = 'Monto',
  formatValue,
}: {
  value: number;
  min: number;
  max: number;
  step: number;
  onChange: (value: number) => void;
  /** true al empezar a arrastrar, false al soltar. */
  onSlidingChange?: (sliding: boolean) => void;
  accessibilityLabel?: string;
  formatValue?: (value: number) => string;
}) {
  const bar = useRef<ComponentRef<typeof View>>(null);
  const left = useRef(0);
  const last = useRef(value);
  const [width, setWidth] = useState(0);
  /** Posición del dedo (0..1) mientras arrastra; null cuando no hay arrastre. */
  const [drag, setDrag] = useState<number | null>(null);

  const usable = Math.max(0, width - THUMB);
  const move = (pageX: number) => {
    if (usable <= 0) return;
    const x = pageX - left.current - THUMB / 2;
    setDrag(Math.min(1, Math.max(0, x / usable)));
    const next = sliderValue(x, usable, min, max, step);
    if (next !== last.current) {
      last.current = next;
      onChange(next);
    }
  };
  const start = (e: GestureResponderEvent) => {
    const { pageX } = e.nativeEvent;
    last.current = value;
    onSlidingChange?.(true);
    // El borde izquierdo se mide al tocar: la barra puede haberse movido con el desplazamiento
    bar.current?.measureInWindow((x: number) => {
      left.current = x;
      move(pageX);
    });
  };
  const end = () => {
    setDrag(null);
    onSlidingChange?.(false);
  };

  const pct = drag ?? (max > min ? Math.min(1, Math.max(0, (value - min) / (max - min))) : 0);

  return (
    <View
      ref={bar}
      onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
      onStartShouldSetResponder={() => true}
      onMoveShouldSetResponder={() => true}
      onStartShouldSetResponderCapture={() => true}
      onMoveShouldSetResponderCapture={() => true}
      onResponderTerminationRequest={() => false}
      onResponderGrant={start}
      onResponderMove={(e) => move(e.nativeEvent.pageX)}
      onResponderRelease={end}
      onResponderTerminate={end}
      hitSlop={{ top: 8, bottom: 8 }}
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
        <View style={[styles.fill, { width: THUMB / 2 + pct * usable }]} />
      </View>
      <View pointerEvents="none" style={[styles.thumb, { left: pct * usable }]} />
    </View>
  );
}

const styles = StyleSheet.create({
  hit: { height: 48, justifyContent: 'center' },
  track: { height: 6, borderRadius: 9, backgroundColor: '#E6E9F0', overflow: 'hidden' },
  fill: { height: 6, borderRadius: 9, backgroundColor: palette.azul },
  thumb: {
    position: 'absolute',
    top: (48 - THUMB) / 2,
    width: THUMB,
    height: THUMB,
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
