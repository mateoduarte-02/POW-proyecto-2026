import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Notifications from 'expo-notifications';
import { router } from 'expo-router';
import { useEffect } from 'react';
import { AppState, Platform } from 'react-native';
import { api } from './api';
import type { AlertItem } from './types';

/**
 * Notificaciones locales: la app consulta /alerts?since=... al abrirse y cada
 * 2 minutos mientras está activa, y muestra cada aviso nuevo como notificación
 * del sistema. Al tocarla se abre la ficha (el servidor vuelve a validar el permiso).
 * Para push remotas haría falta un servicio de envío; se documenta como mejora.
 */
Notifications.setNotificationHandler({
  handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: false, shouldSetBadge: true }),
});

const SINCE = 'convenios.alerts.since';

export async function setupNotifications() {
  if (Platform.OS === 'android') {
    await Notifications.setNotificationChannelAsync('convenios', { name: 'Convenios', importance: Notifications.AndroidImportance.HIGH });
  }
  const { granted } = await Notifications.requestPermissionsAsync({ ios: { allowAlert: true, allowBadge: true, allowSound: false } });
  return granted;
}

export async function pollAlerts(): Promise<number> {
  const since = await AsyncStorage.getItem(SINCE);
  const res = await api.get<{ data: AlertItem[]; unread: number }>('/alerts', since ? { since } : { unread: 1 });
  const fresh = since ? res.data : res.data.slice(0, 3); // primer uso: no inundar
  for (const al of fresh.reverse()) {
    await Notifications.scheduleNotificationAsync({
      content: {
        title: al.title,
        body: al.agreement ? `${al.agreement.code} · ${al.agreement.type_label} · ${al.agreement.status_label}` : al.body,
        data: { url: al.agreement ? `/convenio/${al.agreement.id}` : '/avisos' },
      },
      trigger: Platform.OS === 'android' ? { channelId: 'convenios' } : null,
    });
  }
  await AsyncStorage.setItem(SINCE, new Date().toISOString());
  await Notifications.setBadgeCountAsync(res.unread).catch(() => {});
  return res.unread;
}

/** Hook: polling mientras la app está activa y navegación al tocar la notificación. */
export function useAlertPolling(enabled: boolean) {
  useEffect(() => {
    if (!enabled) return;
    setupNotifications().catch(() => {});
    pollAlerts().catch(() => {});
    const t = setInterval(() => { if (AppState.currentState === 'active') pollAlerts().catch(() => {}); }, 120_000);
    const sub = Notifications.addNotificationResponseReceivedListener((r) => {
      const url = r.notification.request.content.data?.url;
      if (typeof url === 'string') router.push(url as never);
    });
    return () => { clearInterval(t); sub.remove(); };
  }, [enabled]);
}
