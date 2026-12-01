import { StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import type { Money } from '../../lib/money';
import { amountText, fonts, palette } from '../../theme';
import { formatBs, formatUsd, spokenBs, spokenUsd } from './format';

/**
 * Monto en bolívares con el dólar como referencia, como en el prototipo:
 * «Bs. 70.200,66» grande y debajo «≈ $76,32 · tasa BCV de hoy». Cifras tabulares, interletrado
 * negativo y lectura completa para el lector de pantalla.
 */
export function AmountBs({
  bs,
  usd,
  size = 24,
  note = 'tasa BCV de hoy',
  color = palette.tinta,
  noteColor = palette.texto,
  weight = 'extrabold',
  style,
}: {
  bs: Money;
  /** Sin USD no se muestra la línea de referencia. */
  usd?: Money | null;
  size?: number;
  /** Texto después del USD; `null` para dejar solo «≈ $X». */
  note?: string | null;
  color?: string;
  noteColor?: string;
  /** 900 solo para el monto principal de una pantalla. */
  weight?: 'bold' | 'extrabold' | 'black';
  style?: StyleProp<ViewStyle>;
}) {
  const label = usd ? `${spokenBs(bs)}, aproximadamente ${spokenUsd(usd)}` : spokenBs(bs);
  return (
    <View style={[styles.wrap, style]} accessible accessibilityLabel={label}>
      <Text
        style={[
          styles.amount,
          amountText(size),
          { fontSize: size, lineHeight: size * 1.1, color, fontFamily: fonts[weight] },
        ]}
        numberOfLines={1}
        adjustsFontSizeToFit
      >
        {formatBs(bs)}
      </Text>
      {usd ? (
        <Text style={[styles.note, { color: noteColor }]}>
          ≈ {formatUsd(usd)}
          {note ? ` · ${note}` : ''}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 4 },
  amount: {},
  note: { fontFamily: fonts.regular, fontSize: 12.5, fontVariant: ['tabular-nums'] },
});
