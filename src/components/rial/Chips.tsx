import { Pressable, ScrollView, StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import { fonts, palette } from '../../theme';

/**
 * Chips del prototipo, en píldora con borde de 1,5:
 * - elegido: fondo y borde `tinta`, texto blanco;
 * - sin elegir: fondo blanco, borde `linea`, texto `tinta`.
 * `filter` (34 de alto, 13,5 / 800, en fila desplazable) es el de Movimientos; `amount` (38, 14 / 700,
 * en rejilla de igual ancho) es el de los atajos de monto de «Usar mi línea». El área de toque se
 * completa a 44 con `hitSlop`.
 */
export function Chips<K extends string>({
  options,
  value,
  onChange,
  variant = 'filter',
  style,
}: {
  options: { key: K; label: string; accessibilityLabel?: string }[];
  value: K | null;
  onChange: (key: K) => void;
  variant?: 'filter' | 'amount';
  style?: StyleProp<ViewStyle>;
}) {
  const filter = variant === 'filter';
  const items = options.map((o) => {
    const on = o.key === value;
    return (
      <Pressable
        key={o.key}
        onPress={() => onChange(o.key)}
        hitSlop={{ top: filter ? 5 : 3, bottom: filter ? 5 : 3 }}
        accessibilityRole="button"
        accessibilityLabel={o.accessibilityLabel ?? o.label}
        accessibilityState={{ selected: on }}
        style={[
          filter ? styles.filter : styles.amount,
          { backgroundColor: on ? palette.tinta : palette.blanco, borderColor: on ? palette.tinta : palette.linea },
        ]}
      >
        <Text
          numberOfLines={1}
          style={[filter ? styles.filterText : styles.amountText, { color: on ? palette.blanco : palette.tinta }]}
        >
          {o.label}
        </Text>
      </Pressable>
    );
  });
  if (filter)
    return (
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.row} style={style}>
        {items}
      </ScrollView>
    );
  return <View style={[styles.grid, style]}>{items}</View>;
}

const styles = StyleSheet.create({
  row: { gap: 6 },
  grid: { flexDirection: 'row', gap: 6 },
  filter: { height: 34, paddingHorizontal: 14, borderRadius: 999, borderWidth: 1.5, justifyContent: 'center' },
  filterText: { fontFamily: fonts.extrabold, fontSize: 13.5 },
  amount: { flex: 1, height: 38, borderRadius: 999, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center' },
  amountText: { fontFamily: fonts.bold, fontSize: 14, fontVariant: ['tabular-nums'] },
});
