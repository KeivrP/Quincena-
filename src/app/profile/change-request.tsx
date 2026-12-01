import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { messageFor } from '../../api/errors';
import { appApi } from '../../api/endpoints';
import type { DataChangeField, DataChangeRequest } from '../../api/types';
import { useAuth } from '../../auth/AuthProvider';
import { Chips, Toast, useToast } from '../../components/rial';
import { formatPhoneDisplay, joinPhone } from '../../components/rial/pagar/logic';
import { InfoNote, PillButton, RialMark, ScreenTitle, partStyles } from '../../components/rial/pagar/parts';
import { changeErrorView, changeValueError, FIELD_LABEL, STATUS_VIEW } from '../../components/rial/perfil/logic';
import { PhoneField } from '../../components/rial/perfil/PhoneField';
import { formatInstantDate } from '../../lib/validators';
import { fonts, palette } from '../../theme';

const FIELDS: DataChangeField[] = ['phone', 'email', 'full_name'];

/**
 * «Pedir un cambio» (guía Rial §6): el trabajador no edita su nombre, teléfono ni correo; pide el
 * cambio y RRHH lo aprueba o lo rechaza. La cédula no se puede cambiar. Una solicitud pendiente por
 * dato.
 */
export default function ChangeRequest() {
  const { profile, refreshProfile } = useAuth();
  const toast = useToast();
  const [field, setField] = useState<DataChangeField>('phone');
  const [text, setText] = useState('');
  const [prefix, setPrefix] = useState('0414');
  const [digits, setDigits] = useState('');
  const [note, setNote] = useState('');
  const [valueError, setValueError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [list, setList] = useState<DataChangeRequest[] | null>(null);
  const [cancelling, setCancelling] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setList(await appApi.dataChangeRequests());
    } catch {
      setList([]);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    appApi
      .dataChangeRequests()
      .then((l) => {
        if (!cancelled) setList(l);
      })
      .catch(() => {
        if (!cancelled) setList([]);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const pendingFields = new Set<DataChangeField>(
    (list ?? []).filter((r) => r.status === 'pending').map((r) => r.field),
  );
  const isPending = pendingFields.has(field);
  const value = field === 'phone' ? (digits.length === 7 ? joinPhone(prefix, digits) : '') : text.trim();
  const current =
    field === 'phone'
      ? formatPhoneDisplay(profile?.phone) || 'Sin teléfono'
      : field === 'email'
        ? (profile?.email ?? 'Sin correo')
        : (profile?.full_name ?? '');

  const pick = (f: DataChangeField) => {
    setField(f);
    setText('');
    setValueError(null);
    setMessage(null);
  };

  const send = async () => {
    setMessage(null);
    const local =
      field === 'phone'
        ? digits.length === 7
          ? undefined
          : 'Escribe los 7 dígitos del número nuevo.'
        : changeValueError(field, text);
    setValueError(local ?? null);
    if (local) return;
    setSending(true);
    try {
      await appApi.requestDataChange(field, value, note.trim() || undefined);
      toast.show('Enviamos tu solicitud a RRHH');
      setText('');
      setDigits('');
      setNote('');
      await load();
      refreshProfile().catch(() => undefined);
    } catch (e) {
      const v = changeErrorView(e);
      setValueError(v.value ?? null);
      setMessage(v.message ?? null);
    } finally {
      setSending(false);
    }
  };

  const cancel = async (id: string) => {
    setCancelling(id);
    try {
      await appApi.cancelDataChange(id);
      toast.show('Retiraste la solicitud');
      await load();
      refreshProfile().catch(() => undefined);
    } catch (e) {
      setMessage(messageFor(e));
      await load();
    } finally {
      setCancelling(null);
    }
  };

  return (
    <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
      <ScrollView contentContainerStyle={partStyles.screen} keyboardShouldPersistTaps="handled">
        <RialMark />
        <ScreenTitle title="Pedir un cambio" />
        <Text style={styles.text}>
          Tus datos vienen de la nómina de tu empresa. Pide el cambio y RRHH lo verifica. La cédula no se puede cambiar.
        </Text>

        <View style={{ gap: 8 }}>
          <Text style={styles.label}>Qué dato quieres cambiar</Text>
          <Chips
            options={FIELDS.map((f) => ({
              key: f,
              label: FIELD_LABEL[f],
              accessibilityLabel: pendingFields.has(f)
                ? `${FIELD_LABEL[f]}, con un cambio en revisión`
                : FIELD_LABEL[f],
            }))}
            value={field}
            onChange={pick}
          />
        </View>

        <View style={styles.block}>
          <Text style={styles.small}>Ahora</Text>
          <Text style={styles.current}>{current}</Text>
        </View>

        {isPending ? (
          <InfoNote tone="warning">
            Ya pediste cambiar tu {FIELD_LABEL[field].toLowerCase()}. Espera a que RRHH responda o retira la solicitud
            de abajo.
          </InfoNote>
        ) : (
          <>
            {field === 'phone' ? (
              <PhoneField
                label="Teléfono nuevo"
                prefix={prefix}
                digits={digits}
                onPrefix={setPrefix}
                onDigits={(d) => {
                  setDigits(d);
                  setValueError(null);
                }}
                error={valueError}
                doneHint={(f) => `RRHH revisará el cambio a ${f}`}
              />
            ) : (
              <View style={{ gap: 6 }}>
                <Text style={styles.label}>{field === 'email' ? 'Correo nuevo' : 'Nombre completo'}</Text>
                <TextInput
                  value={text}
                  onChangeText={(v) => {
                    setText(v);
                    setValueError(null);
                  }}
                  keyboardType={field === 'email' ? 'email-address' : 'default'}
                  autoCapitalize={field === 'email' ? 'none' : 'words'}
                  autoCorrect={false}
                  placeholder={field === 'email' ? 'tu@correo.com' : 'Como aparece en tu cédula'}
                  placeholderTextColor="#B7C3DC"
                  accessibilityLabel={field === 'email' ? 'Correo nuevo' : 'Nombre completo'}
                  style={[styles.input, !!valueError && { borderColor: palette.rojo }]}
                />
                {valueError ? <Text style={styles.error}>{valueError}</Text> : null}
              </View>
            )}
            <View style={{ gap: 6 }}>
              <Text style={styles.label}>Nota para RRHH (opcional)</Text>
              <TextInput
                value={note}
                onChangeText={setNote}
                maxLength={500}
                multiline
                placeholder="Ej. Cambié de línea"
                placeholderTextColor="#B7C3DC"
                accessibilityLabel="Nota para RRHH"
                style={[styles.input, styles.note]}
              />
            </View>
            {message ? <InfoNote tone="error">{message}</InfoNote> : null}
            <PillButton title="Enviar a RRHH" variant="primary" loading={sending} onPress={send} />
          </>
        )}

        <View style={{ gap: 8, marginTop: 6 }}>
          <Text style={styles.sectionTitle}>Tus solicitudes</Text>
          {list === null ? <ActivityIndicator color={palette.azul} /> : null}
          {list && list.length === 0 ? <Text style={styles.small}>Todavía no has pedido ningún cambio.</Text> : null}
          {list && list.length > 0 ? (
            <View style={[styles.block, { paddingVertical: 2 }]}>
              {list.map((r, i) => {
                const st = STATUS_VIEW[r.status];
                const [bg, fg] = {
                  warning: [palette.naranjaSuave, palette.naranjaOscuro],
                  success: [palette.verdeSuave, palette.verdeOscuro],
                  danger: [palette.rojoSuave, palette.rojoTexto],
                  muted: [palette.fondoControl, palette.apagado],
                }[st.tone];
                return (
                  <View key={r.id} style={[styles.req, i < list.length - 1 && styles.reqLine]}>
                    <View style={{ flex: 1, gap: 2 }}>
                      <Text style={styles.reqTitle}>
                        {FIELD_LABEL[r.field]}:{' '}
                        {r.field === 'phone' ? formatPhoneDisplay(r.requested_value) : r.requested_value}
                      </Text>
                      <Text style={styles.small}>
                        Pedido el {formatInstantDate(r.created_at)}
                        {r.status === 'rejected' && r.resolution_note ? `. Motivo: ${r.resolution_note}` : ''}
                      </Text>
                      {r.status === 'pending' ? (
                        <Pressable
                          onPress={() => void cancel(r.id)}
                          disabled={cancelling === r.id}
                          accessibilityRole="button"
                          hitSlop={8}
                        >
                          <Text style={styles.link}>{cancelling === r.id ? 'Retirando…' : 'Retirar solicitud'}</Text>
                        </Pressable>
                      ) : null}
                    </View>
                    <View style={[styles.chip, { backgroundColor: bg }]}>
                      <Text style={[styles.chipText, { color: fg }]}>{st.label}</Text>
                    </View>
                  </View>
                );
              })}
            </View>
          ) : null}
        </View>
      </ScrollView>
      <Toast message={toast.message} />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: palette.fondo },
  text: { fontFamily: fonts.regular, fontSize: 13.5, lineHeight: 19, color: palette.texto },
  label: { fontFamily: fonts.semibold, fontSize: 13, color: palette.texto },
  small: { fontFamily: fonts.regular, fontSize: 12.5, lineHeight: 17.5, color: palette.texto },
  block: { borderRadius: 18, backgroundColor: palette.blanco, paddingHorizontal: 14, paddingVertical: 12, gap: 1 },
  current: { fontFamily: fonts.bold, fontSize: 14, color: palette.tinta, fontVariant: ['tabular-nums'] },
  input: {
    minHeight: 52,
    paddingHorizontal: 14,
    borderRadius: 14,
    borderWidth: 1.5,
    borderColor: palette.linea,
    backgroundColor: palette.blanco,
    fontFamily: fonts.regular,
    fontSize: 15,
    color: palette.tinta,
  },
  note: { minHeight: 80, paddingTop: 14, textAlignVertical: 'top' },
  error: { fontFamily: fonts.semibold, fontSize: 12.5, color: palette.rojoTexto },
  sectionTitle: { fontFamily: fonts.bold, fontSize: 14, color: palette.tinta },
  req: { flexDirection: 'row', alignItems: 'flex-start', gap: 10, paddingVertical: 12 },
  reqLine: { borderBottomWidth: 1, borderBottomColor: '#EEF0F4' },
  reqTitle: { fontFamily: fonts.bold, fontSize: 14, color: palette.tinta },
  link: { fontFamily: fonts.extrabold, fontSize: 13, color: palette.azul, marginTop: 4 },
  chip: { paddingHorizontal: 9, paddingVertical: 3, borderRadius: 999 },
  chipText: { fontFamily: fonts.extrabold, fontSize: 12 },
});
