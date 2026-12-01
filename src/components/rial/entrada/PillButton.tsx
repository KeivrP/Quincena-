import { Ionicons } from '@expo/vector-icons';
import { ActivityIndicator, Pressable, StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import { fonts, palette } from '../../../theme';

type Variant = 'primary' | 'dark' | 'outline' | 'light';

/** Fondo del botón deshabilitado en el prototipo («Continuar» sin la contraseña completa). */
const DISABLED = '#B7C3DC';

const look: Record<Variant, { bg: string; fg: string; border?: string }> = {
  primary: { bg: palette.azul, fg: palette.blanco },
  dark: { bg: palette.tinta, fg: palette.blanco },
  outline: { bg: palette.blanco, fg: palette.tinta, border: palette.lineaCampo },
  light: { bg: palette.blanco, fg: palette.tinta },
};

/**
 * Botón de píldora del prototipo: alto 54 (50 el secundario), peso 800 en 15. Deshabilitado se pinta
 * en `#B7C3DC`, sin bajar la opacidad. El ícono, cuando lo hay, va a la izquierda y en el color de
 * acción (la huella en azul).
 */
export function PillButton({
  title,
  onPress,
  variant = 'primary',
  disabled,
  loading,
  icon,
  height = 54,
  style,
  accessibilityLabel,
}: {
  title: string;
  onPress?: () => void;
  variant?: Variant;
  disabled?: boolean;
  loading?: boolean;
  icon?: keyof typeof Ionicons.glyphMap;
  height?: number;
  style?: StyleProp<ViewStyle>;
  accessibilityLabel?: string;
}) {
  const v = look[variant];
  const off = disabled || loading;
  const bg = disabled && (variant === 'primary' || variant === 'dark') ? DISABLED : v.bg;
  const iconColor = variant === 'outline' || variant === 'light' ? palette.azul : v.fg;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? title}
      accessibilityState={{ disabled: !!off, busy: !!loading }}
      disabled={off}
      onPress={onPress}
      style={({ pressed }) => [
        styles.base,
        { height, backgroundColor: bg },
        v.border ? { borderWidth: 1.5, borderColor: v.border } : null,
        pressed && !off && { opacity: 0.88 },
        style,
      ]}
    >
      {loading ? (
        <ActivityIndicator color={v.fg} />
      ) : (
        <View style={styles.row}>
          {icon ? <Ionicons name={icon} size={19} color={iconColor} /> : null}
          <Text style={[styles.label, { color: v.fg, fontSize: height < 52 ? 14 : 15 }]}>{title}</Text>
        </View>
      )}
    </Pressable>
  );
}

/** Enlace de texto del prototipo («¿Olvidaste tu contraseña?», «No me llegó el correo»). */
export function TextLink({
  title,
  onPress,
  tone = 'azul',
  underline,
  style,
}: {
  title: string;
  onPress: () => void;
  tone?: 'azul' | 'texto';
  underline?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  return (
    <Pressable accessibilityRole="link" onPress={onPress} hitSlop={10} style={style}>
      <Text
        style={[
          styles.link,
          { color: tone === 'azul' ? palette.azul : palette.texto },
          underline && { textDecorationLine: 'underline' },
        ]}
      >
        {title}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  base: { borderRadius: 999, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 20 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  label: { fontFamily: fonts.extrabold },
  link: { fontFamily: fonts.bold, fontSize: 13 },
});
