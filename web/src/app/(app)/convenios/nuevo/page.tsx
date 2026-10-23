'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { AgreementFields, emptyDraft, toPayload, validateDraft, type AgreementDraft } from '@/components/AgreementForm';
import { Icon } from '@/components/Icon';
import { Field, PageHeader } from '@/components/ui';
import { api, ApiError, OfflineError } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { enqueue } from '@/lib/offline';
import { useToast } from '@/lib/toast';
import type { Agreement, AgreementTypeValue, Organization, Paginated } from '@/lib/types';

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
  const [relatedOpts, setRelatedOpts] = useState<Agreement[]>([]);
  const [relatedId, setRelatedId] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api.get<Paginated<Organization>>('/parties', { per_page: 100 }).then((r) => setOrgs(r.data)).catch(() => {});
  }, []);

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
    const v = validateDraft(d);
    setErrors(v);
    if (Object.keys(v).length) {
      document.getElementById(Object.keys(v)[0])?.focus();
      return;
    }
    setBusy(true);
    const payload = { ...toPayload(d), type, ...(relatedId && compat ? { related_id: Number(relatedId), relation: compat.relation } : {}) };
    try {
      const res = await api.post<{ data: Agreement }>('/agreements', payload);
      if (orgId) {
        await api.post(`/agreements/${res.data.id}/parties`, { role: 'contraparte', organization_id: Number(orgId) }).catch(() => {});
      }
      toast(`Borrador ${res.data.code} creado.`);
      router.push(`/convenios/${res.data.id}`);
    } catch (err) {
      if (err instanceof OfflineError) {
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
          <Field id="org" label="Contraparte" help="Podés agregar más partes y sus representantes desde la ficha.">
            <select className="input" id="org" value={orgId} onChange={(e) => setOrgId(e.target.value)}>
              <option value="">Elegir más tarde</option>
              {orgs.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
            </select>
          </Field>
          {compat && (
            <Field id="related" label={compat.label} help="Solo se listan instrumentos compatibles con el tipo elegido.">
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
