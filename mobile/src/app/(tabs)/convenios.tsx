import { useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { FlatList, RefreshControl, View } from 'react-native';
import { AppText } from '@/components/atoms/AppText';
import { Button } from '@/components/atoms/Button';
import { StatusBadge } from '@/components/atoms/StatusBadge';
import { Banner } from '@/components/molecules/Banner';
import { ListRow } from '@/components/molecules/ListRow';
import { SearchField } from '@/components/molecules/SearchField';
import { ScreenHeader } from '@/components/organisms/ScreenHeader';
import { router } from 'expo-router';
import { api, OfflineError } from '@/lib/api';
import { useSession } from '@/lib/session';
import { cacheAgreements, cachedAgreements } from '@/lib/storage';
import { useTheme } from '@/lib/theme';
import type { Agreement } from '@/lib/types';

interface Page { data: Agreement[]; meta: { current_page: number; last_page: number; total: number } }

export default function ConveniosScreen() {
  const { c } = useTheme();
  const { units } = useSession();
  const params = useLocalSearchParams<{ unit?: string }>();
  const [unitId, setUnitId] = useState<string | undefined>(params.unit);
  const [q, setQ] = useState('');
  const [items, setItems] = useState<Agreement[]>([]);
  const [page, setPage] = useState(1);
  const [last, setLast] = useState(1);
  const [total, setTotal] = useState(0);
  const [offline, setOffline] = useState(false);
  const [loading, setLoading] = useState(false);

  useEffect(() => { setUnitId(params.unit); }, [params.unit]);

  const load = useCallback(async (p = 1) => {
    setLoading(true);
    try {
      const r = await api.get<Page>('/agreements', { q, unit_id: unitId, page: p, per_page: 20 });
      setItems((prev) => (p === 1 ? r.data : [...prev, ...r.data]));
      setPage(r.meta.current_page); setLast(r.meta.last_page); setTotal(r.meta.total); setOffline(false);
      cacheAgreements(r.data);
    } catch (e) {
      if (e instanceof OfflineError) {
        const term = q.toLowerCase();
        const list = (await cachedAgreements()).filter((a) => (!unitId || String(a.unit_id) === unitId) && (!term || `${a.code} ${a.title}`.toLowerCase().includes(term)));
        setItems(list); setLast(1); setTotal(list.length); setOffline(true);
      }
    } finally { setLoading(false); }
  }, [q, unitId]);

  useEffect(() => { const t = setTimeout(() => load(1), 300); return () => clearTimeout(t); }, [load]);

  const unitName = units.find((u) => String(u.id) === unitId)?.name;

  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <ScreenHeader title="Convenios" />
      <FlatList
        data={items}
        keyExtractor={(a) => String(a.id)}
        contentContainerStyle={{ padding: 16, gap: 0 }}
        refreshControl={<RefreshControl refreshing={loading && page === 1} onRefresh={() => load(1)} />}
        ListHeaderComponent={
          <View style={{ gap: 12, marginBottom: 12 }}>
            <SearchField value={q} onChange={setQ} placeholder="Buscar por código o título" />
            {unitName && (
              <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
                <AppText variant="sub">Unidad: <AppText variant="sub" style={{ color: c.ink, fontWeight: '500' }}>{unitName}</AppText></AppText>
                <Button label="Quitar" variant="quiet" onPress={() => setUnitId(undefined)} style={{ minHeight: 36 }} />
              </View>
            )}
            {offline && <Banner tone="warn" text="Sin conexión: resultados desde la copia local." />}
            <AppText variant="sub" accessibilityLiveRegion="polite">{total} resultados</AppText>
          </View>
        }
        renderItem={({ item: a, index }) => (
          <View style={{ backgroundColor: c.surface, borderLeftWidth: 1, borderRightWidth: 1, borderTopWidth: index === 0 ? 1 : 0, borderBottomWidth: index === items.length - 1 ? 1 : 0, borderColor: c.line, borderTopLeftRadius: index === 0 ? 10 : 0, borderTopRightRadius: index === 0 ? 10 : 0, borderBottomLeftRadius: index === items.length - 1 ? 10 : 0, borderBottomRightRadius: index === items.length - 1 ? 10 : 0, overflow: 'hidden' }}>
            <ListRow eyebrow={a.code} title={a.title} subtitle={a.type_label} last={index === items.length - 1}
              right={<StatusBadge status={a.status} label={a.status_label} />}
              onPress={() => router.push(`/convenio/${a.id}`)}
              accessibilityLabel={`${a.code}, ${a.title}, ${a.type_label}, ${a.status_label}`} />
          </View>
        )}
        ListEmptyComponent={!loading ? <View style={{ padding: 32, alignItems: 'center' }}><AppText variant="sub">Sin resultados para esta búsqueda.</AppText></View> : undefined}
        onEndReached={() => { if (!loading && page < last) load(page + 1); }}
        onEndReachedThreshold={0.4}
      />
    </View>
  );
}
