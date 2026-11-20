import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, RefreshControl, ScrollView, TextInput, View } from 'react-native';
import * as Location from 'expo-location';
import * as Sharing from 'expo-sharing';
import { AppText } from '@/components/atoms/AppText';
import { Button } from '@/components/atoms/Button';
import { Card } from '@/components/atoms/Card';
import { StatusBadge } from '@/components/atoms/StatusBadge';
import { Banner } from '@/components/molecules/Banner';
import { ListRow } from '@/components/molecules/ListRow';
import { SignaturePad, SignaturePreview } from '@/components/molecules/SignaturePad';
import { AgreementObservations } from '@/components/organisms/AgreementObservations';
import { ScreenHeader } from '@/components/organisms/ScreenHeader';
import { api, ApiError, downloadAuthenticatedFile, OfflineError } from '@/lib/api';
import { fmtBytes, fmtDate, validity } from '@/lib/format';
import { useSession } from '@/lib/session';
import { cacheAgreements, cachedAgreement } from '@/lib/storage';
import { useTheme } from '@/lib/theme';
import type { Agreement, SignatureData } from '@/lib/types';

const CAT: Record<string, string> = { principal: 'Principal', anexo: 'Anexo', dictamen: 'Dictamen', resolucion: 'Resolución', otro: 'Otro' };
const RELATION: Record<string, string> = { enmarca: 'Enmarca', modifica: 'Modifica', renueva: 'Renueva', sustituye: 'Sustituye' };

function todayDate() {
  const date = new Date();
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

/** Ficha de consulta; Autoridad firmante también puede aprobar y registrar firmas. */
export default function FichaScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { c, fontScale } = useTheme();
  const { user } = useSession();
  const [a, setA] = useState<Agreement | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [offline, setOffline] = useState(false);
  const [reason, setReason] = useState('');
  const [signedAt, setSignedAt] = useState(todayDate);
  const [transitionError, setTransitionError] = useState<string | null>(null);
  const [transitionBusy, setTransitionBusy] = useState(false);
  const [signatureData, setSignatureData] = useState<SignatureData | null>(null);
  const [documentBusy, setDocumentBusy] = useState<number | null>(null);
  const [documentError, setDocumentError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try { const r = await api.get<{ data: Agreement }>(`/agreements/${id}`); setA(r.data); setOffline(false); cacheAgreements([r.data]); }
    catch (e) {
      if (e instanceof OfflineError) { const x = await cachedAgreement(Number(id)); if (x) { setA(x); setOffline(true); } else setError('Sin conexión y sin copia local de este convenio.'); }
      else setError(e instanceof ApiError && e.status === 403 ? 'No tenés permiso para ver este convenio.' : 'No se pudo cargar el convenio.');
    }
  }, [id]);
  useEffect(() => { load(); }, [load]);
  useEffect(() => {
    if (user?.role !== 'revision' || a?.status !== 'aprobado') return;
    api.get<{ data: { signature: SignatureData | null } }>('/profile')
      .then((response) => setSignatureData(response.data.signature))
      .catch((error: unknown) => setTransitionError(error instanceof Error ? error.message : 'No se pudo cargar la firma de identidad.'));
  }, [a?.id, a?.status, user?.role]);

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
      if (!signatureData || signatureData.strokes.length === 0 || signatureData.strokes.some((stroke) => stroke.length < 2)) {
        setTransitionError('Dibujá tu firma antes de registrar el convenio como firmado.');
        return;
      }
    }

    setTransitionError(null);
    setTransitionBusy(true);
    try {
      let signingDetails: {
        signed_at_time?: string;
        signed_latitude?: number;
        signed_longitude?: number;
        signature_data?: SignatureData;
      } = {};
      if (to === 'firmado') {
        const permission = await Location.requestForegroundPermissionsAsync();
        if (permission.status !== 'granted') throw new Error('Para firmar desde la app necesitás permitir el acceso a la ubicación durante esta acción.');
        const position = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
        signingDetails = {
          signed_at_time: new Date().toISOString(),
          signed_latitude: position.coords.latitude,
          signed_longitude: position.coords.longitude,
          signature_data: signatureData ?? undefined,
        };
      }
      const response = await api.post<{ data: Agreement }>(`/agreements/${a.id}/transition`, {
        to,
        reason: trimmedReason,
        version: a.version,
        ...(to === 'firmado' ? { signed_at: signedAt } : {}),
        ...signingDetails,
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

  const openOrShareDocument = async (documentId: number, filename: string) => {
    setDocumentBusy(documentId);
    try {
      const uri = await downloadAuthenticatedFile(`/documents/${documentId}/download`, `convenio-${a?.id}-documento-${documentId}.pdf`);
      if (!(await Sharing.isAvailableAsync())) throw new Error('Compartir archivos no está disponible en este dispositivo.');
      await Sharing.shareAsync(uri, { mimeType: 'application/pdf', dialogTitle: filename, UTI: 'com.adobe.pdf' });
      setDocumentError(null);
    } catch (e) {
      setDocumentError(e instanceof Error ? e.message : 'No se pudo abrir o compartir el PDF.');
    } finally { setDocumentBusy(null); }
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
            {a.signed_at_time && kv('Hora registrada', new Date(a.signed_at_time).toLocaleString('es-AR'))}
            {a.signed_latitude != null && a.signed_longitude != null && kv('Ubicación registrada', `${a.signed_latitude.toFixed(5)}, ${a.signed_longitude.toFixed(5)}`)}
            {kv('Resolución', a.resolution_label ?? 'Pendiente', true)}
          </Card>
          {a.signature_data && (
            <View style={{ gap: 8 }}>
              <AppText variant="eyebrow" accessibilityRole="header">Firma registrada</AppText>
              <SignaturePreview value={a.signature_data} />
            </View>
          )}
          {((a.antecedents?.length ?? 0) > 0 || (a.derived?.length ?? 0) > 0) && (
            <View style={{ gap: 8 }}>
              <AppText variant="eyebrow" accessibilityRole="header">Convenios relacionados</AppText>
              {a.antecedents && a.antecedents.length > 0 && (
                <View style={{ gap: 6 }}>
                  <AppText variant="label">Antecedentes</AppText>
                  <Card>
                    {a.antecedents.map((link, index) => link.agreement && (
                      <ListRow key={link.link_id} eyebrow={RELATION[link.relation] ?? link.relation}
                        title={`${link.agreement.code} · ${link.agreement.title}`}
                        subtitle={`${link.agreement.type_label} · ${link.agreement.status_label}`}
                        last={index === a.antecedents!.length - 1}
                        onPress={() => router.push(`/convenio/${link.agreement!.id}`)} />
                    ))}
                  </Card>
                </View>
              )}
              {a.derived && a.derived.length > 0 && (
                <View style={{ gap: 6 }}>
                  <AppText variant="label">Convenios derivados</AppText>
                  <Card>
                    {a.derived.map((link, index) => link.agreement && (
                      <ListRow key={link.link_id} eyebrow={RELATION[link.relation] ?? link.relation}
                        title={`${link.agreement.code} · ${link.agreement.title}`}
                        subtitle={`${link.agreement.type_label} · ${link.agreement.status_label}`}
                        last={index === a.derived!.length - 1}
                        onPress={() => router.push(`/convenio/${link.agreement!.id}`)} />
                    ))}
                  </Card>
                </View>
              )}
              <AppText variant="sub">Abrí un convenio relacionado para consultar su resolución y documentos.</AppText>
            </View>
          )}
          {canApproveOrSign && (
            <View style={{ gap: 8 }}>
              <AppText variant="eyebrow" accessibilityRole="header">Autoridad firmante</AppText>
              <Card style={{ padding: 16, gap: 12 }}>
                {transitionError && <Banner tone="danger" text={transitionError} />}
                {a.status === 'aprobado' && (
                  <>
                    <View style={{ gap: 6 }}>
                      <AppText variant="label" nativeID="lbl-signed-at">Fecha de firma</AppText>
                      <TextInput
                        accessibilityLabelledBy="lbl-signed-at"
                        accessibilityLabel="Fecha de firma"
                        value={signedAt}
                        onChangeText={setSignedAt}
                        placeholder="AAAA-MM-DD"
                        keyboardType="numbers-and-punctuation"
                        style={{ height: 48, borderWidth: 1, borderColor: c.line2, borderRadius: 8, paddingHorizontal: 12, color: c.ink, backgroundColor: c.surface, fontSize: 15 * fontScale }}
                      />
                    </View>
                    <View style={{ gap: 8 }}>
                      <AppText variant="label">Firma en pantalla</AppText>
                      <SignaturePad value={signatureData} onChange={setSignatureData} label="Dibujá la firma del convenio" />
                      <Button label="Borrar firma del convenio" variant="quiet" onPress={() => setSignatureData(null)} />
                      <AppText variant="sub">Al confirmar se registran fecha, hora y ubicación de este teléfono. La ubicación se solicita solo para esta firma.</AppText>
                      <AppText variant="sub">El trazo queda como constancia en la ficha; no es una firma digital certificada.</AppText>
                    </View>
                  </>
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
                    style={{ minHeight: 88, borderWidth: 1, borderColor: c.line2, borderRadius: 8, padding: 12, color: c.ink, backgroundColor: c.surface, fontSize: 15 * fontScale }}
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
              {documentError && <Banner tone="danger" text={documentError} />}
              <Card>
                {a.documents.length === 0 && <View style={{ padding: 16 }}><AppText variant="sub">Sin documentos.</AppText></View>}
                {a.documents.map((d, i) => (
                  <View key={d.id} style={{ borderBottomWidth: i === a.documents!.length - 1 ? 0 : 1, borderBottomColor: c.line, paddingBottom: i === a.documents!.length - 1 ? 0 : 8 }}>
                    <ListRow title={d.original_name} subtitle={`${CAT[d.category]} · v${d.version} · ${fmtBytes(d.size_bytes)} · SHA-256 ${d.sha256.slice(0, 8)}…`} last />
                    <Button label="Abrir o compartir PDF" variant="secondary" loading={documentBusy === d.id} disabled={documentBusy !== null && documentBusy !== d.id}
                      onPress={() => openOrShareDocument(d.id, d.original_name)} style={{ marginHorizontal: 12, marginBottom: 8 }} />
                  </View>
                ))}
              </Card>
              <AppText variant="sub">El PDF se descarga de forma autenticada y se abre o comparte con las aplicaciones disponibles en el teléfono.</AppText>
            </View>
          )}
          <AgreementObservations agreement={a} onChanged={load} />
        </ScrollView>
      )}
    </View>
  );
}
