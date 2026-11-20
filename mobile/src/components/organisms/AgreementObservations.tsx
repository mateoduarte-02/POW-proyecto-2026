import { useCallback, useEffect, useState } from 'react';
import { Alert, TextInput, View } from 'react-native';
import { AppText } from '@/components/atoms/AppText';
import { Button, fullWidthActionButtonStyle } from '@/components/atoms/Button';
import { Card } from '@/components/atoms/Card';
import { Banner } from '@/components/molecules/Banner';
import { api, ApiError } from '@/lib/api';
import { useSession } from '@/lib/session';
import { useTheme } from '@/lib/theme';
import type { Agreement, Observation } from '@/lib/types';

export function AgreementObservations({ agreement, onChanged, onPendingChange }: {
  agreement: Agreement; onChanged: () => void; onPendingChange?: (count: number | null) => void;
}) {
  const { c, fontScale } = useTheme();
  const { user } = useSession();
  const [items, setItems] = useState<Observation[]>([]);
  const [draft, setDraft] = useState('');
  const [answers, setAnswers] = useState<Record<number, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const response = await api.get<{ data: Observation[] }>(`/agreements/${agreement.id}/observations`);
      setItems(response.data);
      onPendingChange?.(response.data.filter((item) => item.pending).length);
      setError(null);
    } catch (e) {
      onPendingChange?.(null);
      setError(e instanceof Error ? e.message : 'No se pudieron cargar los comentarios.');
    }
  }, [agreement.id, onPendingChange]);

  useEffect(() => { void load(); }, [load, agreement.version]);

  const createObservation = async () => {
    setBusy(true);
    try {
      await api.post(`/mobile/agreements/${agreement.id}/observations`, { body: draft.trim() });
      setDraft('');
      await load();
      onChanged();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : e instanceof Error ? e.message : 'No se pudo publicar el comentario.');
    } finally { setBusy(false); }
  };

  const addObservation = () => {
    if (draft.trim().length < 5) { setError('El comentario debe tener al menos 5 caracteres.'); return; }
    Alert.alert('Antes de publicar', 'Los comentarios quedan registrados en el convenio. Mantené un tono respetuoso y evitá contenido ofensivo.', [
      { text: 'Cancelar', style: 'cancel' },
      { text: 'Publicar', onPress: () => { void createObservation(); } },
    ]);
  };

  const respond = async (item: Observation) => {
    const response = (answers[item.id] ?? '').trim();
    if (response.length < 3) { setError('La respuesta debe tener al menos 3 caracteres.'); return; }
    setBusy(true);
    try {
      await api.post(`/mobile/observations/${item.id}/respond`, { response });
      setAnswers((current) => ({ ...current, [item.id]: '' }));
      await load();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : e instanceof Error ? e.message : 'No se pudo responder.');
    } finally { setBusy(false); }
  };

  const resolve = async (item: Observation) => {
    setBusy(true);
    try {
      await api.post(`/observations/${item.id}/resolve`);
      await load();
      onChanged();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : e instanceof Error ? e.message : 'No se pudo resolver el comentario.');
    } finally { setBusy(false); }
  };

  const canReview = user?.role === 'revision';
  const canRespond = user?.role === 'gestion' && (user.scope === 'global' || user.unit?.id === agreement.unit_id);
  const visibleItems = canReview ? items.filter((item) => item.pending) : items;

  return (
    <View style={{ gap: 10 }}>
      <AppText variant="eyebrow" accessibilityRole="header">Comentarios y observaciones</AppText>
      {error && <Banner tone="danger" text={error} />}
      <Card>
        {visibleItems.length === 0 ? (
          <View style={{ padding: 16 }}><AppText variant="sub">{canReview ? 'No hay observaciones pendientes.' : 'Sin comentarios registrados.'}</AppText></View>
        ) : visibleItems.map((item, index) => (
          <View key={item.id} style={{ padding: 14, gap: 8, borderBottomWidth: index === items.length - 1 ? 0 : 1, borderBottomColor: c.line }}>
            <AppText variant="sub">{item.author ?? 'Usuario'} · {new Date(item.created_at).toLocaleString('es-AR')} · {item.pending ? 'Pendiente' : 'Resuelto'}</AppText>
            <AppText variant="body">{item.body}</AppText>
            {item.response && <AppText variant="sub" style={{ color: c.ink }}>Respuesta de {item.responded_by ?? 'Gestión'}: {item.response}</AppText>}
            {item.pending && canRespond && (
              <View style={{ gap: 8 }}>
                <TextInput accessibilityLabel="Respuesta al comentario" value={answers[item.id] ?? ''}
                  onChangeText={(text) => setAnswers((current) => ({ ...current, [item.id]: text }))}
                  placeholder="Respuesta o corrección realizada" multiline
                  style={{ minHeight: 48, borderWidth: 1, borderColor: c.line2, borderRadius: 8, padding: 10, color: c.ink, backgroundColor: c.surface, fontSize: 15 * fontScale }} />
                <Button label="Responder" variant="secondary" disabled={busy} onPress={() => respond(item)} style={fullWidthActionButtonStyle} />
              </View>
            )}
            {item.pending && canReview && <Button label="Marcar resuelto" variant="success" icon="check" disabled={busy} onPress={() => resolve(item)} style={fullWidthActionButtonStyle} />}
          </View>
        ))}
      </Card>
      {canReview && agreement.status === 'revision' && (
        <Card style={{ padding: 14, gap: 10 }}>
          <AppText variant="label">Nueva observación</AppText>
          <TextInput accessibilityLabel="Nuevo comentario" value={draft} onChangeText={setDraft}
            placeholder="Qué debe corregir el equipo gestor" multiline textAlignVertical="top"
            style={{ minHeight: 90, borderWidth: 1, borderColor: c.line2, borderRadius: 8, padding: 10, color: c.ink, backgroundColor: c.surface, fontSize: 15 * fontScale }} />
          <Button label="Agregar comentario" onPress={addObservation} loading={busy} style={fullWidthActionButtonStyle} />
        </Card>
      )}
    </View>
  );
}
