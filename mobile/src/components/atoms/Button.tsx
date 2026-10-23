import { ActivityIndicator, Pressable, StyleSheet, View, type ViewStyle } from 'react-native';
import { useTheme } from '@/lib/theme';
import { AppText } from './AppText';
import { Icon, type IconName } from './Icon';

/** Átomo: botón con área táctil mínima de 44 px y estados de carga/deshabilitado. */
export function Button({ label, onPress, variant = 'primary', icon, disabled, loading, style, accessibilityHint }: {
  label: string; onPress: () => void; variant?: 'primary' | 'secondary' | 'quiet' | 'danger'; icon?: IconName;
  disabled?: boolean; loading?: boolean; style?: ViewStyle; accessibilityHint?: string;
}) {
  const { c } = useTheme();
  const palette = {
    primary: { bg: c.accent, fg: c.accentInk, border: c.accent },
    secondary: { bg: c.surface, fg: c.ink, border: c.line2 },
    quiet: { bg: 'transparent', fg: c.accent, border: 'transparent' },
    danger: { bg: c.surface, fg: c.danger, border: c.line2 },
  }[variant];
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled || loading}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint={accessibilityHint}
      accessibilityState={{ disabled: !!(disabled || loading), busy: !!loading }}
      style={({ pressed }) => [styles.base, { backgroundColor: palette.bg, borderColor: palette.border, opacity: disabled ? 0.5 : pressed ? 0.8 : 1 }, style]}
    >
      {loading ? <ActivityIndicator color={palette.fg} /> : (
        <View style={styles.row}>
          {icon && <Icon name={icon} size={20} color={palette.fg} />}
          <AppText variant="label" style={{ color: palette.fg }}>{label}</AppText>
        </View>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  base: { minHeight: 46, paddingHorizontal: 16, borderRadius: 8, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
});
