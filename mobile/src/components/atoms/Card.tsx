import { View, type ViewProps } from 'react-native';
import { useTheme } from '@/lib/theme';

/** Átomo: superficie con borde (sin sombras decorativas). */
export function Card({ style, ...rest }: ViewProps) {
  const { c } = useTheme();
  return <View {...rest} style={[{ backgroundColor: c.surface, borderColor: c.line, borderWidth: 1, borderRadius: 10, overflow: 'hidden' }, style]} />;
}
