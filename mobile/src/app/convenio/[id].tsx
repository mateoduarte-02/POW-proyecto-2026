import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Modal, Platform, RefreshControl, ScrollView, TextInput, View } from 'react-native';
import * as DocumentPicker from 'expo-document-picker';
import * as Location from 'expo-location';
import * as Sharing from 'expo-sharing';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AppText } from '@/components/atoms/AppText';
import { Button, fullWidthActionButtonStyle } from '@/components/atoms/Button';
import { Card } from '@/components/atoms/Card';
import { StatusBadge } from '@/components/atoms/StatusBadge';
import { Banner } from '@/components/molecules/Banner';
import { ListRow } from '@/components/molecules/ListRow';
import { SignaturePreview } from '@/components/molecules/SignaturePad';
import { AgreementObservations } from '@/components/organisms/AgreementObservations';
import { ScreenHeader } from '@/components/organisms/ScreenHeader';
import { api, ApiError, downloadAuthenticatedFile, OfflineError } from '@/lib/api';
import { verifyBiometricIdentity } from '@/lib/biometrics';
import { fmtBytes, fmtDate, validity } from '@/lib/format';
import { useSession } from '@/lib/session';
import { cacheAgreements, cachedAgreement } from '@/lib/storage';
import { useTheme } from '@/lib/theme';
import type { Agreement, SignatureData } from '@/lib/types';

const CAT: Record<string, string> = { principal: 'Principal', anexo: 'Anexo', dictamen: 'Dictamen', resolucion: 'Resolución', otro: 'Otro' };
type DocumentCategory = keyof typeof CAT;
const RELATION: Record<string, string> = { enmarca: 'Enmarca', modifica: 'Modifica', renueva: 'Renueva', sustituye: 'Sustituye' };
type ComplianceCheck = {
  key: string;
  code: string;
  level: 'error' | 'warning' | 'ok';
  message: string;
  resolved: boolean;
  resolution: { reason: string; resolved_by: string | null; resolved_at: string | null } | null;
};

function todayDate() {
  const date = new Date();
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

/** Ficha de consulta; Autoridad firmante también puede aprobar y registrar firmas. */
export default function FichaScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { c, fontScale } = useTheme();
  const { user } = useSession();
  const insets = useSafeAreaInsets();
  const [a, setA] = useState<Agreement | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [offline, setOffline] = useState(false);
  const [signedAt, setSignedAt] = useState(todayDate);
  const [signingReason, setSigningReason] = useState('');
  const [transitionError, setTransitionError] = useState<string | null>(null);
  const [transitionBusy, setTransitionBusy] = useState(false);
  const [signatureData, setSignatureData] = useState<SignatureData | null>(null);
  const [signatureLoading, setSignatureLoading] = useState(false);
  const [signatureError, setSignatureError] = useState<string | null>(null);
  const [pendingObservationCount, setPendingObservationCount] = useState<number | null>(null);
  const [checks, setChecks] = useState<ComplianceCheck[]>([]);
  const [checksLoading, setChecksLoading] = useState(false);
  const [checksReady, setChecksReady] = useState(false);
  const [checksError, setChecksError] = useState<string | null>(null);
  const [resolvingCheck, setResolvingCheck] = useState<ComplianceCheck | null>(null);
  const [resolutionReason, setResolutionReason] = useState('');
  const [resolutionBusy, setResolutionBusy] = useState(false);
  const [resolutionError, setResolutionError] = useState<string | null>(null);
  const [documentBusy, setDocumentBusy] = useState<number | null>(null);
  const [documentError, setDocumentError] = useState<string | null>(null);
  const [documentNotice, setDocumentNotice] = useState<string | null>(null);
  const [documentUploading, setDocumentUploading] = useState(false);
  const [selectedDocument, setSelectedDocument] = useState<DocumentPicker.DocumentPickerAsset | null>(null);
  const [documentCategory, setDocumentCategory] = useState<DocumentCategory>('anexo');
  const [categoryPickerOpen, setCategoryPickerOpen] = useState(false);

  const load = useCallback(async () => {
    try { const r = await api.get<{ data: Agreement }>(`/agreements/${id}`); setA(r.data); setOffline(false); cacheAgreements([r.data]); }
    catch (e) {
      if (e instanceof OfflineError) { const x = await cachedAgreement(Number(id)); if (x) { setA(x); setOffline(true); } else setError('Sin conexión y sin copia local de este convenio.'); }
      else setError(e instanceof ApiError && e.status === 403 ? 'No tenés permiso para ver este convenio.' : 'No se pudo cargar el convenio.');
    }
  }, [id]);
  useEffect(() => { load(); }, [load]);
  useFocusEffect(useCallback(() => {
    if (user?.role !== 'revision' || a?.status !== 'aprobado') {
      setSignatureData(null);
      setSignatureError(null);
      setSignatureLoading(false);
      return;
    }
    let active = true;
    setSignatureData(null);
    setSignatureError(null);
    setSignatureLoading(true);
    api.get<{ data: { signature: SignatureData | null } }>('/profile')
      .then((response) => { if (active) setSignatureData(response.data.signature); })
      .catch((error: unknown) => {
        if (active) setSignatureError(error instanceof Error ? error.message : 'No se pudo cargar la firma de identidad.');
      })
      .finally(() => { if (active) setSignatureLoading(false); });
    return () => { active = false; };
  }, [a?.id, a?.status, user?.role]));

  useEffect(() => {
    setPendingObservationCount(null);
    setSigningReason('');
  }, [id]);

  const fetchComplianceChecks = useCallback(async (agreementId: number) => {
    const response = await api.get<{ data: ComplianceCheck[] }>(`/agreements/${agreementId}/compliance`);
    return response.data;
  }, []);

  useEffect(() => {
    if (user?.role !== 'revision' || a?.status !== 'revision') {
      setChecks([]);
      setChecksError(null);
      setChecksLoading(false);
      setChecksReady(false);
      return;
    }
    let active = true;
    setChecksLoading(true);
    setChecksReady(false);
    setChecksError(null);
    fetchComplianceChecks(a.id)
      .then((data) => {
        if (active) {
          setChecks(data);
          setChecksReady(true);
        }
      })
      .catch((error: unknown) => {
        if (active) setChecksError(error instanceof Error ? error.message : 'No se pudieron verificar los requisitos.');
      })
      .finally(() => { if (active) setChecksLoading(false); });
    return () => { active = false; };
  }, [a?.id, a?.status, fetchComplianceChecks, user?.role]);

  const saveComplianceResolution = async () => {
    if (!a || !resolvingCheck) return;
    const reason = resolutionReason.trim();
    if (reason.length < 5) {
      setResolutionError('El fundamento debe tener al menos 5 caracteres.');
      return;
    }

    setResolutionBusy(true);
    setResolutionError(null);
    try {
      await api.post(`/agreements/${a.id}/compliance-resolutions`, {
        check_key: resolvingCheck.key,
        reason,
      });
      const updatedChecks = await fetchComplianceChecks(a.id);
      setChecks(updatedChecks);
      setChecksError(null);
      setChecksReady(true);
      setTransitionError(null);
      setResolvingCheck(null);
      setResolutionReason('');
    } catch (e) {
      setResolutionError(e instanceof ApiError ? e.message : e instanceof Error ? e.message : 'No se pudo resolver el requisito.');
    } finally {
      setResolutionBusy(false);
    }
  };

  const updatePendingObservationCount = useCallback((count: number | null) => {
    setPendingObservationCount(count);
  }, []);

  const transition = async (to: 'aprobado' | 'firmado') => {
    if (!a) return;
    if (to === 'aprobado') {
      if (pendingObservationCount !== 0) {
        setTransitionError(pendingObservationCount === null ? 'Esperá a que se carguen las observaciones.' : 'Resolvé las observaciones pendientes antes de aprobar.');
        return;
      }
      if (!checksReady || checksLoading || checksError || blockingChecks.length > 0) {
        setTransitionError(checksError ?? (!checksReady || checksLoading
          ? 'Esperá a que se carguen los requisitos.'
          : 'Resolvé los requisitos bloqueantes antes de aprobar.'));
        return;
      }
    }
    if (to === 'firmado') {
      const date = new Date(`${signedAt}T00:00:00.000Z`);
      if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== signedAt || signedAt > todayDate()) {
        setTransitionError('Ingresá una fecha de firma válida que no sea futura.');
        return;
      }
      if (signingReason.trim().length < 5) {
        setTransitionError('El fundamento de la firma debe tener al menos 5 caracteres.');
        return;
      }
      if (!signatureData || signatureData.strokes.length === 0 || signatureData.strokes.some((stroke) => stroke.length < 2)) {
        setTransitionError('Registrá y guardá tu firma de identidad en Ajustes antes de firmar convenios.');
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
        await verifyBiometricIdentity('Verificá tu identidad para firmar el convenio');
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
        reason: to === 'aprobado'
          ? 'Aprobación de autoridad firmante tras completar la revisión.'
          : signingReason.trim(),
        version: a.version,
        ...(to === 'firmado' ? { signed_at: signedAt } : {}),
        ...signingDetails,
      });
      setA(response.data);
      await cacheAgreements([response.data]);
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

  const selectDocument = async () => {
    try {
      setDocumentError(null);
      setDocumentNotice(null);
      const result = await DocumentPicker.getDocumentAsync({
        type: 'application/pdf',
        copyToCacheDirectory: true,
        multiple: false,
      });
      if (result.canceled || !result.assets[0]) return;

      const asset = result.assets[0];
      if (!asset.name.toLowerCase().endsWith('.pdf')) {
        setDocumentError('Solo se admiten archivos PDF.');
        return;
      }
      if (asset.size != null && asset.size > 20 * 1024 * 1024) {
        setDocumentError('El PDF supera el máximo de 20 MB.');
        return;
      }
      setSelectedDocument(asset);
    } catch (e) {
      setDocumentError(e instanceof Error ? e.message : 'No se pudo seleccionar el PDF.');
    }
  };

  const uploadDocument = async () => {
    if (!a || !selectedDocument) return;
    setDocumentUploading(true);
    setDocumentError(null);
    setDocumentNotice(null);
    try {
      const response = await api.upload<{ data: { version: number; original_name: string } }>(
        `/mobile/agreements/${a.id}/documents`,
        {
          uri: selectedDocument.uri,
          mimeType: 'application/pdf',
          fieldName: 'file',
          parameters: {
            category: documentCategory,
            original_name: selectedDocument.name,
          },
        },
      );
      setSelectedDocument(null);
      setDocumentNotice(`Se cargó ${response.data.original_name} (versión ${response.data.version}). El servidor registró su marca de verificación.`);
      await load();
    } catch (e) {
      const validationMessage = e instanceof ApiError ? Object.values(e.errors ?? {}).flat()[0] : undefined;
      setDocumentError(validationMessage ?? (e instanceof Error ? e.message : 'No se pudo cargar el PDF.'));
    } finally {
      setDocumentUploading(false);
    }
  };

  const v = a ? validity(a) : null;
  const canApproveOrSign = user?.role === 'revision' && (a?.status === 'revision' || a?.status === 'aprobado') && !offline;
  const canUploadDocuments = user?.role === 'gestion'
    && (user.scope === 'global' || user.unit?.id === a?.unit_id)
    && !offline
    && a?.status !== 'archivado'
    && a?.status !== 'rescindido';
  const blockingChecks = checks.filter((check) => check.level === 'error' && !check.resolved);
  const hasSavedSignature = !!signatureData && signatureData.strokes.length > 0 && signatureData.strokes.every((stroke) => stroke.length >= 2);
  const kv = (k: string, val: React.ReactNode, last = false) => (
    <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 12, padding: 14, borderBottomWidth: last ? 0 : 1, borderBottomColor: c.line }}>
      <AppText variant="sub">{k}</AppText>
      {typeof val === 'string' ? <AppText variant="body" style={{ textAlign: 'right', flexShrink: 1 }}>{val}</AppText> : val}
    </View>
  );

  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <ScreenHeader title={a?.code ?? 'Convenio'} back />
      {error ? <View style={{ padding: 16 }}><Banner tone="danger" text={error} /></View> : !a ? <ActivityIndicator style={{ marginTop: 40 }} color={c.accent} /> : (
        <ScrollView contentContainerStyle={{ padding: 16, gap: 16, paddingBottom: Math.max(insets.bottom, 24) + 32 }} refreshControl={<RefreshControl refreshing={false} onRefresh={load} />}>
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
              <Card style={{ padding: 16, gap: 12, alignItems: 'stretch' }}>
                {transitionError && <Banner tone="danger" text={transitionError} />}
                {a.status === 'revision' && (
                  <View style={{ gap: 8 }}>
                    <AppText variant="label">Requisitos para aprobar</AppText>
                    {checksLoading && <AppText variant="sub">Verificando requisitos…</AppText>}
                    {checksError && <Banner tone="danger" text={checksError} />}
                    {checks.filter((check) => check.level === 'error').map((check) => check.resolved ? (
                      <View key={check.key} style={{ gap: 4, padding: 12, borderWidth: 1, borderColor: c.ok, borderRadius: 8, backgroundColor: c.okBg }}>
                        <AppText variant="label" tone="ok">Requisito resuelto con fundamento</AppText>
                        <AppText variant="sub">{check.resolution?.reason ?? 'Resolución registrada.'}</AppText>
                        {check.resolution?.resolved_by && <AppText variant="sub">Resuelto por {check.resolution.resolved_by}</AppText>}
                      </View>
                    ) : (
                      <View key={check.key} style={{ gap: 8 }}>
                        <Banner tone="danger" text={check.message} />
                        <Button
                          label="Resolver restricción"
                          variant="success"
                          icon="check"
                          onPress={() => {
                            setResolvingCheck(check);
                            setResolutionReason('');
                            setResolutionError(null);
                          }}
                          disabled={resolutionBusy || transitionBusy}
                          style={fullWidthActionButtonStyle}
                        />
                      </View>
                    ))}
                    {checks.filter((check) => check.level === 'warning').map((check) => <Banner key={check.key} tone="warn" text={check.message} />)}
                    {checksReady && !checksLoading && !checksError && blockingChecks.length === 0 && <AppText variant="sub" tone="ok">No hay requisitos bloqueantes sin resolver.</AppText>}
                    {pendingObservationCount === null
                      ? <AppText variant="sub">Cargando observaciones pendientes…</AppText>
                      : pendingObservationCount > 0 && <Banner tone="warn" text={`Hay ${pendingObservationCount} observaciones pendientes. Marcá cada una como resuelta antes de aprobar.`} />}
                  </View>
                )}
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
                      <AppText variant="label">Firma de identidad guardada</AppText>
                      {signatureLoading && <AppText variant="sub">Cargando la firma guardada…</AppText>}
                      {signatureError && <Banner tone="danger" text={signatureError} />}
                      {hasSavedSignature && signatureData
                        ? <SignaturePreview value={signatureData} />
                        : !signatureLoading && <Banner tone="warn" text="No podés firmar hasta registrar y guardar tu firma de identidad en Ajustes." />}
                      {!hasSavedSignature && <Button label="Registrar firma en Ajustes" variant="secondary" onPress={() => router.push('/ajustes')} style={fullWidthActionButtonStyle} />}
                      <AppText variant="sub">Al confirmar se registran fecha, hora y ubicación de este teléfono. La ubicación se solicita solo para esta firma.</AppText>
                      <AppText variant="sub">El trazo queda como constancia en la ficha; no es una firma digital certificada.</AppText>
                    </View>
                    {hasSavedSignature && (
                      <View style={{ gap: 6 }}>
                        <AppText variant="label" nativeID="lbl-signing-reason">Fundamento de la firma</AppText>
                        <TextInput
                          accessibilityLabelledBy="lbl-signing-reason"
                          accessibilityLabel="Fundamento de la firma"
                          value={signingReason}
                          onChangeText={setSigningReason}
                          placeholder="Describí el fundamento para firmar"
                          multiline
                          textAlignVertical="top"
                          style={{ minHeight: 88, borderWidth: 1, borderColor: c.line2, borderRadius: 8, padding: 12, color: c.ink, backgroundColor: c.surface, fontSize: 15 * fontScale }}
                        />
                        <AppText variant="sub">Ingresá al menos 5 caracteres.</AppText>
                      </View>
                    )}
                  </>
                )}
                <Button
                  label={a.status === 'revision' ? 'Aprobar convenio' : 'Registrar firma'}
                  onPress={() => transition(a.status === 'revision' ? 'aprobado' : 'firmado')}
                  loading={transitionBusy}
                  style={fullWidthActionButtonStyle}
                  disabled={transitionBusy || (
                    a.status === 'revision'
                      ? pendingObservationCount !== 0 || !checksReady || checksLoading || !!checksError || blockingChecks.length > 0
                      : signatureLoading || !hasSavedSignature || signingReason.trim().length < 5
                  )}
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
              {documentNotice && <Banner tone="info" text={documentNotice} />}
              {canUploadDocuments && (
                <Card style={{ padding: 14, gap: 10 }}>
                  <AppText variant="heading">Adjuntar documentación</AppText>
                  <AppText variant="sub">Seleccioná un PDF de hasta 20 MB. Cada carga crea una nueva versión y el servidor registra quién, cuándo y desde dónde se subió.</AppText>
                  <Button
                    label={`Categoría: ${CAT[documentCategory]}`}
                    variant="secondary"
                    onPress={() => setCategoryPickerOpen(true)}
                    disabled={documentUploading}
                  />
                  <Button
                    label={selectedDocument ? 'Seleccionar otro PDF' : 'Seleccionar PDF'}
                    variant="secondary"
                    onPress={selectDocument}
                    disabled={documentUploading}
                  />
                  {selectedDocument && <AppText variant="sub">{selectedDocument.name} · {fmtBytes(selectedDocument.size ?? 0)}</AppText>}
                  <Button
                    label="Cargar documentación"
                    onPress={uploadDocument}
                    loading={documentUploading}
                    disabled={!selectedDocument || documentUploading}
                    style={fullWidthActionButtonStyle}
                  />
                  {selectedDocument && <Button label="Cancelar selección" variant="quiet" onPress={() => setSelectedDocument(null)} disabled={documentUploading} />}
                </Card>
              )}
              <Card>
                {a.documents.length === 0 && <View style={{ padding: 16 }}><AppText variant="sub">Sin documentos.</AppText></View>}
                {a.documents.map((d, i) => (
                  <View key={d.id} style={{ borderBottomWidth: i === a.documents!.length - 1 ? 0 : 1, borderBottomColor: c.line, paddingBottom: i === a.documents!.length - 1 ? 0 : 8 }}>
                    <ListRow title={d.original_name} subtitle={`${CAT[d.category]} · v${d.version} · ${fmtBytes(d.size_bytes)} · SHA-256 ${d.sha256.slice(0, 8)}…`} last />
                    {d.verification_mark && (
                      <View style={{ marginHorizontal: 14, marginBottom: 8, padding: 10, borderRadius: 8, backgroundColor: c.surface2, gap: 3 }}>
                        <AppText variant="label">Marca de verificación del servidor</AppText>
                        <AppText variant="sub">Origen: {d.verification_mark.source_label} · Subió: {d.verification_mark.uploaded_by ?? 'usuario no disponible'}{d.verification_mark.uploaded_by_email ? ` (${d.verification_mark.uploaded_by_email})` : ''}</AppText>
                        <AppText variant="sub">Convenio: {d.verification_mark.agreement_code ?? a.code} · Fecha: {d.verification_mark.uploaded_at ? new Date(d.verification_mark.uploaded_at).toLocaleString('es-AR') : '—'}</AppText>
                        <AppText variant="sub" selectable>SHA-256: {d.verification_mark.sha256}</AppText>
                      </View>
                    )}
                    <Button label="Abrir o compartir PDF" variant="secondary" loading={documentBusy === d.id} disabled={documentBusy !== null && documentBusy !== d.id}
                      onPress={() => openOrShareDocument(d.id, d.original_name)} style={{ marginHorizontal: 12, marginBottom: 8 }} />
                  </View>
                ))}
              </Card>
              <AppText variant="sub">El PDF se descarga de forma autenticada y se abre o comparte con las aplicaciones disponibles en el teléfono.</AppText>
            </View>
          )}
          {user?.role !== 'gestion' && <AgreementObservations agreement={a} onChanged={load} onPendingChange={user?.role === 'revision' ? updatePendingObservationCount : undefined} />}
        </ScrollView>
      )}
      <Modal
        visible={categoryPickerOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setCategoryPickerOpen(false)}
      >
        <View style={{ flex: 1, justifyContent: 'center', padding: 20, backgroundColor: '#0008' }}>
          <Card style={{ width: '100%', maxWidth: 480, alignSelf: 'center', padding: 18, gap: 10 }}>
            <AppText variant="heading">Categoría del PDF</AppText>
            {Object.entries(CAT).map(([category, label]) => (
              <Button
                key={category}
                label={label}
                variant={documentCategory === category ? 'primary' : 'secondary'}
                onPress={() => {
                  setDocumentCategory(category as DocumentCategory);
                  setCategoryPickerOpen(false);
                }}
              />
            ))}
            <Button label="Cancelar" variant="quiet" onPress={() => setCategoryPickerOpen(false)} />
          </Card>
        </View>
      </Modal>
      <Modal
        visible={resolvingCheck !== null}
        transparent
        animationType="fade"
        onRequestClose={() => {
          if (resolutionBusy) return;
          setResolvingCheck(null);
          setResolutionError(null);
        }}
      >
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
          style={{ flex: 1, justifyContent: 'center', paddingHorizontal: 20, paddingTop: insets.top + 12, paddingBottom: insets.bottom + 12, backgroundColor: '#0008' }}
        >
          <Card style={{ width: '100%', maxWidth: 480, alignSelf: 'center', padding: 18, gap: 12, alignItems: 'stretch' }}>
            <AppText variant="heading">Fundamento para resolver la restricción</AppText>
            {resolvingCheck && <AppText variant="sub">{resolvingCheck.message}</AppText>}
            <TextInput
              accessibilityLabel="Fundamento para resolver el requisito"
              value={resolutionReason}
              onChangeText={setResolutionReason}
              placeholder="Explicá por qué se acepta esta excepción"
              maxLength={2000}
              multiline
              textAlignVertical="top"
              style={{ minHeight: 112, borderWidth: 1, borderColor: c.line2, borderRadius: 8, padding: 12, color: c.ink, backgroundColor: c.surface, fontSize: 15 * fontScale }}
            />
            {resolutionError && <Banner tone="danger" text={resolutionError} />}
            <AppText variant="sub">El fundamento y quién resolvió el requisito quedarán registrados en el convenio.</AppText>
            <Button
              label="Confirmar resolución"
              onPress={() => { void saveComplianceResolution(); }}
              loading={resolutionBusy}
              disabled={resolutionBusy || resolutionReason.trim().length < 5}
              style={fullWidthActionButtonStyle}
            />
            <Button
              label="Cancelar"
              variant="secondary"
              disabled={resolutionBusy}
              onPress={() => {
                setResolvingCheck(null);
                setResolutionError(null);
              }}
              style={fullWidthActionButtonStyle}
            />
          </Card>
        </KeyboardAvoidingView>
      </Modal>
    </View>
  );
}
