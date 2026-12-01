import { StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import { fonts, palette } from '../../theme';

const WEEKDAYS = ['DOM', 'LUN', 'MAR', 'MIÉ', 'JUE', 'VIE', 'SÁB'];
const WEEKDAYS_LONG = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];

export interface WeekDay {
  /** `AAAA-MM-DD` */
  date: string;
  day: number;
  /** «DOM», «LUN»… como en el prototipo. */
  short: string;
  long: string;
  isToday: boolean;
  isPayDay: boolean;
}

/**
 * Los 7 días que empiezan en `today` (fecha civil `AAAA-MM-DD`), marcando los que tienen cuotas. Se
 * calcula en UTC para no depender de la zona del teléfono.
 */
export function buildWeek(today: string, payDays: Iterable<string>): WeekDay[] {
  const pay = new Set(payDays);
  const base = Date.parse(`${today}T00:00:00Z`);
  return Array.from({ length: 7 }, (_, i) => {
    const d = new Date(base + i * 86_400_000);
    const date = d.toISOString().slice(0, 10);
    return {
      date,
      day: d.getUTCDate(),
      short: WEEKDAYS[d.getUTCDay()],
      long: WEEKDAYS_LONG[d.getUTCDay()],
      isToday: i === 0,
      isPayDay: pay.has(date),
    };
  });
}

/**
 * «Esta semana» del prototipo: 7 casillas de radio 14. Hoy en `tinta` con número blanco; el día con
 * pago en `naranjaSuave` con un punto `naranja`; el resto en `fondo`.
 */
export function WeekStrip({ days, style }: { days: WeekDay[]; style?: StyleProp<ViewStyle> }) {
  return (
    <View style={[styles.row, style]}>
      {days.map((d) => {
        const bg = d.isToday ? palette.tinta : d.isPayDay ? palette.naranjaSuave : palette.fondo;
        const fg = d.isToday ? palette.blanco : palette.tinta;
        return (
          <View
            key={d.date}
            accessible
            accessibilityLabel={`${d.isToday ? 'Hoy, ' : ''}${d.long} ${d.day}${d.isPayDay ? ', tienes un pago' : ''}`}
            style={[styles.day, { backgroundColor: bg }]}
          >
            <Text style={[styles.num, { color: fg }]}>{d.day}</Text>
            <Text style={[styles.week, { color: fg }]}>{d.short}</Text>
            <View style={[styles.dot, { backgroundColor: d.isPayDay ? palette.naranja : 'transparent' }]} />
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: 4 },
  day: { flex: 1, alignItems: 'center', gap: 3, paddingVertical: 8, borderRadius: 14 },
  num: { fontFamily: fonts.bold, fontSize: 15, fontVariant: ['tabular-nums'] },
  week: { fontFamily: fonts.bold, fontSize: 11, letterSpacing: 0.66 },
  dot: { width: 5, height: 5, borderRadius: 99 },
});
