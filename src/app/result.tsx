import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { router, useLocalSearchParams } from 'expo-router';
import { Image, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useAuth } from '../auth/AuthProvider';
import { shortDate } from '../components/rial/linea/model';
import { PillButton } from '../components/rial/linea/parts';
import { formatBs, formatUsd } from '../lib/money';
import { fonts, palette } from '../theme';

const RIAL_BLANCO = require('../../assets/rial/rial-blanco.png');

/**
 * Desenlace de pedir un crédito. Desembolsado: la pantalla azul del prototipo («¡Listo, Ray!»), con lo
 * que recibió en Bs y la primera cuota. Rechazado por el banco o en revisión: pantalla clara que dice
 * qué pasó y qué hacer.
 */
export default function Result() {
  const p = useLocalSearchParams<{
    status: string;
    id?: string;
    amount?: string;
    amount_bs?: string;
    first_due?: string;
    first_bs?: string;
    message?: string;
  }>();
  const { profile } = useAuth();
  const firstName = profile?.full_name?.split(' ')[0] ?? '';

  if (p.status === 'disbursed') {
    return (
      <LinearGradient colors={[palette.azul, palette.azulProfundo]} start={{ x: 0.1, y: 0 }} end={{ x: 0.4, y: 1 }} style={{ flex: 1 }}>
        <SafeAreaView edges={['top', 'bottom']} style={styles.okRoot}>
          <View style={styles.halo} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
            <View style={styles.check}>
              <Ionicons name="checkmark" size={48} color={palette.tinta} />
            </View>
          </View>
          <Image source={RIAL_BLANCO} style={styles.wordmark} resizeMode="contain" accessibilityLabel="Rial ½" />
          <Text style={styles.okTitle} accessibilityRole="header">
            ¡Listo{firstName ? `, ${firstName}` : ''}!
          </Text>
          {p.amount_bs ? (
            <Text style={styles.okText}>
              Recibiste <Text style={styles.okStrong}>{formatBs(p.amount_bs)}</Text>
              {p.amount ? ` (≈ ${formatUsd(p.amount)})` : ''} en tu pago móvil.
            </Text>
          ) : p.amount ? (
            <Text style={styles.okText}>
              Recibiste <Text style={styles.okStrong}>{formatUsd(p.amount)}</Text> en tu pago móvil.
            </Text>
          ) : null}
          {p.first_due ? (
            <Text style={styles.okSmall}>
              Primera cuota: {shortDate(p.first_due)}
              {p.first_bs ? ` · ${formatBs(p.first_bs)}` : ''}
            </Text>
          ) : null}
          <View style={styles.okButtons}>
            {p.id ? (
              <PillButton
                title="Ver crédito"
                variant="ghostLight"
                height={46}
                onPress={() => router.replace({ pathname: '/credit/[id]', params: { id: p.id! } })}
              />
            ) : null}
            <PillButton title="Ir al inicio" variant="light" height={46} onPress={() => router.replace('/home')} />
          </View>
        </SafeAreaView>
      </LinearGradient>
    );
  }

  const rejected = p.status === 'rejected';
  return (
    <SafeAreaView edges={['top', 'bottom']} style={styles.root}>
      <View style={styles.body}>
        <View style={[styles.icon, { backgroundColor: rejected ? palette.rojoSuave : palette.naranjaSuave }]}>
          <Ionicons
            name={rejected ? 'close' : 'time-outline'}
            size={40}
            color={rejected ? palette.rojoTexto : palette.naranjaOscuro}
          />
        </View>
        <Text style={styles.title} accessibilityRole="header">
          {rejected ? 'El banco rechazó el envío' : 'Tu crédito está en revisión'}
        </Text>
        <Text style={styles.text}>
          {p.message ||
            (rejected
              ? 'No se creó ningún crédito ni se descontó tu cupo. Puedes intentarlo de nuevo más tarde.'
              : 'El banco no confirmó a tiempo si el dinero salió. Lo estamos revisando: no lo pidas de nuevo. Mientras tanto no podrás pedir otro crédito.')}
        </Text>
      </View>
      <View style={styles.actions}>
        {rejected ? (
          <>
            <PillButton title="Intentar de nuevo" variant="outline" height={48} onPress={() => router.replace('/request')} />
            <PillButton
              title="Revisar mis cuentas de cobro"
              variant="outline"
              height={48}
              onPress={() => router.replace('/profile')}
            />
          </>
        ) : p.id ? (
          <PillButton
            title="Ver crédito"
            variant="outline"
            height={48}
            onPress={() => router.replace({ pathname: '/credit/[id]', params: { id: p.id! } })}
          />
        ) : null}
        <PillButton title="Ir al inicio" height={52} onPress={() => router.replace('/home')} />
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  okRoot: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 16, padding: 28 },
  halo: {
    width: 124,
    height: 124,
    borderRadius: 99,
    backgroundColor: 'rgba(30,199,149,0.2)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  check: {
    width: 92,
    height: 92,
    borderRadius: 99,
    backgroundColor: palette.verde,
    alignItems: 'center',
    justifyContent: 'center',
  },
  wordmark: { height: 26, width: 90 },
  okTitle: { fontFamily: fonts.extrabold, fontSize: 28, letterSpacing: -0.84, color: palette.blanco, textAlign: 'center' },
  okText: { fontFamily: fonts.regular, fontSize: 15, lineHeight: 22, color: '#DFE5FF', textAlign: 'center' },
  okStrong: { fontFamily: fonts.bold, color: palette.blanco },
  okSmall: { fontFamily: fonts.regular, fontSize: 14, color: '#E2E9FF', textAlign: 'center' },
  okButtons: { flexDirection: 'row', gap: 8, marginTop: 12 },
  root: { flex: 1, backgroundColor: palette.fondo },
  body: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12, paddingHorizontal: 28 },
  icon: { width: 84, height: 84, borderRadius: 99, alignItems: 'center', justifyContent: 'center' },
  title: { fontFamily: fonts.extrabold, fontSize: 22, letterSpacing: -0.44, color: palette.tinta, textAlign: 'center' },
  text: { fontFamily: fonts.regular, fontSize: 14, lineHeight: 21, color: palette.texto, textAlign: 'center' },
  actions: { padding: 18, gap: 8 },
});
