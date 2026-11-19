'use client';

import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { api, ApiError, downloadFile } from '@/services/api';
import { useAuth } from '@/contexts/auth';
import { CATEGORY_LABEL, fmtBytes, fmtDate, fmtDateTime, PERSON_ROLE_LABEL, RELATION_LABEL } from '@/shared/format';
import { useToast } from '@/contexts/toast';
import type { Agreement, Check, Observation, Organization, Paginated, Representative } from '@/shared/types';
import { Icon } from '@/components/ui/Icon';
import { createOrg, createRep, emptyOrg, emptyRep, OrgFields, RepFields, validateOrg, validateRep } from '@/components/parties/PartyForms';
import { Dialog, Empty, Field, StatusBadge } from '@/components/ui/ui';

type Props = { a: Agreement; canManage: boolean; reload: () => void };

const errMsg = (e: unknown) => (e instanceof ApiError ? (e.errors ? Object.values(e.errors)[0][0] : e.message) : 'No se pudo completar la acción.');

// ---------------------------------------------------------------- Partes
export function PartiesTab({ a, canManage, reload }: Props) {
  const { units } = useAuth();
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [role, setRole] = useState<'contraparte' | 'unlpam'>('contraparte');
  const [orgs, setOrgs] = useState<Organization[]>([]);
  const [reps, setReps] = useState<Representative[]>([]);
  const [target, setTarget] = useState('');
  const [repId, setRepId] = useState('');
  const [org, setOrg] = useState(emptyOrg());
  const [rep, setRep] = useState(emptyRep());
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const NEW = '__nueva';
  const newOrg = role === 'contraparte' && target === NEW;
  const newRep = repId === NEW;
  // Si falla el último paso, al reintentar no se vuelven a crear la institución ni el representante.
  const created = useRef<{ org?: number; rep?: number }>({});
  const close = () => { setOpen(false); setTarget(''); setRepId(''); setOrg(emptyOrg()); setRep(emptyRep()); setErrors({}); created.current = {}; };

  useEffect(() => { if (open) api.get<Paginated<Organization>>('/parties', { per_page: 100 }).then((r) => setOrgs(r.data)).catch(() => {}); }, [open]);
  useEffect(() => {
    setRepId('');
    if (!target || target === NEW) { setReps([]); return; }
    api.get<{ data: Representative[] }>('/representatives', role === 'unlpam' ? { unit_id: target } : { organization_id: target })
      .then((r) => setReps(r.data)).catch(() => setReps([]));
  }, [target, role]);

  const save = async () => {
    const v = { ...(newOrg ? validateOrg(org) : {}), ...(newRep ? validateRep(rep) : {}) };
    setErrors(v);
    if (Object.keys(v).length) { document.getElementById(Object.keys(v)[0])?.focus(); return; }
    setBusy(true);
    try {
      // Si la institución o el representante son nuevos, se crean primero y después se vincula la parte.
      let targetId = Number(target);
      if (newOrg) {
        created.current.org ??= (await createOrg(org)).id;
        targetId = created.current.org;
      }
      let representativeId: number | null = repId && !newRep ? Number(repId) : null;
      if (newRep) {
        created.current.rep ??= (await createRep(rep, role === 'unlpam' ? { unit_id: targetId } : { organization_id: targetId })).id;
        representativeId = created.current.rep;
      }
      await api.post(`/agreements/${a.id}/parties`, {
        role, ...(role === 'unlpam' ? { unit_id: targetId } : { organization_id: targetId }),
        representative_id: representativeId,
      });
      toast(newOrg ? 'Institución creada y registrada como parte.' : 'Parte registrada.'); close(); reload();
    } catch (e) { toast(errMsg(e), 'error'); }
    finally { setBusy(false); }
  };
  const remove = async (id: number) => {
    if (!confirm('¿Quitar esta parte del convenio?')) return;
    try { await api.del(`/agreements/${a.id}/parties/${id}`); toast('Parte quitada.'); reload(); } catch (e) { toast(errMsg(e), 'error'); }
  };

  return (
    <>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
        <span className="help">Antes de aprobar un convenio deben existir al menos dos partes registradas.</span>
        {canManage && <button className="btn" onClick={() => setOpen(true)}><Icon name="plus" />Agregar parte</button>}
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(280px, 100%), 1fr))', gap: 12 }}>
        {a.parties?.map((p) => (
          <section className="card" key={p.id} style={{ padding: '18px 20px', display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, alignItems: 'flex-start' }}>
              <strong style={{ fontWeight: 600 }}>{p.name}</strong>
              <span className="tag">{p.role === 'unlpam' ? 'UNLPam' : 'Contraparte'}</span>
            </div>
            <dl className="dl" style={{ gridTemplateColumns: '1fr 1fr', gap: '12px 16px' }}>
              <div><dt>Representante</dt><dd>{p.representative?.full_name ?? <span className="sub">Sin registrar</span>}</dd></div>
              <div><dt>Cargo</dt><dd>{p.representative?.position ?? '—'}</dd></div>
              {p.representative && <div className="full"><dt>En funciones</dt><dd>desde {fmtDate(p.representative.valid_from)}{p.representative.valid_to ? ` hasta ${fmtDate(p.representative.valid_to)}` : ''}</dd></div>}
              {p.cuit && <div className="full"><dt>CUIT</dt><dd className="mono">{p.cuit}</dd></div>}
            </dl>
            {canManage && a.status === 'borrador' && <button className="btn quiet danger" style={{ alignSelf: 'flex-start' }} onClick={() => remove(p.id)}><Icon name="trash" />Quitar</button>}
          </section>
        ))}
      </div>
      {open && (
        <Dialog title="Agregar parte" onClose={close} footer={<>
          <button className="btn quiet" onClick={close}>Cancelar</button>
          <button className="btn primary" onClick={save} disabled={!target || busy}>{busy ? 'Guardando…' : 'Guardar'}</button>
        </>}>
          <Field id="p-role" label="Tipo de parte">
            <select className="input" id="p-role" value={role} onChange={(e) => { setRole(e.target.value as 'unlpam' | 'contraparte'); setTarget(''); }}>
              <option value="contraparte">Institución contraparte</option>
              <option value="unlpam">Unidad de la UNLPam</option>
            </select>
          </Field>
          <Field id="p-target" label={role === 'unlpam' ? 'Unidad' : 'Institución'}>
            <select className="input" id="p-target" value={target} onChange={(e) => setTarget(e.target.value)}>
              <option value="">Elegir</option>
              {role === 'unlpam' ? units.map((u) => <option key={u.id} value={u.id}>{u.name}</option>) : orgs.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
              {role === 'contraparte' && <option value={NEW}>+ Crear nueva institución…</option>}
            </select>
          </Field>
          {newOrg && <OrgFields o={org} set={(p) => setOrg((x) => ({ ...x, ...p }))} errors={errors} />}
          <Field id="p-rep" label="Representante">
            <select className="input" id="p-rep" value={repId} onChange={(e) => setRepId(e.target.value)} disabled={!target}>
              <option value="">Sin representante</option>
              {reps.map((r) => <option key={r.id} value={r.id}>{r.full_name} — {r.position} ({fmtDate(r.valid_from)}{r.valid_to ? ` a ${fmtDate(r.valid_to)}` : ', en funciones'})</option>)}
              <option value={NEW}>+ Agregar nuevo representante…</option>
            </select>
          </Field>
          {newRep && <RepFields r={rep} set={(p) => setRep((x) => ({ ...x, ...p }))} errors={errors} />}
        </Dialog>
      )}
    </>
  );
}

// ---------------------------------------------------------------- Personas
export function PeopleTab({ a, canManage, reload }: Props) {
  const { catalog } = useAuth();
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [people, setPeople] = useState<{ id: number; full_name: string }[]>([]);
  const [f, setF] = useState({ person_id: '', new_name: '', role: 'pasante', starts_at: '', ends_at: '', career: '', weekly_hours: '', insurance_policy: '', tutor_person_id: '' });
  const isInternship = a.type === 'especifico_pasantia';
  const rules = catalog?.internship_rules;

  useEffect(() => { if (open) api.get<Paginated<{ id: number; full_name: string }>>('/people', { per_page: 100 }).then((r) => setPeople(r.data)).catch(() => {}); }, [open]);

  const save = async () => {
    try {
      let personId = f.person_id;
      if (!personId && f.new_name.trim()) {
        const p = await api.post<{ data: { id: number } }>('/people', { full_name: f.new_name.trim() });
        personId = String(p.data.id);
      }
      if (!personId) { toast('Elegí una persona o escribí su nombre.', 'error'); return; }
      await api.post(`/agreements/${a.id}/people`, {
        person_id: Number(personId), role: f.role, starts_at: f.starts_at || null, ends_at: f.ends_at || null,
        career: f.career || null, weekly_hours: f.weekly_hours ? Number(f.weekly_hours) : null,
        insurance_policy: f.insurance_policy || null, tutor_person_id: f.tutor_person_id ? Number(f.tutor_person_id) : null,
      });
      toast('Persona vinculada.'); setOpen(false); reload();
    } catch (e) { toast(errMsg(e), 'error'); }
  };
  const remove = async (id: number) => {
    if (!confirm('¿Desvincular a esta persona?')) return;
    try { await api.del(`/agreements/${a.id}/people/${id}`); reload(); } catch (e) { toast(errMsg(e), 'error'); }
  };
  const hoursOver = rules && f.weekly_hours && Number(f.weekly_hours) > rules.max_weekly_hours;

  return (
    <>
      <div style={{ display: 'flex', justifyContent: 'flex-end', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
        {canManage && <button className="btn" onClick={() => setOpen(true)}><Icon name="plus" />Vincular persona</button>}
      </div>
      <section className="card">
        {(a.people ?? []).length === 0 && <Empty icon="users" title="Sin personas vinculadas" />}
        {a.people?.map((p) => (
          <div className="li" key={p.id} style={{ alignItems: 'center', flexWrap: 'wrap' }}>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 2, flex: '1 1 240px', minWidth: 0 }}>
              <span style={{ fontWeight: 500 }}>{p.full_name}</span>
              <span className="sub">{PERSON_ROLE_LABEL[p.role] ?? p.role}{p.starts_at ? ` · ${fmtDate(p.starts_at)} a ${fmtDate(p.ends_at)}` : ''}</span>
              {p.role === 'pasante' && (
                <span className="sub">{[p.career, p.weekly_hours ? `${p.weekly_hours} h semanales` : null, p.insurance_policy ? `Póliza ${p.insurance_policy}` : 'Sin póliza', p.tutor ? `Tutor/a: ${p.tutor.full_name}` : null].filter(Boolean).join(' · ')}</span>
              )}
            </div>
            {p.role === 'pasante' && rules && p.weekly_hours && p.weekly_hours > rules.max_weekly_hours && <span className="tag" style={{ color: 'var(--danger)', borderColor: 'var(--danger)' }}>Supera {rules.max_weekly_hours} h</span>}
            {canManage && <button className="btn quiet" onClick={() => remove(p.id)} aria-label={`Desvincular a ${p.full_name}`}><Icon name="trash" /></button>}
          </div>
        ))}
      </section>
      {open && (
        <Dialog title="Vincular persona" onClose={() => setOpen(false)} footer={<>
          <button className="btn quiet" onClick={() => setOpen(false)}>Cancelar</button>
          <button className="btn primary" onClick={save}>Guardar</button>
        </>}>
          <Field id="pp-person" label="Persona registrada">
            <select className="input" id="pp-person" value={f.person_id} onChange={(e) => setF({ ...f, person_id: e.target.value })}>
              <option value="">Nueva persona</option>
              {people.map((p) => <option key={p.id} value={p.id}>{p.full_name}</option>)}
            </select>
          </Field>
          {!f.person_id && <Field id="pp-new" label="Nombre y apellido (nueva)"><input className="input" id="pp-new" value={f.new_name} onChange={(e) => setF({ ...f, new_name: e.target.value })} /></Field>}
          <Field id="pp-role" label="Rol">
            <select className="input" id="pp-role" value={f.role} onChange={(e) => setF({ ...f, role: e.target.value })}>
              {Object.entries(PERSON_ROLE_LABEL).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
            </select>
          </Field>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
            <Field id="pp-from" label="Desde"><input className="input" id="pp-from" type="date" value={f.starts_at} onChange={(e) => setF({ ...f, starts_at: e.target.value })} /></Field>
            <Field id="pp-to" label="Hasta"><input className="input" id="pp-to" type="date" value={f.ends_at} onChange={(e) => setF({ ...f, ends_at: e.target.value })} /></Field>
          </div>
          {f.role === 'pasante' && isInternship && (
            <>
              <Field id="pp-career" label="Carrera"><input className="input" id="pp-career" value={f.career} onChange={(e) => setF({ ...f, career: e.target.value })} /></Field>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                <Field id="pp-hours" label="Horas semanales" error={hoursOver ? `Supera el máximo de ${rules?.max_weekly_hours} h semanales.` : undefined}>
                  <input className="input" id="pp-hours" type="number" min={1} max={60} value={f.weekly_hours} onChange={(e) => setF({ ...f, weekly_hours: e.target.value })} aria-invalid={!!hoursOver} />
                </Field>
                <Field id="pp-ins" label="Póliza de seguro"><input className="input" id="pp-ins" value={f.insurance_policy} onChange={(e) => setF({ ...f, insurance_policy: e.target.value })} /></Field>
              </div>
              <Field id="pp-tutor" label="Tutor/a">
                <select className="input" id="pp-tutor" value={f.tutor_person_id} onChange={(e) => setF({ ...f, tutor_person_id: e.target.value })}>
                  <option value="">Sin asignar</option>
                  {people.map((p) => <option key={p.id} value={p.id}>{p.full_name}</option>)}
                </select>
              </Field>
            </>
          )}
        </Dialog>
      )}
    </>
  );
}

// ---------------------------------------------------------------- Documentos
const MAX_BYTES = 20 * 1024 * 1024;

export function DocumentsTab({ a, canManage, reload }: Props) {
  const toast = useToast();
  const [cat, setCat] = useState('principal');
  const [file, setFile] = useState<File | null>(null);
  const [fileErr, setFileErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const pick = (f: File | null) => {
    setFile(f); setFileErr(null);
    if (!f) return;
    if (f.type !== 'application/pdf' && !f.name.toLowerCase().endsWith('.pdf')) setFileErr('Solo se admiten archivos PDF.');
    else if (f.size > MAX_BYTES) setFileErr('El archivo supera el máximo de 20 MB.');
  };

  const upload = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!file || fileErr) return;
    setBusy(true);
    const form = new FormData();
    form.append('file', file);
    form.append('category', cat);
    try {
      await api.upload(`/agreements/${a.id}/documents`, form);
      toast('Documento adjuntado. Se registró su huella SHA-256.');
      setFile(null); (e.target as HTMLFormElement).reset(); reload();
    } catch (err) { toast(errMsg(err), 'error'); } finally { setBusy(false); }
  };

  const download = async (id: number, name: string) => {
    try { await downloadFile(`/documents/${id}/download`, name); } catch (err) { toast(errMsg(err), 'error'); }
  };

  return (
    <section className="card">
      <div className="card-h"><h3>Documentos</h3><span className="sub">{a.documents?.length ?? 0} archivos</span></div>
      {canManage && (
        <form onSubmit={upload} style={{ padding: '14px 18px', display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'flex-end', borderBottom: '1px solid var(--line)' }}>
          <Field id="d-cat" label="Categoría">
            <select className="input" id="d-cat" value={cat} onChange={(e) => setCat(e.target.value)}>
              {Object.entries(CATEGORY_LABEL).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
            </select>
          </Field>
          <div style={{ flex: '1 1 260px' }}>
            <Field id="d-file" label="Archivo PDF (máx. 20 MB)" error={fileErr ?? undefined}>
              <input className="input" id="d-file" type="file" accept="application/pdf,.pdf" onChange={(e) => pick(e.target.files?.[0] ?? null)} style={{ paddingTop: 6 }} aria-invalid={!!fileErr} />
            </Field>
          </div>
          <button className="btn primary" type="submit" disabled={!file || !!fileErr || busy}><Icon name="upload" />{busy ? 'Subiendo…' : 'Adjuntar'}</button>
        </form>
      )}
      {(a.documents ?? []).length === 0 && <Empty icon="file" title="Sin documentos" text="Adjuntá al menos el documento principal antes de enviar a revisión." />}
      {a.documents?.map((f) => (
        <div className="li" key={f.id} style={{ alignItems: 'center', flexWrap: 'wrap' }}>
          <div className="ico-box acc"><Icon name="file" /></div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 2, flex: '1 1 240px', minWidth: 0 }}>
            <span style={{ fontWeight: 500, overflow: 'hidden', textOverflow: 'ellipsis' }}>{f.original_name}</span>
            <span className="sub">{CATEGORY_LABEL[f.category]} · v{f.version} · {fmtBytes(f.size_bytes)} · {fmtDateTime(f.created_at)}{f.uploaded_by ? ` · ${f.uploaded_by}` : ''}</span>
          </div>
          <span className="mono" style={{ color: 'var(--ink-3)' }} title={`SHA-256 ${f.sha256}`}>SHA-256 {f.sha256.slice(0, 8)}…{f.sha256.slice(-4)}</span>
          <button className="btn quiet" onClick={() => download(f.id, f.original_name)}><Icon name="download" />Descargar</button>
        </div>
      ))}
    </section>
  );
}

// ---------------------------------------------------------------- Vínculos
export function LinksTab({ a, canManage, reload }: Props) {
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [relation, setRelation] = useState(a.type === 'adenda' ? 'modifica' : a.type.startsWith('especifico') ? 'enmarca' : 'renueva');
  const [term, setTerm] = useState('');
  const [found, setFound] = useState<Agreement[]>([]);
  const [target, setTarget] = useState('');

  useEffect(() => {
    if (!open) return;
    const t = setTimeout(() => {
      api.get<Paginated<Agreement>>('/agreements', { q: term, per_page: 15 }).then((r) => setFound(r.data.filter((x) => x.id !== a.id))).catch(() => {});
    }, 250);
    return () => clearTimeout(t);
  }, [term, open, a.id]);

  const save = async () => {
    try { await api.post(`/agreements/${a.id}/links`, { related_id: Number(target), relation }); toast('Vínculo registrado.'); setOpen(false); reload(); }
    catch (e) { toast(errMsg(e), 'error'); }
  };

  const rows = [
    ...(a.antecedents ?? []).map((l) => ({ ...l, label: RELATION_LABEL[l.relation][0] })),
    ...(a.derived ?? []).map((l) => ({ ...l, label: RELATION_LABEL[l.relation][1] })),
  ];

  return (
    <section className="card">
      <div className="card-h"><h3>Instrumentos relacionados</h3>
        {canManage && <button className="btn" onClick={() => setOpen(true)}><Icon name="link" />Vincular</button>}
      </div>
      {rows.length === 0 && <Empty icon="link" title="Sin antecedentes ni instrumentos derivados" />}
      {rows.map((l) => l.agreement && (
        <div className="li" key={`${l.link_id}-${l.label}`} style={{ alignItems: 'center', flexWrap: 'wrap' }}>
          <span className="tag" style={{ flex: 'none' }}>{l.label}</span>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 2, flex: '1 1 240px', minWidth: 0 }}>
            <Link className="lnk" href={`/convenios/${l.agreement.id}`}>{l.agreement.title}</Link>
            <span className="sub"><span className="mono">{l.agreement.code}</span> · {l.agreement.type_label}</span>
          </div>
          <StatusBadge status={l.agreement.status} label={l.agreement.status_label} />
        </div>
      ))}
      {open && (
        <Dialog title="Vincular instrumento" onClose={() => setOpen(false)} footer={<>
          <button className="btn quiet" onClick={() => setOpen(false)}>Cancelar</button>
          <button className="btn primary" onClick={save} disabled={!target}>Vincular</button>
        </>}>
          <Field id="l-rel" label="Relación">
            <select className="input" id="l-rel" value={relation} onChange={(e) => setRelation(e.target.value)}>
              <option value="enmarca">Se enmarca en (específico → marco)</option>
              <option value="modifica">Modifica a (adenda → instrumento)</option>
              <option value="renueva">Renueva a</option>
              <option value="sustituye">Sustituye a</option>
            </select>
          </Field>
          <Field id="l-q" label="Buscar antecedente"><input className="input" id="l-q" type="search" value={term} onChange={(e) => setTerm(e.target.value)} placeholder="Código o título" /></Field>
          <div role="listbox" aria-label="Resultados" style={{ maxHeight: 240, overflowY: 'auto', border: '1px solid var(--line)', borderRadius: 6 }}>
            {found.map((x) => (
              <button key={x.id} role="option" aria-selected={target === String(x.id)} onClick={() => setTarget(String(x.id))} className="revitem" aria-current={target === String(x.id)}>
                <span className="mono" style={{ color: 'var(--ink-3)' }}>{x.code}</span>
                <span>{x.title}</span>
                <span className="sub">{x.type_label} · {x.status_label}</span>
              </button>
            ))}
            {found.length === 0 && <div className="empty"><span className="sub">Sin resultados.</span></div>}
          </div>
        </Dialog>
      )}
    </section>
  );
}

// ---------------------------------------------------------------- Observaciones
export function ObservationsTab({ a, reload }: Props) {
  const { can, user } = useAuth();
  const toast = useToast();
  const [list, setList] = useState<Observation[] | null>(null);
  const [draft, setDraft] = useState('');
  const [answer, setAnswer] = useState<Record<number, string>>({});
  const isReviewer = can('revision');
  const isManager = can('gestion') && (user?.scope === 'global' || user?.unit?.id === a.unit_id);

  const load = () => api.get<{ data: Observation[] }>(`/agreements/${a.id}/observations`).then((r) => setList(r.data)).catch(() => setList([]));
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { load(); }, [a.id, a.version]);

  const add = async () => {
    if (draft.trim().length < 5) { toast('Escribí una observación de al menos 5 caracteres.', 'error'); return; }
    try { await api.post(`/agreements/${a.id}/observations`, { body: draft }); setDraft(''); load(); reload(); } catch (e) { toast(errMsg(e), 'error'); }
  };
  const respond = async (id: number) => {
    try { await api.post(`/observations/${id}/respond`, { response: answer[id] ?? '' }); setAnswer({ ...answer, [id]: '' }); load(); } catch (e) { toast(errMsg(e), 'error'); }
  };
  const resolve = async (id: number) => {
    try { await api.post(`/observations/${id}/resolve`); toast('Observación resuelta.'); load(); reload(); } catch (e) { toast(errMsg(e), 'error'); }
  };

  return (
    <section className="card" style={{ padding: '18px 20px', display: 'flex', flexDirection: 'column', gap: 12 }}>
      {list === null && <div className="skeleton" />}
      {list?.length === 0 && <span className="sub">Sin observaciones registradas.</span>}
      {list?.map((o) => (
        <div key={o.id} className={`obs ${o.pending ? 'open' : ''}`}>
          <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
            <span style={{ fontWeight: 500, fontSize: 13 }}>{o.author} · en {o.status_at}</span>
            <span className="sub">{fmtDateTime(o.created_at)} · {o.pending ? 'Pendiente' : `Resuelta por ${o.resolved_by}`}</span>
          </div>
          <span>{o.body}</span>
          {o.response && <span className="resp">Respuesta de {o.responded_by} ({fmtDateTime(o.responded_at)}): {o.response}</span>}
          {o.pending && (
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'flex-end' }}>
              {isManager && (
                <>
                  <label className="sr-only" htmlFor={`ans-${o.id}`}>Respuesta</label>
                  <input className="input" id={`ans-${o.id}`} style={{ flex: '1 1 220px' }} placeholder="Respuesta o corrección realizada" value={answer[o.id] ?? ''} onChange={(e) => setAnswer({ ...answer, [o.id]: e.target.value })} />
                  <button className="btn" onClick={() => respond(o.id)} disabled={(answer[o.id] ?? '').trim().length < 3}>Responder</button>
                </>
              )}
              {isReviewer && <button className="btn" onClick={() => resolve(o.id)}><Icon name="check" />Marcar resuelta</button>}
            </div>
          )}
        </div>
      ))}
      {isReviewer && (a.status === 'revision') && (
        <div className="field" style={{ paddingTop: 6 }}>
          <label className="label" htmlFor="obs-new">Nueva observación</label>
          <textarea className="input" id="obs-new" rows={3} value={draft} onChange={(e) => setDraft(e.target.value)} placeholder="Qué debe corregir el equipo gestor" />
          <div><button className="btn" onClick={add}>Agregar observación</button></div>
        </div>
      )}
    </section>
  );
}

// ---------------------------------------------------------------- Historial
export function HistoryTab({ a }: { a: Agreement }) {
  return (
    <section className="card" style={{ padding: '8px 0' }}>
      {(a.transitions ?? []).map((h, i) => (
        <div className="li" key={i}>
          <div aria-hidden="true" style={{ width: 9, height: 9, borderRadius: '50%', background: 'var(--accent)', marginTop: 6, flex: 'none' }} />
          <div style={{ display: 'flex', flexDirection: 'column', gap: 3, flex: 1 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
              <strong style={{ fontWeight: 500 }}>{h.from ? `${h.from} → ${h.to}` : `Alta como ${h.to}`}</strong>
              <span className="sub">{fmtDateTime(h.at)}</span>
            </div>
            <span className="sub">{h.user ?? 'Sistema'}</span>
            <span style={{ color: 'var(--ink-2)' }}>{h.reason}</span>
          </div>
        </div>
      ))}
      {(a.transitions ?? []).length === 0 && <Empty icon="clock" title="Sin transiciones registradas" text="El alta se registra en la auditoría." />}
    </section>
  );
}

// ---------------------------------------------------------------- Verificador
export function CompliancePanel({ a }: { a: Agreement }) {
  const [checks, setChecks] = useState<Check[] | null>(null);
  useEffect(() => {
    api.get<{ data: Check[] }>(`/agreements/${a.id}/compliance`).then((r) => setChecks(r.data)).catch(() => setChecks(null));
  }, [a.id, a.version]);
  if (!checks) return null;
  const icon = { error: 'x', warning: 'alert', ok: 'check' } as const;
  const errors = checks.filter((c) => c.level === 'error').length;
  return (
    <section className="card" aria-labelledby="h-verif">
      <div className="card-h">
        <h3 id="h-verif">Verificador de requisitos</h3>
        <span className={`vsub ${errors ? 'danger' : ''}`}>{errors ? `${errors} bloqueante${errors > 1 ? 's' : ''}` : 'Sin bloqueos'}</span>
      </div>
      {checks.map((c, i) => (
        <div className="check" key={i}>
          <span className={`lvl-${c.level}`}><Icon name={icon[c.level]} label={c.level === 'error' ? 'Bloqueante' : c.level === 'warning' ? 'Advertencia' : 'Cumplido'} /></span>
          <span style={{ fontSize: 13 }}>{c.message}</span>
        </div>
      ))}
    </section>
  );
}
