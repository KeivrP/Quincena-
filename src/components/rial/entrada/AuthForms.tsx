import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { takeSessionEndReason } from '../../../api/client';
import { USE_MOCK } from '../../../api/config';
import { ApiError, messageFor } from '../../../api/errors';
import { useAuth } from '../../../auth/AuthProvider';
import { isValidEmail } from '../../../lib/validators';
import * as biometricLogin from '../../../security/biometricLogin';
import { authenticateWithDevice } from '../../../security/device';
import { fonts, palette } from '../../../theme';
import { BottomSheet } from '../BottomSheet';
import { confirmHaptic } from '../motion';
import { markBiometricsOffered, shouldOfferBiometrics } from './biometricOffer';
import { EntryField } from './EntryField';
import { rememberTemporaryPassword } from './pendingActivation';
import { PillButton, TextLink } from './PillButton';

/** Aviso de error en línea: fondo rojo suave, texto que dice qué pasó y qué hacer. */
export function InlineError({ message }: { message: string }) {
  return (
    <View style={styles.error} accessibilityRole="alert">
      <Text style={styles.errorText}>{message}</Text>
    </View>
  );
}

/**
 * Estado de «Entrar con huella»: si está activa y con qué correo. `onEmail` recibe ese correo para
 * prellenar el campo cuando todavía está vacío.
 */
function useBiometricLogin(onEmail: (email: string) => void) {
  const [email, setEmail] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    biometricLogin
      .enabledEmail()
      .then((e) => {
        if (!alive) return;
        setEmail(e);
        if (e) onEmail(e);
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, []);
  return email;
}

/**
 * «¿Entrar con tu huella la próxima vez?»: una sola vez tras el primer login con contraseña. Activarla
 * pide la huella en ese momento, para confirmar que el dueño está presente.
 */
export function BiometricOfferSheet({
  visible,
  email,
  onDone,
}: {
  visible: boolean;
  email: string;
  onDone: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const accept = async () => {
    setBusy(true);
    try {
      if (await authenticateWithDevice('Confirma con tu huella para entrar así la próxima vez')) {
        await biometricLogin.enable(email.trim().toLowerCase());
        confirmHaptic();
      }
    } catch {
      // Si el teléfono no lo permite, se sigue sin huella
    } finally {
      await markBiometricsOffered();
      setBusy(false);
      onDone();
    }
  };
  const decline = async () => {
    await markBiometricsOffered();
    onDone();
  };
  return (
    <BottomSheet visible={visible} onClose={decline} accessibilityLabel="Entrar con huella">
      <View style={styles.sheetBody}>
        <Text style={styles.sheetTitle} accessibilityRole="header">
          ¿Entrar con tu huella la próxima vez?
        </Text>
        <Text style={styles.sheetText}>
          Entras con un toque, sin escribir la contraseña. Puedes desactivarlo cuando quieras en Perfil.
        </Text>
        <PillButton title="Usar mi huella" icon="finger-print" onPress={accept} loading={busy} />
        <PillButton title="Ahora no" variant="outline" height={50} onPress={decline} disabled={busy} />
      </View>
    </BottomSheet>
  );
}

/**
 * Iniciar sesión (INFO.login): correo, contraseña, «¿Olvidaste tu contraseña?», «Entrar» en tinta y,
 * si la huella está activa, el botón redondo de huella a su lado. `compact` es la versión de la hoja
 * de la bienvenida.
 */
export function LoginForm({ compact }: { compact?: boolean }) {
  const { signIn, signInWithBiometrics } = useAuth();
  const [email, setEmail] = useState(USE_MOCK ? 'maria.perez@demo.com' : '');
  const bioEmail = useBiometricLogin((e) => setEmail((current) => current || e));
  const [password, setPassword] = useState(USE_MOCK ? 'Temporal123' : '');
  const [loading, setLoading] = useState(false);
  const [bioBusy, setBioBusy] = useState(false);
  const [offer, setOffer] = useState(false);
  // Si la sesión se cerró sola (cuenta desactivada, sesión revocada…), se dice por qué (guía §4.7).
  const [error, setError] = useState<{ msg: string; reason?: string } | null>(() => {
    const reason = takeSessionEndReason();
    return reason ? { msg: messageFor(new ApiError(401, { extra: { reason } })), reason } : null;
  });

  const goIn = () => router.replace('/');

  const submit = async () => {
    if (!isValidEmail(email)) return setError({ msg: 'Escribe un correo válido.' });
    if (!password) return setError({ msg: 'Escribe tu contraseña.' });
    setLoading(true);
    setError(null);
    try {
      const { mustChangePassword } = await signIn(email, password);
      if (mustChangePassword) {
        // Entró con la temporal: el paso 1 de la activación la usa sin volver a pedirla
        rememberTemporaryPassword(password);
        return goIn();
      }
      if (await shouldOfferBiometrics()) setOffer(true);
      else goIn();
    } catch (e) {
      setError({ msg: messageFor(e), reason: e instanceof ApiError ? e.reason : undefined });
    } finally {
      setLoading(false);
    }
  };

  const withBiometrics = async () => {
    setBioBusy(true);
    setError(null);
    try {
      const status = await signInWithBiometrics();
      if (status === 'signed_in') {
        confirmHaptic();
        return goIn();
      }
      if (status === 'expired')
        setError({ msg: 'Tu sesión con huella venció. Entra con tu contraseña y vuelve a activarla.' });
      if (status === 'unavailable')
        setError({ msg: 'La huella de este teléfono cambió. Entra con tu contraseña y vuelve a activarla.' });
    } catch (e) {
      setError({ msg: messageFor(e) });
    } finally {
      setBioBusy(false);
    }
  };

  return (
    <View style={{ gap: compact ? 18 : 12 }}>
      {error ? <InlineError message={error.msg} /> : null}
      <EntryField
        label="Correo"
        icon="mail-outline"
        placeholder="tucorreo@empresa.com"
        autoCapitalize="none"
        autoComplete="email"
        keyboardType="email-address"
        value={email}
        onChangeText={setEmail}
      />
      <EntryField
        label="Contraseña"
        icon="key-outline"
        secure
        autoComplete="password"
        placeholder="Tu contraseña"
        value={password}
        onChangeText={setPassword}
        onSubmitEditing={submit}
      />
      <TextLink
        title="¿Olvidaste tu contraseña?"
        style={{ alignSelf: 'flex-end' }}
        onPress={() => router.push({ pathname: '/forgot-password', params: { email } })}
      />
      {/* En la hoja, la huella es el botón redondo junto a «Entrar»; en la pantalla de login, un
          botón entero debajo (los dos como en el prototipo). */}
      {bioEmail && compact ? (
        <View style={styles.enterRow}>
          <PillButton
            title="Entrar"
            variant="dark"
            style={{ flex: 1 }}
            height={56}
            loading={loading}
            onPress={submit}
          />
          <Pressable
            onPress={withBiometrics}
            disabled={bioBusy}
            accessibilityRole="button"
            accessibilityLabel="Entrar con huella"
            style={({ pressed }) => [styles.bioRound, pressed && { opacity: 0.85 }]}
          >
            <Text style={styles.bioGlyph}>◉</Text>
          </Pressable>
        </View>
      ) : (
        <PillButton title="Entrar" variant="dark" loading={loading} onPress={submit} />
      )}
      {!compact && bioEmail ? (
        <PillButton
          title={bioBusy ? 'Verificando huella…' : 'Entrar con huella'}
          variant="outline"
          icon="finger-print"
          height={50}
          disabled={bioBusy}
          onPress={withBiometrics}
        />
      ) : null}
      {error?.reason === 'temporary_password_expired' ? (
        <PillButton
          title="Crear contraseña nueva"
          variant="outline"
          height={50}
          onPress={() => router.push({ pathname: '/forgot-password', params: { email } })}
        />
      ) : null}
      {USE_MOCK ? <Text style={styles.demo}>Modo demo: datos simulados, sin conexión al servidor.</Text> : null}
      <BiometricOfferSheet
        visible={offer}
        email={email}
        onDone={() => {
          setOffer(false);
          goIn();
        }}
      />
    </View>
  );
}

/**
 * «Activa tu cuenta» de la hoja de bienvenida: correo y contraseña temporal del correo de
 * bienvenida. «Empezar» inicia sesión con ella y abre el paso 1, que ya la tiene («Contraseña
 * temporal verificada»).
 */
export function ActivateForm() {
  const { signIn } = useAuth();
  const [email, setEmail] = useState('');
  const [temporary, setTemporary] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<{ msg: string; reason?: string } | null>(null);

  const start = async () => {
    if (!isValidEmail(email))
      return setError({
        msg: email.trim()
          ? 'Ese correo no parece válido. Revísalo.'
          : 'Escribe el correo al que te llegó la bienvenida.',
      });
    if (!temporary) return setError({ msg: 'Escribe la contraseña temporal del correo.' });
    setLoading(true);
    setError(null);
    try {
      const { mustChangePassword } = await signIn(email, temporary);
      if (mustChangePassword) rememberTemporaryPassword(temporary);
      router.replace('/');
    } catch (e) {
      setError({ msg: messageFor(e), reason: e instanceof ApiError ? e.reason : undefined });
    } finally {
      setLoading(false);
    }
  };

  return (
    <View style={{ gap: 18 }}>
      <View style={styles.steps}>
        {['1 · Contraseña', '2 · Contrato', '3 · Cobro'].map((t, i) => (
          <View key={t} style={styles.stepCol}>
            <View style={[styles.stepBar, { backgroundColor: i === 0 ? palette.azul : palette.linea }]} />
            <Text style={[styles.stepText, i === 0 ? styles.stepOn : null]}>{t}</Text>
          </View>
        ))}
      </View>
      {error ? <InlineError message={error.msg} /> : null}
      <EntryField
        label="Correo"
        icon="mail-outline"
        placeholder="tucorreo@empresa.com"
        autoCapitalize="none"
        autoComplete="email"
        keyboardType="email-address"
        value={email}
        onChangeText={setEmail}
      />
      <EntryField
        label="Contraseña temporal (del correo)"
        icon="key-outline"
        secure
        autoComplete="off"
        placeholder="La del correo de bienvenida"
        value={temporary}
        onChangeText={setTemporary}
        onSubmitEditing={start}
      />
      <PillButton title="Empezar" loading={loading} onPress={start} height={56} />
      {error?.reason === 'temporary_password_expired' ? (
        <PillButton
          title="Pedir una contraseña temporal nueva"
          variant="outline"
          height={50}
          onPress={() => router.push({ pathname: '/resend-activation', params: isValidEmail(email) ? { email } : {} })}
        />
      ) : null}
      <TextLink
        title="No me llegó el correo"
        tone="texto"
        underline
        style={{ alignSelf: 'center' }}
        onPress={() => router.push({ pathname: '/resend-activation', params: isValidEmail(email) ? { email } : {} })}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  error: { padding: 12, borderRadius: 14, backgroundColor: palette.rojoSuave },
  errorText: { fontFamily: fonts.semibold, fontSize: 13, lineHeight: 18, color: palette.rojoTexto },
  enterRow: { flexDirection: 'row', gap: 10, marginTop: 4 },
  bioRound: {
    width: 56,
    height: 56,
    borderRadius: 999,
    borderWidth: 1.5,
    borderColor: palette.lineaCampo,
    backgroundColor: palette.blanco,
    alignItems: 'center',
    justifyContent: 'center',
  },
  bioGlyph: { fontSize: 20, color: palette.azul },
  demo: { textAlign: 'center', fontFamily: fonts.regular, fontSize: 12, color: palette.apagado },
  sheetBody: { gap: 14, paddingTop: 6 },
  sheetTitle: { fontFamily: fonts.extrabold, fontSize: 20, letterSpacing: -0.4, color: palette.tinta },
  sheetText: { fontFamily: fonts.regular, fontSize: 14, lineHeight: 21, color: palette.texto, marginBottom: 4 },
  steps: { flexDirection: 'row', gap: 6 },
  stepCol: { flex: 1, gap: 5 },
  stepBar: { height: 4, borderRadius: 9 },
  stepText: { fontFamily: fonts.bold, fontSize: 11.5, color: '#6B7486' },
  stepOn: { fontFamily: fonts.extrabold, fontSize: 12, color: palette.tinta },
});
