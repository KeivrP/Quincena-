import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { appApi } from '../../api/endpoints';
import type { Bank, PayoutAccountItem } from '../../api/types';
import { useAuth } from '../../auth/AuthProvider';
import { BankField } from '../../components/rial/pagar/BankSheet';
import { formatCedula, joinPhone } from '../../components/rial/pagar/logic';
import { InfoNote, PillButton, RialMark, ScreenTitle, partStyles } from '../../components/rial/pagar/parts';
import { accountErrorView } from '../../components/rial/perfil/logic';
import { PasswordInput } from '../../components/rial/perfil/PasswordSheet';
import { PhoneField } from '../../components/rial/perfil/PhoneField';
import { confirmSensitiveAction } from '../../security/device';
import { fonts, palette } from '../../theme';

/**
 * Agregar una cuenta de pago móvil (guía Rial §5): banco, operadora y 7 dígitos, siempre a nombre
 * de la cédula del trabajador. La primera no pide contraseña y queda principal; las demás piden la
 * contraseña. Máximo 3.
 */
export default function AddAccount() {
  const { profile, refreshProfile } = useAuth();
  const [accounts, setAccounts] = useState<PayoutAccountItem[] | null>(null);
  const [banks, setBanks] = useState<Bank[]>([]);
  const [bank, setBank] = useState<string | null>(null);
  const [prefix, setPrefix] = useState('0414');
  const [digits, setDigits] = useState('');
  const [primary, setPrimary] = useState(false);
  const [password, setPassword] = useState('');
  const [errors, setErrors] = useState<{ bank?: string; phone?: string; password?: string }>({});
  const [message, setMessage] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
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
      .banks()
      .then((b) => {
        if (!cancelled) setBanks(b);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, []);

  const first = accounts !== null && accounts.length === 0;
  const full = accounts !== null && accounts.length >= 3;
  const ready = !!bank && digits.length === 7 && (first || password.length > 0);

  const save = async () => {
    const next = {
      bank: bank ? undefined : 'Elige el banco de tu pago móvil.',
      phone: digits.length === 7 ? undefined : 'Escribe los 7 dígitos.',
      password: first || password ? undefined : 'Escribe tu contraseña.',
    };
    setErrors(next);
    setMessage(null);
    if (next.bank || next.phone || next.password || !profile) return;
    // Cambia a dónde puede ir el dinero: sin root y con la huella o el PIN del teléfono
    const check = await confirmSensitiveAction('Confirma la cuenta nueva');
    if (!check.ok) return setMessage(check.message);
    setSaving(true);
    try {
      await appApi.addPayoutAccount({
        bank_code: bank!,
        phone: joinPhone(prefix, digits),
        national_id: profile.national_id,
        make_primary: first || primary,
        ...(first ? {} : { current_password: password }),
      });
      refreshProfile().catch(() => undefined);
      router.back();
    } catch (e) {
      const v = accountErrorView(e);
      setErrors({
        password: v.password,
        bank: v.field === 'bank' ? v.message : undefined,
        phone: v.field === 'phone' ? v.message : undefined,
      });
      if (!v.password && v.field !== 'bank' && v.field !== 'phone') setMessage(v.message ?? null);
    } finally {
      setSaving(false);
    }
  };

  return (
    <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
      <ScrollView contentContainerStyle={partStyles.screen} keyboardShouldPersistTaps="handled">
        <RialMark />
        <ScreenTitle title="Agregar cuenta de cobro" />
        {accounts === null ? <ActivityIndicator color={palette.azul} style={{ marginTop: 32 }} /> : null}

        {full ? (
          <InfoNote>
            Ya tienes 3 cuentas de pago móvil, el máximo. Elimina una desde tu perfil para agregar otra.
          </InfoNote>
        ) : null}

        {accounts !== null && !full ? (
          <>
            <BankField banks={banks} value={bank} onChange={setBank} error={errors.bank} />
            <PhoneField
              prefix={prefix}
              digits={digits}
              onPrefix={setPrefix}
              onDigits={(d) => {
                setDigits(d);
                if (errors.phone) setErrors((x) => ({ ...x, phone: undefined }));
              }}
              error={errors.phone}
            />
            <View style={{ gap: 6 }}>
              <Text style={styles.label}>Cédula</Text>
              <View style={styles.idBox}>
                <Text style={styles.idValue}>{formatCedula(profile?.national_id)}</Text>
                <Text style={styles.idNote}>A tu nombre</Text>
              </View>
            </View>

            {first ? (
              <InfoNote>Es tu primera cuenta: queda como principal y ahí te llega el dinero de tus créditos.</InfoNote>
            ) : (
              <>
                <Pressable
                  onPress={() => setPrimary((v) => !v)}
                  accessibilityRole="switch"
                  accessibilityState={{ checked: primary }}
                  style={styles.toggleRow}
                >
                  <View style={{ flex: 1, gap: 1 }}>
                    <Text style={styles.toggleTitle}>Usarla como principal</Text>
                    <Text style={styles.small}>Ahí te llega el próximo crédito.</Text>
                  </View>
                  <View style={[styles.track, { backgroundColor: primary ? palette.verde : palette.lineaCampo }]}>
                    <View style={[styles.knob, { left: primary ? 21 : 3 }]} />
                  </View>
                </Pressable>
                {primary ? (
                  <InfoNote tone="warning">
                    Por seguridad, al cambiar tu cuenta principal tu próximo crédito tarda unas horas más en llegar.
                  </InfoNote>
                ) : null}
                <PasswordInput
                  value={password}
                  onChangeText={(v) => {
                    setPassword(v);
                    if (errors.password) setErrors((x) => ({ ...x, password: undefined }));
                  }}
                  error={errors.password}
                />
              </>
            )}

            {message ? <InfoNote tone="error">{message}</InfoNote> : null}

            <PillButton
              title="Agregar cuenta"
              variant="primary"
              disabled={!ready}
              loading={saving}
              onPress={save}
              style={{ marginTop: 'auto' }}
            />
          </>
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: palette.fondo },
  label: { fontFamily: fonts.semibold, fontSize: 13, color: palette.texto },
  idBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    height: 52,
    paddingHorizontal: 14,
    borderRadius: 14,
    borderWidth: 1.5,
    borderColor: palette.linea,
    backgroundColor: palette.fondo,
  },
  idValue: { flex: 1, fontFamily: fonts.regular, fontSize: 14, color: palette.tinta, fontVariant: ['tabular-nums'] },
  idNote: { fontFamily: fonts.bold, fontSize: 12.5, color: palette.texto },
  toggleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 14,
    borderRadius: 16,
    backgroundColor: palette.blanco,
    minHeight: 56,
  },
  toggleTitle: { fontFamily: fonts.bold, fontSize: 14, color: palette.tinta },
  small: { fontFamily: fonts.regular, fontSize: 12.5, color: palette.texto },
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
});
