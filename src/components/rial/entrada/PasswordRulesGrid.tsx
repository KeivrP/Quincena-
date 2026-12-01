import { StyleSheet, Text, View } from 'react-native';
import { fonts, palette } from '../../../theme';
import { passwordRules, passwordStrength, type RuleState } from './logic';

const RULE_COLOR: Record<RuleState, string> = { ok: palette.verdeOscuro, fail: palette.rojo, idle: palette.apagado };
const RULE_MARK: Record<RuleState, string> = { ok: '✓', fail: '✕', idle: '•' };
const STRENGTH_COLOR = ['#E6E9F0', palette.rojo, palette.naranja, palette.verde, palette.verdeOscuro];

/**
 * Fuerza en 4 barras y las reglas en dos columnas, como en el prototipo. Cada regla se marca en
 * vivo: ✓ verde la que se cumple, ✕ rojo la que falla (solo cuando ya hay algo escrito) y • gris
 * antes de empezar.
 */
export function PasswordRulesGrid({ pw }: { pw: string }) {
  const level = passwordStrength(pw);
  const rules = passwordRules(pw);
  return (
    <View style={{ gap: 10 }}>
      <View style={styles.strength} accessibilityLabel={`Seguridad de la contraseña: ${level} de 4`}>
        {[1, 2, 3, 4].map((i) => (
          <View
            key={i}
            style={[styles.seg, { backgroundColor: i <= level ? STRENGTH_COLOR[level] : STRENGTH_COLOR[0] }]}
          />
        ))}
      </View>
      <View style={styles.grid}>
        {rules.map((r) => (
          <View
            key={r.text}
            style={styles.rule}
            accessibilityLabel={`${r.text}: ${r.state === 'ok' ? 'cumple' : r.state === 'fail' ? 'falta' : 'pendiente'}`}
          >
            <Text style={[styles.mark, { color: RULE_COLOR[r.state] }]}>{RULE_MARK[r.state]}</Text>
            <Text style={[styles.text, { color: RULE_COLOR[r.state] }]}>{r.text}</Text>
          </View>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  strength: { flexDirection: 'row', gap: 4 },
  seg: { flex: 1, height: 4, borderRadius: 9 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', rowGap: 4 },
  rule: { width: '50%', flexDirection: 'row', alignItems: 'center', gap: 6, paddingRight: 6 },
  mark: { width: 14, textAlign: 'center', fontFamily: fonts.black, fontSize: 13 },
  text: { flexShrink: 1, fontFamily: fonts.semibold, fontSize: 13 },
});
