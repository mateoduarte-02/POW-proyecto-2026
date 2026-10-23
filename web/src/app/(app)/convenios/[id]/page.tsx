'use client';

import Link from 'next/link';
import { useParams } from 'next/navigation';
import { QRCodeSVG } from 'qrcode.react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { AgreementFields, toPayload, validateDraft, type AgreementDraft } from '@/components/AgreementForm';
import { CompliancePanel, DocumentsTab, HistoryTab, LinksTab, ObservationsTab, PartiesTab, PeopleTab } from '@/components/FichaTabs';
import { Icon } from '@/components/Icon';
import { Dialog, ErrorBox, Field, Loading, StatusBadge, ValidityLine } from '@/components/ui';
import { api, ApiError, OfflineError } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { fmtDate } from '@/lib/format';
import { cacheAgreements, cachedAgreement, enqueue } from '@/lib/offline';
import { useToast } from '@/lib/toast';
import type { Agreement, Status } from '@/lib/types';

const TABS = [['datos', 'Datos generales'], ['partes', 'Partes'], ['personas', 'Personas'], ['docs', 'Documentos'], ['vinculos', 'Vínculos'], ['obs', 'Observaciones'], ['hist', 'Historial']] as const;
type Tab = (typeof TABS)[number][0];
const FLOW: Status[] = ['borrador', 'revision', 'aprobado', 'firmado'];
const STATUS_LABEL: Record<Status, string> = { borrador: 'Borrador', revision: 'En revisión', aprobado: 'Aprobado', firmado: 'Firmado', rescindido: 'Rescindido', archivado: 'Archivado' };

const toDraft = (a: Agreement): AgreementDraft => ({
  title: a.title, unit_id: String(a.unit_id), is_internal: a.is_internal,
  object: a.object ?? '', scope: a.scope ?? '', obligations: a.obligations ?? '', termination_conditions: a.termination_conditions ?? '',
  legal_framework: a.legal_framework ?? '', resolution_body: a.resolution_body ?? '', resolution_number: a.resolution_number ? String(a.resolution_number) : '',
  resolution_year: a.resolution_year ? String(a.resolution_year) : '', file_reference: a.file_reference ?? '', renewal_conditions: a.renewal_conditions ?? '',
  confidentiality: a.confidentiality ?? 'ninguna', notes: a.notes ?? '', starts_at: a.starts_at ?? '', ends_at: a.ends_at ?? '', notice_days: a.notice_days != null ? String(a.notice_days) : '',
});

interface TransitionReq { to: Status; title: string; needsDate?: boolean; needsReviewer?: boolean; danger?: boolean }

export default function FichaPage() {
  const { id } = useParams<{ id: string }>();
  const { user, catalog } = useAuth();
  const toast = useToast();
  const [a, setA] = useState<Agreement | null>(null);
  const [offline, setOffline] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<Tab>('datos');
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState<AgreementDraft | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [conflict, setConflict] = useState<Agreement | null>(null);
  const [tr, setTr] = useState<TransitionReq | null>(null);
  const [qr, setQr] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      const r = await api.get<{ data: Agreement }>(`/agreements/${id}`);
      setA(r.data); setOffline(false); cacheAgreements([r.data]);
    } catch (e) {
      if (e instanceof OfflineError) {
        const c = await cachedAgreement(Number(id));
        if (c) { setA(c); setOffline(true); } else setError('Sin conexión y sin copia local de este convenio.');
      } else if (e instanceof ApiError && e.status === 403) setError('No tenés permiso para ver este convenio.');
      else if (e instanceof ApiError && e.status === 404) setError('El convenio no existe.');
      else setError('No se pudo cargar la ficha.');
    }
  }, [id]);
  useEffect(() => { load(); }, [load]);

  const inScope = !!a && (user?.scope === 'global' || user?.unit?.id === a.unit_id);
  const isManager = inScope && (user?.role === 'admin' || user?.role === 'gestion');
  const canEdit = isManager && a?.status === 'borrador';
  const canManage = isManager && !!a && !['rescindido', 'archivado'].includes(a.status);

  // Transiciones disponibles para el rol actual, según la matriz del servidor.
  const actions = useMemo<TransitionReq[]>(() => {
    if (!a || !catalog || !user || !inScope) return [];
    const allowed = catalog.transitions[a.status] ?? {};
    const out: TransitionReq[] = [];
    (Object.keys(allowed) as Status[]).forEach((to) => {
      if (!allowed[to]?.includes(user.role)) return;
      if (a.status === 'revision' && to === 'borrador') return; // se hace desde Revisión con observación
      out.push({
        to,
        title: { revision: 'Enviar a revisión', aprobado: 'Aprobar', firmado: 'Registrar firma', rescindido: 'Rescindir', archivado: 'Archivar', borrador: 'Volver a borrador' }[to],
        needsDate: to === 'firmado', needsReviewer: to === 'revision', danger: to === 'rescindido' || to === 'archivado',
      });
    });
    return out;
  }, [a, catalog, user, inScope]);

  const startEdit = () => { if (a) { setDraft(toDraft(a)); setErrors({}); setConflict(null); setEditing(true); setTab('datos'); } };

  const saveEdit = async (keepServerVersion?: number) => {
    if (!a || !draft) return;
    const v = validateDraft(draft);
    setErrors(v);
    if (Object.keys(v).length) return;
    const version = keepServerVersion ?? a.version;
    try {
      const r = await api.put<{ data: Agreement }>(`/agreements/${a.id}`, { ...toPayload(draft), version });
      setA(r.data); setEditing(false); setConflict(null); toast('Cambios guardados.');
    } catch (e) {
      if (e instanceof ApiError && e.status === 409) {
        const body = e.body as { current?: { data?: Agreement } & Agreement };
        setConflict((body.current?.data ?? body.current) as Agreement);
      } else if (e instanceof OfflineError) {
        await enqueue({ action: 'update', agreement_id: a.id, version, data: toPayload(draft), label: `Edición: ${a.code}` });
        setEditing(false);
        toast('Sin conexión: los cambios quedaron en cola y se sincronizarán al reconectar.');
      } else if (e instanceof ApiError && e.errors) {
        setErrors(Object.fromEntries(Object.entries(e.errors).map(([k, m]) => [k, m[0]])));
      } else toast(e instanceof Error ? e.message : 'No se pudo guardar.', 'error');
    }
  };

  const openQr = async () => {
    if (!a) return;
    try { setQr((await api.get<{ payload: string }>(`/agreements/${a.id}/qr`)).payload); } catch (e) { toast(e instanceof Error ? e.message : 'Error', 'error'); }
  };
  const rotateQr = async () => {
    if (!a || !confirm('El código anterior dejará de funcionar. ¿Generar uno nuevo?')) return;
    try { setQr((await api.post<{ payload: string }>(`/agreements/${a.id}/qr/rotate`)).payload); toast('Se generó un QR nuevo.'); } catch (e) { toast(e instanceof Error ? e.message : 'Error', 'error'); }
  };

  if (error) return <ErrorBox message={error} onRetry={load} />;
  if (!a) return <div className="card"><Loading rows={6} /></div>;

  const idx = FLOW.indexOf(a.status);
  const terminal = idx === -1;

  return (
    <>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
        <Link className="btn quiet" href="/convenios" style={{ alignSelf: 'flex-start', paddingLeft: 8, marginLeft: -8 }}><Icon name="left" />Volver al registro</Link>
        {offline && <div className="banner warn" role="status"><Icon name="wifiOff" /><span>Sin conexión: estás viendo la copia local. Las acciones del circuito requieren conexión.</span></div>}
        <div style={{ display: 'flex', justifyContent: 'space-between', gap: 20, flexWrap: 'wrap', alignItems: 'flex-start' }}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8, minWidth: 0, flex: '1 1 420px' }}>
            <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
              <span className="mono" style={{ color: 'var(--ink-3)' }}>{a.code}</span>
              <StatusBadge status={a.status} label={a.status_label} />
              <span className="tag">{a.type_label}</span>
              {a.is_internal && <span className="tag">Práctica interna</span>}
            </div>
            <h1 style={{ fontSize: 26, lineHeight: 1.2 }}>{a.title}</h1>
            <span className="sub">{a.unit?.name}{a.counterparts.length ? ` · ${a.counterparts.join(' · ')}` : ''}</span>
          </div>
          {!offline && (
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <button className="btn" onClick={openQr}><Icon name="qr" />Código QR</button>
              {canEdit && !editing && <button className="btn" onClick={startEdit}><Icon name="edit" />Editar</button>}
              {actions.map((x) => (
                <button key={x.to} className={`btn ${x.danger ? 'danger' : 'primary'}`} onClick={() => setTr(x)}>{x.title}</button>
              ))}
            </div>
          )}
        </div>
      </div>

      <section className="card" style={{ padding: '16px 20px', display: 'flex', flexDirection: 'column', gap: 10 }} aria-label="Estado del trámite">
        <ol className="steps" style={{ listStyle: 'none', margin: 0 }}>
          {FLOW.map((s, i) => {
            const done = terminal || i < idx || (i === 3 && idx === 3);
            const cls = done ? 'st done' : i === idx ? 'st cur' : 'st';
            return (
              <li key={s} style={{ display: 'contents' }}>
                <span className={cls} aria-current={i === idx ? 'step' : undefined}>
                  <span className="dot">{done ? <Icon name="check" /> : i + 1}</span>{STATUS_LABEL[s]}
                </span>
                {i < 3 && <span className="sep" aria-hidden="true" />}
              </li>
            );
          })}
        </ol>
        {terminal && <span className="vsub danger">{a.status === 'rescindido' ? 'Instrumento rescindido. Se conserva su registro completo.' : 'Instrumento archivado. Solo lectura.'}</span>}
        <span className="help">La aprobación es administrativa y no equivale a firma digital ni a certificación de legalidad.</span>
      </section>

      <div style={{ display: 'flex', gap: 20, flexWrap: 'wrap', alignItems: 'flex-start' }}>
        <div style={{ flex: '999 1 560px', minWidth: 0, display: 'flex', flexDirection: 'column', gap: 16 }}>
          <div className="field only-mobile">
            <label className="label" htmlFor="sec">Sección</label>
            <select className="input" id="sec" value={tab} onChange={(e) => setTab(e.target.value as Tab)}>
              {TABS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
            </select>
          </div>
          <div className="tabs only-desktop" role="tablist" aria-label="Secciones de la ficha">
            {TABS.map(([k, l]) => (
              <button key={k} id={`tab-${k}`} className="tab" role="tab" aria-selected={tab === k} aria-controls={`panel-${k}`} onClick={() => setTab(k)}>{l}</button>
            ))}
          </div>
          <div role="tabpanel" id={`panel-${tab}`} aria-labelledby={`tab-${tab}`} style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
            {tab === 'datos' && !editing && (
              <section className="card" style={{ padding: '20px 22px' }}>
                <dl className="dl">
                  <div className="full"><dt>Objeto</dt><dd>{a.object || '—'}</dd></div>
                  <div className="full"><dt>Alcance</dt><dd>{a.scope || '—'}</dd></div>
                  <div className="full"><dt>Obligaciones</dt><dd>{a.obligations || '—'}</dd></div>
                  <div className="full"><dt>Condiciones de rescisión</dt><dd>{a.termination_conditions || '—'}</dd></div>
                  <div><dt>Unidad responsable</dt><dd>{a.unit?.name}</dd></div>
                  <div><dt>Resolución</dt><dd>{a.resolution_label ?? 'Pendiente'}</dd></div>
                  <div><dt>Expediente / referencia</dt><dd className={a.file_reference ? 'mono' : ''}>{a.file_reference || '—'}</dd></div>
                  <div><dt>Marco legal</dt><dd>{a.legal_framework || '—'}</dd></div>
                  <div><dt>Condiciones de renovación</dt><dd>{a.renewal_conditions || '—'}</dd></div>
                  <div><dt>Confidencialidad</dt><dd>{{ ninguna: 'Sin cláusula', estandar: 'Cláusula estándar', reservada: 'Reservada' }[a.confidentiality ?? 'ninguna']}</dd></div>
                  <div><dt>Revisor/a asignado/a</dt><dd>{a.reviewer?.name ?? '—'}</dd></div>
                  <div className="full"><dt>Notas</dt><dd>{a.notes || '—'}</dd></div>
                </dl>
              </section>
            )}
            {tab === 'datos' && editing && draft && (
              <section className="card">
                {conflict && (
                  <div style={{ padding: '16px 22px', borderBottom: '1px solid var(--line)' }}>
                    <div className="banner warn" role="alert" style={{ flexDirection: 'column' }}>
                      <strong>Otra persona modificó este convenio mientras editabas.</strong>
                      <span>Versión del servidor: «{conflict.title}» (v{conflict.version}). Tus cambios no se guardaron.</span>
                      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                        <button className="btn" onClick={() => { setA({ ...a, ...conflict }); setDraft(toDraft({ ...a, ...conflict })); setConflict(null); }}>Descartar lo mío y cargar la versión actual</button>
                        <button className="btn primary" onClick={() => saveEdit(conflict.version)}>Guardar mis cambios sobre la versión actual</button>
                      </div>
                    </div>
                  </div>
                )}
                <AgreementFields d={draft} set={(p) => setDraft({ ...draft, ...p })} errors={errors} type={a.type} />
                <div style={{ padding: '16px 22px', display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
                  <button className="btn quiet" onClick={() => { setEditing(false); setConflict(null); }}>Cancelar</button>
                  <button className="btn primary" onClick={() => saveEdit()}>Guardar cambios</button>
                </div>
              </section>
            )}
            {tab === 'partes' && <PartiesTab a={a} canManage={canManage && !offline} reload={load} />}
            {tab === 'personas' && <PeopleTab a={a} canManage={canManage && !offline} reload={load} />}
            {tab === 'docs' && <DocumentsTab a={a} canManage={canManage && !offline} reload={load} />}
            {tab === 'vinculos' && <LinksTab a={a} canManage={canManage && !offline} reload={load} />}
            {tab === 'obs' && <ObservationsTab a={a} canManage={canManage} reload={load} />}
            {tab === 'hist' && <HistoryTab a={a} />}
          </div>
        </div>

        <aside style={{ flex: '1 1 300px', display: 'flex', flexDirection: 'column', gap: 16 }}>
          <section className="card" aria-labelledby="h-plazos">
            <div className="card-h"><h3 id="h-plazos">Plazos</h3></div>
            <dl style={{ margin: 0, padding: '16px 18px', display: 'flex', flexDirection: 'column', gap: 12 }}>
              {[['Firma', fmtDate(a.signed_at)], ['Inicio', fmtDate(a.starts_at)], ['Vencimiento', a.ends_label], ['Preaviso', a.notice_date ? `${fmtDate(a.notice_date)} (${a.notice_days} días)` : '—']].map(([k, v]) => (
                <div key={k} style={{ display: 'flex', justifyContent: 'space-between', gap: 12 }}><dt className="sub">{k}</dt><dd style={{ margin: 0, textAlign: 'right' }}>{v}</dd></div>
              ))}
            </dl>
            {a.validity !== 'no_aplica' && <div style={{ padding: '12px 18px', borderTop: '1px solid var(--line)', display: 'flex', flexDirection: 'column' }}><ValidityLine a={a} /></div>}
          </section>
          {!offline && <CompliancePanel a={a} />}
        </aside>
      </div>

      {tr && <TransitionDialog a={a} req={tr} onClose={() => setTr(null)} onDone={(n) => { setA(n); setTr(null); }} />}
      {qr && (
        <Dialog title="Código QR del convenio" onClose={() => setQr(null)} footer={<>
          {isManager && <button className="btn quiet" onClick={rotateQr}>Generar código nuevo</button>}
          <button className="btn primary" onClick={() => setQr(null)}>Cerrar</button>
        </>}>
          <div style={{ display: 'flex', justifyContent: 'center', padding: 12, background: '#fff', borderRadius: 8 }}>
            <QRCodeSVG value={qr} size={220} level="M" title={`QR de ${a.code}`} />
          </div>
          <span className="help">El código solo contiene una referencia opaca, sin datos del convenio. Al escanearlo, la app abre la ficha únicamente si el usuario tiene permiso.</span>
        </Dialog>
      )}
    </>
  );
}

function TransitionDialog({ a, req, onClose, onDone }: { a: Agreement; req: TransitionReq; onClose: () => void; onDone: (a: Agreement) => void }) {
  const toast = useToast();
  const [reason, setReason] = useState('');
  const [signedAt, setSignedAt] = useState(new Date().toISOString().slice(0, 10));
  const [reviewers, setReviewers] = useState<{ id: number; name: string }[]>([]);
  const [reviewer, setReviewer] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const [details, setDetails] = useState<{ message: string }[]>([]);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (req.needsReviewer) api.get<{ data: { id: number; name: string }[] }>('/users', { role: 'revision' }).then((r) => setReviewers(r.data)).catch(() => {});
  }, [req.needsReviewer]);

  const submit = async () => {
    if (reason.trim().length < 5) { setErr('Escribí el fundamento (al menos 5 caracteres).'); return; }
    setBusy(true); setErr(null); setDetails([]);
    try {
      const r = await api.post<{ data: Agreement }>(`/agreements/${a.id}/transition`, {
        to: req.to, reason, version: a.version,
        ...(req.needsDate ? { signed_at: signedAt } : {}),
        ...(req.needsReviewer && reviewer ? { reviewer_id: Number(reviewer) } : {}),
      });
      toast(`${a.code}: ${r.data.status_label}.`);
      onDone(r.data);
    } catch (e) {
      if (e instanceof ApiError) {
        setErr(e.errors ? Object.values(e.errors)[0][0] : e.message);
        const body = e.body as { details?: { message: string }[] };
        setDetails(body?.details ?? []);
      } else setErr('No se pudo completar la transición.');
    } finally { setBusy(false); }
  };

  return (
    <Dialog title={req.title} onClose={onClose} footer={<>
      <button className="btn quiet" onClick={onClose}>Cancelar</button>
      <button className={`btn ${req.danger ? 'danger' : 'primary'}`} onClick={submit} disabled={busy}>{busy ? 'Procesando…' : req.title}</button>
    </>}>
      {err && (
        <div className="banner danger" role="alert" style={{ flexDirection: 'column' }}>
          <span>{err}</span>
          {details.length > 0 && <ul style={{ margin: 0, paddingLeft: 18 }}>{details.map((d, i) => <li key={i}>{d.message}</li>)}</ul>}
        </div>
      )}
      {req.needsReviewer && (
        <Field id="t-rev" label="Asignar revisor/a" help="Recibirá un aviso con el enlace a la ficha.">
          <select className="input" id="t-rev" value={reviewer} onChange={(e) => setReviewer(e.target.value)}>
            <option value="">Sin asignar</option>
            {reviewers.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
          </select>
        </Field>
      )}
      {req.needsDate && (
        <Field id="t-date" label="Fecha de firma" required help="Se verifica que los representantes estuvieran en funciones a esa fecha.">
          <input className="input" id="t-date" type="date" value={signedAt} max={new Date().toISOString().slice(0, 10)} onChange={(e) => setSignedAt(e.target.value)} />
        </Field>
      )}
      <Field id="t-reason" label="Fundamento" required help="Queda registrado en el historial del trámite.">
        <textarea className="input" id="t-reason" rows={3} value={reason} onChange={(e) => setReason(e.target.value)} />
      </Field>
    </Dialog>
  );
}
