import { useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { fonts, palette } from '../../../theme';
import { BottomSheet } from '../BottomSheet';
import { PillButton } from '../pagar/parts';

/** Contraseña con «Ver» / «Ocultar», en el campo de 52 del prototipo. */
export function PasswordInput({
  value,
  onChangeText,
  error,
  label = 'Tu contraseña',
  autoFocus,
}: {
  value: string;
  onChangeText: (v: string) => void;
  error?: string | null;
  label?: string;
  autoFocus?: boolean;
}) {
  const [hidden, setHidden] = useState(true);
  return (
    <View style={{ gap: 6 }}>
      <Text style={styles.label}>{label}</Text>
      <View style={[styles.box, !!error && { borderColor: palette.rojo }]}>
        <TextInput
          value={value}
          onChangeText={onChangeText}
          secureTextEntry={hidden}
          autoCapitalize="none"
          autoCorrect={false}
          autoComplete="current-password"
          textContentType="password"
          autoFocus={autoFocus}
          accessibilityLabel={label}
          style={styles.input}
        />
        <Pressable
          onPress={() => setHidden((h) => !h)}
          accessibilityRole="button"
          accessibilityLabel={hidden ? 'Mostrar contraseña' : 'Ocultar contraseña'}
          hitSlop={8}
        >
          <Text style={styles.eye}>{hidden ? 'Ver' : 'Ocultar'}</Text>
        </Pressable>
      </View>
      {error ? <Text style={styles.error}>{error}</Text> : null}
    </View>
  );
}

/**
 * Hoja que pide la contraseña antes de un cambio en las cuentas de cobro (guía Rial §5: cambiar la
 * principal o eliminar exigen `current_password`). Una acción principal y, si hace falta, una
 * secundaria destructiva (Eliminar).
 */
export function PasswordSheet({
  visible,
  onClose,
  title,
  description,
  confirmLabel,
  onConfirm,
  secondaryLabel,
  onSecondary,
  busy,
  error,
  children,
}: {
  visible: boolean;
  onClose: () => void;
  title: string;
  description?: string;
  confirmLabel: string;
  onConfirm: (password: string) => void;
  secondaryLabel?: string;
  onSecondary?: (password: string) => void;
  busy?: 'confirm' | 'secondary' | null;
  error?: string | null;
  children?: ReactNode;
}) {
  const [password, setPassword] = useState('');
  const [local, setLocal] = useState<string | null>(null);
  // La hoja también se cierra sola cuando la operación sale bien: ahí la contraseña no pasaba por
  // `close` y quedaba escrita para la próxima vez (lo que se tecleaba se le sumaba). Se limpia al
  // pasar a cerrada, durante el render (patrón de React para reiniciar estado al cambiar una prop).
  const [wasVisible, setWasVisible] = useState(visible);
  if (wasVisible !== visible) {
    setWasVisible(visible);
    if (!visible) {
      setPassword('');
      setLocal(null);
    }
  }
  const run = (fn: (p: string) => void) => {
    if (!password) return setLocal('Escribe tu contraseña.');
    setLocal(null);
    fn(password);
  };
  const close = () => {
    setPassword('');
    setLocal(null);
    onClose();
  };
  return (
    <BottomSheet visible={visible} onClose={close} accessibilityLabel={title}>
      <Text style={styles.title}>{title}</Text>
      {description ? <Text style={styles.desc}>{description}</Text> : null}
      {children}
      <PasswordInput value={password} onChangeText={setPassword} error={local ?? error} autoFocus />
      <PillButton
        title={confirmLabel}
        variant="primary"
        height={50}
        loading={busy === 'confirm'}
        disabled={!!busy}
        onPress={() => run(onConfirm)}
      />
      {secondaryLabel && onSecondary ? (
        <PillButton
          title={secondaryLabel}
          variant="danger"
          height={46}
          loading={busy === 'secondary'}
          disabled={!!busy}
          onPress={() => run(onSecondary)}
        />
      ) : null}
    </BottomSheet>
  );
}

const styles = StyleSheet.create({
  label: { fontFamily: fonts.semibold, fontSize: 13, color: palette.texto },
  box: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    height: 52,
    paddingHorizontal: 14,
    borderRadius: 14,
    borderWidth: 1.5,
    borderColor: palette.linea,
    backgroundColor: palette.blanco,
  },
  input: { flex: 1, fontFamily: fonts.regular, fontSize: 15, color: palette.tinta, padding: 0 },
  eye: { fontFamily: fonts.extrabold, fontSize: 13, color: palette.azul },
  error: { fontFamily: fonts.semibold, fontSize: 12.5, color: palette.rojoTexto },
  title: { fontFamily: fonts.bold, fontSize: 17, color: palette.tinta },
  desc: { fontFamily: fonts.regular, fontSize: 13.5, lineHeight: 19, color: palette.texto },
});
