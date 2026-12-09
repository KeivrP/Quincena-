import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import type { ReactNode } from 'react';
import {
  ActivityIndicator,
  Image,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
  type StyleProp,
  type TextInputProps,
  type ViewStyle,
} from 'react-native';
import { fonts, palette } from '../../../theme';

/**
 * Piezas de «Pagar» y «Perfil», con las medidas del prototipo: isotipo de Rial ½ arriba, botón
 * «‹» redondo de 38, títulos de 16 a 24 en 800, bloques blancos de radio 16 a 20 sin sombra y
 * botones en píldora (54 para la acción de la pantalla, 44 a 48 para las secundarias).
 */

const LOGO = require('../../../../assets/rial/rial-r-negro.png');

export function RialMark({ height = 18 }: { height?: number }) {
  return (
    <View style={styles.mark}>
      <Image
        source={LOGO}
        style={{ height, width: height * (660 / 392) }}
        resizeMode="contain"
        accessibilityLabel="Rial ½"
      />
    </View>
  );
}

/** «‹  Título»: volver + título de la pantalla. `large` = 24 como en Movimientos y Tus pagos. */
export function ScreenTitle({
  title,
  onBack,
  large,
  right,
}: {
  title: string;
  onBack?: (() => void) | null;
  large?: boolean;
  right?: ReactNode;
}) {
  const back = onBack === undefined ? () => (router.canGoBack() ? router.back() : router.replace('/home')) : onBack;
  return (
    <View style={styles.titleRow}>
      {back ? (
        <Pressable
          onPress={back}
          accessibilityRole="button"
          accessibilityLabel="Volver"
          hitSlop={6}
          style={styles.back}
        >
          <Ionicons name="chevron-back" size={20} color={palette.tinta} />
        </Pressable>
      ) : null}
      <Text style={[styles.title, large && styles.titleLarge]} accessibilityRole="header">
        {title}
      </Text>
      {right ? <View style={{ marginLeft: 'auto' }}>{right}</View> : null}
    </View>
  );
}

type PillVariant = 'dark' | 'primary' | 'outline' | 'danger';

/** Botón en píldora. `dark` (#081530) = continuar; `primary` (#2556e2) = la acción que cierra el paso. */
export function PillButton({
  title,
  onPress,
  variant = 'dark',
  height = 54,
  loading,
  disabled,
  style,
  accessibilityLabel,
}: {
  title: string;
  onPress?: () => void;
  variant?: PillVariant;
  height?: number;
  loading?: boolean;
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
  accessibilityLabel?: string;
}) {
  const off = disabled || loading;
  const look = {
    dark: { bg: palette.tinta, fg: palette.blanco, border: 'transparent' },
    primary: { bg: palette.azul, fg: palette.blanco, border: 'transparent' },
    outline: { bg: palette.blanco, fg: palette.tinta, border: palette.lineaCampo },
    danger: { bg: palette.blanco, fg: palette.rojoTexto, border: palette.rojoLinea },
  }[variant];
  // Deshabilitado: el azul apagado del prototipo (#b7c3dc), no una opacidad genérica
  const bg = off && (variant === 'dark' || variant === 'primary') ? '#B7C3DC' : look.bg;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ disabled: !!off, busy: !!loading }}
      disabled={off}
      onPress={onPress}
      style={({ pressed }) => [
        styles.pill,
        { height, backgroundColor: bg, borderColor: look.border, opacity: pressed ? 0.88 : 1 },
        variant === 'outline' || variant === 'danger' ? { borderWidth: 1.5 } : null,
        style,
      ]}
    >
      {loading ? (
        <ActivityIndicator color={look.fg === palette.blanco ? palette.blanco : palette.tinta} />
      ) : (
        <Text style={[styles.pillText, { color: look.fg, fontSize: height >= 54 ? 15 : 14 }]}>{title}</Text>
      )}
    </Pressable>
  );
}

/** Bloque blanco del prototipo (radio 18, sin sombra). */
export function Block({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  return <View style={[styles.block, style]}>{children}</View>;
}

/** Fila «etiqueta ······ valor» (Pagaste, A interés…). `top` agrega la línea superior del total. */
export function KV({
  label,
  value,
  top,
  strong = true,
}: {
  label: string;
  value: string;
  top?: boolean;
  strong?: boolean;
}) {
  return (
    <View style={[styles.kv, top && styles.kvTop]}>
      <Text style={styles.kvLabel}>{label}</Text>
      <Text style={[styles.kvValue, !strong && { fontFamily: fonts.semibold }]}>{value}</Text>
    </View>
  );
}

/** Caja de entrada grande (Monto a abonar, Referencia): etiqueta de 13 y el valor en 24/800. */
export function BigInput({
  label,
  error,
  hint,
  spaced,
  centered,
  ...rest
}: TextInputProps & { label: string; error?: string | null; hint?: string; spaced?: boolean; centered?: boolean }) {
  return (
    <View style={{ gap: 4 }}>
      <View style={[styles.bigBox, !!error && { borderColor: palette.rojo, borderWidth: 1.5 }]}>
        <Text style={[styles.bigLabel, centered && { textAlign: 'center' }]}>{label}</Text>
        <TextInput
          placeholderTextColor="#B7C3DC"
          {...rest}
          accessibilityLabel={rest.accessibilityLabel ?? label}
          style={[
            styles.bigInput,
            spaced && { letterSpacing: 0.2 * 24 },
            // Centrado: el espaciado deja un hueco tras el último dígito; se compensa por la izquierda
            centered && { textAlign: 'center', paddingLeft: spaced ? 0.2 * 24 : 0 },
            rest.style,
          ]}
        />
      </View>
      {error ? (
        <Text style={styles.error} accessibilityLiveRegion="polite">
          {error}
        </Text>
      ) : hint ? (
        <Text style={styles.hint}>{hint}</Text>
      ) : null}
    </View>
  );
}

/** Aviso informativo azul del prototipo: «i» en azul y texto de 13. */
export function InfoNote({ children, tone = 'info' }: { children: ReactNode; tone?: 'info' | 'warning' | 'error' }) {
  const [bg, fg] = {
    info: [palette.azulSuave, palette.azul],
    warning: [palette.naranjaSuave, palette.naranjaOscuro],
    error: [palette.rojoSuave, palette.rojoTexto],
  }[tone];
  return (
    <View style={[styles.note, { backgroundColor: bg }]} accessibilityRole={tone === 'error' ? 'alert' : undefined}>
      <Text style={[styles.noteMark, { color: fg }]}>{tone === 'error' ? '!' : 'i'}</Text>
      <Text style={styles.noteText}>{children}</Text>
    </View>
  );
}

/** Texto chico de ayuda (12,5, `texto`). */
export function Small({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  return (
    <View style={style}>
      <Text style={styles.hint}>{children}</Text>
    </View>
  );
}

export const partStyles = StyleSheet.create({
  screen: { flexGrow: 1, gap: 14, paddingHorizontal: 16, paddingTop: 6, paddingBottom: 20 },
});

const styles = StyleSheet.create({
  mark: { alignItems: 'center', paddingBottom: 2 },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  back: {
    width: 38,
    height: 38,
    borderRadius: 99,
    backgroundColor: palette.blanco,
    alignItems: 'center',
    justifyContent: 'center',
  },
  backText: { fontSize: 22, lineHeight: 24, color: palette.tinta, fontFamily: fonts.semibold, marginTop: -2 },
  title: { fontFamily: fonts.extrabold, fontSize: 16, color: palette.tinta },
  titleLarge: { fontSize: 24, letterSpacing: -0.03 * 24 },
  pill: { borderRadius: 999, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 18 },
  pillText: { fontFamily: fonts.extrabold },
  block: { borderRadius: 18, backgroundColor: palette.blanco, padding: 14 },
  kv: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', gap: 12, paddingVertical: 4 },
  kvTop: { borderTopWidth: 1, borderTopColor: '#E6E9F0', paddingTop: 10, marginTop: 4 },
  kvLabel: { fontFamily: fonts.regular, fontSize: 14, color: palette.texto },
  kvValue: { fontFamily: fonts.bold, fontSize: 14, color: palette.tinta, fontVariant: ['tabular-nums'] },
  bigBox: { gap: 6, paddingVertical: 12, paddingHorizontal: 14, borderRadius: 16, backgroundColor: palette.blanco },
  bigLabel: { fontFamily: fonts.regular, fontSize: 13, color: palette.texto },
  bigInput: {
    fontFamily: fonts.extrabold,
    fontSize: 24,
    color: palette.tinta,
    padding: 0,
    fontVariant: ['tabular-nums'],
  },
  error: { fontFamily: fonts.semibold, fontSize: 12.5, color: palette.rojoTexto },
  hint: { fontFamily: fonts.regular, fontSize: 12.5, lineHeight: 17.5, color: palette.texto },
  note: { flexDirection: 'row', gap: 8, padding: 12, borderRadius: 14 },
  noteMark: { fontFamily: fonts.black, fontSize: 13 },
  noteText: { flex: 1, fontFamily: fonts.regular, fontSize: 13, lineHeight: 18.85, color: '#333C52' },
});
