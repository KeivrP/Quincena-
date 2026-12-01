import { LinearGradient } from 'expo-linear-gradient';
import { router } from 'expo-router';
import { Image, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { LoginForm } from '../components/rial/entrada/AuthForms';
import { TextLink } from '../components/rial/entrada';
import { fonts, palette, shadows } from '../theme';

const RIAL_BLANCO = require('../../assets/rial/rial-blanco.png');

/**
 * Iniciar sesión (INFO.login): encabezado azul con la marca Rial ½, el formulario en una superficie
 * que se monta sobre él y, si la huella está activa, «Entrar con huella». Abajo, para quien llega
 * por primera vez: «Activar mi cuenta» y «Reenviar correo de bienvenida».
 */
export default function Login() {
  const insets = useSafeAreaInsets();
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
          style={[styles.header, { paddingTop: insets.top + 18 }]}
        >
          <Image source={RIAL_BLANCO} style={styles.logo} resizeMode="contain" accessibilityLabel="Rial ½" />
          <View style={{ gap: 4 }}>
            <Text style={styles.title} accessibilityRole="header">
              Hola de nuevo
            </Text>
            <Text style={styles.subtitle}>Entra para ver tu línea de crédito</Text>
          </View>
        </LinearGradient>

        <View style={styles.card}>
          <LoginForm />
        </View>

        <View style={styles.footer}>
          <View style={styles.firstTime}>
            <Text style={styles.footerText}>¿Primera vez? </Text>
            <Pressable
              accessibilityRole="link"
              hitSlop={8}
              onPress={() => router.push({ pathname: '/welcome', params: { abrir: 'activar' } })}
            >
              <Text style={styles.footerLink}>Activar mi cuenta</Text>
            </Pressable>
          </View>
          <TextLink
            title="Reenviar correo de bienvenida"
            tone="texto"
            underline
            onPress={() => router.push('/resend-activation')}
          />
        </View>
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
  logo: { height: 28, width: 96 },
  title: { fontFamily: fonts.extrabold, fontSize: 26, letterSpacing: -0.78, color: palette.blanco },
  subtitle: { fontFamily: fonts.regular, fontSize: 14, color: '#E2E9FF' },
  card: {
    marginTop: -44,
    marginHorizontal: 16,
    padding: 18,
    borderRadius: 24,
    backgroundColor: palette.blanco,
    ...shadows.float,
  },
  footer: { marginTop: 'auto', paddingTop: 18, paddingHorizontal: 22, alignItems: 'center', gap: 8 },
  firstTime: { flexDirection: 'row', alignItems: 'center' },
  footerText: { fontFamily: fonts.regular, fontSize: 14, color: palette.texto },
  footerLink: { fontFamily: fonts.extrabold, fontSize: 14, color: palette.azul },
});
