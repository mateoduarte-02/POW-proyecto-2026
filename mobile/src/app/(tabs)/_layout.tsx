import { Tabs } from 'expo-router/js-tabs';
import { Icon, type IconName } from '@/components/atoms/Icon';
import { useSession } from '@/lib/session';
import { useTheme } from '@/lib/theme';

/** Navegación inferior adaptada a las tareas disponibles para cada rol. */
export default function TabsLayout() {
  const { c, fontScale } = useTheme();
  const { user } = useSession();
  const isManagement = user?.role === 'gestion';
  const isReviewer = user?.role === 'revision';
  const isConsultation = user?.role === 'consulta';
  const canViewReview = isReviewer || isConsultation;
  const canViewSync = isManagement || isReviewer || isConsultation;
  const icon = (name: IconName) => ({ color }: { color: unknown }) => <Icon name={name} color={typeof color === 'string' ? color : c.ink3} />;
  return (
    <Tabs screenOptions={{
      headerShown: false,
      tabBarActiveTintColor: c.accent,
      tabBarInactiveTintColor: c.ink3,
      tabBarStyle: { backgroundColor: c.surface, borderTopColor: c.line, minHeight: 60 },
      tabBarLabelStyle: { fontSize: 11.5 * fontScale, fontWeight: '500' },
    }}>
      <Tabs.Screen name="index" options={{ href: user?.role === 'admin' ? null : undefined, title: 'Inicio', tabBarIcon: icon('home'), tabBarAccessibilityLabel: 'Inicio' }} />
      <Tabs.Screen name="convenios" options={{ title: 'Convenios', tabBarIcon: icon('file') }} />
      <Tabs.Screen name="escanear" options={{ title: 'Escanear', tabBarIcon: icon('qr'), tabBarAccessibilityLabel: 'Escanear código QR' }} />
      <Tabs.Screen name="avisos" options={{ href: user?.role === 'admin' || isManagement || isReviewer || isConsultation ? null : undefined, title: 'Avisos', tabBarIcon: icon('bell') }} />
      <Tabs.Screen name="impacto" options={{ href: user?.role === 'admin' || isManagement || isReviewer || isConsultation ? null : undefined, title: 'Impacto', tabBarIcon: icon('chart'), tabBarAccessibilityLabel: 'Impacto estimado del sistema' }} />
      <Tabs.Screen name="usuarios" options={{ href: user?.role === 'admin' ? undefined : null, title: 'Usuarios', tabBarIcon: icon('users') }} />
      <Tabs.Screen name="revision" options={{ href: canViewReview ? undefined : null, title: 'Revisión', tabBarIcon: icon('check') }} />
      <Tabs.Screen name="sincronizacion" options={{ href: canViewSync ? undefined : null, title: 'Sincronización', tabBarIcon: icon('sync') }} />
    </Tabs>
  );
}
