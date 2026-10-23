import { useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, RefreshControl, ScrollView, View } from 'react-native';
import { AppText } from '@/components/atoms/AppText';
import { Card } from '@/components/atoms/Card';
import { StatusBadge } from '@/components/atoms/StatusBadge';
import { Banner } from '@/components/molecules/Banner';
import { ListRow } from '@/components/molecules/ListRow';
import { ScreenHeader } from '@/components/organisms/ScreenHeader';
import { api, ApiError, OfflineError } from '@/lib/api';
import { fmtBytes, fmtDate, validity } from '@/lib/format';
import { cacheAgreements, cachedAgreement } from '@/lib/storage';
import { useTheme } from '@/lib/theme';
import type { Agreement } from '@/lib/types';

const CAT: Record<string, string> = { principal: 'Principal', anexo: 'Anexo', dictamen: 'Dictamen', resolucion: 'Resolución', otro: 'Otro' };

/** Ficha de consulta. La edición y el circuito se hacen desde la web. */
export default function FichaScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { c } = useTheme();
  const [a, setA] = useState<Agreement | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [offline, setOffline] = useState(false);

  const load = useCallback(async () => {
    try { const r = await api.get<{ data: Agreement }>(`/agreements/${id}`); setA(r.data); setOffline(false); cacheAgreements([r.data]); }
    catch (e) {
      if (e instanceof OfflineError) { const x = await cachedAgreement(Number(id)); if (x) { setA(x); setOffline(true); } else setError('Sin conexión y sin copia local de este convenio.'); }
      else setError(e instanceof ApiError && e.status === 403 ? 'No tenés permiso para ver este convenio.' : 'No se pudo cargar el convenio.');
    }
  }, [id]);
  useEffect(() => { load(); }, [load]);

  const v = a ? validity(a) : null;
  const kv = (k: string, val: React.ReactNode, last = false) => (
    <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 12, padding: 14, borderBottomWidth: last ? 0 : 1, borderBottomColor: c.line }}>
      <AppText variant="sub">{k}</AppText>
      {typeof val === 'string' ? <AppText variant="body" style={{ textAlign: 'right', flexShrink: 1 }}>{val}</AppText> : val}
    </View>
  );

  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <ScreenHeader title={a?.code ?? 'Convenio'} back showSettings={false} />
      {error ? <View style={{ padding: 16 }}><Banner tone="danger" text={error} /></View> : !a ? <ActivityIndicator style={{ marginTop: 40 }} color={c.accent} /> : (
        <ScrollView contentContainerStyle={{ padding: 16, gap: 16 }} refreshControl={<RefreshControl refreshing={false} onRefresh={load} />}>
          {offline && <Banner tone="warn" text="Sin conexión: copia local (puede faltar detalle)." />}
          <View style={{ gap: 8 }}>
            <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
              <AppText variant="mono" tone="muted">{a.code}</AppText>
              <StatusBadge status={a.status} label={a.status_label} />
            </View>
            <AppText variant="title" accessibilityRole="header">{a.title}</AppText>
            <AppText variant="sub">{a.type_label} · {a.unit?.name}</AppText>
          </View>
          <Card>
            {kv('Firma', fmtDate(a.signed_at))}
            {kv('Vencimiento', a.ends_label)}
            {kv('Preaviso desde', fmtDate(a.notice_date))}
            {kv('Situación', <AppText variant="body" tone={v?.tone === 'muted' ? undefined : v?.tone} style={{ fontWeight: '500' }}>{v?.text || '—'}</AppText>)}
            {kv('Resolución', a.resolution_label ?? 'Pendiente', true)}
          </Card>
          {a.object ? (
            <View style={{ gap: 8 }}>
              <AppText variant="eyebrow" accessibilityRole="header">Objeto</AppText>
              <Card style={{ padding: 14 }}><AppText variant="body">{a.object}</AppText></Card>
            </View>
          ) : null}
          {a.parties && (
            <View style={{ gap: 8 }}>
              <AppText variant="eyebrow" accessibilityRole="header">Partes</AppText>
              <Card>{a.parties.map((p, i) => <ListRow key={p.id} title={p.name} subtitle={p.representative ? `${p.representative.full_name} · ${p.representative.position}` : 'Sin representante registrado'} last={i === a.parties!.length - 1} />)}</Card>
            </View>
          )}
          {a.documents && (
            <View style={{ gap: 8 }}>
              <AppText variant="eyebrow" accessibilityRole="header">Documentos</AppText>
              <Card>
                {a.documents.length === 0 && <View style={{ padding: 16 }}><AppText variant="sub">Sin documentos.</AppText></View>}
                {a.documents.map((d, i) => <ListRow key={d.id} title={d.original_name} subtitle={`${CAT[d.category]} · v${d.version} · ${fmtBytes(d.size_bytes)} · SHA-256 ${d.sha256.slice(0, 8)}…`} last={i === a.documents!.length - 1} />)}
              </Card>
              <AppText variant="sub">La descarga de documentos se realiza desde la web, donde queda registrada en la auditoría.</AppText>
            </View>
          )}
        </ScrollView>
      )}
    </View>
  );
}
