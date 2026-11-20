import { TextInput, View } from 'react-native';
import { useTheme } from '@/lib/theme';
import { Icon } from '../atoms/Icon';

/** Molécula: campo de búsqueda con ícono. */
export function SearchField({ value, onChange, placeholder }: { value: string; onChange: (v: string) => void; placeholder: string }) {
  const { c, fontScale } = useTheme();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, height: 46, borderWidth: 1, borderColor: c.line2, borderRadius: 8, backgroundColor: c.surface, paddingHorizontal: 12 }}>
      <Icon name="search" size={20} color={c.ink3} />
      <TextInput value={value} onChangeText={onChange} placeholder={placeholder} placeholderTextColor={c.ink3}
        accessibilityLabel={placeholder} returnKeyType="search" autoCorrect={false}
        style={{ flex: 1, color: c.ink, fontSize: 15 * fontScale }} />
    </View>
  );
}
