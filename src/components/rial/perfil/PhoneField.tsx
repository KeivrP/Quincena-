import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { MOBILE_PREFIXES } from '../../../lib/validators';
import { fonts, palette } from '../../../theme';

/**
 * Teléfono de pago móvil como en la activación del prototipo: la operadora a un toque (5 botones) y
 * los 7 dígitos con máscara «000.0000». El borde pasa a verde con los 7 dígitos y a naranja mientras
 * faltan; debajo dice cuántos faltan o el número completo. Así no se puede escribir uno inválido.
 */
export function PhoneField({
  label = 'Teléfono de pago móvil',
  prefix,
  digits,
  onPrefix,
  onDigits,
  error,
  doneHint,
}: {
  label?: string;
  prefix: string;
  digits: string;
  onPrefix: (p: string) => void;
  onDigits: (d: string) => void;
  error?: string | null;
  /** Texto cuando está completo; por defecto «Recibirás tu dinero en …». */
  doneHint?: (formatted: string) => string;
}) {
  const complete = digits.length === 7;
  const shown = digits.length > 3 ? `${digits.slice(0, 3)}.${digits.slice(3)}` : digits;
  const formatted = `${prefix}-${shown}`;
  const border = error ? palette.rojo : !digits ? palette.linea : complete ? palette.verde : palette.naranja;
  const hint = error
    ? error
    : complete
      ? (doneHint ?? ((f) => `Recibirás tu dinero en ${f}`))(formatted)
      : 'Elige la operadora y escribe los 7 dígitos.';

  return (
    <View style={{ gap: 6 }}>
      <Text style={styles.label}>{label}</Text>
      <View style={styles.prefixes} accessibilityRole="radiogroup" accessibilityLabel="Operadora">
        {MOBILE_PREFIXES.map((p) => {
          const on = p === prefix;
          return (
            <Pressable
              key={p}
              onPress={() => onPrefix(p)}
              accessibilityRole="radio"
              accessibilityState={{ selected: on }}
              style={[
                styles.prefix,
                {
                  borderColor: on ? palette.azul : palette.linea,
                  backgroundColor: on ? palette.azulSuave : palette.blanco,
                },
              ]}
            >
              <Text style={[styles.prefixText, { color: on ? palette.azul : palette.texto }]}>{p}</Text>
            </Pressable>
          );
        })}
      </View>
      <View style={[styles.box, { borderColor: border }]}>
        <Text style={styles.pref}>{prefix}-</Text>
        <TextInput
          value={shown}
          onChangeText={(v) => onDigits(v.replace(/\D/g, '').slice(0, 7))}
          keyboardType="number-pad"
          inputMode="numeric"
          maxLength={8}
          placeholder="000.0000"
          placeholderTextColor="#B7C3DC"
          accessibilityLabel={`${label}, después de ${prefix}`}
          style={styles.input}
        />
        <Text style={[styles.mark, { color: complete ? palette.verdeOscuro : palette.naranjaOscuro }]}>
          {complete ? '✓' : digits ? `${7 - digits.length} más` : ''}
        </Text>
      </View>
      <Text style={[styles.hint, !!error && { color: palette.rojoTexto, fontFamily: fonts.semibold }]}>{hint}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  label: { fontFamily: fonts.semibold, fontSize: 13, color: palette.texto },
  prefixes: { flexDirection: 'row', gap: 4 },
  prefix: { flex: 1, height: 34, borderRadius: 10, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center' },
  prefixText: { fontFamily: fonts.extrabold, fontSize: 13, fontVariant: ['tabular-nums'] },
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
  pref: { fontFamily: fonts.extrabold, fontSize: 14, color: palette.azul, fontVariant: ['tabular-nums'] },
  input: {
    flex: 1,
    fontFamily: fonts.regular,
    fontSize: 15,
    letterSpacing: 0.04 * 15,
    color: palette.tinta,
    padding: 0,
    fontVariant: ['tabular-nums'],
  },
  mark: { fontFamily: fonts.extrabold, fontSize: 13 },
  hint: { fontFamily: fonts.regular, fontSize: 12.5, color: palette.texto },
});
