import { View } from 'react-native';
import { STATUS_COLORS, useTheme } from '@/lib/theme';
import type { Status } from '@/lib/types';
import { AppText } from './AppText';

/** Átomo: estado del trámite. El texto siempre acompaña al color. */
export function StatusBadge({ status, label }: { status: Status; label: string }) {
  const { c, dark } = useTheme();
  const col = STATUS_COLORS(c, dark)[status];
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: col.bg, paddingHorizontal: 8, height: 24, borderRadius: 4, alignSelf: 'flex-start' }}>
      <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: col.fg }} />
      <AppText variant="sub" style={{ color: col.fg, fontWeight: '500' }}>{label}</AppText>
    </View>
  );
}
