import { Pressable, View } from 'react-native';
import { useTheme } from '@/lib/theme';
import { AppText } from '../atoms/AppText';
import { Icon } from '../atoms/Icon';

/** Molécula: fila de lista navegable (átomos: texto + ícono). */
export function ListRow({ eyebrow, title, subtitle, right, onPress, last, accessibilityLabel }: {
  eyebrow?: string; title: string; subtitle?: string; right?: React.ReactNode; onPress?: () => void; last?: boolean; accessibilityLabel?: string;
}) {
  const { c } = useTheme();
  return (
    <Pressable onPress={onPress} disabled={!onPress} accessibilityRole={onPress ? 'button' : undefined}
      accessibilityLabel={accessibilityLabel ?? [eyebrow, title, subtitle].filter(Boolean).join(', ')}
      style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 14, minHeight: 56, borderBottomWidth: last ? 0 : 1, borderBottomColor: c.line, backgroundColor: pressed ? c.surface2 : 'transparent' })}>
      <View style={{ flex: 1, gap: 3 }}>
        {eyebrow && <AppText variant="mono" tone="muted">{eyebrow}</AppText>}
        <AppText variant="label">{title}</AppText>
        {subtitle && <AppText variant="sub">{subtitle}</AppText>}
      </View>
      {right}
      {onPress && !right && <Icon name="right" size={18} color={c.ink3} />}
    </Pressable>
  );
}
