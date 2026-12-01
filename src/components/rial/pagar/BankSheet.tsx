import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import { FlatList, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import type { Bank } from '../../../api/types';
import { fonts, palette } from '../../../theme';
import { BottomSheet } from '../BottomSheet';

/**
 * Banco con buscador, como en el prototipo: un campo de 52 que abre la hoja «Elige tu banco» (78 %
 * de alto) con «Buscar por nombre o código» y la lista código · nombre, con ✓ en el elegido. La
 * lista viene siempre de `GET /app/banks` (decisión D6), nunca fija en el código.
 */
export function BankField({
  label = 'Banco',
  banks,
  value,
  onChange,
  error,
}: {
  label?: string;
  banks: Bank[];
  value: string | null;
  onChange: (code: string) => void;
  error?: string | null;
}) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const chosen = banks.find((b) => b.code === value) ?? null;
  const needle = q.trim().toLowerCase();
  const list = needle ? banks.filter((b) => `${b.code} ${b.name}`.toLowerCase().includes(needle)) : banks;

  return (
    <View style={{ gap: 6 }}>
      <Text style={styles.label}>{label}</Text>
      <Pressable
        onPress={() => setOpen(true)}
        accessibilityRole="button"
        accessibilityLabel={chosen ? `${label}: ${chosen.name}. Cambiar` : `${label}: elige tu banco`}
        style={[styles.field, !!error && { borderColor: palette.rojo }]}
      >
        <Text
          style={[styles.value, { color: chosen ? palette.tinta : palette.apagado }, chosen && styles.valueOn]}
          numberOfLines={1}
        >
          {chosen ? `${chosen.name} (${chosen.code})` : value ? `Banco ${value}` : 'Elige tu banco'}
        </Text>
        <Ionicons name="chevron-down" size={18} color={palette.apagado} />
      </Pressable>
      {error ? <Text style={styles.error}>{error}</Text> : null}

      <BottomSheet visible={open} onClose={() => setOpen(false)} height="78%" accessibilityLabel="Elige tu banco">
        <View style={styles.sheetHead}>
          <Text style={styles.sheetTitle}>Elige tu banco</Text>
          <Pressable
            onPress={() => setOpen(false)}
            accessibilityRole="button"
            accessibilityLabel="Cerrar"
            style={styles.close}
          >
            <Ionicons name="close" size={20} color={palette.texto} />
          </Pressable>
        </View>
        <View style={styles.search}>
          <Ionicons name="search" size={18} color={palette.apagado} />
          <TextInput
            value={q}
            onChangeText={setQ}
            placeholder="Buscar por nombre o código"
            placeholderTextColor={palette.apagado}
            accessibilityLabel="Buscar banco"
            style={styles.searchInput}
          />
        </View>
        <FlatList
          data={list}
          keyExtractor={(b) => b.code}
          keyboardShouldPersistTaps="handled"
          style={{ flex: 1 }}
          ListEmptyComponent={<Text style={styles.empty}>Ningún banco coincide con «{q.trim()}».</Text>}
          renderItem={({ item }) => {
            const on = item.code === value;
            return (
              <Pressable
                onPress={() => {
                  onChange(item.code);
                  setOpen(false);
                  setQ('');
                }}
                accessibilityRole="button"
                accessibilityState={{ selected: on }}
                style={styles.row}
              >
                <Text style={styles.code}>{item.code}</Text>
                <Text style={styles.name}>{item.name}</Text>
                {on ? <Ionicons name="checkmark" size={20} color={palette.azul} /> : null}
              </Pressable>
            );
          }}
        />
      </BottomSheet>
    </View>
  );
}

const styles = StyleSheet.create({
  label: { fontFamily: fonts.semibold, fontSize: 13, color: palette.texto },
  field: {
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
  value: { flex: 1, fontFamily: fonts.regular, fontSize: 14 },
  valueOn: { fontFamily: fonts.semibold },
  chev: { color: palette.apagado, fontSize: 14 },
  error: { fontFamily: fonts.semibold, fontSize: 12.5, color: palette.rojoTexto },
  sheetHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  sheetTitle: { fontFamily: fonts.bold, fontSize: 17, color: palette.tinta },
  close: {
    width: 32,
    height: 32,
    borderRadius: 99,
    backgroundColor: palette.fondo,
    alignItems: 'center',
    justifyContent: 'center',
  },
  closeText: { fontSize: 14, color: palette.tinta },
  search: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    height: 44,
    paddingHorizontal: 14,
    borderRadius: 14,
    borderWidth: 1.5,
    borderColor: palette.linea,
  },
  searchIcon: { color: palette.apagado, fontSize: 15 },
  searchInput: { flex: 1, fontFamily: fonts.regular, fontSize: 14, color: palette.tinta, padding: 0 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 12,
    paddingHorizontal: 2,
    borderBottomWidth: 1,
    borderBottomColor: '#EEF0F4',
    minHeight: 48,
  },
  code: { width: 40, fontFamily: fonts.bold, fontSize: 13, color: palette.texto, fontVariant: ['tabular-nums'] },
  name: { flex: 1, fontFamily: fonts.regular, fontSize: 14, color: palette.tinta },
  check: { color: palette.azul, fontFamily: fonts.black, fontSize: 14, width: 16 },
  empty: { fontFamily: fonts.regular, fontSize: 13, color: palette.texto, paddingVertical: 16 },
});
