import { useLocalSearchParams } from 'expo-router';
import { useMemo, useRef, useState, type ComponentRef } from 'react';
import { Animated, Image, Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { BottomSheet, easing, SegmentedControl, useReduceMotion } from '../components/rial';
import { ActivateForm, LoginForm } from '../components/rial/entrada/AuthForms';
import { exclusiveLabel, PillButton, RialTile, welcomeSlides, type WelcomeSlide } from '../components/rial/entrada';
import { cachedBranding, cachedOnboardingPromotions } from '../lib/branding';
import { fonts, palette, shadows } from '../theme';

const R_NEGRO = require('../../assets/rial/rial-r-negro.png');
const PHOTO = require('../../assets/rial/bienvenida.jpg');

type Sheet = 'login' | 'activate' | null;

/** Pastillas «PUBLICIDAD» y «Exclusivo {empresa}» sobre la imagen de una promoción. */
function PromoTags({ tag, tagColor, company }: { tag: string; tagColor: string | null; company: string | null }) {
  return (
    <View style={styles.tags}>
      <Text style={[styles.tagDark, tagColor ? { backgroundColor: tagColor } : null]}>{tag}</Text>
      {company ? <Text style={styles.tagSoft}>{company}</Text> : null}
    </View>
  );
}

function SlideVisual({ slide, company }: { slide: WelcomeSlide; company: string | null }) {
  if (slide.kind === 'start') return <RialTile />;
  if (slide.kind === 'rial')
    return (
      <View style={styles.frame}>
        <Image source={PHOTO} style={styles.image} resizeMode="cover" accessibilityLabel="Tu adelanto de nómina" />
      </View>
    );
  const { promo } = slide;
  return (
    <View style={{ alignItems: 'center', gap: 8 }}>
      <PromoTags
        tag={promo.tag ?? 'PUBLICIDAD'}
        tagColor={promo.tag_color}
        company={promo.exclusive_for_company ? exclusiveLabel(company) : null}
      />
      {promo.imageUri || promo.headline ? (
        <View style={styles.frame}>
          {promo.imageUri ? (
            <Image
              source={{ uri: promo.imageUri }}
              style={styles.image}
              resizeMode="cover"
              accessibilityLabel={promo.title}
            />
          ) : (
            <View style={[styles.image, styles.noImage]}>
              <Text style={styles.headline}>{promo.headline}</Text>
            </View>
          )}
        </View>
      ) : null}
    </View>
  );
}

/**
 * Bienvenida (INFO.bienv): 4 láminas, sin «Saltar». La 1 presenta Rial ½; la 2 y la 3 son la
 * publicidad que activa la empresa (la guardada en el último inicio de sesión; sin ella se omiten,
 * decisión D3); la 4 cierra con «¡Empecemos!». «Iniciar sesión» y «Activar mi cuenta» se abren en una
 * hoja aquí mismo, sin cambiar de pantalla.
 *
 * Las láminas se pasan deslizando con el dedo, con «Siguiente» o tocando un punto. En la hoja, cambiar
 * entre «Iniciar sesión» y «Activar mi cuenta» desliza la pastilla del selector y trae el formulario
 * desde el lado que se eligió.
 */
export default function Welcome() {
  const slides = useMemo(() => welcomeSlides(cachedOnboardingPromotions()), []);
  const company = useMemo(() => cachedBranding()?.branding.display_name ?? null, []);
  // Login → «¿Primera vez? Activar mi cuenta» llega con ?abrir=activar: última lámina y la hoja abierta.
  const { abrir } = useLocalSearchParams<{ abrir?: string }>();
  const [i, setI] = useState(abrir === 'activar' ? slides.length - 1 : 0);
  const [sheet, setSheet] = useState<Sheet>(abrir === 'activar' ? 'activate' : null);
  const last = i === slides.length - 1;
  const { width } = useWindowDimensions();
  // Solo la posición inicial: después manda el dedo
  const [initialOffset] = useState(() => ({ x: i * width, y: 0 }));
  const pager = useRef<ComponentRef<typeof ScrollView>>(null);
  const goTo = (k: number) => {
    setI(k);
    pager.current?.scrollTo({ x: k * width, animated: true });
  };

  // Cambio de formulario dentro de la hoja: entra desde el lado de la opción elegida
  const reduce = useReduceMotion();
  const [enter] = useState(() => new Animated.Value(1));
  const [from, setFrom] = useState(1);
  const switchForm = (k: 'login' | 'activate') => {
    if (k === sheet) return;
    setFrom(k === 'activate' ? 1 : -1);
    setSheet(k);
    if (reduce) return;
    enter.setValue(0);
    Animated.timing(enter, { toValue: 1, duration: 260, easing: easing.sheet, useNativeDriver: true }).start();
  };

  return (
    <SafeAreaView style={styles.root} edges={['top', 'bottom']}>
      <View style={[styles.top, styles.gutter]}>
        <Image source={R_NEGRO} style={styles.logo} resizeMode="contain" accessibilityLabel="Rial ½" />
      </View>

      <ScrollView
        ref={pager}
        horizontal
        pagingEnabled
        showsHorizontalScrollIndicator={false}
        style={{ flex: 1 }}
        contentOffset={initialOffset}
        scrollEventThrottle={16}
        onScroll={(e) => {
          const k = Math.round(e.nativeEvent.contentOffset.x / width);
          if (k !== i && k >= 0 && k < slides.length) setI(k);
        }}
      >
        {slides.map((slide, k) => {
          const title = slide.kind === 'promo' ? slide.promo.title : slide.title;
          const text = slide.kind === 'promo' ? slide.promo.subtitle : slide.text;
          return (
            <View key={k} style={[styles.center, styles.gutter, { width }]}>
              <SlideVisual slide={slide} company={company} />
              <View style={styles.copy}>
                <Text style={styles.title} accessibilityRole="header">
                  {title}
                </Text>
                {text ? <Text style={styles.text}>{text}</Text> : null}
              </View>
            </View>
          );
        })}
      </ScrollView>

      <View style={styles.dotsRow}>
        <View style={styles.dots}>
          {slides.map((s, k) => (
            <Pressable
              key={k}
              onPress={() => goTo(k)}
              accessibilityRole="button"
              accessibilityLabel={`Pantalla ${k + 1} de ${slides.length}`}
              accessibilityState={{ selected: k === i }}
              hitSlop={8}
            >
              <View style={[styles.dot, k === i && styles.dotOn]} />
            </Pressable>
          ))}
        </View>
      </View>

      <View style={styles.gutter}>
        {last ? (
          <View style={{ gap: 8 }}>
            <PillButton title="Iniciar sesión" onPress={() => setSheet('login')} />
            <PillButton title="Activar mi cuenta" variant="outline" height={50} onPress={() => setSheet('activate')} />
          </View>
        ) : (
          <PillButton title="Siguiente" variant="dark" onPress={() => goTo(i + 1)} />
        )}
      </View>

      <BottomSheet
        visible={sheet !== null}
        onClose={() => setSheet(null)}
        accessibilityLabel={sheet === 'activate' ? 'Activa tu cuenta' : 'Iniciar sesión'}
        style={styles.sheet}
      >
        <ScrollView
          style={{ flexShrink: 1 }}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={{ gap: 22, paddingBottom: 8 }}
        >
          <SegmentedControl
            options={[
              { key: 'login', label: 'Iniciar sesión' },
              { key: 'activate', label: 'Activar mi cuenta' },
            ]}
            value={sheet ?? 'login'}
            onChange={switchForm}
          />
          <Animated.View
            style={{
              gap: 22,
              opacity: enter,
              transform: [{ translateX: enter.interpolate({ inputRange: [0, 1], outputRange: [from * 36, 0] }) }],
            }}
          >
            {sheet === 'activate' ? (
              <>
                <View style={{ gap: 4 }}>
                  <Text style={styles.sheetTitle}>Activa tu cuenta</Text>
                  <Text style={styles.sheetText}>
                    3 pasos, menos de 2 minutos. Ten a mano el correo de bienvenida de tu empresa.
                  </Text>
                </View>
                <ActivateForm />
              </>
            ) : (
              <>
                <View style={{ gap: 4 }}>
                  <Text style={styles.sheetTitle}>Hola de nuevo</Text>
                  <Text style={styles.sheetText}>Entra para ver tu línea de crédito.</Text>
                </View>
                <LoginForm compact />
              </>
            )}
          </Animated.View>
        </ScrollView>
      </BottomSheet>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: palette.blanco, paddingBottom: 22 },
  gutter: { paddingHorizontal: 22 },
  top: { height: 40, justifyContent: 'center' },
  logo: { height: 22, width: 50 },
  center: { alignItems: 'center', justifyContent: 'center', gap: 18 },
  dotsRow: { alignItems: 'center', paddingTop: 6, paddingBottom: 26 },
  frame: { width: 256, height: 320, borderRadius: 22, ...shadows.sheet, backgroundColor: palette.blanco },
  image: { width: 256, height: 320, borderRadius: 22 },
  noImage: { backgroundColor: palette.azulSuave, alignItems: 'center', justifyContent: 'center' },
  headline: { fontFamily: fonts.black, fontSize: 40, letterSpacing: -1.2, color: palette.azul },
  tags: { flexDirection: 'row', gap: 6 },
  tagDark: {
    paddingVertical: 3,
    paddingHorizontal: 9,
    borderRadius: 999,
    overflow: 'hidden',
    backgroundColor: palette.tinta,
    color: palette.blanco,
    fontFamily: fonts.bold,
    fontSize: 10,
    letterSpacing: 0.8,
  },
  tagSoft: {
    paddingVertical: 3,
    paddingHorizontal: 9,
    borderRadius: 999,
    overflow: 'hidden',
    backgroundColor: palette.azulSuave,
    color: palette.azul,
    fontFamily: fonts.extrabold,
    fontSize: 10,
  },
  copy: { alignItems: 'center', gap: 8, paddingTop: 8, maxWidth: 320 },
  title: {
    fontFamily: fonts.extrabold,
    fontSize: 25,
    lineHeight: 28,
    letterSpacing: -0.75,
    color: palette.tinta,
    textAlign: 'center',
  },
  text: { fontFamily: fonts.regular, fontSize: 14, lineHeight: 21, color: palette.texto, textAlign: 'center' },
  dots: { flexDirection: 'row', gap: 6, alignItems: 'center' },
  dot: { width: 6, height: 6, borderRadius: 9, backgroundColor: palette.linea },
  dotOn: { width: 24, backgroundColor: palette.azul },
  sheet: { paddingHorizontal: 24, borderTopLeftRadius: 30, borderTopRightRadius: 30, maxHeight: '92%' },
  sheetTitle: { fontFamily: fonts.extrabold, fontSize: 22, letterSpacing: -0.44, color: palette.tinta },
  sheetText: { fontFamily: fonts.regular, fontSize: 14, lineHeight: 21, color: '#4A5266' },
});
