import { router } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { View } from 'react-native';
import { fieldMessage, messageFor } from '../../api/errors';
import { appApi } from '../../api/endpoints';
import type { Bank } from '../../api/types';
import { useAuth } from '../../auth/AuthProvider';
import { BankPicker } from '../../components/BankPicker';
import { Steps } from '../../components/Steps';
import { Banner, Button, Card, Field, OrangeHeader, Screen } from '../../components/ui';
import {
  isValidCedula,
  isValidPhone,
  maskPhone,
  normalizeCedula,
  normalizePhone,
  phoneError,
} from '../../lib/validators';
import { confirmSensitiveAction } from '../../security/device';
import { colors, space } from '../../theme';

/** También se usa desde Perfil para actualizar los datos de cobro (?edit=1). */
export default function Payout() {
  const { profile, refreshProfile } = useAuth();
  const editing = !!profile?.payout_registered;
  const [banks, setBanks] = useState<Bank[]>([]);
  const [bank, setBank] = useState<Bank | null>(null);
  const [phone, setPhone] = useState('');
  const [cedula, setCedula] = useState(profile?.national_id ?? '');
  const [currentPassword, setCurrentPassword] = useState('');
  const [errors, setErrors] = useState<Record<string, string | null | undefined>>({});
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Lo ya registrado: si se reenvían los mismos datos, el servidor no pide contraseña (§6.3).
  const [saved, setSaved] = useState<{ bank_code: string; phone: string; national_id: string } | null>(null);
  // Banco guardado que ya no está en la lista oficial (p. ej. el BOD 0116; QA C5): se avisa y se pide otro.
  const [retiredBank, setRetiredBank] = useState<string | null>(null);
  const [phoneTouched, setPhoneTouched] = useState(false);
  const phoneProblem = phoneError(phone);

  const loadCurrent = useCallback(async (list: Bank[]) => {
    try {
      const current = await appApi.payoutAccount();
      if (current.phone) setPhone(maskPhone(current.phone));
      if (current.national_id) setCedula(current.national_id);
      if (current.bank_code) {
        const found = list.find((x) => x.code === current.bank_code) ?? null;
        setBank(found);
        setRetiredBank(found ? null : current.bank_code);
      }
      if (current.registered && current.bank_code && current.phone && current.national_id)
        setSaved({ bank_code: current.bank_code, phone: current.phone, national_id: current.national_id });
    } catch {
      // Sin cuenta registrada aún: formulario vacío, no es un error.
    }
  }, []);

  useEffect(() => {
    appApi
      .banks()
      .then(async (b) => {
        setBanks(b);
        await loadCurrent(b);
      })
      .catch((e) => setError(messageFor(e)));
  }, [loadCurrent]);

  const submit = async () => {
    const errs: Record<string, string | null | undefined> = {
      bank: bank ? null : 'Selecciona un banco.',
      phone: phoneProblem ?? null,
      cedula: isValidCedula(cedula) ? null : 'Formato: V12345678.',
    };
    if (!errs.cedula && profile?.national_id && normalizeCedula(cedula) !== normalizeCedula(profile.national_id)) {
      errs.cedula = 'Debe ser tu propia cédula.';
    }
    // Cambiar a dónde llegan los créditos es la operación que un ladrón de sesión querría hacer:
    // el servidor pide la contraseña actual (solo en un cambio REAL) y aquí además la biometría/PIN.
    const changed =
      !!saved &&
      (saved.bank_code !== bank?.code ||
        normalizePhone(saved.phone) !== normalizePhone(phone) ||
        normalizeCedula(saved.national_id) !== normalizeCedula(cedula));
    if (editing && changed && !currentPassword) errs.currentPassword = 'Escribe tu contraseña actual.';
    setPhoneTouched(true);
    setErrors(errs);
    if (Object.values(errs).some(Boolean)) return;
    setError(null);
    if (editing && !changed) {
      router.replace('/profile');
      return;
    }
    if (editing) {
      const check = await confirmSensitiveAction('Confirma el cambio de tus datos de cobro');
      if (!check.ok) return setError(check.message);
    }
    setLoading(true);
    try {
      await appApi.savePayoutAccount({
        bank_code: bank!.code,
        phone: normalizePhone(phone),
        national_id: normalizeCedula(cedula),
        ...(editing ? { current_password: currentPassword } : {}),
      });
      setCurrentPassword('');
      await refreshProfile();
      router.replace(editing ? '/profile' : '/');
    } catch (e) {
      // Errores por campo del servidor (§6.3); la cédula ajena llega como business_rule_violation.
      const fields = {
        bank: fieldMessage(e, 'bank_code'),
        phone: fieldMessage(e, 'phone'),
        cedula: fieldMessage(e, 'national_id'),
        currentPassword: fieldMessage(e, 'current_password', {
          current_password_required: 'Escribe tu contraseña actual.',
          invalid_current_password: 'La contraseña no es correcta.',
        }),
      };
      if (Object.values(fields).some(Boolean)) setErrors((prev) => ({ ...prev, ...fields }));
      else setError(messageFor(e));
    } finally {
      setLoading(false);
    }
  };

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <OrangeHeader title="¿Dónde quieres cobrar?" back={editing} subtitle="Tu pago móvil para recibir los créditos">
        {!editing ? <Steps current={2} /> : null}
      </OrangeHeader>
      <Screen edges={[]}>
        {error ? (
          <View style={{ marginBottom: space.md }}>
            <Banner tone="error" message={error} />
          </View>
        ) : null}
        <Card>
          {retiredBank && !bank ? (
            <View style={{ marginBottom: space.md }}>
              <Banner
                tone="warning"
                message={`Tu banco registrado (${retiredBank}) ya no está disponible. Elige otro banco para seguir cobrando.`}
              />
            </View>
          ) : null}
          <BankPicker
            banks={banks}
            value={bank}
            onChange={(b) => {
              setBank(b);
              setErrors((prev) => ({ ...prev, bank: null }));
            }}
            error={errors.bank}
          />
          <Field
            label="Teléfono de pago móvil"
            icon="phone-portrait-outline"
            placeholder="0414-1234567"
            keyboardType="phone-pad"
            maxLength={12}
            value={phone}
            onChangeText={(v) => {
              setPhone(maskPhone(v));
              if (v.replace(/D/g, '').length >= 11) setPhoneTouched(true);
            }}
            onBlur={() => setPhoneTouched(true)}
            // El error queda visible mientras el número siga mal (QA C6/M8)
            error={errors.phone && !phoneProblem ? null : phoneTouched ? phoneProblem : errors.phone}
          />
          <Field
            label="Cédula"
            icon="card-outline"
            placeholder="V12345678"
            autoCapitalize="characters"
            value={cedula}
            onChangeText={setCedula}
            // Debe ser la cédula que cargó RRHH: se precarga del perfil y no se edita (§6.3).
            editable={!profile?.national_id}
            error={errors.cedula}
            hint="Es tu cédula registrada: el pago móvil tiene que estar a tu nombre."
          />
          {editing ? (
            <Field
              label="Contraseña actual"
              icon="lock-closed-outline"
              placeholder="••••••••"
              secure
              autoComplete="password"
              value={currentPassword}
              onChangeText={setCurrentPassword}
              error={errors.currentPassword}
              hint="Solo si cambias algún dato. Te avisaremos por correo."
            />
          ) : null}
          {editing ? (
            <View style={{ marginBottom: space.md }}>
              <Banner
                tone="warning"
                message="Por seguridad, después de un cambio no podrás recibir un desembolso en esta cuenta durante las próximas 24 horas."
              />
            </View>
          ) : null}
          <Button
            title={editing ? 'Guardar cambios' : 'Guardar y empezar'}
            onPress={submit}
            loading={loading}
            // No se habilita mientras el teléfono o el banco no sean válidos (QA C6/M8)
            disabled={!bank || !isValidPhone(phone)}
          />
        </Card>
        <View style={{ marginTop: space.md }}>
          <Banner
            tone="info"
            message="Si también eres cliente de Banco Activo, recibes el dinero al instante por P2P."
          />
        </View>
      </Screen>
    </View>
  );
}
