import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { fieldMessage, messageFor } from '../../api/errors';
import { appApi } from '../../api/endpoints';
import type { Bank } from '../../api/types';
import { useAuth } from '../../auth/AuthProvider';
import { confirmHaptic } from '../../components/rial';
import { InlineError } from '../../components/rial/entrada/AuthForms';
import {
  BankSheet,
  cleanTel7,
  composePhone,
  EntryField,
  formatCedula,
  formatTel7,
  OPERATORS,
  phoneHint,
  phoneMark,
  PillButton,
  splitPhone,
  StepHeader,
} from '../../components/rial/entrada';
import { normalizeCedula } from '../../lib/validators';
import { isDeviceCompromised, ROOTED_MESSAGE } from '../../security/device';
import { fonts, palette } from '../../theme';

/**
 * Paso 3 de 3, «¿Dónde recibes tu dinero?» (INFO.reg): banco con buscador (lista del servidor, sin el
 * BOD; decisión D6), operadora a un toque más 7 dígitos (no se puede guardar un teléfono inválido;
 * informe de QA C6/M8) y la cédula del propio trabajador, de solo lectura. Es la PRIMERA cuenta de
 * cobro: no pide contraseña y queda como principal (`POST /app/payout-accounts`). Las demás cuentas
 * se manejan desde Perfil.
 */
export default function PayoutStep() {
  const insets = useSafeAreaInsets();
  const { profile, refreshProfile } = useAuth();
  const initial = splitPhone(profile?.phone);
  const [banks, setBanks] = useState<Bank[]>([]);
  const [bank, setBank] = useState<Bank | null>(null);
  const [prefix, setPrefix] = useState(initial.prefix);
  const [tel, setTel] = useState(initial.tel);
  const [picking, setPicking] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fields, setFields] = useState<{ bank?: string; phone?: string }>({});

  // Si ya registró su cuenta (volvió atrás o reabrió la app), no hay nada que hacer aquí.
  useEffect(() => {
    if (profile?.payout_registered) router.replace('/');
  }, [profile?.payout_registered]);

  useEffect(() => {
    appApi
      .banks()
      .then(setBanks)
      .catch((e) => setError(messageFor(e)));
  }, []);

  const phone = composePhone(prefix, tel);
  const ready = !!bank && !!phone && !!profile?.national_id;
  const mark = phoneMark(tel);

  const save = async () => {
    if (!ready || !bank || !phone || !profile) return;
    setError(null);
    setFields({});
    if (await isDeviceCompromised()) return setError(ROOTED_MESSAGE);
    setSaving(true);
    try {
      await appApi.addPayoutAccount({
        bank_code: bank.code,
        phone,
        national_id: normalizeCedula(profile.national_id),
        make_primary: true,
      });
      confirmHaptic();
      await refreshProfile();
      router.replace('/onboarding/ready');
    } catch (e) {
      const bankMsg = fieldMessage(e, 'bank_code');
      const phoneMsg = fieldMessage(e, 'phone');
      if (bankMsg || phoneMsg) setFields({ bank: bankMsg, phone: phoneMsg });
      else setError(messageFor(e));
    } finally {
      setSaving(false);
    }
  };

  return (
    <View style={{ flex: 1, backgroundColor: palette.fondo }}>
      <StepHeader step={3} />
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView
          contentContainerStyle={[styles.body, { paddingBottom: insets.bottom + 18 }]}
          keyboardShouldPersistTaps="handled"
        >
          {error ? <InlineError message={error} /> : null}

          <View style={styles.group}>
            <Text style={styles.label}>Banco</Text>
            <Pressable
              onPress={() => setPicking(true)}
              accessibilityRole="button"
              accessibilityLabel={bank ? `Banco: ${bank.name}` : 'Elige tu banco'}
              style={[styles.box, fields.bank ? { borderColor: palette.rojo } : null]}
            >
              <Ionicons name="business-outline" size={17} color={palette.apagado} />
              <Text style={[styles.bankText, bank ? styles.bankOn : null]} numberOfLines={1}>
                {bank ? `${bank.name} (${bank.code})` : 'Elige tu banco'}
              </Text>
              <Ionicons name="chevron-down" size={17} color={palette.apagado} />
            </Pressable>
            {fields.bank ? <Text style={styles.fieldError}>{fields.bank}</Text> : null}
          </View>

          <View style={styles.group}>
            <Text style={styles.label}>Teléfono de pago móvil</Text>
            <View style={styles.operators} accessibilityRole="radiogroup" accessibilityLabel="Operadora">
              {OPERATORS.map((op) => {
                const on = op === prefix;
                return (
                  <Pressable
                    key={op}
                    onPress={() => setPrefix(op)}
                    accessibilityRole="radio"
                    accessibilityState={{ checked: on }}
                    style={[styles.operator, on && styles.operatorOn]}
                  >
                    <Text style={[styles.operatorText, on && { color: palette.azul }]}>{op}</Text>
                  </Pressable>
                );
              })}
            </View>
            <View
              style={[
                styles.box,
                { borderColor: fields.phone ? palette.rojo : tel.length === 7 ? palette.verde : palette.linea },
              ]}
            >
              <Text style={styles.prefix}>{prefix}-</Text>
              <TextInput
                value={formatTel7(tel)}
                onChangeText={(v) => setTel(cleanTel7(v))}
                keyboardType="number-pad"
                inputMode="numeric"
                maxLength={8}
                placeholder="000.0000"
                placeholderTextColor="#9AA2B4"
                accessibilityLabel="Teléfono de pago móvil, 7 dígitos"
                style={styles.telInput}
              />
              {mark ? (
                <Text style={[styles.mark, { color: tel.length === 7 ? palette.verdeOscuro : palette.naranjaOscuro }]}>
                  {mark}
                </Text>
              ) : null}
            </View>
            <Text style={fields.phone ? styles.fieldError : styles.hint}>{fields.phone ?? phoneHint(prefix, tel)}</Text>
          </View>

          <EntryField
            label="Cédula"
            icon="card-outline"
            readOnly
            value={formatCedula(profile?.national_id)}
            right={<Text style={styles.own}>A tu nombre</Text>}
          />

          <View style={styles.info}>
            <Text style={styles.infoMark}>i</Text>
            <Text style={styles.infoText}>
              Si también eres cliente de Banco Activo, recibes el dinero al instante por P2P.
            </Text>
          </View>

          <PillButton
            title="Guardar y empezar"
            disabled={!ready}
            loading={saving}
            onPress={save}
            style={{ marginTop: 'auto' }}
          />
        </ScrollView>
      </KeyboardAvoidingView>

      <BankSheet
        visible={picking}
        banks={banks}
        selected={bank?.code ?? null}
        onClose={() => setPicking(false)}
        onPick={(b) => {
          setBank(b);
          setFields((f) => ({ ...f, bank: undefined }));
          setPicking(false);
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  body: { flexGrow: 1, gap: 12, paddingTop: 14, paddingHorizontal: 16 },
  group: { gap: 6 },
  label: { fontFamily: fonts.semibold, fontSize: 13, color: palette.texto },
  box: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    height: 52,
    paddingHorizontal: 14,
    borderRadius: 14,
    borderWidth: 1.5,
    borderColor: palette.linea,
    backgroundColor: palette.blanco,
  },
  bankText: { flex: 1, fontFamily: fonts.regular, fontSize: 14, color: palette.apagado },
  bankOn: { fontFamily: fonts.semibold, color: palette.tinta },
  operators: { flexDirection: 'row', gap: 4 },
  operator: {
    flex: 1,
    height: 34,
    borderRadius: 10,
    borderWidth: 1.5,
    borderColor: palette.linea,
    backgroundColor: palette.blanco,
    alignItems: 'center',
    justifyContent: 'center',
  },
  operatorOn: { borderColor: palette.azul, backgroundColor: palette.azulSuave },
  operatorText: { fontFamily: fonts.extrabold, fontSize: 13, color: palette.texto, fontVariant: ['tabular-nums'] },
  prefix: { fontFamily: fonts.extrabold, fontSize: 14, color: palette.azul, fontVariant: ['tabular-nums'] },
  telInput: {
    flex: 1,
    minWidth: 0,
    height: '100%',
    fontFamily: fonts.regular,
    fontSize: 15,
    letterSpacing: 0.6,
    color: palette.tinta,
    fontVariant: ['tabular-nums'],
  },
  mark: { fontFamily: fonts.extrabold, fontSize: 13 },
  hint: { fontFamily: fonts.regular, fontSize: 12.5, color: palette.texto },
  fieldError: { fontFamily: fonts.regular, fontSize: 12.5, color: palette.rojoTexto },
  own: { fontFamily: fonts.bold, fontSize: 12.5, color: palette.texto },
  info: { flexDirection: 'row', gap: 8, padding: 12, borderRadius: 14, backgroundColor: palette.azulSuave },
  infoMark: { fontFamily: fonts.black, fontSize: 13, color: palette.azul },
  infoText: { flex: 1, fontFamily: fonts.regular, fontSize: 13, lineHeight: 19, color: '#333C52' },
});
