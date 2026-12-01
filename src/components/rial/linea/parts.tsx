import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import type { ReactNode } from 'react';
import { Image, Pressable, StyleSheet, Text, View, type StyleProp, type TextStyle, type ViewStyle } from 'react-native';
import { fonts, palette } from '../../../theme';
import type { Tone } from './model';

const RIAL_R = require('../../../../assets/rial/rial-r-negro.png');

/** Colores de los chips de estado del prototipo (fondo suave + texto oscuro del mismo tono). */
export const TONES: Record<Tone, { bg: string; fg: string }> = {
  success: { bg: palette.verdeSuave, fg: palette.verdeOscuro },
  warning: { bg: palette.naranjaSuave, fg: palette.naranjaOscuro },
  danger: { bg: palette.rojoSuave, fg: palette.rojoTexto },
  info: { bg: palette.azulSuave, fg: palette.azul },
  neutral: { bg: palette.fondoControl, fg: palette.apagado },
};

/** Chip de estado: píldora 12 / 800. */
export function StatusChip({ label, tone, style }: { label: string; tone: Tone; style?: StyleProp<ViewStyle> }) {
  const c = TONES[tone];
  return (
    <View style={[styles.chip, { backgroundColor: c.bg }, style]}>
      <Text style={[styles.chipText, { color: c.fg }]} numberOfLines={1}>
        {label}
      </Text>
    </View>
  );
}

/** Isotipo «R» de Rial ½ centrado arriba de las pantallas internas. */
export function RialMark({ height = 20, style }: { height?: number; style?: StyleProp<ViewStyle> }) {
  return (
    <View style={[{ alignItems: 'center' }, style]}>
      <Image source={RIAL_R} style={{ height, width: height * 2.6 }} resizeMode="contain" accessibilityLabel="Rial ½" />
    </View>
  );
}

/** Botón redondo de volver (38, blanco, «‹»). */
export function BackButton({ onPress, label = 'Volver' }: { onPress?: () => void; label?: string }) {
  return (
    <Pressable
      onPress={onPress ?? (() => (router.canGoBack() ? router.back() : router.replace('/home')))}
      accessibilityRole="button"
      accessibilityLabel={label}
      hitSlop={6}
      style={({ pressed }) => [styles.back, pressed && { opacity: 0.7 }]}
    >
      <Ionicons name="chevron-back" size={20} color={palette.tinta} />
    </Pressable>
  );
}

/** Título grande de pantalla (24 / 800, −0,03 em). */
export function ScreenTitle({ children, style }: { children: ReactNode; style?: StyleProp<TextStyle> }) {
  return (
    <Text style={[styles.title, style]} accessibilityRole="header">
      {children}
    </Text>
  );
}

/** Título de sección (15 / 800), con una acción opcional a la derecha («Ver todos»). */
export function SectionHead({ title, action, onAction }: { title: string; action?: string; onAction?: () => void }) {
  return (
    <View style={styles.sectionHead}>
      <Text style={styles.sectionTitle} accessibilityRole="header">
        {title}
      </Text>
      {action && onAction ? (
        <Pressable onPress={onAction} hitSlop={10} accessibilityRole="button">
          <Text style={styles.sectionAction}>{action}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

/** Superficie blanca sin sombra: la mayoría de los bloques se separan solo por fondo. */
export function Surface({
  children,
  radius = 20,
  style,
}: {
  children: ReactNode;
  radius?: number;
  style?: StyleProp<ViewStyle>;
}) {
  return <View style={[{ backgroundColor: palette.blanco, borderRadius: radius }, style]}>{children}</View>;
}

/** Botón en píldora del prototipo: primario azul, oscuro (tinta), verde, contorno o blanco. */
export function PillButton({
  title,
  onPress,
  variant = 'primary',
  height = 52,
  disabled,
  icon,
  style,
  accessibilityLabel,
}: {
  title: string;
  onPress?: () => void;
  variant?: 'primary' | 'dark' | 'green' | 'outline' | 'light' | 'ghostLight';
  height?: number;
  disabled?: boolean;
  icon?: ReactNode;
  style?: StyleProp<ViewStyle>;
  accessibilityLabel?: string;
}) {
  const v = VARIANTS[variant];
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? title}
      accessibilityState={{ disabled: !!disabled }}
      style={({ pressed }) => [
        styles.pill,
        { height, backgroundColor: v.bg, borderColor: v.bd, borderWidth: v.bd === 'transparent' ? 0 : 1.5 },
        variant === 'primary' && !disabled ? styles.primaryShadow : null,
        disabled && { opacity: 0.45 },
        pressed && !disabled && { opacity: 0.85 },
        style,
      ]}
    >
      {icon}
      <Text style={[styles.pillText, { color: v.fg, fontSize: height >= 52 ? 15 : 14 }]} numberOfLines={1}>
        {title}
      </Text>
    </Pressable>
  );
}

const VARIANTS = {
  primary: { bg: palette.azul, fg: palette.blanco, bd: 'transparent' },
  dark: { bg: palette.tinta, fg: palette.blanco, bd: 'transparent' },
  green: { bg: palette.verde, fg: palette.tinta, bd: 'transparent' },
  outline: { bg: palette.blanco, fg: palette.tinta, bd: palette.lineaCampo },
  light: { bg: palette.blanco, fg: palette.tinta, bd: 'transparent' },
  ghostLight: { bg: 'transparent', fg: palette.blanco, bd: 'rgba(255,255,255,0.4)' },
} as const;

/** Fila etiqueta / valor de los resúmenes (14, etiqueta en `texto`, valor en negrita). */
export function SummaryRow({ label, value, top }: { label: string; value: ReactNode; top?: boolean }) {
  return (
    <View style={[styles.summaryRow, top && styles.summaryTop]}>
      <Text style={styles.summaryLabel}>{label}</Text>
      {typeof value === 'string' ? <Text style={styles.summaryValue}>{value}</Text> : value}
    </View>
  );
}

export const text = StyleSheet.create({
  body: { fontFamily: fonts.regular, fontSize: 14, color: palette.texto },
  caption: { fontFamily: fonts.regular, fontSize: 12.5, color: palette.texto },
  strong: { fontFamily: fonts.extrabold, color: palette.tinta },
  amount: { fontFamily: fonts.extrabold, color: palette.tinta, fontVariant: ['tabular-nums'] },
});

const styles = StyleSheet.create({
  chip: { alignSelf: 'flex-start', paddingVertical: 3, paddingHorizontal: 9, borderRadius: 999 },
  chipText: { fontFamily: fonts.extrabold, fontSize: 12 },
  back: {
    width: 38,
    height: 38,
    borderRadius: 99,
    backgroundColor: palette.blanco,
    alignItems: 'center',
    justifyContent: 'center',
  },
  backText: { fontSize: 22, lineHeight: 24, color: palette.tinta, fontFamily: fonts.semibold, marginTop: -2 },
  title: { fontFamily: fonts.extrabold, fontSize: 24, letterSpacing: -0.72, color: palette.tinta },
  sectionHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 2,
    paddingTop: 4,
  },
  sectionTitle: { fontFamily: fonts.extrabold, fontSize: 15, color: palette.tinta },
  sectionAction: { fontFamily: fonts.bold, fontSize: 14, color: palette.azul },
  pill: {
    borderRadius: 999,
    paddingHorizontal: 20,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
  },
  primaryShadow: {
    shadowColor: palette.azul,
    shadowOpacity: 0.3,
    shadowRadius: 20,
    shadowOffset: { width: 0, height: 10 },
    elevation: 6,
  },
  pillText: { fontFamily: fonts.extrabold },
  summaryRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 12 },
  summaryTop: { paddingTop: 8, borderTopWidth: 1, borderTopColor: '#E6E9F0' },
  summaryLabel: { fontFamily: fonts.regular, fontSize: 14, color: palette.texto },
  summaryValue: { fontFamily: fonts.extrabold, fontSize: 14, color: palette.tinta, fontVariant: ['tabular-nums'] },
});
