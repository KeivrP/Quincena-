import { useEffect, useState } from 'react';
import { Animated, Pressable, StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import { fonts, palette } from '../../theme';
import { easing, useReduceMotion } from './motion';

const PAD = 4;
const GAP = 4;

/**
 * Selector de dos o tres opciones del prototipo («Iniciar sesión / Activar mi cuenta», «Mis créditos /
 * Movimientos»): pista `#f2f4f8` en píldora con 4 de relleno; la opción elegida en blanco, texto
 * `tinta` y sombra `0 2px 6px rgba(8,21,48,.12)`; las demás sin fondo, en `#6b7486`.
 *
 * La pastilla blanca es UNA sola y se desliza de una opción a la otra (240 ms) cuando el usuario
 * cambia; con «reducir movimiento» salta sin animar.
 */
export function SegmentedControl<K extends string>({
  options,
  value,
  onChange,
  style,
}: {
  options: { key: K; label: string }[];
  value: K;
  onChange: (key: K) => void;
  style?: StyleProp<ViewStyle>;
}) {
  const reduce = useReduceMotion();
  const index = Math.max(
    0,
    options.findIndex((o) => o.key === value),
  );
  const [trackWidth, setTrackWidth] = useState(0);
  const [position] = useState(() => new Animated.Value(index));
  const thumbWidth = trackWidth ? (trackWidth - PAD * 2 - GAP * (options.length - 1)) / options.length : 0;

  useEffect(() => {
    if (reduce) {
      position.setValue(index);
      return;
    }
    Animated.timing(position, {
      toValue: index,
      duration: 240,
      easing: easing.sheet,
      useNativeDriver: true,
    }).start();
  }, [index, reduce, position]);

  return (
    <View
      style={[styles.track, style]}
      accessibilityRole="tablist"
      onLayout={(e) => setTrackWidth(e.nativeEvent.layout.width)}
    >
      {thumbWidth > 0 ? (
        <Animated.View
          pointerEvents="none"
          style={[
            styles.thumb,
            {
              width: thumbWidth,
              transform: [{ translateX: Animated.multiply(position, thumbWidth + GAP) }],
            },
          ]}
        />
      ) : null}
      {options.map((o) => {
        const on = o.key === value;
        return (
          <Pressable
            key={o.key}
            onPress={() => onChange(o.key)}
            accessibilityRole="tab"
            accessibilityState={{ selected: on }}
            style={styles.option}
          >
            <Text style={[styles.label, { color: on ? palette.tinta : '#6B7486' }]} numberOfLines={1}>
              {o.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  track: { flexDirection: 'row', gap: GAP, padding: PAD, borderRadius: 999, backgroundColor: '#F2F4F8' },
  thumb: {
    position: 'absolute',
    top: PAD,
    left: PAD,
    height: 44,
    borderRadius: 999,
    backgroundColor: palette.blanco,
    shadowColor: palette.tinta,
    shadowOpacity: 0.12,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 2 },
    elevation: 2,
  },
  option: {
    flex: 1,
    height: 44,
    borderRadius: 999,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 8,
  },
  label: { fontFamily: fonts.extrabold, fontSize: 13.5 },
});
