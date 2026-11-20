import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { RefreshControl, ScrollView, View } from 'react-native';
import { AppText } from '@/components/atoms/AppText';
import { Button } from '@/components/atoms/Button';
import { Card } from '@/components/atoms/Card';
import { Banner } from '@/components/molecules/Banner';
import { ListRow } from '@/components/molecules/ListRow';
import { StatTile } from '@/components/molecules/StatTile';
import { AgreementList } from '@/components/organisms/AgreementList';
import { ScreenHeader } from '@/components/organisms/ScreenHeader';
import { SedeCard } from '@/components/organisms/SedeCard';
import { api, OfflineError } from '@/lib/api';
import { fmtDate } from '@/lib/format';
import { useSession } from '@/lib/session';
import { cacheDashboard, cachedAgreements, cachedDashboard } from '@/lib/storage';
import { useTheme } from '@/lib/theme';
import type { Agreement, Dashboard } from '@/lib/types';

const STATUS: Record<string, string> = { borrador: 'Borrador', revision: 'En revisión', aprobado: 'Aprobado', firmado: 'Firmado', rescindido: 'Rescindido', archivado: 'Archivado' };

export default function HomeScreen() {
  const { user } = useSession();
  const canSign = user?.role === 'gestion';
  const showReviewStats = user?.role !== 'gestion';
  const { c } = useTheme();
  const params = useLocalSearchParams<{ qrTimeout?: string }>();
  const [d, setD] = useState<Dashboard | null>(null);
  const [offline, setOffline] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [timeoutMsg, setTimeoutMsg] = useState(false);

  const load = useCallback(async () => {
    try {
      const r = await api.get<Dashboard>('/dashboard');
      setD(r); setOffline(false); await cacheDashboard(r);
    } catch (e) {
      if (e instanceof OfflineError) {
        const [snapshot, list] = await Promise.all([cachedDashboard(), cachedAgreements()]);
        if (snapshot) {
          setD(snapshot);
          setOffline(true);
          return;
        }
        const soon = list.filter((a) => a.validity === 'por_vencer' || a.validity === 'vencido');
        setD({
          totals: {
            current: list.filter((a) => a.validity === 'vigente' || a.validity === 'por_vencer').length,
            in_review: list.filter((a) => a.status === 'revision').length,
            expiring: soon.filter((a) => a.validity === 'por_vencer').length,
            expired: soon.filter((a) => a.validity === 'vencido').length,
            signed_last_year: null,
          },
          upcoming: soon, expired_list: [], by_unit: [], recent_movements: [],
          pending_signatures: canSign ? list.filter((a) => a.status === 'aprobado') : [],
        });
        setOffline(true);
      }
    }
  }, [canSign]);

  useFocusEffect(useCallback(() => { load(); setTimeoutMsg(params.qrTimeout === '1'); }, [load, params.qrTimeout]));

  const counts = Object.fromEntries((d?.by_unit ?? []).map((u) => [u.id, u.n]));
  const deadlines = d ? [...d.expired_list, ...d.upcoming] : [];

  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <ScreenHeader title={`Hola, ${user?.name.split(' ')[0] ?? ''}`} />
      <ScrollView contentContainerStyle={{ padding: 16, gap: 16 }} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={async () => { setRefreshing(true); await load(); setRefreshing(false); }} />}>
        {timeoutMsg && <Banner tone="warn" text="No se detectó ningún código en un minuto. Se cerró el lector." onClose={() => setTimeoutMsg(false)} />}
        {offline && <Banner tone="warn" icon="alert" text="Sin conexión: mostrás la última copia guardada en el teléfono." />}
        {user?.role === 'revision' && <Button label="Ver pendientes de firma" variant="secondary" onPress={() => router.push('/firmas')} />}
        <SedeCard counts={counts} />
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <StatTile value={d?.totals.current ?? '–'} label="Vigentes" />
          {showReviewStats && <StatTile value={d?.totals.in_review ?? '–'} label="En revisión" />}
          <StatTile value={d?.totals.expiring ?? '–'} label="Por vencer" tone={d?.totals.expiring ? 'warn' : undefined} />
        </View>
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <StatTile value={d?.totals.signed_last_year ?? '–'} label="Firmados último año" />
          <StatTile value={d?.pending_signatures.length ?? '–'} label="Pendientes de firma" />
        </View>
        <View style={{ gap: 8 }}>
          <AppText variant="eyebrow" accessibilityRole="header">Mis pendientes de firma</AppText>
          <AgreementList items={d?.pending_signatures ?? []} empty="No tenés convenios pendientes de firma." />
        </View>
        <View style={{ gap: 8 }}>
          <AppText variant="eyebrow" accessibilityRole="header">Últimos movimientos</AppText>
          {d?.recent_movements.length ? (
            <Card>
              {d.recent_movements.map((movement, index) => (
                <ListRow
                  key={movement.id}
                  eyebrow={movement.agreement.code}
                  title={movement.agreement.title}
                  subtitle={`${STATUS[movement.to_status] ?? movement.to_status} · ${fmtDate(movement.created_at)}${movement.user ? ` · ${movement.user}` : ''}`}
                  last={index === d.recent_movements.length - 1}
                  onPress={() => router.push(`/convenio/${movement.agreement.id}`)}
                  accessibilityLabel={`${movement.agreement.code}, ${movement.agreement.title}, ${STATUS[movement.to_status] ?? movement.to_status}, ${fmtDate(movement.created_at)}`}
                />
              ))}
            </Card>
          ) : <Card style={{ padding: 20, alignItems: 'center' }}><AppText variant="sub">No hay movimientos recientes.</AppText></Card>}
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
