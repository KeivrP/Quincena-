import { useEffect, useState, type ReactNode } from 'react';
import {
  Animated,
  Modal,
  Pressable,
  StyleSheet,
  useWindowDimensions,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { palette } from '../../theme';
import { useKeyboardHeight } from './keyboard';
import { easing, useReduceMotion } from './motion';

/**
 * Hoja inferior del prototipo: fondo `rgba(8,21,48,.45)`, superficie blanca con radio superior 26, asa
 * de 40×5 en `linea` y sombra `0 -12px 30px rgba(8,21,48,.18)`. Sube en 350 ms solo porque el usuario
 * la abrió; con «reducir movimiento» aparece sin animar. Tocar el fondo la cierra.
 *
 * Con el teclado abierto la hoja se apoya encima de él y nunca pasa del alto que queda libre: el
 * contenido que no quepa debe ir en un `ScrollView` con `flexShrink: 1`.
 */
export function BottomSheet({
  visible,
  onClose,
  children,
  height,
  style,
  accessibilityLabel,
}: {
  visible: boolean;
  onClose: () => void;
  children: ReactNode;
  /** Alto fijo (p. ej. '78%' para listas largas). Sin él, se ajusta al contenido. */
  height?: number | `${number}%`;
  style?: StyleProp<ViewStyle>;
  accessibilityLabel?: string;
}) {
  const reduce = useReduceMotion();
  const insets = useSafeAreaInsets();
  const keyboard = useKeyboardHeight();
  const { height: windowHeight } = useWindowDimensions();
  const [progress] = useState(() => new Animated.Value(0));
  // Al cerrarse, la hoja sigue montada mientras baja (`closing`); se ajusta al cambiar `visible`.
  const [prevVisible, setPrevVisible] = useState(visible);
  const [closing, setClosing] = useState(false);
  if (visible !== prevVisible) {
    setPrevVisible(visible);
    setClosing(!visible && !reduce);
  }

  useEffect(() => {
    if (reduce) {
      progress.setValue(visible ? 1 : 0);
      return;
    }
    Animated.timing(progress, {
      toValue: visible ? 1 : 0,
      duration: visible ? 350 : 250,
      easing: easing.sheet,
      useNativeDriver: true,
    }).start(({ finished }) => {
      if (finished && !visible) setClosing(false);
    });
  }, [visible, reduce, progress]);

  if (!visible && !closing) return null;

  const translateY = progress.interpolate({ inputRange: [0, 1], outputRange: [600, 0] });

  return (
    <Modal transparent visible animationType="none" onRequestClose={onClose} statusBarTranslucent>
      <Animated.View style={[StyleSheet.absoluteFill, styles.dim, { opacity: progress }]}>
        <Pressable
          style={StyleSheet.absoluteFill}
          onPress={onClose}
          accessibilityLabel="Cerrar"
          accessibilityRole="button"
        />
      </Animated.View>
      <Animated.View
        accessibilityViewIsModal
        accessibilityLabel={accessibilityLabel}
        style={[
          styles.sheet,
          { paddingBottom: Math.max(insets.bottom, 16) + 8, transform: [{ translateY }] },
          height !== undefined && { height },
          style,
          // Después de `style`: con teclado, estas medidas mandan sobre las de quien la usa
          keyboard > 0
            ? { bottom: keyboard, paddingBottom: 14, maxHeight: windowHeight - keyboard - insets.top - 12 }
            : { maxHeight: windowHeight - insets.top - 12 },
        ]}
      >
        <View style={styles.handle} />
        {children}
      </Animated.View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  dim: { backgroundColor: 'rgba(8,21,48,0.45)' },
  sheet: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    paddingTop: 10,
    paddingHorizontal: 16,
    gap: 10,
    borderTopLeftRadius: 26,
    borderTopRightRadius: 26,
    backgroundColor: palette.blanco,
    shadowColor: palette.tinta,
    shadowOpacity: 0.18,
    shadowRadius: 30,
    shadowOffset: { width: 0, height: -12 },
    elevation: 16,
  },
  handle: { alignSelf: 'center', width: 40, height: 5, borderRadius: 9, backgroundColor: palette.linea },
});
