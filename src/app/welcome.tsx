import { useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { Image, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { BottomSheet, SegmentedControl } from '../components/rial';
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
            {promo.headline ? <Text style={styles.headline}>{promo.headline}</Text> : null}
          </View>
        )}
      </View>
    </View>
  );
}

/**
 * Bienvenida (INFO.bienv): 4 láminas, sin «Saltar». La 1 presenta Rial ½; la 2 y la 3 son la
 * publicidad que activa la empresa (la guardada en el último inicio de sesión; sin ella se omiten,
 * decisión D3); la 4 cierra con «¡Empecemos!». «Iniciar sesión» y «Activar mi cuenta» se abren en una
 * hoja aquí mismo, sin cambiar de pantalla.
 */
export default function Welcome() {
  const slides = useMemo(() => welcomeSlides(cachedOnboardingPromotions()), []);
  const company = useMemo(() => cachedBranding()?.branding.display_name ?? null, []);
  // Login → «¿Primera vez? Activar mi cuenta» llega con ?abrir=activar: última lámina y la hoja abierta.
  const { abrir } = useLocalSearchParams<{ abrir?: string }>();
  const [i, setI] = useState(abrir === 'activar' ? slides.length - 1 : 0);
  const [sheet, setSheet] = useState<Sheet>(abrir === 'activar' ? 'activate' : null);
  const slide = slides[i];
  const last = i === slides.length - 1;
  const title = slide.kind === 'promo' ? slide.promo.title : slide.title;
  const text = slide.kind === 'promo' ? slide.promo.subtitle : slide.text;

  return (
    <SafeAreaView style={styles.root} edges={['top', 'bottom']}>
      <View style={styles.top}>
        <Image source={R_NEGRO} style={styles.logo} resizeMode="contain" accessibilityLabel="Rial ½" />
      </View>

      <View style={styles.center}>
        <SlideVisual slide={slide} company={company} />
        <View style={styles.copy}>
          <Text style={styles.title} accessibilityRole="header">
            {title}
          </Text>
          {text ? <Text style={styles.text}>{text}</Text> : null}
        </View>
        <View style={styles.dots}>
          {slides.map((s, k) => (
            <Pressable
              key={k}
              onPress={() => setI(k)}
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

      {last ? (
        <View style={{ gap: 8 }}>
          <PillButton title="Iniciar sesión" onPress={() => setSheet('login')} />
          <PillButton title="Activar mi cuenta" variant="outline" height={50} onPress={() => setSheet('activate')} />
        </View>
      ) : (
        <PillButton title="Siguiente" variant="dark" onPress={() => setI(i + 1)} />
      )}

      <BottomSheet
        visible={sheet !== null}
        onClose={() => setSheet(null)}
        accessibilityLabel={sheet === 'activate' ? 'Activa tu cuenta' : 'Iniciar sesión'}
        style={styles.sheet}
      >
        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: 22, paddingBottom: 8 }}>
            <SegmentedControl
              options={[
                { key: 'login', label: 'Iniciar sesión' },
                { key: 'activate', label: 'Activar mi cuenta' },
              ]}
              value={sheet ?? 'login'}
              onChange={(k) => setSheet(k)}
            />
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
          </ScrollView>
        </KeyboardAvoidingView>
      </BottomSheet>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: palette.blanco, paddingHorizontal: 22, paddingBottom: 22 },
  top: { height: 40, justifyContent: 'center' },
  logo: { height: 22, width: 50 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 18 },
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
