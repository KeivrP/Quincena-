import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import type { ReceivingAccount } from '../../../api/types';
import { formatAmount, type Money } from '../../../lib/money';
import { fonts, palette } from '../../../theme';
import { CopyFields } from '../CopyField';
import { formatBs, formatUsd, spokenBs } from '../format';
import { PhoneField } from '../perfil/PhoneField';
import { BankField } from './BankSheet';
import { formatCedula, formatPhoneDisplay, joinPhone, referenceDigits } from './logic';
import { BigInput, InfoNote, PillButton } from './parts';
import type { Payer } from './usePayer';

export interface TransferSubmit {
  reference: string;
  payer_bank_code: string;
  payer_account: string;
}

/**
 * «Haz tu pago móvil» del prototipo: el monto a enviar en el bloque oscuro, los datos de la cuenta
 * receptora con «Copiar», desde dónde pagaste (precargado) y la referencia de 6 dígitos. «Ya pagué»
 * envía; la validación con el banco es en el momento (decisión D2).
 */
export function TransferForm({
  amountBs,
  amountUsd,
  receiving,
  payer,
  submitting,
  error,
  errorField,
  suggestBs,
  onUseSuggested,
  onCopied,
  onSubmit,
}: {
  amountBs: Money;
  amountUsd: Money;
  receiving: ReceivingAccount;
  payer: Payer;
  submitting: boolean;
  error?: string | null;
  errorField?: string;
  suggestBs?: Money;
  onUseSuggested?: (bs: Money) => void;
  onCopied?: (label: string) => void;
  onSubmit: (body: TransferSubmit) => void;
}) {
  const [reference, setReference] = useState('');
  const [editPayer, setEditPayer] = useState(false);
  const [local, setLocal] = useState<{ reference?: string; bank?: string; phone?: string }>({});

  const rows = [
    { label: 'Banco', value: `${receiving.bank_code} · ${receiving.bank_name}`, copyValue: receiving.bank_code },
    ...(receiving.pago_movil_phone
      ? [
          {
            label: 'Teléfono',
            value: formatPhoneDisplay(receiving.pago_movil_phone),
            copyValue: formatPhoneDisplay(receiving.pago_movil_phone).replace(/\D/g, ''),
          },
        ]
      : []),
    ...(receiving.holder_tax_id
      ? [
          {
            label: receiving.holder_tax_id.toUpperCase().startsWith('J') ? 'RIF' : 'Cédula',
            value: formatCedula(receiving.holder_tax_id),
            copyValue: receiving.holder_tax_id.replace(/[^A-Za-z0-9]/g, ''),
          },
        ]
      : []),
    ...(receiving.account_number
      ? [{ label: 'Cuenta', value: receiving.account_number, copyValue: receiving.account_number.replace(/\D/g, '') }]
      : []),
  ];

  // «Copiar todo»: los mismos datos limpios, uno por línea, con el monto
  const copyAll = [...rows.map((r) => `${r.label}: ${r.copyValue ?? r.value}`), `Monto: ${formatBs(amountBs)}`].join(
    String.fromCharCode(10),
  );

  const payerComplete = !!payer.bank && payer.digits.length === 7;
  const showPayerFields = editPayer || !payerComplete || errorField === 'bank' || errorField === 'phone';

  const submit = () => {
    const next = {
      reference: reference.length === 6 ? undefined : 'Escribe los últimos 6 dígitos de la referencia.',
      bank: payer.bank ? undefined : 'Elige el banco desde el que pagaste.',
      phone: payer.digits.length === 7 ? undefined : 'Escribe los 7 dígitos del teléfono desde el que pagaste.',
    };
    setLocal(next);
    if (next.reference || next.bank || next.phone) {
      if (next.bank || next.phone) setEditPayer(true);
      return;
    }
    onSubmit({ reference, payer_bank_code: payer.bank!, payer_account: joinPhone(payer.prefix, payer.digits) });
  };

  return (
    <View style={{ gap: 14 }}>
      <View style={styles.amount} accessible accessibilityLabel={`Monto a enviar: ${spokenBs(amountBs)}`}>
        <Text style={styles.amountLabel}>Monto a enviar</Text>
        <Text style={styles.amountValue} numberOfLines={1} adjustsFontSizeToFit>
          {formatBs(amountBs)}
        </Text>
        <Text style={styles.amountLabel}>≈ {formatUsd(amountUsd)} · tasa BCV de hoy</Text>
      </View>

      <CopyFields rows={rows} copyAll={copyAll} onCopied={onCopied} />

      {showPayerFields ? (
        <View style={styles.payerBox}>
          <BankField
            label="Banco desde el que pagaste"
            banks={payer.banks}
            value={payer.bank}
            onChange={payer.setBank}
            error={local.bank ?? (errorField === 'bank' ? error : null)}
          />
          <PhoneField
            label="Teléfono desde el que pagaste"
            prefix={payer.prefix}
            digits={payer.digits}
            onPrefix={payer.setPrefix}
            onDigits={payer.setDigits}
            error={local.phone ?? (errorField === 'phone' ? error : null)}
            doneHint={(f) => `Pagaste desde ${f}`}
          />
        </View>
      ) : (
        <Pressable
          onPress={() => setEditPayer(true)}
          accessibilityRole="button"
          accessibilityLabel={`Pagaste desde ${payer.bankName ?? payer.bank}, ${payer.prefix}-${payer.digits}. Cambiar`}
          style={styles.payerRow}
        >
          <View style={{ flex: 1, gap: 1 }}>
            <Text style={styles.payerLabel}>Pagaste desde</Text>
            <Text style={styles.payerValue} numberOfLines={1}>
              {payer.bankName ?? `Banco ${payer.bank}`} · {formatPhoneDisplay(`${payer.prefix}${payer.digits}`)}
            </Text>
          </View>
          <Text style={styles.change}>Cambiar</Text>
        </Pressable>
      )}

      <BigInput
        label="Referencia del pago (últimos 6 dígitos)"
        value={reference}
        onChangeText={(v) => {
          setReference(referenceDigits(v));
          if (local.reference) setLocal((l) => ({ ...l, reference: undefined }));
        }}
        keyboardType="number-pad"
        inputMode="numeric"
        maxLength={6}
        placeholder="000000"
        spaced
        centered
        error={local.reference ?? (errorField === 'reference' ? error : null)}
      />

      {error && errorField !== 'reference' && errorField !== 'bank' && errorField !== 'phone' ? (
        <View style={{ gap: 8 }}>
          <InfoNote tone="error">{error}</InfoNote>
          {suggestBs && onUseSuggested ? (
            <PillButton
              title={`Pagar Bs. ${formatAmount(suggestBs)}`}
              variant="outline"
              height={44}
              onPress={() => onUseSuggested(suggestBs)}
            />
          ) : null}
        </View>
      ) : null}

      <Text style={styles.small}>
        Paga desde una cuenta a tu nombre: el banco valida que el pago salga de tu cédula.
      </Text>

      <PillButton
        title="Ya pagué"
        variant="primary"
        loading={submitting}
        onPress={submit}
        style={{ marginTop: 'auto' }}
      />
      {submitting ? (
        <Text style={[styles.small, { textAlign: 'center' }]}>Validando con el banco. Puede tardar unos segundos.</Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  amount: { alignItems: 'center', gap: 2, padding: 12, borderRadius: 20, backgroundColor: palette.tinta },
  amountLabel: { fontFamily: fonts.regular, fontSize: 13, color: '#C4D0EE', fontVariant: ['tabular-nums'] },
  amountValue: {
    fontFamily: fonts.extrabold,
    fontSize: 32,
    letterSpacing: -0.03 * 32,
    color: palette.blanco,
    fontVariant: ['tabular-nums'],
  },
  payerBox: { gap: 12, padding: 14, borderRadius: 18, backgroundColor: palette.blanco },
  payerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 12,
    paddingHorizontal: 14,
    borderRadius: 16,
    backgroundColor: palette.blanco,
    minHeight: 56,
  },
  payerLabel: { fontFamily: fonts.regular, fontSize: 12.5, color: palette.texto },
  payerValue: { fontFamily: fonts.bold, fontSize: 14, color: palette.tinta, fontVariant: ['tabular-nums'] },
  change: { fontFamily: fonts.extrabold, fontSize: 13, color: palette.azul },
  small: { fontFamily: fonts.regular, fontSize: 12.5, lineHeight: 17.5, color: palette.texto },
});
