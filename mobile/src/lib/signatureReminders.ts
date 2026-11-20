import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';
import { setupNotifications } from './notifications';
import type { PendingSignature } from './types';

const REMINDER_IDS = 'convenios.signature-reminder-ids';
const DAY = 24 * 60 * 60 * 1000;

export async function clearSignatureReminders() {
  const saved = await AsyncStorage.getItem(REMINDER_IDS);
  if (!saved) return;
  const ids = JSON.parse(saved) as string[];
  await Promise.all(ids.map(async (id) => {
    try { await Notifications.cancelScheduledNotificationAsync(id); }
    catch (error) { console.warn('No se pudo cancelar un recordatorio de firma.', error); }
  }));
  await AsyncStorage.removeItem(REMINDER_IDS);
}

export async function syncSignatureReminders(items: PendingSignature[]) {
  const previous = JSON.parse((await AsyncStorage.getItem(REMINDER_IDS)) ?? '[]') as string[];
  await Promise.all(previous.map((id) => Notifications.cancelScheduledNotificationAsync(id)));
  await AsyncStorage.removeItem(REMINDER_IDS);
  if (items.length === 0) return;

  if (!(await setupNotifications())) throw new Error('Las notificaciones están desactivadas; habilitalas para recibir recordatorios de firma.');
  const oldest = items[0];
  const since = Date.parse(oldest.pending_since ?? oldest.agreement.updated_at);
  if (!Number.isFinite(since)) throw new Error('No se pudo determinar desde cuándo está pendiente la firma.');

  const ageDays = Math.max(0, Math.floor((Date.now() - since) / DAY));
  const milestones = [1, 3, 7].filter((days) => days > ageDays);
  let nextWeeklyMilestone = Math.floor(ageDays / 7) * 7 + 7;
  while (milestones.length < 3) {
    if (nextWeeklyMilestone > ageDays && !milestones.includes(nextWeeklyMilestone)) milestones.push(nextWeeklyMilestone);
    nextWeeklyMilestone += 7;
  }
  const ids: string[] = [];

  for (const days of milestones) {
    const date = new Date(since + days * DAY);
    if (date.getTime() <= Date.now()) continue;
    ids.push(await Notifications.scheduleNotificationAsync({
      content: {
        title: `Pendiente de firma: ${oldest.agreement.code}`,
        body: `${oldest.agreement.title} lleva ${days} días esperando la firma.`,
        data: { url: '/firmas', agreementId: oldest.agreement.id },
      },
      trigger: Platform.OS === 'android'
        ? { type: Notifications.SchedulableTriggerInputTypes.DATE, date, channelId: 'convenios' }
        : { type: Notifications.SchedulableTriggerInputTypes.DATE, date },
    }));
  }
  await AsyncStorage.setItem(REMINDER_IDS, JSON.stringify(ids));
}
