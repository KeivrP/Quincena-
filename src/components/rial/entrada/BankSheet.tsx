import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import { FlatList, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import type { Bank } from '../../../api/types';
import { fonts, palette } from '../../../theme';
import { BottomSheet } from '../BottomSheet';
import { filterBanks } from './logic';

/**
 * «Elige tu banco»: hoja inferior con buscador y la lista que manda el servidor (`GET /app/banks`,
 * ya sin el BOD; decisión D6). Cada fila muestra el código en una pastilla, el nombre y ✓ en el
 * elegido.
 */
export function BankSheet({
  visible,
  banks,
  selected,
  onPick,
  onClose,
}: {
  visible: boolean;
  banks: Bank[];
  selected: string | null;
  onPick: (bank: Bank) => void;
  onClose: () => void;
}) {
  const [query, setQuery] = useState('');
  const list = filterBanks(banks, query);
  return (
    <BottomSheet visible={visible} onClose={onClose} height="78%" accessibilityLabel="Elige tu banco">
      <View style={styles.head}>
        <Text style={styles.title} accessibilityRole="header">
          Elige tu banco
        </Text>
        <Pressable onPress={onClose} accessibilityRole="button" accessibilityLabel="Cerrar" hitSlop={10}>
          <Ionicons name="close" size={22} color={palette.texto} />
        </Pressable>
      </View>
      <View style={styles.search}>
        <Ionicons name="search" size={16} color={palette.apagado} />
        <TextInput
          value={query}
          onChangeText={setQuery}
          placeholder="Busca por nombre o código"
          placeholderTextColor="#9AA2B4"
          accessibilityLabel="Buscar banco"
          autoCorrect={false}
          style={styles.searchInput}
        />
      </View>
      <FlatList
        data={list}
        keyExtractor={(b) => b.code}
        keyboardShouldPersistTaps="handled"
        ItemSeparatorComponent={() => <View style={styles.sep} />}
        ListEmptyComponent={<Text style={styles.empty}>No hay bancos con ese nombre.</Text>}
        renderItem={({ item }) => {
          const on = item.code === selected;
          return (
            <Pressable
              onPress={() => {
                onPick(item);
                setQuery('');
              }}
              accessibilityRole="button"
              accessibilityState={{ selected: on }}
              style={styles.row}
            >
              <Text style={[styles.code, on && styles.codeOn]}>{item.code}</Text>
              <Text style={[styles.name, on && { fontFamily: fonts.bold }]} numberOfLines={1}>
                {item.name}
              </Text>
              {on ? <Text style={styles.check}>✓</Text> : null}
            </Pressable>
          );
        }}
      />
    </BottomSheet>
  );
}

const styles = StyleSheet.create({
  head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingTop: 4 },
  title: { fontFamily: fonts.extrabold, fontSize: 18, letterSpacing: -0.36, color: palette.tinta },
  search: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    height: 46,
    paddingHorizontal: 14,
    borderRadius: 14,
    backgroundColor: palette.fondo,
  },
  searchInput: { flex: 1, fontFamily: fonts.regular, fontSize: 14, color: palette.tinta },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 50, paddingVertical: 6 },
  code: {
    width: 52,
    paddingVertical: 4,
    borderRadius: 9,
    overflow: 'hidden',
    textAlign: 'center',
    backgroundColor: palette.fondoControl,
    color: palette.texto,
    fontFamily: fonts.bold,
    fontSize: 12.5,
    fontVariant: ['tabular-nums'],
  },
  codeOn: { backgroundColor: palette.azulSuave, color: palette.azul },
  name: { flex: 1, fontFamily: fonts.semibold, fontSize: 14, color: palette.tinta },
  check: { fontFamily: fonts.black, fontSize: 15, color: palette.azul },
  sep: { height: 1, backgroundColor: palette.linea },
  empty: { paddingVertical: 24, textAlign: 'center', fontFamily: fonts.regular, fontSize: 13, color: palette.apagado },
});
