import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { appApi } from '../../api/endpoints';
import type { DataChangeField, DeviceSession, PayoutAccountItem } from '../../api/types';
import { useAuth } from '../../auth/AuthProvider';
import { Toast, useToast } from '../../components/rial';
import { formatCedula, formatPhoneDisplay, initials } from '../../components/rial/pagar/logic';
import { PillButton, RialMark } from '../../components/rial/pagar/parts';
import { accountErrorView } from '../../components/rial/perfil/logic';
import { PasswordSheet } from '../../components/rial/perfil/PasswordSheet';
import * as biometricLogin from '../../security/biometricLogin';
import { authenticateWithDevice, confirmSensitiveAction } from '../../security/device';
import { fonts, palette } from '../../theme';

/**
 * Perfil (prototipo `INFO.perfil`): datos personales con «Pedir un cambio» a RRHH, dónde recibes tu
 * dinero (hasta 3 cuentas, la principal marcada; se cambia con un toque), huella, contraseña,
 * dispositivos y contrato en un solo lugar, y «Cerrar sesión» separado.
 */
export default function Profile() {
  const { profile, signOut, refreshProfile } = useAuth();
  const toast = useToast();
  const [accounts, setAccounts] = useState<PayoutAccountItem[] | null>(null);
  const [sessions, setSessions] = useState<DeviceSession[] | null>(null);
  const [bioOn, setBioOn] = useState(false);
  const [bioBusy, setBioBusy] = useState(false);
  const [picked, setPicked] = useState<PayoutAccountItem | null>(null);
  const [busy, setBusy] = useState<'confirm' | 'secondary' | null>(null);
  const [sheetError, setSheetError] = useState<string | null>(null);

  useFocusEffect(
    useCallback(() => {
      let cancelled = false;
      appApi
        .payoutAccounts()
        .then((a) => {
          if (!cancelled) setAccounts(a);
        })
        .catch(() => {
          if (!cancelled) setAccounts([]);
        });
      appApi
        .sessions()
        .then((s) => {
          if (!cancelled) setSessions(s);
        })
        .catch(() => undefined);
      biometricLogin
        .isEnabled()
        .then((v) => {
          if (!cancelled) setBioOn(v);
        })
        .catch(() => undefined);
      refreshProfile().catch(() => undefined);
      return () => {
        cancelled = true;
      };
    }, [refreshProfile]),
  );

  const pending = new Set<DataChangeField>(profile?.pending_change_requests ?? []);
  const company = profile?.company_short_name || profile?.company_legal_name || '';
  const bioSupported = biometricLogin.isSupported();

  const toggleBio = async () => {
    if (bioBusy) return;
    setBioBusy(true);
    try {
      if (bioOn) {
        await biometricLogin.disable();
        setBioOn(false);
        toast.show('Ya no entras con huella');
      } else {
        if (!profile?.email) return;
        // Confirmar que es el dueño del teléfono antes de activarla
        if (!(await authenticateWithDevice('Activa la entrada con huella'))) return;
        await biometricLogin.enable(profile.email);
        setBioOn(true);
        toast.show('Listo: la próxima vez entras con tu huella');
      }
    } catch {
      Alert.alert('No pudimos activar la huella', 'Revisa que tu teléfono tenga una huella o rostro registrado.');
    } finally {
      setBioBusy(false);
    }
  };

  const closeSheet = () => {
    setPicked(null);
    setSheetError(null);
    setBusy(null);
  };

  const makePrimary = async (password: string) => {
    if (!picked) return;
    const check = await confirmSensitiveAction('Confirma el cambio de tu cuenta principal');
    if (!check.ok) return setSheetError(check.message);
    setBusy('confirm');
    setSheetError(null);
    try {
      setAccounts(await appApi.makePrimaryPayoutAccount(picked.id, password));
      closeSheet();
      toast.show('Cuenta principal cambiada');
      refreshProfile().catch(() => undefined);
    } catch (e) {
      const v = accountErrorView(e);
      setSheetError(v.password ?? v.message ?? null);
      setBusy(null);
    }
  };

  const remove = async (password: string) => {
    if (!picked) return;
    setSheetError(null);
    // Igual que cambiar la principal: sin root y con la confirmación del teléfono
    const check = await confirmSensitiveAction('Confirma que quieres eliminar esta cuenta');
    if (!check.ok) return setSheetError(check.message);
    setBusy('secondary');
    try {
      setAccounts(await appApi.removePayoutAccount(picked.id, password));
      closeSheet();
      toast.show('Cuenta eliminada');
    } catch (e) {
      const v = accountErrorView(e);
      setSheetError(v.password ?? v.message ?? null);
      setBusy(null);
    }
  };

  const confirmLogout = () =>
    Alert.alert('Cerrar sesión', bioOn ? 'La próxima vez puedes entrar con tu huella.' : '¿Quieres salir de Rial ½?', [
      { text: 'Cancelar', style: 'cancel' },
      { text: 'Cerrar sesión', style: 'destructive', onPress: () => void signOut() },
    ]);

  const confirmForget = () =>
    Alert.alert(
      'Cerrar sesión en este teléfono',
      'Se cierra tu sesión y se borra la entrada con huella. Para volver a entrar necesitarás tu correo y contraseña.',
      [
        { text: 'Cancelar', style: 'cancel' },
        {
          text: 'Cerrar sesión',
          style: 'destructive',
          onPress: async () => {
            // Cierre completo: revoca la sesión en el servidor, apaga la huella y borra la marca guardada
            await signOut({ forget: true });
          },
        },
      ],
    );

  const others = sessions?.filter((s) => !s.is_current).length ?? 0;
  const deviceSub = sessions
    ? others
      ? `Este teléfono y ${others} más`
      : '1 teléfono'
    : 'Dónde está abierta tu cuenta';

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <ScrollView contentContainerStyle={styles.content}>
        <RialMark height={20} />

        <LinearGradient
          colors={[palette.azul, palette.azulProfundo]}
          start={{ x: 0, y: 0 }}
          end={{ x: 0.85, y: 1 }}
          style={styles.head}
        >
          <View style={styles.avatar}>
            <Text style={styles.avatarText}>{initials(profile?.full_name)}</Text>
          </View>
          <View style={{ flex: 1, gap: 2 }}>
            <Text style={styles.name} numberOfLines={2}>
              {profile?.full_name}
            </Text>
            <Text style={styles.line}>Línea de crédito Nómina {company}</Text>
          </View>
          <View style={styles.active}>
            <Text style={styles.activeText}>{profile?.employment_status === 'active' ? 'Activa' : 'Pausada'}</Text>
          </View>
        </LinearGradient>

        <View style={[styles.section, { paddingTop: 6, paddingBottom: 10 }]}>
          <View style={styles.sectionHead}>
            <Text style={styles.sectionTitle}>Datos personales</Text>
            <Pressable onPress={() => router.push('/profile/change-request')} accessibilityRole="button" hitSlop={8}>
              <Text style={styles.link}>Pedir un cambio</Text>
            </Pressable>
          </View>
          <DataRow label="Cédula" value={formatCedula(profile?.national_id)} />
          <DataRow label="Correo" value={profile?.email ?? 'Sin correo'} pending={pending.has('email')} />
          <DataRow
            label="Teléfono"
            value={formatPhoneDisplay(profile?.phone) || 'Sin teléfono'}
            pending={pending.has('phone')}
            last
          />
          {pending.has('full_name') ? (
            <Text style={styles.small}>Pediste cambiar tu nombre. RRHH lo está revisando.</Text>
          ) : null}
          <Text style={[styles.small, { paddingTop: 8 }]}>
            Tus datos vienen de la nómina de tu empresa. Para cambiarlos, RRHH los verifica.
          </Text>
        </View>

        <View style={[styles.section, { gap: 8, paddingVertical: 14 }]}>
          <View style={styles.sectionHead}>
            <View style={{ flex: 1 }}>
              <Text style={styles.sectionTitle}>Dónde recibes tu dinero</Text>
              <Text style={styles.small}>Tus cuentas de pago móvil</Text>
            </View>
            {accounts && accounts.length < 3 ? (
              <Pressable
                onPress={() => router.push('/profile/add-account')}
                accessibilityRole="button"
                accessibilityLabel="Agregar una cuenta de pago móvil"
                style={styles.add}
              >
                <Text style={styles.addText}>+ Agregar</Text>
              </Pressable>
            ) : null}
          </View>
          {!accounts ? <ActivityIndicator color={palette.azul} /> : null}
          {accounts?.map((a) => (
            <Pressable
              key={a.id}
              onPress={() => {
                if (a.is_primary) toast.show('Esta ya es tu cuenta principal');
                else setPicked(a);
              }}
              accessibilityRole="button"
              accessibilityLabel={`${a.bank_name}, ${formatPhoneDisplay(a.phone)}${a.is_primary ? ', principal' : ', tocar para usarla o eliminarla'}`}
              style={[
                styles.account,
                {
                  borderColor: a.is_primary ? palette.azul : 'transparent',
                  backgroundColor: a.is_primary ? '#F5F8FF' : palette.fondo,
                },
              ]}
            >
              <View style={styles.code}>
                <Text style={styles.codeText}>{a.bank_code}</Text>
              </View>
              <View style={{ flex: 1, gap: 1 }}>
                <Text style={styles.bank} numberOfLines={1}>
                  {a.bank_name}
                </Text>
                <Text style={styles.small}>{formatPhoneDisplay(a.phone)} · a tu nombre</Text>
              </View>
              <View style={[styles.chip, { backgroundColor: a.is_primary ? palette.azul : palette.blanco }]}>
                <Text style={[styles.chipText, { color: a.is_primary ? palette.blanco : palette.azul }]}>
                  {a.is_primary ? 'Principal' : 'Usar'}
                </Text>
              </View>
            </Pressable>
          ))}
          {accounts && accounts.length > 1 ? (
            <Text style={styles.small}>Toca una cuenta para usarla como principal.</Text>
          ) : null}
          {accounts && accounts.length === 0 ? (
            <Text style={styles.small}>Todavía no tienes una cuenta para recibir tu dinero.</Text>
          ) : null}
        </View>

        <View style={[styles.section, { paddingVertical: 4 }]}>
          <Pressable
            onPress={bioSupported ? toggleBio : undefined}
            disabled={!bioSupported || bioBusy}
            accessibilityRole="switch"
            accessibilityState={{ checked: bioOn, disabled: !bioSupported }}
            accessibilityLabel="Entrar con huella"
            style={[styles.item, styles.itemLine]}
          >
            <View style={{ flex: 1, gap: 1 }}>
              <Text style={styles.itemTitle}>Entrar con huella</Text>
              <Text style={styles.small}>
                {bioSupported
                  ? 'También para ver tu saldo y firmar'
                  : 'Tu teléfono no tiene huella o rostro registrado'}
              </Text>
            </View>
            <View style={[styles.track, { backgroundColor: bioOn ? palette.verde : palette.lineaCampo }]}>
              <View style={[styles.knob, { left: bioOn ? 21 : 3 }]} />
            </View>
          </Pressable>
          <Item
            title="Cambiar contraseña"
            sub="La de tu cuenta Rial ½"
            onPress={() => router.push('/change-password')}
          />
          <Item title="Dispositivos conectados" sub={deviceSub} onPress={() => router.push('/sessions')} />
          <Item
            title="Contrato marco"
            sub={profile?.credit_agreement_signed ? 'Firmado · Ver PDF' : 'Pendiente de firma'}
            onPress={() => router.push('/onboarding/contract')}
          />
          <Item
            title="Extra-créditos"
            sub="Montos por encima de tu cupo"
            onPress={() => router.push('/extra-credit')}
          />
          <Item
            title="Ayuda"
            sub="Tu RRHH te atiende"
            last
            onPress={() =>
              Alert.alert(
                'Ayuda',
                `Para dudas sobre tu línea o tus pagos, escribe a RRHH de ${company || 'tu empresa'}.`,
              )
            }
          />
        </View>

        <PillButton title="Cerrar sesión" variant="danger" height={48} onPress={confirmLogout} />
        {/* Solo con la huella activada hay diferencia: «Cerrar sesión» deja la entrada con huella lista. */}
        {bioOn ? (
          <Pressable onPress={confirmForget} accessibilityRole="button" hitSlop={8} style={{ alignSelf: 'center' }}>
            <Text style={styles.forget}>Cerrar sesión en este teléfono</Text>
          </Pressable>
        ) : null}
      </ScrollView>

      <PasswordSheet
        visible={!!picked}
        onClose={closeSheet}
        title={picked ? `${picked.bank_name} · ${formatPhoneDisplay(picked.phone)}` : ''}
        description="Si la usas como principal, ahí te llega el próximo crédito. Por seguridad, ese desembolso tarda unas horas más."
        confirmLabel="Usar como principal"
        onConfirm={(p) => void makePrimary(p)}
        secondaryLabel="Eliminar esta cuenta"
        onSecondary={(p) => void remove(p)}
        busy={busy}
        error={sheetError}
      />
      <Toast message={toast.message} />
    </SafeAreaView>
  );
}

function DataRow({ label, value, pending, last }: { label: string; value: string; pending?: boolean; last?: boolean }) {
  return (
    <View style={[styles.data, !last && styles.itemLine]}>
      <View style={{ flex: 1, gap: 1 }}>
        <Text style={styles.small}>{label}</Text>
        <Text style={styles.dataValue}>{value}</Text>
      </View>
      {pending ? (
        <View style={[styles.chip, { backgroundColor: palette.naranjaSuave }]}>
          <Text style={[styles.chipText, { color: palette.naranjaOscuro }]}>Cambio en revisión</Text>
        </View>
      ) : null}
    </View>
  );
}

function Item({ title, sub, onPress, last }: { title: string; sub: string; onPress: () => void; last?: boolean }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" style={[styles.item, !last && styles.itemLine]}>
      <View style={{ flex: 1, gap: 1 }}>
        <Text style={styles.itemTitle}>{title}</Text>
        <Text style={styles.small}>{sub}</Text>
      </View>
      <Ionicons name="chevron-forward" size={18} color={palette.apagado} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: palette.fondo },
  content: { gap: 12, paddingHorizontal: 16, paddingTop: 6, paddingBottom: 28 },
  head: { flexDirection: 'row', alignItems: 'center', gap: 14, padding: 16, borderRadius: 22 },
  avatar: {
    width: 56,
    height: 56,
    borderRadius: 99,
    backgroundColor: palette.blanco,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: { fontFamily: fonts.extrabold, fontSize: 20, color: palette.azul },
  name: { fontFamily: fonts.bold, fontSize: 18, color: palette.blanco },
  line: { fontFamily: fonts.regular, fontSize: 13, color: '#E2E9FF' },
  active: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999, backgroundColor: 'rgba(30,199,149,0.25)' },
  activeText: { fontFamily: fonts.extrabold, fontSize: 12.5, color: '#7CF7D2' },
  section: { paddingHorizontal: 16, borderRadius: 20, backgroundColor: palette.blanco },
  sectionHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    paddingTop: 8,
    paddingBottom: 2,
  },
  sectionTitle: { fontFamily: fonts.bold, fontSize: 14, color: palette.tinta },
  link: { fontFamily: fonts.extrabold, fontSize: 13, color: palette.azul },
  small: { fontFamily: fonts.regular, fontSize: 12.5, lineHeight: 17.5, color: palette.texto },
  data: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 10 },
  dataValue: { fontFamily: fonts.bold, fontSize: 14, color: palette.tinta, fontVariant: ['tabular-nums'] },
  add: {
    height: 32,
    paddingHorizontal: 12,
    borderRadius: 999,
    borderWidth: 1.5,
    borderColor: palette.lineaCampo,
    justifyContent: 'center',
  },
  addText: { fontFamily: fonts.extrabold, fontSize: 13, color: palette.tinta },
  account: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 12, borderRadius: 16, borderWidth: 2 },
  code: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: palette.tinta,
    alignItems: 'center',
    justifyContent: 'center',
  },
  codeText: { fontFamily: fonts.extrabold, fontSize: 12.5, color: palette.blanco, fontVariant: ['tabular-nums'] },
  bank: { fontFamily: fonts.bold, fontSize: 14, color: palette.tinta },
  chip: { paddingHorizontal: 9, paddingVertical: 3, borderRadius: 999 },
  chipText: { fontFamily: fonts.extrabold, fontSize: 12 },
  item: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    paddingVertical: 14,
    minHeight: 48,
  },
  itemLine: { borderBottomWidth: 1, borderBottomColor: '#EEF0F4' },
  itemTitle: { fontFamily: fonts.bold, fontSize: 14, color: palette.tinta },
  chev: { color: '#9AA3B5', fontSize: 18 },
  track: { width: 46, height: 28, borderRadius: 99 },
  knob: {
    position: 'absolute',
    top: 3,
    width: 22,
    height: 22,
    borderRadius: 99,
    backgroundColor: palette.blanco,
    shadowColor: palette.tinta,
    shadowOpacity: 0.2,
    shadowRadius: 4,
    shadowOffset: { width: 0, height: 2 },
    elevation: 2,
  },
  forget: { fontFamily: fonts.bold, fontSize: 13, color: palette.texto, textDecorationLine: 'underline' },
});
