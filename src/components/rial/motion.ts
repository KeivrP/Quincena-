import * as Haptics from 'expo-haptics';
import { useEffect, useState } from 'react';
import { AccessibilityInfo, Easing, Platform } from 'react-native';

/**
 * «Reducir movimiento» del sistema. Con él activo, nada se anima: la tarjeta cambia de cara, la hoja
 * aparece y el aviso se muestra, sin transición.
 */
export function useReduceMotion(): boolean {
  const [reduce, setReduce] = useState(false);
  useEffect(() => {
    let alive = true;
    AccessibilityInfo.isReduceMotionEnabled()
      .then((v) => alive && setReduce(v))
      .catch(() => undefined);
    const sub = AccessibilityInfo.addEventListener('reduceMotionChanged', setReduce);
    return () => {
      alive = false;
      sub.remove();
    };
  }, []);
  return reduce;
}

/** Curvas del prototipo. */
export const easing = {
  /** Giro de la tarjeta: cubic-bezier(.2,.7,.2,1), 850 ms. */
  flip: Easing.bezier(0.2, 0.7, 0.2, 1),
  /** Hoja inferior: cubic-bezier(.2,.8,.2,1), 350 ms. */
  sheet: Easing.bezier(0.2, 0.8, 0.2, 1),
};

/**
 * Vibración corta solo al CONFIRMAR algo (huella aceptada, «Copiado», pago enviado). Nunca al tocar
 * un chip o desplazarse.
 */
export function confirmHaptic(): void {
  if (Platform.OS === 'web') return;
  Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => undefined);
}
