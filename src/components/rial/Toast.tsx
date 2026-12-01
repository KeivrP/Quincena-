import { useCallback, useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { fonts, palette } from '../../theme';
import { useReduceMotion } from './motion';

/**
 * Aviso del prototipo: abajo, a 16 de los bordes, radio 16, fondo `tinta`, texto blanco 14 / 600 y un
 * «✓» verde. Solo aparece como respuesta a algo que hizo el usuario («Copiado», «Cuenta principal
 * cambiada»), dura 2,4 s y se anuncia al lector de pantalla.
 */
export function Toast({ message }: { message: string | null }) {
  const reduce = useReduceMotion();
  const insets = useSafeAreaInsets();
  const [opacity] = useState(() => new Animated.Value(0));

  useEffect(() => {
    if (!message) {
      opacity.setValue(0);
      return;
    }
    AccessibilityInfo.announceForAccessibility(message);
    if (reduce) opacity.setValue(1);
    else Animated.timing(opacity, { toValue: 1, duration: 150, useNativeDriver: true }).start();
  }, [message, reduce, opacity]);

  if (!message) return null;
  return (
    <Animated.View pointerEvents="none" style={[styles.toast, { bottom: Math.max(insets.bottom, 0) + 24, opacity }]}>
      <View accessibilityLiveRegion="polite" style={styles.row}>
        <Text style={styles.check}>✓</Text>
        <Text style={styles.text}>{message}</Text>
      </View>
    </Animated.View>
  );
}

/** `show('Copiado')` muestra el aviso 2,4 s; un aviso nuevo reemplaza al anterior. */
export function useToast() {
  const [message, setMessage] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const show = useCallback((text: string) => {
    if (timer.current) clearTimeout(timer.current);
    setMessage(text);
    timer.current = setTimeout(() => setMessage(null), 2400);
  }, []);
  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );
  return { message, show };
}

const styles = StyleSheet.create({
  toast: {
    position: 'absolute',
    left: 16,
    right: 16,
    zIndex: 30,
    paddingVertical: 12,
    paddingHorizontal: 16,
    borderRadius: 16,
    backgroundColor: palette.tinta,
    shadowColor: palette.tinta,
    shadowOpacity: 0.3,
    shadowRadius: 24,
    shadowOffset: { width: 0, height: 12 },
    elevation: 10,
  },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  check: { color: palette.verde, fontFamily: fonts.black, fontSize: 14 },
  text: { flex: 1, color: palette.blanco, fontFamily: fonts.semibold, fontSize: 14 },
});
