import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { messageFor } from '../api/errors';
import { authApi } from '../api/endpoints';
import { Banner, Button, Card, Field, OrangeHeader, Screen, T } from '../components/ui';
import { isValidEmail } from '../lib/validators';
import { colors, space } from '../theme';

/**
 * «Reenviar correo de bienvenida» (informe de QA, D5): genera una contraseña temporal NUEVA para una
 * cuenta que aún no se activó y la manda por correo. El servidor responde siempre lo mismo, exista o
 * no la cuenta, y ese mensaje se muestra tal cual. La temporal anterior deja de servir.
 */
export default function ResendActivation() {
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
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <OrangeHeader title="Correo de bienvenida" subtitle="Te enviamos una contraseña temporal nueva" />
      <Screen edges={[]}>
        <Card>
          {error ? (
            <View style={{ marginBottom: space.md }}>
              <Banner tone="error" message={error} />
            </View>
          ) : null}
          {sent ? (
            <>
              <Banner tone="success" message={sent} />
              <Button
                title="Ir a iniciar sesión"
                style={{ marginTop: space.md }}
                onPress={() => router.replace('/login')}
              />
              <Button
                title="Olvidé mi contraseña"
                variant="ghost"
                onPress={() => router.replace({ pathname: '/forgot-password', params: { email } })}
              />
            </>
          ) : (
            <>
              <T color={colors.textMuted} style={{ marginBottom: space.md }}>
                Escribe el correo con el que te registró RRHH. Si tu cuenta todavía no está activada, te llegará una
                contraseña temporal nueva; la anterior deja de servir.
              </T>
              <Field
                label="Correo"
                icon="mail-outline"
                autoCapitalize="none"
                keyboardType="email-address"
                value={email}
                onChangeText={setEmail}
              />
              <Button title="Reenviar correo" onPress={send} loading={loading} />
            </>
          )}
        </Card>
      </Screen>
    </View>
  );
}
