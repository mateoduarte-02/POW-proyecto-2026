import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { RefreshControl, ScrollView, View } from 'react-native';
import { AppText } from '@/components/atoms/AppText';
import { Button } from '@/components/atoms/Button';
import { Card } from '@/components/atoms/Card';
import { Banner } from '@/components/molecules/Banner';
import { ListRow } from '@/components/molecules/ListRow';
import { ScreenHeader } from '@/components/organisms/ScreenHeader';
import { api, OfflineError } from '@/lib/api';
import { pollAlerts, setUnreadAlertCount, simulateNotification } from '@/lib/notifications';
import { useTheme } from '@/lib/theme';
import type { AlertItem } from '@/lib/types';

const DOT: Record<string, 'warn' | 'danger' | 'accent' | 'ok'> = { vencido: 'danger', vencimiento: 'warn', preaviso: 'warn', revision_asignada: 'accent', observacion: 'warn', cambio_estado: 'ok' };
type SimulationKind = 'cancelled' | 'signature' | 'news';

export default function AvisosScreen({ standalone = false }: { standalone?: boolean } = {}) {
  const { c } = useTheme();
  const [list, setList] = useState<AlertItem[] | null>(null);
  const [offline, setOffline] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [simulationBusy, setSimulationBusy] = useState<SimulationKind | null>(null);
  const [simulationMessage, setSimulationMessage] = useState<{ tone: 'info' | 'warn' | 'danger'; text: string } | null>(null);

  const load = useCallback(async () => {
    try {
      const response = await api.get<{ data: AlertItem[]; unread: number }>('/alerts');
      setList(response.data);
      setUnreadAlertCount(response.unread);
      setOffline(false);
    }
    catch (e) {
      if (e instanceof OfflineError) setOffline(true);
      else console.warn('No se pudieron cargar los avisos.', e);
    }
  }, []);
  useFocusEffect(useCallback(() => { load(); }, [load]));

  const open = (al: AlertItem) => {
    if (!al.read) {
      api.post(`/alerts/${al.id}/read`)
        .then(() => pollAlerts())
        .catch((error: unknown) => console.warn('No se pudo marcar el aviso como leído.', error));
    }
    if (al.agreement) router.push(`/convenio/${al.agreement.id}`);
  };

  const markAllAsRead = async () => {
    try {
      await api.post('/alerts/read-all');
      setUnreadAlertCount(0);
      setList((current) => current?.map((alert) => ({ ...alert, read: true })) ?? current);
    } catch (error) {
      console.warn('No se pudieron marcar todos los avisos como leídos.', error);
    }
  };

  const color = (k: string) => ({ warn: c.warn, danger: c.danger, accent: c.accent, ok: c.ok }[DOT[k] ?? 'ok']);

  const simulate = async (kind: SimulationKind) => {
    setSimulationBusy(kind);
    setSimulationMessage(null);
    try {
      const scheduled = await simulateNotification(kind);
      setSimulationMessage(scheduled
        ? { tone: 'info', text: 'Notificación enviada a este teléfono. Cerrá la app y tocala para probar la apertura.' }
        : { tone: 'warn', text: 'No se concedió el permiso de notificaciones. Activálo en los ajustes del teléfono y volvé a intentar.' });
    } catch (error) {
      const detail = error instanceof Error ? error.message : String(error);
      console.error('Falló la simulación de notificación local.', error);
      const nativeModuleMismatch = /ExpoNotificationChannelManager|setNotificationChannelAsync|native module/i.test(detail);
      setSimulationMessage({
        tone: 'danger',
        text: nativeModuleMismatch
          ? 'La app instalada tiene un módulo nativo de notificaciones incompatible. Actualizá Expo Go o reinstalá un development build generado con las dependencias actuales.'
          : `No se pudo enviar la notificación: ${detail}`,
      });
    } finally {
      setSimulationBusy(null);
    }
  };

  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <ScreenHeader title="Avisos" back={standalone} />
      <ScrollView contentContainerStyle={{ padding: 16, gap: 12 }} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={async () => { setRefreshing(true); await load(); setRefreshing(false); }} />}>
        {offline && <Banner tone="warn" text="Sin conexión: no se pudieron actualizar los avisos." />}
        <View style={{ gap: 8 }}>
          <AppText variant="eyebrow" accessibilityRole="header">Simular notificaciones en este teléfono</AppText>
          <AppText variant="sub">Se envían ahora como notificaciones locales. Cada integrante debe pulsar el botón desde su propio teléfono.</AppText>
          {simulationMessage && <Banner tone={simulationMessage.tone} text={simulationMessage.text} />}
          <Button
            label="Simular convenio cancelado"
            icon="file"
            variant="secondary"
            loading={simulationBusy === 'cancelled'}
            disabled={simulationBusy !== null}
            onPress={() => simulate('cancelled')}
          />
          <Button
            label="Simular convenio pendiente de firma"
            icon="clock"
            variant="secondary"
            loading={simulationBusy === 'signature'}
            disabled={simulationBusy !== null}
            onPress={() => simulate('signature')}
          />
          <Button
            label="Simular que hay novedades"
            icon="bell"
            variant="secondary"
            loading={simulationBusy === 'news'}
            disabled={simulationBusy !== null}
            onPress={() => simulate('news')}
          />
        </View>
        <Card>
          {list?.length === 0 && <View style={{ padding: 24, alignItems: 'center' }}><AppText variant="sub">No tenés avisos.</AppText></View>}
          {list?.map((al, i) => (
            <ListRow key={al.id} last={i === list.length - 1}
              eyebrow={al.agreement?.code}
              title={al.title}
              subtitle={al.agreement ? `${al.agreement.type_label} · ${al.agreement.status_label}` : al.body}
              onPress={() => open(al)}
              accessibilityLabel={`${al.read ? '' : 'No leído. '}${al.title}. ${al.body}`}
              right={<View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: al.read ? 'transparent' : color(al.kind), borderWidth: al.read ? 1 : 0, borderColor: c.line2 }} />} />
          ))}
        </Card>
        {list && list.some((a) => !a.read) && <Button label="Marcar todos como leídos" variant="quiet" onPress={markAllAsRead} />}
        <AppText variant="sub">Recibís notificaciones en el teléfono cuando te asignan una revisión, cambia el estado de un convenio o un plazo entra en el período de alerta.</AppText>
      </ScrollView>
    </View>
  );
}
