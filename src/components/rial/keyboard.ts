import { useEffect, useState } from 'react';
import { Dimensions, Keyboard, Platform, type KeyboardEvent } from 'react-native';

/**
 * Alto del teclado en pantalla (0 si está cerrado). En Android la app va de borde a borde y la ventana
 * NO se encoge al abrirse el teclado, así que quien tenga campos debe apartarse por su cuenta: las
 * pantallas lo hacen con el `KeyboardAvoidingView` de la raíz y las hojas (que viven en un `Modal`,
 * otra ventana) con este alto.
 */
/**
 * Cuánto tapa el teclado medido desde el borde inferior de la PANTALLA. En Android el `height` del
 * evento no cuenta la barra de gestos, y la hoja quedaba unos píxeles debajo del teclado: se mide con
 * la posición real de su borde superior.
 */
function coveredHeight(e: KeyboardEvent): number {
  const end = e.endCoordinates;
  if (!end) return 0;
  if (Platform.OS !== 'android') return end.height;
  return Math.max(end.height, Dimensions.get('screen').height - end.screenY);
}

export function useKeyboardHeight(): number {
  const [height, setHeight] = useState(0);
  useEffect(() => {
    const showEvent = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
    const hideEvent = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';
    const show = Keyboard.addListener(showEvent, (e) => setHeight(coveredHeight(e)));
    const hide = Keyboard.addListener(hideEvent, () => setHeight(0));
    return () => {
      show.remove();
      hide.remove();
    };
  }, []);
  return height;
}
