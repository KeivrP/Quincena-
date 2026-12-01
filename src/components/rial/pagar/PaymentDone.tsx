import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import { Alert, StyleSheet, Text, View } from 'react-native';
import { toBig, type Money } from '../../../lib/money';
import { htmlToPdf, paymentReceiptHtml, sharePdf } from '../../../lib/receipts';
import { formatInstantDateTime } from '../../../lib/validators';
import { fonts, palette } from '../../../theme';
import { formatBs, formatUsd } from '../format';
import { confirmHaptic } from '../motion';
import { Block, KV, PillButton, RialMark } from './parts';

export interface DoneLoan {
  /** «Crédito de $200 · del 10/11». */
  label: string;
  /** «Cuota 1» o «Cuotas 1 y 2». */
  installments: string;
  appliedBs: Money;
  paidOff: boolean;
}

export interface DoneData {
  paidBs: Money;
  paidUsd: Money;
  interestBs: Money;
  moraBs: Money;
  capitalBs: Money;
  /** `null` cuando no se conoce (abono a un crédito sin el saldo devuelto). */
  leftBs: Money | null;
  /** Lo que queda en dólares, para «¡Terminaste de pagar!». */
  leftUsd: Money | null;
  reference: string;
  bankReference: string | null;
  confirmedAt: string;
  loans: DoneLoan[];
}

/**
 * «Pagaste Bs. X»: el pago ya validado y aplicado (decisión D2: la API valida en el momento): check en
 * verde, lo que pagaste, a interés y a capital, lo que te queda, el desglose por crédito, y
 * «Compartir» el comprobante en PDF o «Listo».
 */
export function PaymentDone({ data, onDone }: { data: DoneData; onDone: () => void }) {
  const [sharing, setSharing] = useState(false);
  const clear = data.leftUsd !== null && toBig(data.leftUsd).lte(0);

  const share = async () => {
    setSharing(true);
    try {
      const file = await htmlToPdf(
        paymentReceiptHtml({
          title: 'Comprobante de pago',
          amount: formatBs(data.paidBs),
          date: formatInstantDateTime(data.confirmedAt),
          rows: [
            { label: 'Equivale a', value: formatUsd(data.paidUsd) },
            { label: 'Referencia que reportaste', value: data.reference },
            ...(data.bankReference ? [{ label: 'Referencia del banco', value: data.bankReference }] : []),
            ...(toBig(data.moraBs).gt(0) ? [{ label: 'A mora', value: formatBs(data.moraBs) }] : []),
            { label: 'A interés', value: formatBs(data.interestBs) },
            { label: 'A capital', value: formatBs(data.capitalBs), strong: true },
            ...data.loans.map((l) => ({
              label: `${l.label} (${l.installments})`,
              value: l.paidOff ? `${formatBs(l.appliedBs)} · pagado` : formatBs(l.appliedBs),
            })),
            ...(data.leftBs !== null
              ? [{ label: 'Te queda por pagar', value: formatBs(data.leftBs), strong: true }]
              : []),
          ],
          footnote:
            'Pago validado con el banco. Se aplicó primero a la cuota más antigua: mora, luego interés y luego capital.',
        }),
        `pago-${data.reference}`,
      );
      await sharePdf(file, 'Comprobante de pago');
    } catch {
      Alert.alert('No pudimos preparar el comprobante', 'Revisa tu conexión e inténtalo de nuevo.');
    } finally {
      setSharing(false);
    }
  };

  return (
    <View style={styles.wrap}>
      <RialMark height={20} />
      <View style={styles.head} accessible accessibilityRole="header">
        <View style={styles.check}>
          <Ionicons name="checkmark" size={46} color={palette.verdeOscuro} />
        </View>
        <Text style={styles.title}>{clear ? '¡Terminaste de pagar!' : `Pagaste ${formatBs(data.paidBs)}`}</Text>
        <Text style={styles.sub}>
          El banco validó tu pago y ya está aplicado. Te enviamos el comprobante por correo.
        </Text>
      </View>

      <Block style={{ gap: 4 }}>
        {clear ? <KV label="Pagaste" value={formatBs(data.paidBs)} /> : null}
        {toBig(data.moraBs).gt(0) ? <KV label="A mora" value={formatBs(data.moraBs)} /> : null}
        <KV label="A interés" value={formatBs(data.interestBs)} />
        <KV label="A capital" value={formatBs(data.capitalBs)} />
        {data.leftBs !== null ? <KV label="Te queda por pagar" value={formatBs(data.leftBs)} top /> : null}
      </Block>

      {data.loans.length > 1 || (data.loans.length === 1 && data.loans[0].paidOff) ? (
        <Block style={{ paddingVertical: 4 }}>
          {data.loans.map((l, i) => (
            <View key={`${l.label}-${i}`} style={[styles.loan, i < data.loans.length - 1 && styles.loanLine]}>
              <View style={{ flex: 1, gap: 1 }}>
                <Text style={styles.loanName}>{l.label}</Text>
                <Text style={styles.loanSub}>{l.installments}</Text>
              </View>
              <View style={{ alignItems: 'flex-end', gap: 3 }}>
                <Text style={styles.loanAmount}>{formatBs(l.appliedBs)}</Text>
                {l.paidOff ? (
                  <View style={styles.chip}>
                    <Text style={styles.chipText}>Pagado</Text>
                  </View>
                ) : null}
              </View>
            </View>
          ))}
        </Block>
      ) : null}

      <Text style={styles.refs}>
        Referencia {data.reference}
        {data.bankReference ? ` · del banco ${data.bankReference}` : ''}
      </Text>

      <View style={styles.actions}>
        <PillButton
          title="Compartir"
          variant="outline"
          height={46}
          loading={sharing}
          onPress={share}
          style={{ flex: 1 }}
        />
        <PillButton
          title="Listo"
          height={46}
          onPress={() => {
            confirmHaptic();
            onDone();
          }}
          style={{ flex: 1 }}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { flexGrow: 1, gap: 16, paddingHorizontal: 20, paddingTop: 28, paddingBottom: 20 },
  head: { alignItems: 'center', gap: 10, paddingTop: 20 },
  check: {
    width: 80,
    height: 80,
    borderRadius: 99,
    backgroundColor: palette.verdeSuave,
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkText: { fontFamily: fonts.black, fontSize: 38, color: palette.verdeOscuro },
  title: {
    fontFamily: fonts.extrabold,
    fontSize: 24,
    letterSpacing: -0.03 * 24,
    color: palette.tinta,
    textAlign: 'center',
  },
  sub: { fontFamily: fonts.regular, fontSize: 14, lineHeight: 21, color: palette.texto, textAlign: 'center' },
  loan: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12 },
  loanLine: { borderBottomWidth: 1, borderBottomColor: '#EEF0F4' },
  loanName: { fontFamily: fonts.bold, fontSize: 14, color: palette.tinta },
  loanSub: { fontFamily: fonts.regular, fontSize: 12.5, color: palette.texto },
  loanAmount: { fontFamily: fonts.bold, fontSize: 14, color: palette.tinta, fontVariant: ['tabular-nums'] },
  chip: { paddingHorizontal: 9, paddingVertical: 3, borderRadius: 999, backgroundColor: palette.verdeSuave },
  chipText: { fontFamily: fonts.extrabold, fontSize: 12, color: palette.verdeOscuro },
  refs: {
    fontFamily: fonts.regular,
    fontSize: 12.5,
    color: palette.texto,
    textAlign: 'center',
    fontVariant: ['tabular-nums'],
  },
  actions: { marginTop: 'auto', flexDirection: 'row', gap: 8 },
});
