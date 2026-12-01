import {
  Geist_400Regular,
  Geist_500Medium,
  Geist_600SemiBold,
  Geist_700Bold,
  Geist_800ExtraBold,
  Geist_900Black,
  useFonts,
} from '@expo-google-fonts/geist';
import { router, SplashScreen } from 'expo-router';
import { Stack } from 'expo-router/stack';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useRef } from 'react';
import { KeyboardAvoidingView, Platform } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { AuthProvider, useAuth } from '../auth/AuthProvider';
import { AppLock } from '../security/AppLock';
import { colors } from '../theme';

SplashScreen.preventAutoHideAsync();

function RootStack() {
  const { status } = useAuth();
  const [fontsLoaded] = useFonts({
    Geist_400Regular,
    Geist_500Medium,
    Geist_600SemiBold,
    Geist_700Bold,
    Geist_800ExtraBold,
    Geist_900Black,
  });
  const ready = fontsLoaded && status !== 'loading';
  const prevStatus = useRef(status);

  // Si la sesión se cierra (logout, sesión vencida o revocada) mientras se ve una pantalla con
  // sesión, se vuelve a Login: no se puede quedar un formulario que ya no tiene con qué enviarse
  // (informe de QA, C7). Login muestra el motivo.
  useEffect(() => {
    if (prevStatus.current === 'signedIn' && status === 'signedOut') router.replace('/login');
    prevStatus.current = status;
  }, [status]);

  useEffect(() => {
    if (ready) SplashScreen.hideAsync();
  }, [ready]);

  if (!ready) return null;
  return (
    <>
      {/* Android va de borde a borde: la ventana no se encoge con el teclado. Aquí se aparta TODA la
          app de una vez, para que ningún formulario quede tapado. En iOS cada pantalla usa el suyo. */}
      <KeyboardAvoidingView
        style={{ flex: 1, backgroundColor: colors.bg }}
        behavior={Platform.OS === 'android' ? 'padding' : undefined}
      >
        <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.bg } }}>
          <Stack.Screen name="result" options={{ gestureEnabled: false }} />
        </Stack>
      </KeyboardAvoidingView>
      <AppLock />
    </>
  );
}

export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <AuthProvider>
        <StatusBar style="dark" />
        <RootStack />
      </AuthProvider>
    </SafeAreaProvider>
  );
}
