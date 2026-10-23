import { Pressable } from 'react-native';
import { useTheme } from '@/lib/theme';
import { Icon, type IconName } from './Icon';

/** Átomo: botón solo-ícono con etiqueta accesible obligatoria. */
export function IconButton({ icon, label, onPress, color }: { icon: IconName; label: string; onPress: () => void; color?: string }) {
  const { c } = useTheme();
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={label} hitSlop={6}
      style={({ pressed }) => ({ width: 44, height: 44, borderRadius: 8, alignItems: 'center', justifyContent: 'center', backgroundColor: pressed ? c.surface2 : 'transparent' })}>
      <Icon name={icon} color={color} />
    </Pressable>
  );
}
