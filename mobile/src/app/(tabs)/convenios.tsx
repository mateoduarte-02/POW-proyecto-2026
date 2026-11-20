import { useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { FlatList, Pressable, RefreshControl, ScrollView, TextInput, View } from 'react-native';
import { AppText } from '@/components/atoms/AppText';
import { Button, fullWidthActionButtonStyle } from '@/components/atoms/Button';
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

const TYPES = [
  { value: 'marco_colaboracion', label: 'Marco de colaboración' },
  { value: 'especifico_colaboracion', label: 'Específico de colaboración' },
  { value: 'marco_pasantia', label: 'Marco de pasantía' },
  { value: 'especifico_pasantia', label: 'Específico de pasantía' },
  { value: 'adenda', label: 'Adenda' },
];
const STATUSES = [
  { value: '', label: 'Todos' },
  { value: 'borrador', label: 'Borrador' },
  { value: 'revision', label: 'En revisión' },
  { value: 'aprobado', label: 'Aprobado' },
  { value: 'firmado', label: 'Firmado' },
  { value: 'rescindido', label: 'Rescindido' },
  { value: 'archivado', label: 'Archivado' },
];
const validDate = (value: string) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00.000Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
};

export default function ConveniosScreen() {
  const { c, fontScale } = useTheme();
  const { user, units } = useSession();
  const params = useLocalSearchParams<{ unit?: string }>();
  const [unitId, setUnitId] = useState<string | undefined>(params.unit);
  const [q, setQ] = useState('');
  const [type, setType] = useState('');
  const [status, setStatus] = useState('');
  const [year, setYear] = useState('');
  const [endsTo, setEndsTo] = useState('');
  const [expiry, setExpiry] = useState<'any' | 'expired' | '30' | '90' | '180'>('any');
  const [showFilters, setShowFilters] = useState(false);
  const [items, setItems] = useState<Agreement[]>([]);
  const [page, setPage] = useState(1);
  const [last, setLast] = useState(1);
  const [total, setTotal] = useState(0);
  const [offline, setOffline] = useState(false);
  const [loading, setLoading] = useState(false);

  useEffect(() => { setUnitId(params.unit); }, [params.unit]);

  const load = useCallback(async (p = 1) => {
    setLoading(true);
    const filterYear = /^\d{4}$/.test(year) ? year : undefined;
    const signedFrom = filterYear ? `${filterYear}-01-01` : undefined;
    const signedTo = filterYear ? `${filterYear}-12-31` : undefined;
    const endsToDate = validDate(endsTo) ? endsTo : undefined;
    try {
      const r = await api.get<Page>('/agreements', {
        q, unit_id: unitId, type, status, signed_from: signedFrom, signed_to: signedTo,
        ends_to: endsToDate, expiring_days: ['30', '90', '180'].includes(expiry) ? expiry : undefined,
        expired: expiry === 'expired' ? 1 : undefined, page: p, per_page: 20,
      });
      setItems((prev) => (p === 1 ? r.data : [...prev, ...r.data]));
      setPage(r.meta.current_page); setLast(r.meta.last_page); setTotal(r.meta.total); setOffline(false);
      cacheAgreements(r.data);
    } catch (e) {
      if (e instanceof OfflineError) {
        const term = q.toLowerCase();
        const today = new Date().toISOString().slice(0, 10);
        const list = (await cachedAgreements()).filter((a) => {
          const expiringDays = ['30', '90', '180'].includes(expiry) ? Number(expiry) : null;
          const daysToEnd = a.ends_at ? Math.ceil((Date.parse(`${a.ends_at}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 86_400_000) : null;
          return (!unitId || String(a.unit_id) === unitId) &&
            (!term || `${a.code} ${a.title} ${a.object ?? ''} ${(a.counterparts ?? []).join(' ')}`.toLowerCase().includes(term)) &&
            (!type || a.type === type) && (!status || a.status === status) &&
            (!/^\d{4}$/.test(year) || a.signed_at?.startsWith(`${year}-`)) &&
            (!validDate(endsTo) || (a.ends_at !== null && a.ends_at <= endsTo)) &&
            (expiry === 'any' || (expiry === 'expired' ? a.ends_at !== null && a.ends_at < today : daysToEnd !== null && daysToEnd >= 0 && daysToEnd <= (expiringDays ?? 0)));
        });
        setItems(list); setLast(1); setTotal(list.length); setOffline(true);
      }
    } finally { setLoading(false); }
  }, [q, unitId, type, status, year, endsTo, expiry]);

  useEffect(() => { const t = setTimeout(() => load(1), 300); return () => clearTimeout(t); }, [load]);

  const unitName = units.find((u) => String(u.id) === unitId)?.name;
  const filterChip = (label: string, selected: boolean, onPress: () => void) => (
    <Pressable key={label} accessibilityRole="button" accessibilityState={{ selected }}
      onPress={onPress}
      style={{ minHeight: 40, paddingHorizontal: 12, borderRadius: 20, borderWidth: 1, borderColor: selected ? c.accent : c.line2, backgroundColor: selected ? c.accentSoft : c.surface, justifyContent: 'center' }}>
      <AppText variant="sub" style={{ color: selected ? c.accent : c.ink }}>{label}</AppText>
    </Pressable>
  );
  const fieldStyle = { height: 46, borderWidth: 1, borderColor: c.line2, borderRadius: 8, paddingHorizontal: 12, color: c.ink, backgroundColor: c.surface, fontSize: 15 * fontScale } as const;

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
            <SearchField value={q} onChange={setQ} placeholder="Código, título, objeto o contraparte" />
            <Button label={showFilters ? 'Ocultar filtros avanzados' : 'Filtros avanzados'} variant="secondary" onPress={() => setShowFilters((value) => !value)} />
            {showFilters && (
              <View style={{ gap: 12, padding: 12, borderWidth: 1, borderColor: c.line, borderRadius: 10, backgroundColor: c.surface }}>
                <View style={{ gap: 6 }}>
                  <AppText variant="label">Unidad</AppText>
                  <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
                    {filterChip('Todas', !unitId, () => setUnitId(undefined))}
                    {units.map((unit) => filterChip(unit.name, unitId === String(unit.id), () => setUnitId(String(unit.id))))}
                  </ScrollView>
                </View>
                <View style={{ gap: 6 }}>
                  <AppText variant="label">Tipo</AppText>
                  <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
                    {filterChip('Todos', !type, () => setType(''))}
                    {TYPES.map((option) => filterChip(option.label, type === option.value, () => setType(type === option.value ? '' : option.value)))}
                  </ScrollView>
                </View>
                <View style={{ gap: 6 }}>
                  <AppText variant="label">Estado</AppText>
                  <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
                    {STATUSES.map((option) => filterChip(option.label, status === option.value, () => setStatus(option.value)))}
                  </ScrollView>
                </View>
                <View style={{ flexDirection: 'row', gap: 10 }}>
                  <View style={{ flex: 1, gap: 6 }}>
                    <AppText variant="label">Año de firma</AppText>
                    <TextInput accessibilityLabel="Año de firma" value={year} onChangeText={(value) => setYear(value.replace(/\D/g, '').slice(0, 4))}
                      placeholder="AAAA" keyboardType="number-pad" maxLength={4} style={fieldStyle} />
                  </View>
                  <View style={{ flex: 1, gap: 6 }}>
                    <AppText variant="label">Vence hasta</AppText>
                    <TextInput accessibilityLabel="Vence hasta" value={endsTo} onChangeText={setEndsTo}
                      placeholder="AAAA-MM-DD" keyboardType="numbers-and-punctuation" maxLength={10} style={fieldStyle} />
                  </View>
                </View>
                <View style={{ gap: 6 }}>
                  <AppText variant="label">Plazo</AppText>
                  <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
                    {filterChip('Cualquiera', expiry === 'any', () => setExpiry('any'))}
                    {filterChip('Vencidos', expiry === 'expired', () => setExpiry(expiry === 'expired' ? 'any' : 'expired'))}
                    {(['30', '90', '180'] as const).map((days) => filterChip(`Vence en ${days} días`, expiry === days, () => setExpiry(expiry === days ? 'any' : days)))}
                  </ScrollView>
                </View>
                {(unitId || type || status || year || endsTo || expiry !== 'any' || q) && (
                  <Button label="Limpiar filtros" variant="quiet" onPress={() => {
                    setUnitId(undefined); setType(''); setStatus(''); setYear(''); setEndsTo(''); setExpiry('any'); setQ('');
                  }} />
                )}
              </View>
            )}
            {user?.role === 'gestion' && <Button label="Nuevo convenio" icon="plus" onPress={() => router.push('/convenio/nuevo' as never)} style={fullWidthActionButtonStyle} />}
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
