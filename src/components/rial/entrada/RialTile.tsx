import { LinearGradient } from 'expo-linear-gradient';
import { useEffect, useState } from 'react';
import { Animated, Image, StyleSheet, Text, View } from 'react-native';
import { fonts, palette } from '../../../theme';
import { easing, useReduceMotion } from '../motion';

const R_BLANCO = require('../../../../assets/rial/rial-r-blanco.png');

/** Capas de la extrusión: de atrás (más oscura) hacia adelante. */
const DEPTH = 12;
const layerColor = (i: number) => {
  // brillo 0,55 → 0,90 sobre el azul de la marca, como el prototipo
  const t = i / (DEPTH - 1);
  const mix = (a: number, b: number) => Math.round(a + (b - a) * t);
  return `rgb(${mix(13, 61)},${mix(36, 107)},${mix(112, 240)})`;
};

/**
 * Lámina 4 de la bienvenida: la R de Rial ½ en relieve sobre el azul profundo de la marca, con
 * «TU MEDIO PARA AVANZAR» abajo (texto del prototipo). Se ve QUIETA: el prototipo la hace flotar y
 * brillar en bucle, pero la dirección de diseño deja la animación solo como respuesta a una acción,
 * así que aquí solo aparece una vez, al llegar a la lámina (y sin animar con «reducir movimiento»).
 */
export function RialTile() {
  const reduce = useReduceMotion();
  const [appear] = useState(() => new Animated.Value(reduce ? 1 : 0));

  useEffect(() => {
    if (reduce) {
      appear.setValue(1);
      return;
    }
    Animated.timing(appear, { toValue: 1, duration: 700, easing: easing.sheet, useNativeDriver: true }).start();
  }, [appear, reduce]);

  const scale = appear.interpolate({ inputRange: [0, 1], outputRange: [0.9, 1] });

  return (
    <View style={styles.tile} accessibilityLabel="Rial ½">
      <LinearGradient
        colors={[palette.azul, palette.azulProfundo, palette.tinta]}
        locations={[0, 0.45, 1]}
        start={{ x: 0.5, y: 0.1 }}
        end={{ x: 0.5, y: 1 }}
        style={StyleSheet.absoluteFill}
      />
      <View style={styles.glow} />
      <View style={styles.shadow} />
      <Animated.View style={[styles.logo, { opacity: appear, transform: [{ scale }] }]}>
        {Array.from({ length: DEPTH }, (_, i) => (
          <Image
            key={i}
            source={R_BLANCO}
            resizeMode="contain"
            style={[
              styles.layer,
              {
                tintColor: layerColor(i),
                transform: [{ translateX: (DEPTH - i) * 0.9 }, { translateY: (DEPTH - i) * 1.1 }],
              },
            ]}
          />
        ))}
        <Image source={R_BLANCO} resizeMode="contain" style={[styles.layer, { tintColor: '#F4F7FF' }]} />
      </Animated.View>
      <Text style={styles.caption}>TU MEDIO PARA AVANZAR</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  tile: {
    width: 256,
    height: 320,
    borderRadius: 22,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: palette.tinta,
    shadowOpacity: 0.28,
    shadowRadius: 34,
    shadowOffset: { width: 0, height: 18 },
    elevation: 12,
  },
  glow: {
    position: 'absolute',
    top: 22,
    width: 240,
    height: 240,
    borderRadius: 120,
    backgroundColor: 'rgba(110,160,255,0.22)',
  },
  logo: { width: 214, height: 127, marginTop: -26 },
  // Tamaño explícito: en Android, absoluteFill dibuja la imagen en su tamaño natural (659×391)
  layer: { position: 'absolute', top: 0, left: 0, width: 214, height: 127 },
  shadow: {
    position: 'absolute',
    top: '68%',
    width: 150,
    height: 14,
    borderRadius: 999,
    backgroundColor: 'rgba(0,0,0,0.28)',
  },
  caption: {
    position: 'absolute',
    bottom: 22,
    fontFamily: fonts.bold,
    fontSize: 11,
    letterSpacing: 2,
    color: '#C4D0EE',
  },
});
