import AsyncStorage from '@react-native-async-storage/async-storage';
import { useCallback, useState } from 'react';
import { useFocusEffect } from 'expo-router';
import { Alert, ScrollView, View } from 'react-native';
import { AppText } from '@/components/atoms/AppText';
import { Button } from '@/components/atoms/Button';
import { Card } from '@/components/atoms/Card';
import { Banner } from '@/components/molecules/Banner';
import { ScreenHeader } from '@/components/organisms/ScreenHeader';
import { api, OfflineError } from '@/lib/api';
import { cacheAgreements } from '@/lib/storage';
import { discardPendingOperation, getPendingOperations, savePendingOperations, type PendingOperation } from '@/lib/offlineQueue';
import { useSession } from '@/lib/session';
import { useTheme } from '@/lib/theme';
import type { Agreement } from '@/lib/types';

const LAST_SYNC_KEY = 'convenios.sync.last';
const OP_STATE: Record<PendingOperation['state'], string> = {
  pending: 'Pendiente de envío',
  conflict: 'Conflicto',
  rejected: 'Rechazado',
};

type SyncResponse = {
  server_time: string;
  agreements: Agreement[] | { data?: Agreement[] };
};
type PushResult = {
  client_op_id: string;
  status: string;
  agreement?: Agreement;
  server?: Agreement;
  errors?: Record<string, string[]>;
  message?: string;
};

function agreementList(value: SyncResponse['agreements']): Agreement[] {
  return Array.isArray(value) ? value : value.data ?? [];
}

export default function SincronizacionScreen() {
  const { c } = useTheme();
  const { user } = useSession();
  const canSynchronize = user?.role === 'gestion' || user?.role === 'revision';
  const canViewSync = canSynchronize || user?.role === 'consulta';
  const readOnly = user?.role === 'consulta';
  const [lastSync, setLastSync] = useState<string | null>(null);
  const [syncing, setSyncing] = useState(false);
  const [syncedCount, setSyncedCount] = useState<number | null>(null);
  const [operations, setOperations] = useState<PendingOperation[]>([]);
  const [queueError, setQueueError] = useState<string | null>(null);
  const [message, setMessage] = useState<{ tone: 'info' | 'danger'; text: string } | null>(null);

  useFocusEffect(useCallback(() => {
    let active = true;
    Promise.all([AsyncStorage.getItem(LAST_SYNC_KEY), canSynchronize ? getPendingOperations() : Promise.resolve([])]).then(([value, pending]) => {
      if (active) {
        setLastSync(value);
        setOperations(pending);
        setQueueError(null);
      }
    }).catch((error: unknown) => {
      if (active) setQueueError(error instanceof Error ? error.message : 'No se pudo leer la cola local.');
    });
    return () => { active = false; };
  }, [canSynchronize]));

  const synchronize = async () => {
    if (!canViewSync || syncing) return;
    setSyncing(true);
    setMessage(null);
    try {
      const currentQueue = canSynchronize ? await getPendingOperations() : [];
      const pending = currentQueue.filter((operation) => operation.state === 'pending');
      const appliedAgreements: Agreement[] = [];
      let applied = 0;
      let conflicts = 0;
      let rejected = 0;

      if (pending.length) {
        const push = await api.post<{ results: PushResult[] }>('/sync/push', {
          operations: pending.map(({ client_op_id, action, data }) => ({ client_op_id, action, data })),
        });
        const remaining = [...currentQueue];
        for (const result of push.results) {
          const index = remaining.findIndex((operation) => operation.client_op_id === result.client_op_id);
          if (index < 0) continue;
          if (result.status === 'applied') {
            applied++;
            remaining.splice(index, 1);
            if (result.agreement) appliedAgreements.push(result.agreement);
          } else if (result.status === 'conflict') {
            conflicts++;
            remaining[index] = { ...remaining[index], state: 'conflict', server: result.server };
          } else {
            rejected++;
            remaining[index] = {
              ...remaining[index],
              state: 'rejected',
              errors: result.errors ?? { general: [result.message ?? 'El servidor rechazó esta operación.'] },
            };
          }
        }
        await savePendingOperations(remaining);
        setOperations(remaining);
        if (appliedAgreements.length) await cacheAgreements(appliedAgreements, true);
      }

      const since = await AsyncStorage.getItem(LAST_SYNC_KEY);
      const response = await api.get<SyncResponse>('/sync/pull', since ? { since } : undefined);
      const agreements = agreementList(response.agreements);
      await cacheAgreements([...appliedAgreements, ...agreements], true);
      const syncedAt = response.server_time || new Date().toISOString();
      await AsyncStorage.setItem(LAST_SYNC_KEY, syncedAt);
      setLastSync(syncedAt);
      setSyncedCount(agreements.length);
      setOperations(canSynchronize ? await getPendingOperations() : []);
      setQueueError(null);
      setMessage({
        tone: 'info',
        text: readOnly
          ? `Actualización completada: ${agreements.length} convenios descargados para consulta.`
          : `Sincronización completada: ${applied} aplicados, ${conflicts} conflictos, ${rejected} rechazados; ${agreements.length} convenios descargados.`,
      });
    } catch (error) {
      setMessage({
        tone: 'danger',
        text: error instanceof OfflineError
          ? 'No hay conexión. Conectate a internet e intentá sincronizar nuevamente.'
          : error instanceof Error ? error.message : 'No se pudo sincronizar la información.',
      });
    } finally {
      setSyncing(false);
    }
  };

  const discard = (operation: PendingOperation) => {
    Alert.alert('Descartar cambio', `¿Eliminar «${operation.label}» de la cola local?`, [
      { text: 'Cancelar', style: 'cancel' },
      { text: 'Descartar', style: 'destructive', onPress: () => {
        discardPendingOperation(operation.client_op_id).then(async () => {
          setOperations(await getPendingOperations());
          setQueueError(null);
        }).catch((error: unknown) => setQueueError(error instanceof Error ? error.message : 'No se pudo descartar el cambio.'));
      } },
    ]);
  };

  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <ScreenHeader title="Sincronización" />
      {!canViewSync ? (
        <View style={{ padding: 16 }}>
          <Banner tone="warn" text="La sincronización está disponible para Gestión, Autoridad firmante y Consulta." />
        </View>
      ) : (
        <ScrollView contentContainerStyle={{ padding: 16, gap: 12 }}>
          <Card style={{ padding: 16, gap: 10 }}>
            <AppText variant="heading">Datos para consultar sin conexión</AppText>
            <AppText variant="sub">{readOnly
              ? 'Podés actualizar los convenios disponibles para consulta. Este rol no envía cambios al servidor.'
              : 'Los borradores creados sin conexión se guardan en este teléfono. Al sincronizar se envían y también se descargan los cambios del servidor.'}</AppText>
            {lastSync && <AppText variant="sub">Última sincronización: {new Date(lastSync).toLocaleString('es-AR')}</AppText>}
            {syncedCount !== null && <AppText variant="sub">Convenios actualizados en la última sincronización: {syncedCount}</AppText>}
            {canSynchronize && <AppText variant="sub">{operations.length} cambios en cola</AppText>}
            {queueError && <Banner tone="danger" text={queueError} />}
            {message && <Banner tone={message.tone} text={message.text} />}
            <Button label={syncing ? 'Sincronizando…' : readOnly ? 'Actualizar convenios' : 'Sincronizar ahora'} icon="sync" onPress={() => { void synchronize(); }} loading={syncing} />
          </Card>
          {operations.map((operation) => (
            <Card key={operation.client_op_id} style={{ padding: 14, gap: 8 }}>
              <AppText variant="label">{operation.label}</AppText>
              <AppText variant="sub">{new Date(operation.created_at).toLocaleString('es-AR')} · {OP_STATE[operation.state]}</AppText>
              {operation.server && <AppText variant="sub">El servidor tiene «{operation.server.title}» (versión {operation.server.version}).</AppText>}
              {operation.errors && <Banner tone="danger" text={Object.values(operation.errors).flat().join(' ')} />}
              <Button label="Descartar cambio" variant="quiet" onPress={() => discard(operation)} />
            </Card>
          ))}
        </ScrollView>
      )}
    </View>
  );
}
