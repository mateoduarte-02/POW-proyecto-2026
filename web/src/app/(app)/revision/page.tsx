'use client';

import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { Icon } from '@/components/Icon';
import { Empty, ErrorBox, Loading, PageHeader, StatusBadge } from '@/components/ui';
import { api, ApiError } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { fmtDateTime } from '@/lib/format';
import { useToast } from '@/lib/toast';
import type { Agreement, Check, Observation } from '@/lib/types';

/** Panel de revisión: ficha resumida, documentos, verificador, observaciones y decisión. */
export default function RevisionPage() {
  const { can } = useAuth();
  const toast = useToast();
  const [queue, setQueue] = useState<Agreement[] | null>(null);
  const [selId, setSelId] = useState<number | null>(null);
  const [detail, setDetail] = useState<Agreement | null>(null);
  const [obs, setObs] = useState<Observation[]>([]);
  const [checks, setChecks] = useState<Check[]>([]);
  const [draft, setDraft] = useState('');
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string | null>(null);
  const isReviewer = can('admin', 'revision');

  const loadQueue = useCallback(async () => {
    try {
      const r = await api.get<{ data: Agreement[] }>('/reviews');
      setQueue(r.data);
      setSelId((cur) => (cur && r.data.some((a) => a.id === cur) ? cur : r.data[0]?.id ?? null));
    } catch { setError('No se pudo cargar la bandeja.'); }
  }, []);
  useEffect(() => { loadQueue(); }, [loadQueue]);

  const loadDetail = useCallback(async (id: number) => {
    const [d, o, c] = await Promise.all([
      api.get<{ data: Agreement }>(`/agreements/${id}`),
      api.get<{ data: Observation[] }>(`/agreements/${id}/observations`),
      api.get<{ data: Check[] }>(`/agreements/${id}/compliance`),
    ]);
    setDetail(d.data); setObs(o.data); setChecks(c.data);
  }, []);
  useEffect(() => { if (selId) loadDetail(selId).catch(() => setError('No se pudo cargar el convenio.')); else setDetail(null); }, [selId, loadDetail]);

  const pending = obs.filter((o) => o.pending).length;
  const blocking = checks.filter((c) => c.level === 'error');

  const giveBack = async () => {
    if (!detail) return;
    if (draft.trim().length < 5) { toast('Escribí al menos una observación para devolver el convenio.', 'error'); return; }
    try {
      await api.post(`/agreements/${detail.id}/return`, { body: draft });
      toast(`${detail.code} devuelto al equipo gestor con observaciones.`);
      setDraft(''); loadQueue();
    } catch (e) { toast(e instanceof ApiError ? e.message : 'No se pudo devolver.', 'error'); }
  };

  const addObs = async () => {
    if (!detail || draft.trim().length < 5) return;
    try { await api.post(`/agreements/${detail.id}/observations`, { body: draft }); setDraft(''); loadDetail(detail.id); }
    catch (e) { toast(e instanceof ApiError ? e.message : 'Error', 'error'); }
  };

  const resolveObs = async (id: number) => {
    try { await api.post(`/observations/${id}/resolve`); if (detail) loadDetail(detail.id); } catch (e) { toast(e instanceof ApiError ? e.message : 'Error', 'error'); }
  };

  const approve = async () => {
    if (!detail) return;
    try {
      await api.post(`/agreements/${detail.id}/transition`, { to: 'aprobado', reason: reason.trim() || 'Revisión sin observaciones pendientes. Aprobación administrativa.', version: detail.version });
      toast(`${detail.code} aprobado.`); setReason(''); loadQueue();
    } catch (e) {
      const body = e instanceof ApiError ? (e.body as { details?: Check[] }) : undefined;
      toast(e instanceof ApiError ? `${e.message}${body?.details?.length ? ' ' + body.details.map((d) => d.message).join(' ') : ''}` : 'No se pudo aprobar.', 'error');
    }
  };

  return (
    <>
      <PageHeader title="Bandeja de revisión" subtitle="Revisá la ficha y los documentos; aprobá o devolvé para corrección con observaciones." />
      {error && <ErrorBox message={error} onRetry={loadQueue} />}
      {!isReviewer && <div className="banner warn"><Icon name="shield" /><span>Tu rol puede consultar la bandeja, pero solo el equipo revisor aprueba o devuelve.</span></div>}

      <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap', alignItems: 'flex-start' }}>
        <section className="card" style={{ flex: '1 1 300px', overflow: 'hidden' }} aria-labelledby="h-cola">
          <div className="card-h"><h2 id="h-cola">En revisión</h2><span className="count" style={{ marginLeft: 0 }}>{queue?.length ?? 0}</span></div>
          {!queue && <Loading />}
          {queue?.length === 0 && <Empty icon="check" title="Bandeja al día" text="No quedan convenios por revisar." />}
          {queue?.map((a) => (
            <button key={a.id} className="revitem" aria-current={a.id === selId} onClick={() => setSelId(a.id)}>
              <span className="mono" style={{ color: 'var(--ink-3)' }}>{a.code}</span>
              <span style={{ fontWeight: 500 }}>{a.title}</span>
              <span className="sub">{a.unit?.name} · {a.type_label}</span>
            </button>
          ))}
        </section>

        {detail && (
          <section className="card" style={{ flex: '999 1 520px', minWidth: 0 }} aria-label={`Revisión de ${detail.code}`}>
            <div style={{ padding: '18px 20px', borderBottom: '1px solid var(--line)', display: 'flex', justifyContent: 'space-between', gap: 16, flexWrap: 'wrap' }}>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6, minWidth: 0 }}>
                <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}><span className="mono" style={{ color: 'var(--ink-3)' }}>{detail.code}</span><StatusBadge status={detail.status} label={detail.status_label} /></div>
                <h2 style={{ fontSize: 18 }}>{detail.title}</h2>
                <span className="sub">{detail.type_label} · {detail.unit?.name} · {detail.counterparts.join(' · ')}</span>
              </div>
              <Link className="btn" href={`/convenios/${detail.id}`} style={{ alignSelf: 'flex-start' }}>Ver ficha completa</Link>
            </div>

            <div style={{ padding: '16px 20px', display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(170px, 100%), 1fr))', gap: 12, borderBottom: '1px solid var(--line)' }}>
              <div><span className="sub">Partes</span><div>{detail.parties?.length ?? 0} registradas</div></div>
              <div><span className="sub">Documentos</span><div>{detail.documents?.length ?? 0} adjuntos</div></div>
              <div><span className="sub">Vencimiento</span><div>{detail.ends_label}</div></div>
              <div><span className="sub">Verificador</span><div className={blocking.length ? 'lvl-error' : 'lvl-ok'}>{blocking.length ? `${blocking.length} ${blocking.length === 1 ? 'bloqueante' : 'bloqueantes'}` : 'Sin bloqueos'}</div></div>
            </div>

            {blocking.length > 0 && (
              <div style={{ padding: '14px 20px', borderBottom: '1px solid var(--line)' }}>
                <div className="banner danger" style={{ flexDirection: 'column' }}>
                  <strong>Requisitos que impiden aprobar</strong>
                  <ul style={{ margin: 0, paddingLeft: 18 }}>{blocking.map((c, i) => <li key={i}>{c.message}</li>)}</ul>
                </div>
              </div>
            )}

            <div style={{ padding: '18px 20px', display: 'flex', flexDirection: 'column', gap: 12 }}>
              <h3>Observaciones {pending > 0 && <span className="vsub warn">· {pending} {pending === 1 ? 'pendiente' : 'pendientes'}</span>}</h3>
              {obs.length === 0 && <span className="sub">Sin observaciones registradas para este trámite.</span>}
              {obs.map((o) => (
                <div key={o.id} className={`obs ${o.pending ? 'open' : ''}`}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
                    <span style={{ fontWeight: 500, fontSize: 13 }}>{o.author}</span>
                    <span className="sub">{fmtDateTime(o.created_at)} · {o.pending ? 'Pendiente' : 'Resuelta'}</span>
                  </div>
                  <span>{o.body}</span>
                  {o.response && <span className="resp">Respuesta de {o.responded_by}: {o.response}</span>}
                  {o.pending && isReviewer && <div><button className="btn" onClick={() => resolveObs(o.id)}><Icon name="check" />Marcar resuelta</button></div>}
                </div>
              ))}

              {isReviewer && (
                <>
                  <div className="field" style={{ paddingTop: 6 }}>
                    <label className="label" htmlFor="obs">Nueva observación</label>
                    <textarea className="input" id="obs" rows={3} value={draft} onChange={(e) => setDraft(e.target.value)} placeholder="Describí qué debe corregir el equipo gestor" />
                    <span className="help">Las observaciones quedan vinculadas al trámite y no son públicas.</span>
                  </div>
                  <div className="field">
                    <label className="label" htmlFor="reason">Fundamento de la aprobación (opcional)</label>
                    <input className="input" id="reason" value={reason} onChange={(e) => setReason(e.target.value)} />
                  </div>
                  <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end', flexWrap: 'wrap' }}>
                    <button className="btn quiet" onClick={addObs} disabled={draft.trim().length < 5}>Solo agregar observación</button>
                    <button className="btn" onClick={giveBack}>Devolver para corrección</button>
                    <button className="btn primary" onClick={approve} disabled={pending > 0 || blocking.length > 0} title={pending ? 'Hay observaciones pendientes' : blocking.length ? 'Hay requisitos bloqueantes' : undefined}>Aprobar</button>
                  </div>
                </>
              )}
            </div>
          </section>
        )}
      </div>
    </>
  );
}
