import { View } from 'react-native';
import { useTheme } from '@/lib/theme';
import { AppText } from '../atoms/AppText';
import { Icon, type IconName } from '../atoms/Icon';
import { IconButton } from '../atoms/IconButton';

/** Molécula: aviso contextual (advertencia, error o información). */
export function Banner({ tone = 'info', icon, text, onClose }: { tone?: 'info' | 'warn' | 'danger'; icon?: IconName; text: string; onClose?: () => void }) {
  const { c } = useTheme();
  const col = { info: { bg: c.surface, fg: c.ink2, b: c.line }, warn: { bg: c.warnBg, fg: c.warn, b: c.warn }, danger: { bg: c.dangerBg, fg: c.danger, b: c.danger } }[tone];
  return (
    <View accessibilityRole="alert" style={{ flexDirection: 'row', gap: 10, alignItems: 'center', padding: 12, paddingRight: onClose ? 4 : 12, borderRadius: 10, borderWidth: 1, borderColor: col.b, backgroundColor: col.bg }}>
      <Icon name={icon ?? (tone === 'info' ? 'check' : 'alert')} size={20} color={col.fg} />
      <AppText variant="sub" style={{ flex: 1, color: c.ink, fontSize: 14 }}>{text}</AppText>
      {onClose && <IconButton icon="x" label="Cerrar aviso" onPress={onClose} />}
    </View>
  );
}
