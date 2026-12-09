import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { messageFor } from '../api/errors';
import { authApi } from '../api/endpoints';
import { InlineError } from '../components/rial/entrada/AuthForms';
import { EntryField, PillButton, TextLink } from '../components/rial/entrada';
import { isValidEmail } from '../lib/validators';
import { fonts, palette, shadows } from '../theme';

/**
 * «Reenviar correo de bienvenida» (informe de QA, D5): genera una contraseña temporal NUEVA para una
 * cuenta que aún no se activó y la manda por correo. El servidor responde siempre lo mismo, exista o
 * no la cuenta, y ese mensaje se muestra tal cual. La temporal anterior deja de servir.
 */
export default function ResendActivation() {
  const insets = useSafeAreaInsets();
  const params = useLocalSearchParams<{ email?: string }>();
  const [email, setEmail] = useState(params.email ?? '');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState<string | null>(null);

  const send = async () => {
    if (!isValidEmail(email)) return setError('Escribe un correo válido.');
    setLoading(true);
    setError(null);
    try {
      const r = await authApi.resendActivation(email.trim().toLowerCase());
      setSent(r.message);
    } catch (e) {
      // 429 code_request_limited: el texto incluye cuánto esperar (Retry-After)
      setError(messageFor(e));
    } finally {
      setLoading(false);
    }
  };

  return (
    <KeyboardAvoidingView
      style={{ flex: 1, backgroundColor: palette.fondo }}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <ScrollView
        contentContainerStyle={{ flexGrow: 1, paddingBottom: insets.bottom + 22 }}
        keyboardShouldPersistTaps="handled"
      >
        <LinearGradient
          colors={[palette.azul, palette.azulProfundo]}
          start={{ x: 0.15, y: 0 }}
          end={{ x: 0.85, y: 1 }}
          style={[styles.header, { paddingTop: insets.top + 12 }]}
        >
          <Pressable
            onPress={() => router.back()}
            accessibilityRole="button"
            accessibilityLabel="Volver"
            hitSlop={8}
            style={styles.back}
          >
            <Ionicons name="chevron-back" size={20} color={palette.blanco} />
          </Pressable>
          <View style={{ gap: 4 }}>
            <Text style={styles.title} accessibilityRole="header">
              Correo de bienvenida
            </Text>
            <Text style={styles.subtitle}>
              {sent ? 'Revisa tu correo' : 'Pide una contraseña temporal nueva'}
            </Text>
          </View>
        </LinearGradient>

        <View style={styles.card}>
          {sent ? (
            <View style={{ gap: 12 }}>
              <View style={styles.sent}>
                <Text style={styles.sentText}>{sent}</Text>
              </View>
              <PillButton
                title="Activar mi cuenta"
                onPress={() => router.replace({ pathname: '/welcome', params: { abrir: 'activar' } })}
              />
              <TextLink
                title="Olvidé mi contraseña"
                style={{ alignSelf: 'center' }}
                onPress={() => router.replace({ pathname: '/forgot-password', params: { email } })}
              />
            </View>
          ) : (
            <View style={{ gap: 14 }}>
              <Text style={styles.lead}>
                Escribe el correo con el que te registró RRHH. Si tu cuenta todavía no está activada, te llega una
                contraseña temporal nueva y la anterior deja de servir.
              </Text>
              {error ? <InlineError message={error} /> : null}
              <EntryField
                label="Correo"
                icon="mail-outline"
                placeholder="tucorreo@empresa.com"
                autoCapitalize="none"
                autoComplete="email"
                keyboardType="email-address"
                value={email}
                onChangeText={setEmail}
                onSubmitEditing={send}
              />
              <PillButton title="Reenviar correo" loading={loading} onPress={send} />
            </View>
          )}
        </View>
        <Text style={styles.foot}>¿Sigue sin llegar? Revisa «No deseado» o pide a RRHH que confirme tu correo.</Text>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  header: {
    paddingHorizontal: 22,
    paddingBottom: 64,
    gap: 14,
    borderBottomLeftRadius: 32,
    borderBottomRightRadius: 32,
  },
  back: {
    width: 36,
    height: 36,
    borderRadius: 99,
    backgroundColor: 'rgba(255,255,255,0.16)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: { fontFamily: fonts.extrabold, fontSize: 24, letterSpacing: -0.72, color: palette.blanco },
  subtitle: { fontFamily: fonts.regular, fontSize: 14, color: '#E2E9FF' },
  card: {
    marginTop: -44,
    marginHorizontal: 16,
    padding: 18,
    borderRadius: 24,
    backgroundColor: palette.blanco,
    ...shadows.float,
  },
  lead: { fontFamily: fonts.regular, fontSize: 14, lineHeight: 21, color: palette.texto },
  sent: { padding: 14, borderRadius: 14, backgroundColor: palette.verdeSuave },
  sentText: { fontFamily: fonts.semibold, fontSize: 14, lineHeight: 20, color: palette.verdeOscuro },
  foot: {
    marginTop: 18,
    paddingHorizontal: 32,
    textAlign: 'center',
    fontFamily: fonts.regular,
    fontSize: 12.5,
    lineHeight: 18,
    color: palette.apagado,
  },
});
