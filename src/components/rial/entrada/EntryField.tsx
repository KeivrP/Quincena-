import { Ionicons } from '@expo/vector-icons';
import { useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View, type TextInputProps } from 'react-native';
import { fonts, palette } from '../../../theme';

/**
 * Campo del prototipo: etiqueta 13/600 en `texto`, caja de 52 de alto, radio 14, borde 1,5 en
 * `linea` (azul al enfocar, rojo con error, o el color que pida la pantalla, p. ej. verde cuando la
 * contraseña ya cumple). El ícono va apagado a la izquierda; a la derecha, «Mostrar»/«Ocultar» en
 * los secretos o lo que pase la pantalla (✓, «A tu nombre»).
 */
export function EntryField({
  label,
  icon,
  secure,
  error,
  hint,
  borderColor,
  right,
  readOnly,
  value,
  ...input
}: Omit<TextInputProps, 'style'> & {
  label: string;
  icon?: keyof typeof Ionicons.glyphMap;
  secure?: boolean;
  error?: string | null;
  hint?: string | null;
  /** Fuerza el color del borde (estado de validación). */
  borderColor?: string;
  right?: ReactNode;
  readOnly?: boolean;
}) {
  const [hidden, setHidden] = useState(!!secure);
  const [focused, setFocused] = useState(false);
  const border = error ? palette.rojo : (borderColor ?? (focused ? palette.azul : palette.linea));
  return (
    <View style={styles.wrap}>
      <Text style={styles.label}>{label}</Text>
      <View style={[styles.box, { borderColor: border }, readOnly && styles.readOnly]}>
        {icon ? <Ionicons name={icon} size={17} color={palette.apagado} /> : null}
        {readOnly ? (
          <Text style={styles.value} numberOfLines={1}>
            {value}
          </Text>
        ) : (
          <TextInput
            placeholderTextColor="#9AA2B4"
            {...input}
            value={value}
            accessibilityLabel={label}
            secureTextEntry={hidden}
            onFocus={(e) => {
              setFocused(true);
              input.onFocus?.(e);
            }}
            onBlur={(e) => {
              setFocused(false);
              input.onBlur?.(e);
            }}
            style={[styles.input, secure && hidden && value ? styles.dots : null]}
          />
        )}
        {secure ? (
          <Pressable
            hitSlop={10}
            onPress={() => setHidden((h) => !h)}
            accessibilityRole="button"
            accessibilityLabel={hidden ? 'Mostrar contraseña' : 'Ocultar contraseña'}
          >
            <Text style={styles.eye}>{hidden ? 'Mostrar' : 'Ocultar'}</Text>
          </Pressable>
        ) : null}
        {right}
      </View>
      {error ? (
        <Text style={[styles.note, { color: palette.rojoTexto }]} accessibilityLiveRegion="polite">
          {error}
        </Text>
      ) : hint ? (
        <Text style={styles.note}>{hint}</Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 6 },
  label: { fontFamily: fonts.semibold, fontSize: 13, color: palette.texto },
  box: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    height: 52,
    paddingHorizontal: 14,
    borderRadius: 14,
    borderWidth: 1.5,
    backgroundColor: palette.blanco,
  },
  readOnly: { backgroundColor: palette.fondo },
  input: { flex: 1, minWidth: 0, height: '100%', fontFamily: fonts.regular, fontSize: 14, color: palette.tinta },
  dots: { letterSpacing: 1.5 },
  value: { flex: 1, fontFamily: fonts.regular, fontSize: 14, color: palette.tinta },
  eye: { fontFamily: fonts.bold, fontSize: 13, color: palette.texto },
  note: { fontFamily: fonts.regular, fontSize: 12.5, lineHeight: 17, color: palette.texto },
});
