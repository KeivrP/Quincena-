import { Pressable, StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import { fonts, palette } from '../../theme';

/**
 * Selector de dos o tres opciones del prototipo («Iniciar sesión / Activar mi cuenta», «Mis créditos /
 * Movimientos»): pista `#f2f4f8` en píldora con 4 de relleno; la opción elegida en blanco, texto
 * `tinta` y sombra `0 2px 6px rgba(8,21,48,.12)`; las demás sin fondo, en `#6b7486`.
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
  return (
    <View style={[styles.track, style]} accessibilityRole="tablist">
      {options.map((o) => {
        const on = o.key === value;
        return (
          <Pressable
            key={o.key}
            onPress={() => onChange(o.key)}
            accessibilityRole="tab"
            accessibilityState={{ selected: on }}
            style={[styles.option, on && styles.optionOn]}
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
  track: { flexDirection: 'row', gap: 4, padding: 4, borderRadius: 999, backgroundColor: '#F2F4F8' },
  option: {
    flex: 1,
    height: 44,
    borderRadius: 999,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 8,
  },
  optionOn: {
    backgroundColor: palette.blanco,
    shadowColor: palette.tinta,
    shadowOpacity: 0.12,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 2 },
    elevation: 2,
  },
  label: { fontFamily: fonts.extrabold, fontSize: 13.5 },
});
