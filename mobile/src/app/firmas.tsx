import { router, useFocusEffect } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { FlatList, RefreshControl, View } from 'react-native';
import { AppText } from '@/components/atoms/AppText';
import { Banner } from '@/components/molecules/Banner';
import { ListRow } from '@/components/molecules/ListRow';
import { ScreenHeader } from '@/components/organisms/ScreenHeader';
import { api } from '@/lib/api';
import { fmtDate } from '@/lib/format';
import { useSession } from '@/lib/session';
import { syncSignatureReminders } from '@/lib/signatureReminders';
import { useTheme } from '@/lib/theme';
import type { Agreement, PendingSignature } from '@/lib/types';

interface Page {
  data: PendingSignature[];
  meta: { current_page: number; last_page: number; total: number };
}

function daysWaiting(item: PendingSignature) {
  const since = Date.parse(item.pending_since ?? item.agreement.updated_at);
  return Number.isFinite(since) ? Math.max(0, Math.floor((Date.now() - since) / 86_400_000)) : 0;
}

export default function FirmasScreen() {
  const { c } = useTheme();
  const { user } = useSession();
  const [items, setItems] = useState<PendingSignature[]>([]);
  const itemsRef = useRef<PendingSignature[]>([]);
  const [page, setPage] = useState(1);
  const [last, setLast] = useState(1);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [reminderMessage, setReminderMessage] = useState<string | null>(null);

  const load = useCallback(async (targetPage = 1) => {
    if (user?.role !== 'revision') return;
    setLoading(true);
    try {
      const response = await api.get<Page>('/signatures/pending', { page: targetPage });
      const next = targetPage === 1 ? response.data : [...itemsRef.current, ...response.data];
      itemsRef.current = next;
      setItems(next);
      setPage(response.meta.current_page);
      setLast(response.meta.last_page);
      setTotal(response.meta.total);
      setError(null);
      if (targetPage === 1) {
        try {
          await syncSignatureReminders(response.data);
          setReminderMessage(null);
        } catch (e) {
          setReminderMessage(e instanceof Error ? e.message : 'No se pudieron programar recordatorios.');
        }
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudieron cargar los pendientes de firma.');
    } finally { setLoading(false); }
  }, [user?.role]);

  useFocusEffect(useCallback(() => { void load(1); }, [load]));

  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <ScreenHeader title="Pendientes de firma" back />
      {user?.role !== 'revision' ? (
        <View style={{ padding: 16 }}><Banner tone="danger" text="Esta bandeja está disponible para el rol Autoridad firmante." /></View>
      ) : (
        <FlatList
          data={items}
          keyExtractor={(item) => String(item.agreement.id)}
          contentContainerStyle={{ padding: 16, flexGrow: 1 }}
          refreshControl={<RefreshControl refreshing={loading && page === 1} onRefresh={() => load(1)} />}
          ListHeaderComponent={
            <View style={{ gap: 10, marginBottom: 12 }}>
              <AppText variant="sub">{total} convenios aprobados esperan firma.</AppText>
              {reminderMessage && <Banner tone="warn" text={reminderMessage} />}
              {error && <Banner tone="danger" text={error} />}
            </View>
          }
          renderItem={({ item, index }) => {
            const agreement: Agreement = item.agreement;
            const age = daysWaiting(item);
            return (
              <View style={{ backgroundColor: c.surface, borderLeftWidth: 1, borderRightWidth: 1, borderTopWidth: index === 0 ? 1 : 0, borderBottomWidth: 1, borderColor: c.line, borderTopLeftRadius: index === 0 ? 10 : 0, borderTopRightRadius: index === 0 ? 10 : 0, overflow: 'hidden' }}>
                <ListRow eyebrow={agreement.code} title={agreement.title}
                  subtitle={`Pendiente desde ${fmtDate(item.pending_since ?? agreement.updated_at)} · ${age} ${age === 1 ? 'día' : 'días'}`}
                  onPress={() => router.push(`/convenio/${agreement.id}`)}
                  accessibilityLabel={`${agreement.code}, ${agreement.title}, pendiente hace ${age} días`} />
              </View>
            );
          }}
          ListEmptyComponent={!loading && !error ? (
            <View style={{ padding: 32, alignItems: 'center' }}><AppText variant="sub">No hay convenios aprobados pendientes de firma.</AppText></View>
          ) : undefined}
          onEndReached={() => { if (!loading && page < last) load(page + 1); }}
          onEndReachedThreshold={0.4}
        />
      )}
    </View>
  );
}
