import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { useEffect, useState, type ReactNode } from 'react';
import { Animated, Image, Pressable, StyleSheet, Text, View } from 'react-native';
import type { Branding } from '../../api/types';
import { fonts, palette, shadows } from '../../theme';
import { cardColors } from './cardColors';
import { easing, useReduceMotion } from './motion';

const RIAL_WORDMARK = require('../../../assets/rial/rial-blanco.png');

/**
 * Tarjeta virtual con la marca de la empresa: el ÚNICO elemento llamativo de la app (dirección de
 * diseño). Medidas del prototipo: proporción 1,586, radio 20, brillo interno arriba y sombra
 * `0 18px 34px rgba(8,21,48,.30)`. El ojo gira la tarjeta (850 ms) para mostrar el reverso, que trae el
 * resumen (`back`); quien la usa pide la huella antes de poner `revealed` en true.
 */
export function BrandCard({
  branding,
  companyName,
  holderName,
  logoUri,
  markUri,
  revealed,
  onEyePress,
  back,
}: {
  branding: Branding | null | undefined;
  /** Se pinta si la empresa no tiene logo. */
  companyName: string;
  holderName: string;
  /** Archivo local ya cacheado (lib/branding), no la URL firmada. */
  logoUri?: string | null;
  markUri?: string | null;
  revealed: boolean;
  onEyePress: () => void;
  /** Contenido del reverso (resumen del saldo). */
  back: ReactNode;
}) {
  const colors = cardColors(branding);
  const reduce = useReduceMotion();
  const [turn] = useState(() => new Animated.Value(revealed ? 1 : 0));

  useEffect(() => {
    if (reduce) {
      turn.setValue(revealed ? 1 : 0);
      return;
    }
    Animated.timing(turn, {
      toValue: revealed ? 1 : 0,
      duration: 850,
      easing: easing.flip,
      useNativeDriver: true,
    }).start();
  }, [revealed, reduce, turn]);

  const frontRotate = turn.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '180deg'] });
  const backRotate = turn.interpolate({ inputRange: [0, 1], outputRange: ['180deg', '360deg'] });
  // Con «reducir movimiento» no hay giro: se cambia de cara sin animar.
  const frontStyle = reduce
    ? { opacity: revealed ? 0 : 1 }
    : { transform: [{ perspective: 1200 }, { rotateY: frontRotate }] };
  const backStyle = reduce
    ? { opacity: revealed ? 1 : 0 }
    : { transform: [{ perspective: 1200 }, { rotateY: backRotate }] };

  return (
    <View style={styles.frame}>
      <Animated.View
        style={[styles.face, shadows.card, frontStyle]}
        pointerEvents={revealed ? 'none' : 'auto'}
        accessibilityElementsHidden={revealed}
        importantForAccessibility={revealed ? 'no-hide-descendants' : 'auto'}
      >
        <View style={styles.clip}>
          <LinearGradient
            colors={colors.front}
            locations={[0, 0.55, 1]}
            start={{ x: 0.1, y: 0 }}
            end={{ x: 0.9, y: 1 }}
            style={StyleSheet.absoluteFill}
          />
          {/* Brillo radial de la empresa, arriba a la derecha */}
          <LinearGradient
            colors={[colors.glow, colors.glowClear]}
            start={{ x: 1, y: 0 }}
            end={{ x: 0.35, y: 0.75 }}
            style={StyleSheet.absoluteFill}
          />
          {markUri ? <Image source={{ uri: markUri }} style={styles.mark} resizeMode="contain" /> : null}
          {/* Franja de brillo fija, como en el prototipo (sin animación) */}
          <LinearGradient
            colors={['rgba(255,255,255,0)', 'rgba(255,255,255,0.16)', 'rgba(255,255,255,0)']}
            locations={[0.42, 0.5, 0.58]}
            start={{ x: 0, y: 0.2 }}
            end={{ x: 1, y: 0.8 }}
            style={StyleSheet.absoluteFill}
          />
          <View style={styles.innerHighlight} />

          <View style={styles.top}>
            {logoUri ? (
              <Image
                source={{ uri: logoUri }}
                style={styles.logo}
                resizeMode="contain"
                accessibilityLabel={companyName}
              />
            ) : (
              <Text style={styles.company} numberOfLines={1}>
                {companyName}
              </Text>
            )}
            <Text style={styles.virtual}>VIRTUAL</Text>
          </View>

          <Pressable
            onPress={onEyePress}
            accessibilityRole="button"
            accessibilityLabel="Ver resumen"
            hitSlop={6}
            style={({ pressed }) => [styles.eye, pressed && { opacity: 0.8 }]}
          >
            <Ionicons name="eye-outline" size={18} color={palette.blanco} />
          </Pressable>

          <View style={styles.bottom}>
            <Text style={styles.holder} numberOfLines={1}>
              {holderName.toUpperCase()}
            </Text>
            <View style={styles.lineRow}>
              <Image source={RIAL_WORDMARK} style={styles.rial} resizeMode="contain" accessibilityLabel="Rial ½" />
              <Text style={styles.line}>LÍNEA DE CRÉDITO · NÓMINA</Text>
            </View>
          </View>
        </View>
      </Animated.View>

      <Animated.View
        style={[styles.face, shadows.card, backStyle]}
        pointerEvents={revealed ? 'auto' : 'none'}
        accessibilityElementsHidden={!revealed}
        importantForAccessibility={revealed ? 'auto' : 'no-hide-descendants'}
      >
        <View style={styles.clip}>
          <LinearGradient
            colors={colors.back}
            start={{ x: 0.1, y: 0 }}
            end={{ x: 0.9, y: 1 }}
            style={StyleSheet.absoluteFill}
          />
          <View style={styles.backBody}>
            <View style={styles.backHead}>
              <Text style={styles.backTitle} numberOfLines={1}>
                Resumen · {companyName}
              </Text>
              <Pressable
                onPress={onEyePress}
                accessibilityRole="button"
                accessibilityLabel="Ocultar resumen"
                hitSlop={8}
                style={({ pressed }) => [styles.eyeSmall, pressed && { opacity: 0.8 }]}
              >
                <Ionicons name="eye-off-outline" size={18} color={palette.blanco} />
              </Pressable>
            </View>
            {back}
          </View>
        </View>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  frame: { width: '100%', aspectRatio: 1.586 },
  face: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    borderRadius: 20,
    backfaceVisibility: 'hidden',
    backgroundColor: palette.tinta,
  },
  clip: { flex: 1, borderRadius: 20, overflow: 'hidden' },
  innerHighlight: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: 1,
    backgroundColor: 'rgba(255,255,255,0.35)',
  },
  mark: { position: 'absolute', right: -24, top: -18, height: '125%', aspectRatio: 1, opacity: 0.14 },
  top: {
    position: 'absolute',
    left: 18,
    right: 18,
    top: 16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  logo: { height: 26, width: 120 },
  company: { flexShrink: 1, color: palette.blanco, fontFamily: fonts.extrabold, fontSize: 15, letterSpacing: 0.6 },
  virtual: {
    paddingVertical: 3,
    paddingHorizontal: 9,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.7)',
    color: palette.blanco,
    fontFamily: fonts.bold,
    fontSize: 11,
    letterSpacing: 2,
  },
  eye: {
    position: 'absolute',
    right: 14,
    top: '50%',
    marginTop: -22,
    width: 44,
    height: 44,
    borderRadius: 99,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.35)',
    backgroundColor: 'rgba(255,255,255,0.14)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  bottom: { position: 'absolute', left: 18, bottom: 14, right: 18, gap: 6 },
  holder: { color: palette.blanco, fontFamily: fonts.bold, fontSize: 14, letterSpacing: 2 },
  lineRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  rial: { height: 16, width: 54 },
  line: { color: palette.sobreTarjeta, fontFamily: fonts.semibold, fontSize: 8.5, letterSpacing: 1.7 },
  backBody: { flex: 1, paddingVertical: 14, paddingHorizontal: 16, gap: 6 },
  backHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  backTitle: {
    flexShrink: 1,
    color: palette.sobreTarjeta,
    fontFamily: fonts.bold,
    fontSize: 12,
    letterSpacing: 1.7,
    textTransform: 'uppercase',
  },
  eyeSmall: {
    width: 32,
    height: 32,
    borderRadius: 99,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.3)',
    backgroundColor: 'rgba(255,255,255,0.12)',
    alignItems: 'center',
    justifyContent: 'center',
  },
});
