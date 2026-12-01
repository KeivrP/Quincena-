import { router } from 'expo-router';
import { useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { setSessionEndReason } from '../../api/client';
import { ApiError, fieldMessage, messageFor } from '../../api/errors';
import { authApi } from '../../api/endpoints';
import { useAuth } from '../../auth/AuthProvider';
import { InlineError } from '../../components/rial/entrada/AuthForms';
import {
  EntryField,
  forgetTemporaryPassword,
  passwordValid,
  PasswordRulesGrid,
  PillButton,
  StepHeader,
  temporaryPassword,
} from '../../components/rial/entrada';
import { confirmHaptic } from '../../components/rial';
import { fonts, palette } from '../../theme';

/**
 * Paso 1 de 3, «Crea tu contraseña» (INFO.reg). El servidor bloquea todo `/app/*` (salvo el perfil)
 * hasta cambiar la temporal (guía §4.7). Si se llegó desde «Activar mi cuenta», la temporal ya está en
 * memoria («Contraseña temporal verificada») y no se vuelve a pedir; si la app se cerró en medio, se
 * pide aquí. Reglas en vivo: en rojo solo lo que falla (informe de QA, D6/D7).
 */
export default function CreatePassword() {
  const insets = useSafeAreaInsets();
  const { passwordChanged, signOut } = useAuth();
  const [remembered] = useState(() => temporaryPassword());
  const [temporary, setTemporary] = useState('');
  const [pw, setPw] = useState('');
  const [pw2, setPw2] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fields, setFields] = useState<{ current?: string; next?: string }>({});

  const valid = passwordValid(pw);
  const match = valid && pw === pw2;
  const current = remembered ?? temporary;
  const ready = match && !!current;

  const submit = async () => {
    if (!ready) return;
    setLoading(true);
    setError(null);
    setFields({});
    try {
      await authApi.changePassword(current, pw);
      forgetTemporaryPassword();
      confirmHaptic();
      await passwordChanged();
      router.replace('/');
    } catch (e) {
      // La sesión venció de verdad: Login avisa que la contraseña NO se cambió (informe de QA, C7).
      if (e instanceof ApiError && e.status === 401) {
        setSessionEndReason('temporary_password_not_changed');
        return;
      }
      const currentMsg = fieldMessage(e, 'current_password', {
        invalid_current_password: 'La contraseña temporal no es correcta. Revisa el correo de bienvenida.',
      });
      const nextMsg = fieldMessage(e, 'new_password', {});
      if (currentMsg) forgetTemporaryPassword();
      if (currentMsg || nextMsg) setFields({ current: currentMsg, next: nextMsg });
      else setError(messageFor(e));
    } finally {
      setLoading(false);
    }
  };

  const back = async () => {
    forgetTemporaryPassword();
    await signOut();
    router.replace('/welcome');
  };

  return (
    <View style={{ flex: 1, backgroundColor: palette.fondo }}>
      <StepHeader step={1} onBack={back} />
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView
          contentContainerStyle={[styles.body, { paddingBottom: insets.bottom + 18 }]}
          keyboardShouldPersistTaps="handled"
        >
          {error ? <InlineError message={error} /> : null}
          {remembered && !fields.current ? (
            <View style={styles.verified}>
              <View style={styles.check}>
                <Text style={styles.checkGlyph}>✓</Text>
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.verifiedTitle}>Contraseña temporal verificada</Text>
                <Text style={styles.verifiedText}>La del correo de bienvenida</Text>
              </View>
            </View>
          ) : (
            <EntryField
              label="Contraseña temporal (del correo)"
              icon="key-outline"
              secure
              autoComplete="off"
              placeholder="La del correo de bienvenida"
              value={temporary}
              onChangeText={setTemporary}
              error={fields.current}
            />
          )}
          <EntryField
            label="Nueva contraseña"
            icon="key-outline"
            secure
            autoComplete="new-password"
            maxLength={128}
            placeholder="Escribe tu contraseña"
            value={pw}
            onChangeText={setPw}
            error={fields.next}
            borderColor={!pw ? undefined : valid ? palette.verde : palette.naranja}
          />
          <PasswordRulesGrid pw={pw} />
          <EntryField
            label="Repite la contraseña"
            icon="key-outline"
            secure
            autoComplete="new-password"
            placeholder="Repítela"
            value={pw2}
            onChangeText={setPw2}
            borderColor={!pw2 ? undefined : pw === pw2 ? palette.verde : palette.rojo}
            right={match ? <Text style={styles.match}>✓</Text> : null}
          />
          <PillButton title="Continuar" disabled={!ready} loading={loading} onPress={submit} style={styles.cta} />
        </ScrollView>
      </KeyboardAvoidingView>
    </View>
  );
}

const styles = StyleSheet.create({
  body: { flexGrow: 1, gap: 12, paddingTop: 14, paddingHorizontal: 16 },
  verified: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 12,
    paddingHorizontal: 14,
    borderRadius: 16,
    backgroundColor: palette.verdeSuave,
  },
  check: {
    width: 22,
    height: 22,
    borderRadius: 99,
    backgroundColor: palette.verde,
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkGlyph: { color: palette.blanco, fontFamily: fonts.black, fontSize: 12.5 },
  verifiedTitle: { fontFamily: fonts.bold, fontSize: 13, color: palette.tinta },
  verifiedText: { fontFamily: fonts.regular, fontSize: 13, color: '#4A5266' },
  match: { fontFamily: fonts.extrabold, fontSize: 13, color: palette.verdeOscuro },
  cta: { marginTop: 'auto' },
});
