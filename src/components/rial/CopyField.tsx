import * as Clipboard from 'expo-clipboard';
import { useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import { fonts, palette } from '../../theme';
import { confirmHaptic } from './motion';

/**
 * Datos del pago móvil con «Copiar», como en «Haz tu pago móvil»: un bloque blanco de radio 18 con
 * filas separadas por una línea `#eef0f4`; cada fila lleva la etiqueta (12,5, `texto`), el valor (14 en
 * negrita) y un botón en píldora de 30 que pasa de «Copiar» (azulSuave / azul) a «Copiado» (verdeSuave
 * / verdeOscuro). `copyValue` permite copiar el dato limpio (p. ej. el teléfono sin guiones).
 */
export function CopyFields({
  rows,
  copyAll,
  onCopied,
  style,
}: {
  rows: { label: string; value: string; copyValue?: string }[];
  /** Texto con todos los datos juntos: agrega «Copiar todo» al pie del bloque. */
  copyAll?: string;
  /** Para mostrar el aviso «Copiado» de la pantalla, si se quiere. */
  onCopied?: (label: string) => void;
  style?: StyleProp<ViewStyle>;
}) {
  const [copied, setCopied] = useState<number | 'all' | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );

  const copy = async (i: number) => {
    const row = rows[i];
    await Clipboard.setStringAsync(row.copyValue ?? row.value);
    confirmHaptic();
    setCopied(i);
    onCopied?.(row.label);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setCopied(null), 2400);
  };

  const copyEverything = async () => {
    if (!copyAll) return;
    await Clipboard.setStringAsync(copyAll);
    confirmHaptic();
    setCopied('all');
    onCopied?.('Todo');
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setCopied(null), 2400);
  };

  return (
    <View style={[styles.block, style]}>
      {rows.map((r, i) => {
        const done = copied === i;
        return (
          <View key={r.label} style={[styles.row, (i < rows.length - 1 || !!copyAll) && styles.divider]}>
            <View style={styles.texts}>
              <Text style={styles.label}>{r.label}</Text>
              <Text style={styles.value} selectable>
                {r.value}
              </Text>
            </View>
            <Pressable
              onPress={() => void copy(i)}
              hitSlop={{ top: 7, bottom: 7, left: 4, right: 4 }}
              accessibilityRole="button"
              accessibilityLabel={done ? `${r.label} copiado` : `Copiar ${r.label}`}
              style={[styles.button, { backgroundColor: done ? palette.verdeSuave : palette.azulSuave }]}
            >
              <Text style={[styles.buttonText, { color: done ? palette.verdeOscuro : palette.azul }]}>
                {done ? 'Copiado' : 'Copiar'}
              </Text>
            </Pressable>
          </View>
        );
      })}
      {copyAll ? (
        <Pressable
          onPress={() => void copyEverything()}
          accessibilityRole="button"
          accessibilityLabel={copied === 'all' ? 'Todos los datos copiados' : 'Copiar todos los datos'}
          style={({ pressed }) => [styles.all, pressed && { opacity: 0.6 }]}
        >
          <Text style={[styles.allText, copied === 'all' && { color: palette.verdeOscuro }]}>
            {copied === 'all' ? 'Datos copiados' : 'Copiar todo'}
          </Text>
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  block: { borderRadius: 18, backgroundColor: palette.blanco, paddingVertical: 4, paddingHorizontal: 14 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 12 },
  divider: { borderBottomWidth: 1, borderBottomColor: '#EEF0F4' },
  texts: { flex: 1, gap: 1 },
  label: { fontFamily: fonts.regular, fontSize: 12.5, color: palette.texto },
  value: { fontFamily: fonts.bold, fontSize: 14, color: palette.tinta, fontVariant: ['tabular-nums'] },
  button: { height: 30, paddingHorizontal: 12, borderRadius: 999, justifyContent: 'center' },
  buttonText: { fontFamily: fonts.bold, fontSize: 13 },
  all: { minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  allText: { fontFamily: fonts.bold, fontSize: 14, color: palette.azul },
});
