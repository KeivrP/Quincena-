import { LinearGradient } from 'expo-linear-gradient';
import { Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { fonts, palette } from '../../../theme';
import { ACTIVATION_STEPS } from './logic';

const R_BLANCO = require('../../../../assets/rial/rial-r-blanco.png');

/**
 * Encabezado de «Activa tu línea»: degradado azul (160°, `#2556E2` → `#122F92`) con radio inferior
 * 28, la R de Rial ½ centrada arriba, «‹» para volver, el título del paso con «Paso N de 3 · …» y
 * las tres barras con su nombre. La barra del paso actual y las anteriores van en blanco.
 */
export function StepHeader({ step, onBack }: { step: 1 | 2 | 3; onBack?: () => void }) {
  const insets = useSafeAreaInsets();
  const current = ACTIVATION_STEPS[step - 1];
  return (
    <LinearGradient
      colors={[palette.azul, palette.azulProfundo]}
      start={{ x: 0.15, y: 0 }}
      end={{ x: 0.85, y: 1 }}
      style={[styles.wrap, { paddingTop: insets.top + 8 }]}
    >
      <View style={styles.mark}>
        <Image source={R_BLANCO} style={styles.r} resizeMode="contain" accessibilityLabel="Rial ½" />
      </View>
      <View style={styles.titleRow}>
        {onBack ? (
          <Pressable
            onPress={onBack}
            accessibilityRole="button"
            accessibilityLabel="Volver"
            hitSlop={8}
            style={styles.back}
          >
            <Text style={styles.backGlyph}>‹</Text>
          </Pressable>
        ) : null}
        <View style={{ flex: 1 }}>
          <Text style={styles.title} accessibilityRole="header">
            {current.title}
          </Text>
          <Text style={styles.sub}>
            Paso {step} de 3 · {current.sub}
          </Text>
        </View>
      </View>
      <View style={styles.bars}>
        {ACTIVATION_STEPS.map((s, i) => {
          const done = i < step;
          return (
            <View key={s.short} style={styles.barCol}>
              <View style={[styles.bar, { backgroundColor: done ? palette.blanco : 'rgba(255,255,255,0.28)' }]} />
              <Text style={[styles.barLabel, { color: done ? palette.blanco : 'rgba(226,233,255,0.7)' }]}>
                {s.short}
              </Text>
            </View>
          );
        })}
      </View>
    </LinearGradient>
  );
}

const styles = StyleSheet.create({
  wrap: {
    paddingHorizontal: 18,
    paddingBottom: 18,
    gap: 10,
    borderBottomLeftRadius: 28,
    borderBottomRightRadius: 28,
  },
  mark: { alignItems: 'center', paddingBottom: 2 },
  r: { height: 18, width: 40 },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  back: {
    width: 36,
    height: 36,
    borderRadius: 99,
    backgroundColor: 'rgba(255,255,255,0.16)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  backGlyph: { color: palette.blanco, fontSize: 22, lineHeight: 24, fontFamily: fonts.semibold },
  title: { color: palette.blanco, fontFamily: fonts.bold, fontSize: 18, letterSpacing: -0.36 },
  sub: { color: '#E2E9FF', fontFamily: fonts.regular, fontSize: 12.5 },
  bars: { flexDirection: 'row', gap: 6 },
  barCol: { flex: 1, gap: 4 },
  bar: { height: 4, borderRadius: 9 },
  barLabel: { fontFamily: fonts.bold, fontSize: 12 },
});
