import { Image, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { router, usePathname } from 'expo-router';
import { useTheme } from '@/lib/theme';
import { AppText } from '../atoms/AppText';
import { IconButton } from '../atoms/IconButton';
import { useSession } from '@/lib/session';
import { useUnreadAlertCount } from '@/lib/notifications';

/** Organismo: encabezado común con perfil, título, avisos y ajustes. */
export function ScreenHeader({ title, back, showSettings = true }: { title: string; back?: boolean; showSettings?: boolean }) {
  const { c } = useTheme();
  const { user, profilePhotoUri } = useSession();
  const pathname = usePathname();
  const insets = useSafeAreaInsets();
  const unreadAlerts = useUnreadAlertCount();
  const alertCountLabel = unreadAlerts > 10 ? '+9' : String(unreadAlerts);
  const isAlertsScreen = pathname === '/avisos-modal' || pathname === '/(tabs)/avisos';

  return (
    <View style={{ paddingTop: insets.top + 6, paddingBottom: 6, paddingHorizontal: 12, backgroundColor: c.surface, borderBottomWidth: 1, borderBottomColor: c.line }}>
      <View style={{ height: 44, flexDirection: 'row', alignItems: 'center' }}>
        <View style={{ width: 88, flexDirection: 'row', alignItems: 'center' }}>
          {back && <IconButton icon="left" label="Volver" onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))} />}
          {profilePhotoUri
            ? <Image source={{ uri: profilePhotoUri }} accessibilityLabel="Foto de perfil" style={{ width: 36, height: 36, borderRadius: 18 }} />
            : <View accessibilityLabel={`Perfil de ${user?.name ?? 'usuario'}`} style={{ width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center', backgroundColor: c.surface2 }}>
              <AppText variant="label" tone="accent">{user?.name.trim().charAt(0).toUpperCase() || '?'}</AppText>
            </View>}
          {!back && <View style={{ width: 44, height: 44 }} />}
        </View>

        <AppText variant="title" accessibilityRole="header" numberOfLines={1} style={{ flex: 1, fontSize: 18, textAlign: 'center' }}>{title}</AppText>

        <View style={{ width: 88, flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end' }}>
          <View style={{ width: 44, height: 44, justifyContent: 'center', alignItems: 'center' }}>
            <IconButton
              icon="bell"
              label={unreadAlerts > 0 ? `Avisos: ${alertCountLabel} sin leer` : 'Avisos'}
              onPress={() => { if (!isAlertsScreen) router.push('/avisos-modal' as never); }}
            />
            {unreadAlerts > 0 && <View pointerEvents="none" style={{ position: 'absolute', top: 2, right: 1, minWidth: 18, height: 18, paddingHorizontal: 4, borderRadius: 9, alignItems: 'center', justifyContent: 'center', backgroundColor: c.danger, borderWidth: 1, borderColor: c.surface }}>
              <AppText variant="mono" style={{ color: '#fff', fontSize: 10, lineHeight: 12, fontWeight: '600' }}>{alertCountLabel}</AppText>
            </View>}
          </View>
          {showSettings
            ? <IconButton icon="settings" label="Ajustes y seguridad" onPress={() => router.push('/ajustes')} />
            : <View style={{ width: 44, height: 44 }} />}
        </View>
      </View>
    </View>
  );
}
