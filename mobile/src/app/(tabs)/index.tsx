import { useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { RefreshControl, ScrollView, View } from 'react-native';
import { AppText } from '@/components/atoms/AppText';
import { Banner } from '@/components/molecules/Banner';
import { StatTile } from '@/components/molecules/StatTile';
import { AgreementList } from '@/components/organisms/AgreementList';
import { ScreenHeader } from '@/components/organisms/ScreenHeader';
import { SedeCard } from '@/components/organisms/SedeCard';
import { api, OfflineError } from '@/lib/api';
import { useSession } from '@/lib/session';
import { cacheAgreements, cachedAgreements } from '@/lib/storage';
import { useTheme } from '@/lib/theme';
import type { Agreement } from '@/lib/types';

interface Dashboard { totals: { current: number; in_review: number; expiring: number; expired: number }; upcoming: Agreement[]; expired_list: Agreement[]; by_unit: { id: number; n: number }[] }

export default function HomeScreen() {
  const { user } = useSession();
  const { c } = useTheme();
  const params = useLocalSearchParams<{ qrTimeout?: string }>();
  const [d, setD] = useState<Dashboard | null>(null);
  const [offline, setOffline] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [timeoutMsg, setTimeoutMsg] = useState(false);

  const load = useCallback(async () => {
    try {
      const r = await api.get<Dashboard>('/dashboard');
      setD(r); setOffline(false); cacheAgreements([...r.upcoming, ...r.expired_list]);
    } catch (e) {
      if (e instanceof OfflineError) {
        const list = await cachedAgreements();
        const soon = list.filter((a) => a.validity === 'por_vencer' || a.validity === 'vencido');
        setD({ totals: { current: list.filter((a) => a.validity === 'vigente' || a.validity === 'por_vencer').length, in_review: list.filter((a) => a.status === 'revision').length, expiring: soon.filter((a) => a.validity === 'por_vencer').length, expired: soon.filter((a) => a.validity === 'vencido').length }, upcoming: soon, expired_list: [], by_unit: [] });
        setOffline(true);
      }
    }
  }, []);

  useFocusEffect(useCallback(() => { load(); setTimeoutMsg(params.qrTimeout === '1'); }, [load, params.qrTimeout]));

  const counts = Object.fromEntries((d?.by_unit ?? []).map((u) => [u.id, u.n]));
  const deadlines = d ? [...d.expired_list, ...d.upcoming] : [];

  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <ScreenHeader title={`Hola, ${user?.name.split(' ')[0] ?? ''}`} />
      <ScrollView contentContainerStyle={{ padding: 16, gap: 16 }} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={async () => { setRefreshing(true); await load(); setRefreshing(false); }} />}>
        {timeoutMsg && <Banner tone="warn" text="No se detectó ningún código en un minuto. Se cerró el lector." onClose={() => setTimeoutMsg(false)} />}
        {offline && <Banner tone="warn" icon="alert" text="Sin conexión: mostrás la última copia guardada en el teléfono." />}
        <SedeCard counts={counts} />
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <StatTile value={d?.totals.current ?? '–'} label="Vigentes" />
          <StatTile value={d?.totals.in_review ?? '–'} label="En revisión" />
          <StatTile value={d?.totals.expiring ?? '–'} label="Por vencer" tone={d?.totals.expiring ? 'warn' : undefined} />
        </View>
        <View style={{ gap: 8 }}>
          <AppText variant="eyebrow" accessibilityRole="header">Plazos próximos y vencidos</AppText>
          <AgreementList items={deadlines} mode="deadline" empty="No hay vencimientos próximos." />
        </View>
        <AppText variant="sub" style={{ textAlign: 'center' }}>{user?.unit ? `Alcance: ${user.unit.name}` : 'Alcance: todas las unidades'}</AppText>
      </ScrollView>
    </View>
  );
}
