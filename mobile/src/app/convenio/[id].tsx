import { useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, RefreshControl, ScrollView, TextInput, View } from 'react-native';
import { AppText } from '@/components/atoms/AppText';
import { Button } from '@/components/atoms/Button';
import { Card } from '@/components/atoms/Card';
import { StatusBadge } from '@/components/atoms/StatusBadge';
import { Banner } from '@/components/molecules/Banner';
import { ListRow } from '@/components/molecules/ListRow';
import { ScreenHeader } from '@/components/organisms/ScreenHeader';
import { api, ApiError, OfflineError } from '@/lib/api';
import { fmtBytes, fmtDate, validity } from '@/lib/format';
import { useSession } from '@/lib/session';
import { cacheAgreements, cachedAgreement } from '@/lib/storage';
import { useTheme } from '@/lib/theme';
import type { Agreement } from '@/lib/types';

const CAT: Record<string, string> = { principal: 'Principal', anexo: 'Anexo', dictamen: 'Dictamen', resolucion: 'Resolución', otro: 'Otro' };

function todayDate() {
  const date = new Date();
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

/** Ficha de consulta; Autoridad firmante también puede aprobar y registrar firmas. */
export default function FichaScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { c } = useTheme();
  const { user } = useSession();
  const [a, setA] = useState<Agreement | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [offline, setOffline] = useState(false);
  const [reason, setReason] = useState('');
  const [signedAt, setSignedAt] = useState(todayDate);
  const [transitionError, setTransitionError] = useState<string | null>(null);
  const [transitionBusy, setTransitionBusy] = useState(false);

  const load = useCallback(async () => {
    try { const r = await api.get<{ data: Agreement }>(`/agreements/${id}`); setA(r.data); setOffline(false); cacheAgreements([r.data]); }
    catch (e) {
      if (e instanceof OfflineError) { const x = await cachedAgreement(Number(id)); if (x) { setA(x); setOffline(true); } else setError('Sin conexión y sin copia local de este convenio.'); }
      else setError(e instanceof ApiError && e.status === 403 ? 'No tenés permiso para ver este convenio.' : 'No se pudo cargar el convenio.');
    }
  }, [id]);
  useEffect(() => { load(); }, [load]);

  const transition = async (to: 'aprobado' | 'firmado') => {
    if (!a) return;
    const trimmedReason = reason.trim();
    if (trimmedReason.length < 5) { setTransitionError('El fundamento debe tener al menos 5 caracteres.'); return; }
    if (to === 'firmado') {
      const date = new Date(`${signedAt}T00:00:00.000Z`);
      if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== signedAt || signedAt > todayDate()) {
        setTransitionError('Ingresá una fecha de firma válida que no sea futura.');
        return;
      }
    }

    setTransitionError(null);
    setTransitionBusy(true);
    try {
      const response = await api.post<{ data: Agreement }>(`/agreements/${a.id}/transition`, {
        to,
        reason: trimmedReason,
        version: a.version,
        ...(to === 'firmado' ? { signed_at: signedAt } : {}),
      });
      setA(response.data);
      await cacheAgreements([response.data]);
      setReason('');
    } catch (e) {
      const validationMessage = e instanceof ApiError ? Object.values(e.errors ?? {}).flat()[0] : undefined;
      setTransitionError(validationMessage ?? (e instanceof Error ? e.message : 'No se pudo actualizar el estado del convenio.'));
    } finally {
      setTransitionBusy(false);
    }
  };

  const v = a ? validity(a) : null;
  const canApproveOrSign = user?.role === 'revision' && (a?.status === 'revision' || a?.status === 'aprobado') && !offline;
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
            {kv('Marco legal', a.legal_framework || '—')}
            {kv('Resolución', a.resolution_label ?? 'Pendiente', true)}
          </Card>
          {canApproveOrSign && (
            <View style={{ gap: 8 }}>
              <AppText variant="eyebrow" accessibilityRole="header">Autoridad firmante</AppText>
              <Card style={{ padding: 16, gap: 12 }}>
                {transitionError && <Banner tone="danger" text={transitionError} />}
                {a.status === 'aprobado' && (
                  <View style={{ gap: 6 }}>
                    <AppText variant="label" nativeID="lbl-signed-at">Fecha de firma</AppText>
                    <TextInput
                      accessibilityLabelledBy="lbl-signed-at"
                      accessibilityLabel="Fecha de firma"
                      value={signedAt}
                      onChangeText={setSignedAt}
                      placeholder="AAAA-MM-DD"
                      keyboardType="numbers-and-punctuation"
                      style={{ height: 48, borderWidth: 1, borderColor: c.line2, borderRadius: 8, paddingHorizontal: 12, color: c.ink, backgroundColor: c.surface, fontSize: 15 }}
                    />
                  </View>
                )}
                <View style={{ gap: 6 }}>
                  <AppText variant="label" nativeID="lbl-transition-reason">Fundamento</AppText>
                  <TextInput
                    accessibilityLabelledBy="lbl-transition-reason"
                    accessibilityLabel="Fundamento de la transición"
                    value={reason}
                    onChangeText={setReason}
                    multiline
                    textAlignVertical="top"
                    style={{ minHeight: 88, borderWidth: 1, borderColor: c.line2, borderRadius: 8, padding: 12, color: c.ink, backgroundColor: c.surface, fontSize: 15 }}
                  />
                </View>
                <Button
                  label={a.status === 'revision' ? 'Aprobar convenio' : 'Registrar firma'}
                  onPress={() => transition(a.status === 'revision' ? 'aprobado' : 'firmado')}
                  loading={transitionBusy}
                  disabled={transitionBusy}
                />
              </Card>
            </View>
          )}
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
