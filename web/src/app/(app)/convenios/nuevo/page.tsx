'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { AgreementFields, emptyDraft, toPayload, validateDraft, type AgreementDraft } from '@/components/AgreementForm';
import { Icon } from '@/components/Icon';
import { createOrg, createRep, emptyOrg, emptyRep, OrgFields, RepFields, validateOrg, validateRep } from '@/components/PartyForms';
import { Field, PageHeader } from '@/components/ui';
import { api, ApiError, OfflineError } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { enqueue } from '@/lib/offline';
import { useToast } from '@/lib/toast';
import { fmtDate } from '@/lib/format';
import type { Agreement, AgreementTypeValue, Organization, Paginated, Representative } from '@/lib/types';

const COMPAT: Partial<Record<AgreementTypeValue, { relation: string; label: string; types: AgreementTypeValue[] }>> = {
  especifico_colaboracion: { relation: 'enmarca', label: 'Convenio marco vinculado', types: ['marco_colaboracion'] },
  especifico_pasantia: { relation: 'enmarca', label: 'Convenio marco vinculado', types: ['marco_pasantia'] },
  adenda: { relation: 'modifica', label: 'Instrumento que modifica', types: ['marco_colaboracion', 'especifico_colaboracion', 'marco_pasantia', 'especifico_pasantia'] },
};

export default function NuevoConvenioPage() {
  const { user, catalog, can } = useAuth();
  const router = useRouter();
  const toast = useToast();
  const [type, setType] = useState<AgreementTypeValue>('especifico_colaboracion');
  const [d, setD] = useState<AgreementDraft>(emptyDraft(user?.unit ? String(user.unit.id) : ''));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [orgs, setOrgs] = useState<Organization[]>([]);
  const [orgId, setOrgId] = useState('');
  const [reps, setReps] = useState<Representative[]>([]);
  const [repId, setRepId] = useState('');
  const [org, setOrg] = useState(emptyOrg());
  const [rep, setRep] = useState(emptyRep());
  const NEW = '__nueva';
  const newOrg = orgId === NEW;
  const newRep = repId === NEW;
  const created = useRef<{ org?: number; rep?: number }>({});
  const [relatedOpts, setRelatedOpts] = useState<Agreement[]>([]);
  const [relatedId, setRelatedId] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api.get<Paginated<Organization>>('/parties', { per_page: 100 }).then((r) => setOrgs(r.data)).catch(() => {});
  }, []);

  // Representantes de la institución elegida (para la firma).
  useEffect(() => {
    setRepId('');
    if (!orgId || orgId === NEW) { setReps([]); return; }
    api.get<{ data: Representative[] }>('/representatives', { organization_id: orgId }).then((r) => setReps(r.data)).catch(() => setReps([]));
  }, [orgId]);

  // Solo se ofrecen antecedentes compatibles con el tipo elegido.
  const compat = COMPAT[type];
  useEffect(() => {
    setRelatedId('');
    if (!compat) { setRelatedOpts([]); return; }
    api.get<Paginated<Agreement>>('/agreements', { type: compat.types, status: ['aprobado', 'firmado', 'revision'], per_page: 50, sort: 'code' })
      .then((r) => setRelatedOpts(r.data)).catch(() => setRelatedOpts([]));
  }, [type, compat]);

  if (!can('admin', 'gestion')) {
    return <div className="banner warn" role="alert"><Icon name="shield" />Tu rol no permite crear convenios.</div>;
  }

  const set = (patch: Partial<AgreementDraft>) => { setD((x) => ({ ...x, ...patch })); setErrors((e) => { const n = { ...e }; Object.keys(patch).forEach((k) => delete n[k]); return n; }); };

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    const v = { ...validateDraft(d), ...(newOrg ? validateOrg(org) : {}), ...(newRep ? validateRep(rep) : {}) };
    setErrors(v);
    if (Object.keys(v).length) {
      document.getElementById(Object.keys(v)[0])?.focus();
      return;
    }
    setBusy(true);
    const payload = { ...toPayload(d), type, ...(relatedId && compat ? { related_id: Number(relatedId), relation: compat.relation } : {}) };
    try {
      // La institución y el representante nuevos se crean antes que el convenio:
      // si fallan, no queda un borrador a medio armar.
      let organizationId = orgId && !newOrg ? Number(orgId) : null;
      if (newOrg) organizationId = created.current.org ??= (await createOrg(org)).id;
      let representativeId = repId && !newRep ? Number(repId) : null;
      if (newRep && organizationId) representativeId = created.current.rep ??= (await createRep(rep, { organization_id: organizationId })).id;
      const res = await api.post<{ data: Agreement }>('/agreements', payload);
      if (organizationId) {
        await api.post(`/agreements/${res.data.id}/parties`, { role: 'contraparte', organization_id: organizationId, representative_id: representativeId })
          .catch(() => toast('El borrador se creó, pero no se pudo registrar la contraparte. Agregala desde la pestaña Partes.', 'error'));
      }
      toast(`Borrador ${res.data.code} creado.`);
      router.push(`/convenios/${res.data.id}`);
    } catch (err) {
      if (err instanceof OfflineError && (newOrg || newRep)) {
        toast('Para crear una institución o un representante nuevos necesitás conexión. Elegí uno existente o reintentá con conexión.', 'error');
      } else if (err instanceof OfflineError) {
        // Alta sin conexión: queda en la cola y se envía al reconectar.
        const { related_id: _r, relation: _rel, ...offlinePayload } = payload as Record<string, unknown>; void _r; void _rel;
        await enqueue({ action: 'create', data: offlinePayload, label: `Alta: ${d.title}` });
        toast('Sin conexión: el borrador se guardó en este equipo y se enviará al reconectar.');
        router.push('/sincronizacion');
      } else if (err instanceof ApiError && err.errors) {
        setErrors(Object.fromEntries(Object.entries(err.errors).map(([k, m]) => [k, m[0]])));
        toast('Revisá los campos marcados.', 'error');
      } else {
        toast(err instanceof Error ? err.message : 'No se pudo guardar.', 'error');
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        <Link className="btn quiet" href="/convenios" style={{ alignSelf: 'flex-start', paddingLeft: 8, marginLeft: -8 }}><Icon name="left" />Volver al registro</Link>
        <PageHeader title="Nuevo convenio" subtitle="Se guarda como borrador con código único. Después podrás completar partes, personas y documentos." />
      </div>
      <form className="card" style={{ maxWidth: 920 }} onSubmit={save} noValidate>
        <fieldset style={{ padding: '20px 22px', display: 'flex', flexDirection: 'column', gap: 12, borderBottom: '1px solid var(--line)' }}>
          <legend className="sr-only">Tipo de instrumento</legend>
          <span className="label" aria-hidden="true">Tipo de instrumento</span>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            {catalog?.types.map((t) => (
              <button type="button" key={t.value} className="chip" aria-pressed={type === t.value} onClick={() => setType(t.value)}>{t.label}</button>
            ))}
          </div>
        </fieldset>

        <div style={{ padding: '20px 22px', display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(260px, 100%), 1fr))', gap: 16, borderBottom: '1px solid var(--line)' }}>
          <Field id="org" label="Contraparte">
            <select className="input" id="org" value={orgId} onChange={(e) => setOrgId(e.target.value)}>
              <option value="">Elegir más tarde</option>
              {orgs.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
              <option value={NEW}>+ Crear nueva institución…</option>
            </select>
          </Field>
          {orgId && (
            <Field id="rep" label="Representante de la contraparte">
              <select className="input" id="rep" value={repId} onChange={(e) => setRepId(e.target.value)}>
                <option value="">Sin representante por ahora</option>
                {reps.map((r) => <option key={r.id} value={r.id}>{r.full_name} — {r.position} (desde {fmtDate(r.valid_from)})</option>)}
                <option value={NEW}>+ Agregar nuevo representante…</option>
              </select>
            </Field>
          )}
          {newOrg && <div style={{ gridColumn: '1 / -1' }}><OrgFields o={org} set={(p) => setOrg((x) => ({ ...x, ...p }))} errors={errors} /></div>}
          {newRep && <div style={{ gridColumn: '1 / -1' }}><RepFields r={rep} set={(p) => setRep((x) => ({ ...x, ...p }))} errors={errors} /></div>}
          {compat && (
            <Field id="related" label={compat.label}>
              <select className="input" id="related" value={relatedId} onChange={(e) => setRelatedId(e.target.value)}>
                <option value="">Sin vincular por ahora</option>
                {relatedOpts.map((a) => <option key={a.id} value={a.id}>{a.code} · {a.title}</option>)}
              </select>
            </Field>
          )}
        </div>

        <AgreementFields d={d} set={set} errors={errors} type={type} />

        <div style={{ padding: '16px 22px', display: 'flex', justifyContent: 'flex-end', gap: 8, flexWrap: 'wrap' }}>
          <Link className="btn quiet" href="/convenios">Cancelar</Link>
          <button type="submit" className="btn primary" disabled={busy}>{busy ? 'Guardando…' : 'Guardar borrador'}</button>
        </div>
      </form>
    </>
  );
}
