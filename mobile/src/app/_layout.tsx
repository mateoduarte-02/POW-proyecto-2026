import { Stack, usePathname, useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { useAlertPolling } from '@/lib/notifications';
import { SessionProvider, useSession } from '@/lib/session';
import { ThemeProvider, useTheme } from '@/lib/theme';

/** Guardián de navegación: según el estado de la sesión decide qué pantalla mostrar. */
function Gate() {
  const { phase, user } = useSession();
  const { c, dark } = useTheme();
  const pathname = usePathname();
  const router = useRouter();
  useAlertPolling(phase === 'unlocked' && user?.role !== 'admin');

  useEffect(() => {
    if (phase === 'loading') return;
    const target = { signedOut: 'login', mfa: 'mfa', needsPin: 'pin-setup', locked: 'unlock', unlocked: null }[phase];
    if (target && pathname !== `/${target}`) router.replace(`/${target}` as never);
    else if (!target && user?.role === 'admin' && (pathname === '/' || pathname === '/index' || pathname === '/avisos' || pathname === '/(tabs)' || pathname === '/(tabs)/index')) {
      router.replace('/(tabs)/convenios' as never);
    }
    else if (!target && (pathname === '/login' || pathname === '/pin-setup' || pathname === '/unlock' || pathname === '/')) router.replace('/(tabs)' as never);
  }, [phase, user?.role, pathname, router]);

  if (phase === 'loading') {
    return <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: c.bg }}><ActivityIndicator color={c.accent} /></View>;
  }
  return (
    <>
      <StatusBar style={dark ? 'light' : 'dark'} />
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: c.bg } }}>
        <Stack.Screen name="(tabs)" />
        <Stack.Screen name="login" options={{ gestureEnabled: false }} />
        <Stack.Screen name="mfa" options={{ gestureEnabled: false }} />
        <Stack.Screen name="pin-setup" options={{ gestureEnabled: false }} />
        <Stack.Screen name="unlock" options={{ gestureEnabled: false, animation: 'fade' }} />
        <Stack.Screen name="convenio/[id]" />
        <Stack.Screen name="firmas" />
        <Stack.Screen name="ajustes" options={{ presentation: 'modal' }} />
      </Stack>
    </>
  );
}

export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <ThemeProvider>
        <SessionProvider>
          <Gate />
        </SessionProvider>
      </ThemeProvider>
    </SafeAreaProvider>
  );
}
