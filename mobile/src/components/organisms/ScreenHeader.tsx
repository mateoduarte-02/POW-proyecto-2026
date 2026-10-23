import { View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import { useTheme } from '@/lib/theme';
import { AppText } from '../atoms/AppText';
import { IconButton } from '../atoms/IconButton';

/** Organismo: encabezado de pantalla con volver, título y acciones (modo claro/oscuro, ajustes). */
export function ScreenHeader({ title, back, showSettings = true }: { title: string; back?: boolean; showSettings?: boolean }) {
  const { c, dark, toggle } = useTheme();
  const insets = useSafeAreaInsets();
  return (
    <View style={{ paddingTop: insets.top + 6, paddingBottom: 6, paddingLeft: back ? 4 : 20, paddingRight: 8, flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: c.surface, borderBottomWidth: 1, borderBottomColor: c.line }}>
      {back && <IconButton icon="left" label="Volver" onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))} />}
      <AppText variant="title" accessibilityRole="header" numberOfLines={1} style={{ flex: 1, fontSize: 18 }}>{title}</AppText>
      <IconButton icon={dark ? 'sun' : 'moon'} label={dark ? 'Cambiar a modo claro' : 'Cambiar a modo oscuro'} onPress={toggle} />
      {showSettings && <IconButton icon="settings" label="Ajustes y seguridad" onPress={() => router.push('/ajustes')} />}
    </View>
  );
}
