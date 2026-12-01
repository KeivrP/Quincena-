import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Alert, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { messageFor } from '../api/errors';
import { appApi } from '../api/endpoints';
import type { DeviceSession } from '../api/types';
import { Toast, useToast } from '../components/rial';
import { InfoNote, PillButton, RialMark, ScreenTitle, partStyles } from '../components/rial/pagar/parts';
import { formatInstantDateTime } from '../lib/validators';
import { fonts, palette } from '../theme';

/** "RialMedio/1.2.0 (Android 14; SM-A145M)" → "Android 14 · SM-A145M". */
function deviceName(ua: string | null): string {
  if (!ua) return 'Dispositivo sin nombre';
  const m = ua.match(/\(([^)]+)\)/);
  return m ? m[1].replace(/;\s*/g, ' · ') : ua;
}

/**
 * Dispositivos con la sesión abierta (guía §4.8). Solo existe «cerrar todas las demás»: no hay
 * cierre de una sesión suelta. `last_seen_at` se actualiza al entrar y en cada renovación.
 */
export default function Sessions() {
  const toast = useToast();
  const [items, setItems] = useState<DeviceSession[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [revoking, setRevoking] = useState(false);

  const load = useCallback(async () => {
    try {
      setItems(await appApi.sessions());
      setError(null);
    } catch (e) {
      setError(messageFor(e));
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    appApi
      .sessions()
      .then((list) => {
        if (!cancelled) setItems(list);
      })
      .catch((e) => {
        if (!cancelled) setError(messageFor(e));
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const revoke = async () => {
    setRevoking(true);
    try {
      const { revoked_count } = await appApi.revokeOtherSessions();
      toast.show(
        revoked_count
          ? `Cerramos tu sesión en ${revoked_count} ${revoked_count === 1 ? 'teléfono' : 'teléfonos'}`
          : 'No había sesiones en otros teléfonos',
      );
      await load();
    } catch (e) {
      setError(messageFor(e));
    } finally {
      setRevoking(false);
    }
  };

  const confirmRevoke = () =>
    Alert.alert('Cerrar sesión en los demás', 'Tu cuenta se cierra en todos los otros teléfonos. Este sigue abierto.', [
      { text: 'Cancelar', style: 'cancel' },
      { text: 'Cerrar sesiones', style: 'destructive', onPress: () => void revoke() },
    ]);

  const others = items?.filter((s) => !s.is_current).length ?? 0;
  const sorted = items ? [...items].sort((a, b) => Number(b.is_current) - Number(a.is_current)) : null;

  return (
    <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
      <ScrollView contentContainerStyle={partStyles.screen}>
        <RialMark />
        <ScreenTitle title="Dispositivos conectados" />
        <Text style={styles.small}>Dónde está abierta tu cuenta de Rial ½.</Text>

        {error ? <InfoNote tone="error">{error}</InfoNote> : null}
        {!items && !error ? <ActivityIndicator color={palette.azul} style={{ marginTop: 32 }} /> : null}

        {sorted ? (
          <View style={styles.block}>
            {sorted.map((s, k) => (
              <View key={s.family_id} style={[styles.row, k < sorted.length - 1 && styles.line]}>
                <View style={{ flex: 1, gap: 2 }}>
                  <Text style={styles.name}>{deviceName(s.user_agent)}</Text>
                  <Text style={styles.small}>
                    Activo el {formatInstantDateTime(s.last_seen_at)}
                    {s.ip ? ` · IP ${s.ip}` : ''}
                  </Text>
                </View>
                {s.is_current ? (
                  <View style={styles.chip}>
                    <Text style={styles.chipText}>Este teléfono</Text>
                  </View>
                ) : null}
              </View>
            ))}
          </View>
        ) : null}

        {items ? (
          <PillButton
            title="Cerrar sesión en los demás"
            variant="outline"
            height={48}
            disabled={others === 0}
            loading={revoking}
            onPress={confirmRevoke}
          />
        ) : null}
        <Text style={styles.small}>Si no reconoces un teléfono, cierra las demás sesiones y cambia tu contraseña.</Text>
      </ScrollView>
      <Toast message={toast.message} />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: palette.fondo },
  small: { fontFamily: fonts.regular, fontSize: 12.5, lineHeight: 17.5, color: palette.texto },
  block: { borderRadius: 20, backgroundColor: palette.blanco, paddingHorizontal: 16 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 14 },
  line: { borderBottomWidth: 1, borderBottomColor: '#EEF0F4' },
  name: { fontFamily: fonts.bold, fontSize: 14, color: palette.tinta },
  chip: { paddingHorizontal: 9, paddingVertical: 3, borderRadius: 999, backgroundColor: palette.azulSuave },
  chipText: { fontFamily: fonts.extrabold, fontSize: 12, color: palette.azul },
});
