import { Tabs } from 'expo-router/js-tabs';
import { Icon, type IconName } from '@/components/atoms/Icon';
import { useSession } from '@/lib/session';
import { useTheme } from '@/lib/theme';

/**
 * Navegación inferior por pestañas: patrón nativo para las 5 tareas frecuentes
 * en el teléfono (consultar, buscar, escanear, ver avisos, ver impacto).
 * La edición compleja (alta, revisión, documentos) queda para la web, donde
 * hay más espacio y teclado: diferencia justificada entre clientes.
 */
export default function TabsLayout() {
  const { c, fontScale } = useTheme();
  const { user } = useSession();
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
      <Tabs.Screen name="avisos" options={{ href: user?.role === 'admin' ? null : undefined, title: 'Avisos', tabBarIcon: icon('bell') }} />
      <Tabs.Screen name="impacto" options={{ title: 'Impacto', tabBarIcon: icon('chart'), tabBarAccessibilityLabel: 'Impacto estimado del sistema' }} />
    </Tabs>
  );
}
