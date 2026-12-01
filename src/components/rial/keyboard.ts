import { useEffect, useState } from 'react';
import { Keyboard, Platform } from 'react-native';

/**
 * Alto del teclado en pantalla (0 si está cerrado). En Android la app va de borde a borde y la ventana
 * NO se encoge al abrirse el teclado, así que quien tenga campos debe apartarse por su cuenta: las
 * pantallas lo hacen con el `KeyboardAvoidingView` de la raíz y las hojas (que viven en un `Modal`,
 * otra ventana) con este alto.
 */
export function useKeyboardHeight(): number {
  const [height, setHeight] = useState(0);
  useEffect(() => {
    const showEvent = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
    const hideEvent = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';
    const show = Keyboard.addListener(showEvent, (e) => setHeight(e.endCoordinates?.height ?? 0));
    const hide = Keyboard.addListener(hideEvent, () => setHeight(0));
    return () => {
      show.remove();
      hide.remove();
    };
  }, []);
  return height;
}
