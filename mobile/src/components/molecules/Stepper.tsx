import { Pressable, View } from 'react-native';
import { useTheme } from '@/lib/theme';
import { AppText } from '../atoms/AppText';

/** Molécula: control +/- con valor accesible (rol adjustable). */
export function Stepper({ value, onChange, step, min, max, label }: { value: number; onChange: (v: number) => void; step: number; min: number; max: number; label: string }) {
  const { c } = useTheme();
  const btn = (txt: string, next: number, a11y: string) => (
    <Pressable onPress={() => onChange(Math.min(max, Math.max(min, next)))} accessibilityRole="button" accessibilityLabel={a11y}
      style={({ pressed }) => ({ width: 44, height: 42, alignItems: 'center', justifyContent: 'center', backgroundColor: pressed ? c.line : c.surface2 })}>
      <AppText variant="title" style={{ fontSize: 20 }}>{txt}</AppText>
    </Pressable>
  );
  return (
    <View accessible accessibilityRole="adjustable" accessibilityLabel={label} accessibilityValue={{ min, max, now: value }}
      accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
      onAccessibilityAction={(e) => onChange(Math.min(max, Math.max(min, value + (e.nativeEvent.actionName === 'increment' ? step : -step))))}
      style={{ flexDirection: 'row', alignItems: 'center', borderWidth: 1, borderColor: c.line2, borderRadius: 8, overflow: 'hidden' }}>
      {btn('−', value - step, `Restar ${step}`)}
      <AppText variant="label" style={{ minWidth: 56, textAlign: 'center', fontSize: 16 }}>{String(value)}</AppText>
      {btn('+', value + step, `Sumar ${step}`)}
    </View>
  );
}
