import { useState } from 'react';
import { Modal, Pressable, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ApiError, fieldMessage, messageFor } from '../api/errors';
import { appApi } from '../api/endpoints';
import { PdfViewer } from '../components/PdfViewer';
import { ReceiptActions } from '../components/ReceiptActions';
import { BackButton, RialMark } from '../components/rial/linea/parts';
import { Banner, Button, Card, Field, Screen, T } from '../components/ui';
import { bytesToPdf, ReceiptError } from '../lib/receipts';
import { Chips } from '../components/rial';
import { monthName } from '../components/rial/linea/model';
import { formatCivilDate, todayInCaracas } from '../lib/validators';
import { colors, fonts, palette, radius, space } from '../theme';

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

/** Mensaje de un error del estado de cuenta (guía de `GET /app/statement`). */
function statementError(e: unknown): string {
  const asOf = fieldMessage(e, 'as_of');
  if (asOf) return 'La fecha de corte no puede ser posterior a hoy.';
  return e instanceof ApiError ? messageFor(e) : 'Revisa tu conexión e inténtalo de nuevo.';
}

/**
 * Estado de cuenta del propio trabajador en PDF (`GET /app/statement`): saldos de hoy o al cierre
 * de un día pasado. El PDF tiene nombre, cédula y saldos: se arma en la caché privada de la app solo
 * cuando el trabajador lo pide, y él decide si lo ve, lo comparte o lo guarda.
 */
/** Hasta cuántos meses atrás se puede pedir el estado de cuenta. */
const MONTHS_BACK = 3;

/** El mismo día, `months` meses antes (si ese mes es más corto, su último día). */
function monthsBefore(date: string, months: number): string {
  const [y, m, d] = date.split('-').map(Number);
  const lastDay = new Date(Date.UTC(y, m - months, 0)).getUTCDate();
  return new Date(Date.UTC(y, m - 1 - months, Math.min(d, lastDay))).toISOString().slice(0, 10);
}

/** Los últimos cierres de mes dentro del límite: [{ date: '2026-11-30', label: 'noviembre' }, …]. */
function monthClosings(today: string, earliest: string): { date: string; label: string }[] {
  const [y, m] = today.split('-').map(Number);
  const out: { date: string; label: string }[] = [];
  for (let k = 1; k <= MONTHS_BACK; k++) {
    const date = new Date(Date.UTC(y, m - k, 0)).toISOString().slice(0, 10);
    if (date >= earliest) out.push({ date, label: monthName(date.slice(0, 7)) });
  }
  return out;
}

export default function Statement() {
  const today = todayInCaracas();
  const earliest = monthsBefore(today, MONTHS_BACK);
  const closings = monthClosings(today, earliest);
  const [mode, setMode] = useState<'today' | 'asOf'>('today');
  const [asOf, setAsOf] = useState(today);
  const [dateError, setDateError] = useState<string | undefined>();
  const [error, setError] = useState<string | null>(null);
  const [viewing, setViewing] = useState<string | null>(null);
  const [opening, setOpening] = useState(false);

  const query = () => {
    if (mode === 'today') return {};
    if (!DATE_RE.test(asOf)) throw new Error('date');
    if (asOf > today) throw new Error('future');
    if (asOf < earliest) throw new Error('old');
    return { as_of: asOf };
  };

  const checkDate = (): boolean => {
    if (mode === 'today') return true;
    const msg = !DATE_RE.test(asOf)
      ? 'Formato AAAA-MM-DD.'
      : asOf > today
        ? 'La fecha de corte no puede ser posterior a hoy.'
        : asOf < earliest
          ? `Solo puedes ver los últimos ${MONTHS_BACK} meses: desde el ${formatCivilDate(earliest)}.`
          : undefined;
    setDateError(msg);
    return !msg;
  };

  const download = async () => {
    const r = await appApi.statement(query());
    const name = r.fileName ?? `estado-de-cuenta-${mode === 'today' ? today : asOf}`;
    return bytesToPdf(r.bytes, name);
  };

  const view = async () => {
    if (!checkDate()) return;
    setOpening(true);
    setError(null);
    try {
      const file = await download();
      setViewing(await file.base64());
    } catch (e) {
      setError(statementError(e));
    } finally {
      setOpening(false);
    }
  };

  const option = (key: 'today' | 'asOf', title: string, text: string) => (
    <Pressable
      onPress={() => setMode(key)}
      style={{
        padding: space.md,
        borderRadius: radius.md,
        borderWidth: 1.5,
        borderColor: mode === key ? colors.primary : colors.border,
        backgroundColor: colors.white,
        marginBottom: space.sm,
      }}
    >
      <T variant="label">{title}</T>
      <T variant="caption" color={colors.textMuted}>
        {text}
      </T>
    </Pressable>
  );

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <SafeAreaView edges={['top']} style={{ paddingHorizontal: 16, paddingTop: 6, gap: 8 }}>
        <RialMark />
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          <BackButton />
          <View style={{ flex: 1 }}>
            <Text style={{ fontFamily: fonts.extrabold, fontSize: 16, color: palette.tinta }}>Estado de cuenta</Text>
            <Text style={{ fontFamily: fonts.regular, fontSize: 12.5, color: palette.texto }}>
              Tus créditos, pagos y saldos en PDF
            </Text>
          </View>
        </View>
      </SafeAreaView>
      <Screen edges={['bottom']}>
        {error ? (
          <View style={{ marginBottom: space.md }}>
            <Banner tone="error" message={error} />
          </View>
        ) : null}
        <Card>
          {option('today', 'Saldos de hoy', `Al ${formatCivilDate(today)}.`)}
          {option(
            'asOf',
            'Al cierre de un día',
            `Cómo estaban tus saldos al terminar ese día, hasta ${MONTHS_BACK} meses atrás.`,
          )}
          {mode === 'asOf' && closings.length ? (
            <Chips
              options={closings.map((c) => ({
                key: c.date,
                label: `Cierre de ${c.label}`,
                accessibilityLabel: `Al cierre de ${c.label}, ${formatCivilDate(c.date)}`,
              }))}
              value={closings.some((c) => c.date === asOf) ? asOf : null}
              onChange={(date) => {
                setAsOf(date);
                setDateError(undefined);
              }}
            />
          ) : null}
          {mode === 'asOf' ? (
            <Field
              label="Fecha de corte"
              icon="calendar-outline"
              value={asOf}
              onChangeText={setAsOf}
              placeholder={today}
              error={dateError}
              hint={`AAAA-MM-DD, entre el ${formatCivilDate(earliest)} y hoy.`}
            />
          ) : null}
          <Button title="Ver estado de cuenta" icon="eye-outline" loading={opening} onPress={view} />
          <ReceiptActions
            title="Estado de cuenta"
            style={{ marginTop: space.sm }}
            getFile={async () => {
              if (!checkDate()) throw new ReceiptError('Revisa la fecha de corte.');
              try {
                return await download();
              } catch (e) {
                setError(statementError(e));
                throw e;
              }
            }}
          />
          <T variant="caption" color={colors.textMuted} style={{ marginTop: space.sm }}>
            Tiene tu nombre, cédula y saldos: compártelo solo con quien lo necesite.
          </T>
        </Card>
      </Screen>
      <Modal visible={!!viewing} animationType="slide" onRequestClose={() => setViewing(null)}>
        <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }} edges={['top', 'bottom']}>
          <View
            style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', padding: space.md }}
          >
            <T variant="h3">Estado de cuenta</T>
            <Button title="Cerrar" variant="ghost" onPress={() => setViewing(null)} />
          </View>
          {viewing ? <PdfViewer base64={viewing} /> : null}
        </SafeAreaView>
      </Modal>
    </View>
  );
}
