import * as Haptics from 'expo-haptics';
import { Pressable, View } from 'react-native';
import { useTheme } from '@/lib/theme';
import { AppText } from '../atoms/AppText';
import { Icon } from '../atoms/Icon';

/** Molécula: indicador de dígitos del PIN. */
export function PinDots({ length, filled }: { length: number; filled: number }) {
  const { c } = useTheme();
  return (
    <View style={{ flexDirection: 'row', gap: 16 }} accessible accessibilityLabel={`${filled} de ${length} dígitos ingresados`}>
      {Array.from({ length }).map((_, i) => (
        <View key={i} style={{ width: 14, height: 14, borderRadius: 7, borderWidth: 1.5, borderColor: i < filled ? c.ink : c.ink3, backgroundColor: i < filled ? c.ink : 'transparent' }} />
      ))}
    </View>
  );
}

/** Molécula: teclado numérico con botón de biometría opcional. */
export function Keypad({ onDigit, onDelete, onBiometric }: { onDigit: (d: string) => void; onDelete: () => void; onBiometric?: () => void }) {
  const { c } = useTheme();
  const key = (content: React.ReactNode, onPress: (() => void) | undefined, label: string, flat = false) => (
    <Pressable key={label} onPress={() => { if (onPress) { Haptics.selectionAsync().catch(() => {}); onPress(); } }} disabled={!onPress}
      accessibilityRole="button" accessibilityLabel={label}
      style={({ pressed }) => ({ width: 68, height: 68, borderRadius: 34, alignItems: 'center', justifyContent: 'center', borderWidth: flat ? 0 : 1, borderColor: c.line2, backgroundColor: pressed ? c.surface2 : flat ? 'transparent' : c.surface, opacity: onPress ? 1 : 0 })}>
      {content}
    </Pressable>
  );
  const digits = ['1', '2', '3', '4', '5', '6', '7', '8', '9'];
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', width: 268, justifyContent: 'space-between', rowGap: 16 }}>
      {digits.map((d) => key(<AppText variant="title" style={{ fontSize: 26, fontWeight: '500' }}>{d}</AppText>, () => onDigit(d), d))}
      {key(<Icon name="finger" size={28} />, onBiometric, 'Desbloquear con biometría', true)}
      {key(<AppText variant="title" style={{ fontSize: 26, fontWeight: '500' }}>0</AppText>, () => onDigit('0'), '0')}
      {key(<Icon name="back" size={24} />, onDelete, 'Borrar dígito', true)}
    </View>
  );
}
