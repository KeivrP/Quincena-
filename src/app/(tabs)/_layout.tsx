import { Ionicons } from '@expo/vector-icons';
import { Redirect, router } from 'expo-router';
import { Tabs, type BottomTabBarProps } from 'expo-router/js-tabs';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { nextOnboardingStep, useAuth } from '../../auth/AuthProvider';
import { fonts, palette } from '../../theme';

type IconName = keyof typeof Ionicons.glyphMap;

/** Pestañas visibles en la barra. `pay` existe como ruta (se llega desde «Pagar»), sin casilla propia. */
const ITEMS: Record<string, { label: string; on: IconName; off: IconName }> = {
  home: { label: 'Inicio', on: 'home', off: 'home-outline' },
  credits: { label: 'Mi línea', on: 'reader', off: 'reader-outline' },
  schedule: { label: 'Tus pagos', on: 'calendar', off: 'calendar-outline' },
  profile: { label: 'Perfil', on: 'person-circle', off: 'person-circle-outline' },
};

/**
 * Barra inferior del prototipo: blanca, 72 de alto, línea superior `#e6e9f0`, cuatro pestañas y en el
 * centro el botón «+» (Usar mi línea), azul, 60 de diámetro, con borde del color de fondo.
 */
function TabBar({ state, emitter, navigateToTab }: BottomTabBarProps) {
  const insets = useSafeAreaInsets();
  const tabs = state.routes
    .map((route, index) => ({ route, index }))
    .filter(({ route }) => route.name in ITEMS)
    .map(({ route, index }) => {
      const focused = state.index === index;
      const item = ITEMS[route.name];
      const color = focused ? palette.azul : palette.apagado;
      return (
        <Pressable
          key={route.key}
          accessibilityRole="tab"
          accessibilityLabel={item.label}
          accessibilityState={{ selected: focused }}
          style={styles.item}
          onPress={() => {
            const ev = emitter.emit({ type: 'tabPress', target: route.key, canPreventDefault: true });
            if (!focused && !ev.defaultPrevented) navigateToTab(route.key);
          }}
        >
          <Ionicons name={focused ? item.on : item.off} size={20} color={color} />
          <Text style={[styles.label, { color }]}>{item.label}</Text>
        </Pressable>
      );
    });

  return (
    <View style={[styles.bar, { paddingBottom: Math.max(insets.bottom, 6) }]}>
      {tabs.slice(0, 2)}
      <View style={styles.center}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Usar mi línea"
          style={({ pressed }) => [styles.fab, pressed && { opacity: 0.9 }]}
          onPress={() => router.push('/request')}
        >
          <Ionicons name="add" size={30} color={palette.blanco} />
        </Pressable>
      </View>
      {tabs.slice(2)}
    </View>
  );
}

export default function TabsLayout() {
  const { status, profile, mustChangePassword } = useAuth();
  if (status !== 'signedIn') return <Redirect href="/welcome" />;
  const step = nextOnboardingStep(profile, mustChangePassword);
  if (step) return <Redirect href={step} />;

  return (
    <Tabs screenOptions={{ headerShown: false }} tabBar={(p) => <TabBar {...p} />}>
      <Tabs.Screen name="home" options={{ title: 'Inicio' }} />
      <Tabs.Screen name="credits" options={{ title: 'Mi línea' }} />
      <Tabs.Screen name="pay" options={{ title: 'Pagar' }} />
      <Tabs.Screen name="schedule" options={{ title: 'Tus pagos' }} />
      <Tabs.Screen name="profile" options={{ title: 'Perfil' }} />
    </Tabs>
  );
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: 'row',
    backgroundColor: palette.blanco,
    borderTopWidth: 1,
    borderTopColor: '#E6E9F0',
    minHeight: 72,
    alignItems: 'center',
    paddingTop: 8,
  },
  item: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 3, minHeight: 48 },
  label: { fontFamily: fonts.bold, fontSize: 12 },
  center: { width: 72, alignItems: 'center' },
  fab: {
    marginTop: -30,
    width: 60,
    height: 60,
    borderRadius: 99,
    borderWidth: 5,
    borderColor: palette.fondo,
    backgroundColor: palette.azul,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: palette.azul,
    shadowOpacity: 0.4,
    shadowRadius: 20,
    shadowOffset: { width: 0, height: 10 },
    elevation: 8,
  },
});
