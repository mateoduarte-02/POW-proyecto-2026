import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { FlatList, RefreshControl, View } from 'react-native';
import { AppText } from '@/components/atoms/AppText';
import { Button } from '@/components/atoms/Button';
import { Banner } from '@/components/molecules/Banner';
import { ListRow } from '@/components/molecules/ListRow';
import { ScreenHeader } from '@/components/organisms/ScreenHeader';
import { api } from '@/lib/api';
import { useSession } from '@/lib/session';
import { useTheme } from '@/lib/theme';
import type { Agreement } from '@/lib/types';

type ReviewItem = Agreement & { pending_observations?: number };

export default function RevisionScreen() {
  const { c } = useTheme();
  const { user } = useSession();
  const canViewReview = user?.role === 'revision' || user?.role === 'consulta';
  const [items, setItems] = useState<ReviewItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!canViewReview) return;
    setLoading(true);
    try {
      const response = await api.get<{ data: ReviewItem[]; pending?: Record<string, number> }>('/reviews');
      setItems(response.data.map((item) => ({
        ...item,
        pending_observations: response.pending?.[String(item.id)] ?? 0,
      })));
      setError(null);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'No se pudo cargar la bandeja de revisión.');
    } finally {
      setLoading(false);
    }
  }, [canViewReview]);

  useFocusEffect(useCallback(() => { void load(); }, [load]));

  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <ScreenHeader title="Revisión" />
      {!canViewReview ? (
        <View style={{ padding: 16 }}>
          <Banner tone="warn" text="Esta bandeja está disponible para Autoridad firmante." />
        </View>
      ) : (
        <FlatList
          data={items}
          keyExtractor={(item) => String(item.id)}
          contentContainerStyle={{ padding: 16, flexGrow: 1 }}
          refreshControl={<RefreshControl refreshing={loading} onRefresh={() => { void load(); }} />}
          ListHeaderComponent={
            <View style={{ gap: 10, marginBottom: 12 }}>
              {user?.role === 'revision' && <Button label="Ver pendientes de firma" variant="secondary" onPress={() => router.push('/firmas')} />}
              {user?.role === 'consulta' && <Banner tone="warn" text="Tu rol puede consultar la bandeja, pero solo el equipo revisor aprueba o devuelve." />}
              <AppText variant="sub">{items.length} convenios esperan revisión.</AppText>
              {error && <Banner tone="danger" text={error} />}
              {error && <Button label="Reintentar" variant="secondary" onPress={() => { void load(); }} />}
            </View>
          }
          renderItem={({ item, index }) => (
            <View style={{ backgroundColor: c.surface, borderLeftWidth: 1, borderRightWidth: 1, borderTopWidth: index === 0 ? 1 : 0, borderBottomWidth: 1, borderColor: c.line, borderTopLeftRadius: index === 0 ? 10 : 0, borderTopRightRadius: index === 0 ? 10 : 0, overflow: 'hidden' }}>
              <ListRow
                eyebrow={item.code}
                title={item.title}
                subtitle={`${item.unit?.name ?? 'Unidad sin nombre'} · ${item.type_label}${item.pending_observations ? ` · ${item.pending_observations} observaciones pendientes` : ''}`}
                onPress={() => router.push(`/convenio/${item.id}`)}
                accessibilityLabel={`${item.code}, ${item.title}, en revisión`}
              />
            </View>
          )}
          ListEmptyComponent={!loading && !error ? (
            <View style={{ padding: 32, alignItems: 'center' }}>
              <AppText variant="sub">No hay convenios pendientes de revisión.</AppText>
            </View>
          ) : undefined}
        />
      )}
    </View>
  );
}
