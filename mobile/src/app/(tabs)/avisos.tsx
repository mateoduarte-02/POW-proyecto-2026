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
import { useTheme } from '@/lib/theme';
import type { AlertItem } from '@/lib/types';

const DOT: Record<string, 'warn' | 'danger' | 'accent' | 'ok'> = { vencido: 'danger', vencimiento: 'warn', preaviso: 'warn', revision_asignada: 'accent', observacion: 'warn', cambio_estado: 'ok' };

export default function AvisosScreen() {
  const { c } = useTheme();
  const [list, setList] = useState<AlertItem[] | null>(null);
  const [offline, setOffline] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    try { setList((await api.get<{ data: AlertItem[] }>('/alerts')).data); setOffline(false); }
    catch (e) { if (e instanceof OfflineError) setOffline(true); }
  }, []);
  useFocusEffect(useCallback(() => { load(); }, [load]));

  const open = async (al: AlertItem) => {
    api.post(`/alerts/${al.id}/read`).catch(() => {});
    if (al.agreement) router.push(`/convenio/${al.agreement.id}`);
  };

  const color = (k: string) => ({ warn: c.warn, danger: c.danger, accent: c.accent, ok: c.ok }[DOT[k] ?? 'ok']);

  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <ScreenHeader title="Avisos" />
      <ScrollView contentContainerStyle={{ padding: 16, gap: 12 }} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={async () => { setRefreshing(true); await load(); setRefreshing(false); }} />}>
        {offline && <Banner tone="warn" text="Sin conexión: no se pudieron actualizar los avisos." />}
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
        {list && list.some((a) => !a.read) && <Button label="Marcar todos como leídos" variant="quiet" onPress={async () => { await api.post('/alerts/read-all').catch(() => {}); load(); }} />}
        <AppText variant="sub">Recibís notificaciones en el teléfono cuando te asignan una revisión, cambia el estado de un convenio o un plazo entra en el período de alerta.</AppText>
      </ScrollView>
    </View>
  );
}
