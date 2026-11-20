import AsyncStorage from '@react-native-async-storage/async-storage';
import Constants from 'expo-constants';
import * as Notifications from 'expo-notifications';
import { router } from 'expo-router';
import { useEffect, useSyncExternalStore } from 'react';
import { AppState, Platform } from 'react-native';
import { api } from './api';
import type { AlertItem } from './types';

/**
 * Alertas de convenios locales: la app consulta /alerts?since=... al abrirse
 * y cada 2 minutos mientras está activa. El backend envía por separado un
 * aviso MFA remoto con el código de verificación, enviado a los dispositivos
 * registrados después de una verificación MFA por correo.
 */
Notifications.setNotificationHandler({
  handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: false, shouldSetBadge: true }),
});

const SINCE = 'convenios.alerts.since';
const ANDROID_CHANNEL = 'convenios';
let unreadAlertCount = 0;
const unreadAlertListeners = new Set<() => void>();

export function setUnreadAlertCount(count: number) {
  unreadAlertCount = Math.max(0, Math.floor(count));
  unreadAlertListeners.forEach((listener) => listener());
}

export function useUnreadAlertCount() {
  return useSyncExternalStore(
    (listener) => {
      unreadAlertListeners.add(listener);
      return () => unreadAlertListeners.delete(listener);
    },
    () => unreadAlertCount,
    () => unreadAlertCount,
  );
}

export type MfaPushStatus =
  | 'sent'
  | 'device_not_registered'
  | 'token_unavailable'
  | 'permission_denied'
  | 'project_not_configured'
  | 'native_module_unavailable'
  | 'token_error'
  | 'provider_rejected'
  | 'provider_unavailable';

export class PushTokenError extends Error {
  constructor(public readonly status: Exclude<MfaPushStatus, 'sent' | 'device_not_registered' | 'token_unavailable' | 'provider_rejected' | 'provider_unavailable'>, message: string) {
    super(message);
    this.name = 'PushTokenError';
  }
}

const SIMULATED_NOTIFICATIONS = {
  cancelled: {
    title: 'Convenio cancelado',
    body: 'Se canceló un convenio. Tocá para consultar los convenios.',
    url: '/convenios',
  },
  signature: {
    title: 'Aún tienes un convenio por firmar',
    body: 'Hay un convenio pendiente de firma. Tocá para revisar tus pendientes.',
    url: '/(tabs)',
  },
  news: {
    title: 'Hay novedades',
    body: 'Hay novedades para revisar en Convenios UNLPam. Tocá para abrir los avisos.',
    url: '/avisos',
  },
} as const;

export async function setupNotifications() {
  if (Platform.OS === 'android') {
    await Notifications.setNotificationChannelAsync(ANDROID_CHANNEL, { name: 'Convenios', importance: Notifications.AndroidImportance.HIGH });
  }
  const { granted } = await Notifications.requestPermissionsAsync({ ios: { allowAlert: true, allowBadge: true, allowSound: false } });
  return granted;
}

export async function simulateNotification(kind: keyof typeof SIMULATED_NOTIFICATIONS): Promise<boolean> {
  if (Platform.OS === 'web') {
    throw new Error('Las notificaciones de prueba están disponibles en Android y iOS.');
  }
  if (!(await setupNotifications())) return false;

  const notification = SIMULATED_NOTIFICATIONS[kind];
  await Notifications.scheduleNotificationAsync({
    content: {
      title: notification.title,
      body: notification.body,
      data: { url: notification.url },
    },
    trigger: Platform.OS === 'android' ? { channelId: ANDROID_CHANNEL } : null,
  });
  return true;
}

export async function getMfaPushToken(): Promise<string> {
  let granted: boolean;
  try {
    granted = await setupNotifications();
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    if (/ExpoNotificationChannelManager|setNotificationChannelAsync|native module/i.test(detail)) {
      throw new PushTokenError('native_module_unavailable', 'La app instalada no incluye el módulo nativo de notificaciones. Reinstalá el development build actualizado.');
    }
    throw new PushTokenError('token_error', detail);
  }
  if (!granted) {
    throw new PushTokenError('permission_denied', 'El permiso de notificaciones está desactivado para esta app en Android.');
  }

  const extra = Constants.expoConfig?.extra as { eas?: { projectId?: string } } | undefined;
  const projectId = process.env.EXPO_PUBLIC_EAS_PROJECT_ID ?? extra?.eas?.projectId ?? Constants.easConfig?.projectId;
  if (!projectId) {
    throw new PushTokenError('project_not_configured', 'No se encontró el ID del proyecto EAS en la configuración instalada.');
  }

  try {
    const result = await Notifications.getExpoPushTokenAsync({ projectId });
    return result.data;
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    throw new PushTokenError('token_error', detail);
  }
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
      trigger: Platform.OS === 'android' ? { channelId: ANDROID_CHANNEL } : null,
    });
  }
  await AsyncStorage.setItem(SINCE, new Date().toISOString());
  setUnreadAlertCount(res.unread);
  await Notifications.setBadgeCountAsync(res.unread).catch(() => {});
  return res.unread;
}

/** Hook: polling mientras la app está activa y navegación al tocar la notificación. */
export function useAlertPolling(enabled: boolean) {
  useEffect(() => {
    if (!enabled) {
      setUnreadAlertCount(0);
      return;
    }
    setupNotifications().catch((error: unknown) => console.warn('No se pudieron inicializar las notificaciones.', error));
    pollAlerts().catch((error: unknown) => console.warn('No se pudieron consultar los avisos.', error));
    const t = setInterval(() => {
      if (AppState.currentState === 'active') {
        pollAlerts().catch((error: unknown) => console.warn('No se pudieron consultar los avisos.', error));
      }
    }, 120_000);
    const handledResponses = new Set<string>();
    const openNotification = (response: Notifications.NotificationResponse) => {
      const request = response.notification.request;
      if (handledResponses.has(request.identifier)) return;
      handledResponses.add(request.identifier);

      const destination = request.content.data?.url;
      if (typeof destination === 'string') {
        const isAgreement = /^\/convenio\/\d+$/.test(destination);
        const isKnownRoute = destination === '/avisos' || destination === '/convenios' || destination === '/(tabs)' || destination === '/firmas';
        router.push(isAgreement || isKnownRoute ? destination as never : '/avisos');
      }
      Notifications.clearLastNotificationResponseAsync().catch((error: unknown) => {
        console.warn('No se pudo limpiar la respuesta de notificación.', error);
      });
    };
    const sub = Notifications.addNotificationResponseReceivedListener((r) => {
      openNotification(r);
    });
    Notifications.getLastNotificationResponseAsync()
      .then((response) => { if (response) openNotification(response); })
      .catch((error: unknown) => console.warn('No se pudo recuperar la notificación abierta.', error));

    return () => { clearInterval(t); sub.remove(); };
  }, [enabled]);
}
