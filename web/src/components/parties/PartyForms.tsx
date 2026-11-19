'use client';

import { api } from '@/services/api';
import { ORG_KIND_LABEL } from '@/shared/format';
import type { Organization, Representative } from '@/shared/types';
import { Field } from '@/components/ui/ui';

/**
 * Campos para dar de alta una institución contraparte o un representante sin salir
 * del formulario en el que se está trabajando (nuevo convenio o pestaña Partes).
 */

export interface OrgDraft { name: string; kind: string; cuit: string; email: string; address: string }
export const emptyOrg = (): OrgDraft => ({ name: '', kind: 'publica', cuit: '', email: '', address: '' });

export interface RepDraft { full_name: string; position: string; valid_from: string; valid_to: string }
export const emptyRep = (): RepDraft => ({ full_name: '', position: '', valid_from: '', valid_to: '' });

/** Validación del lado cliente; la API vuelve a validar todo. */
export function validateOrg(o: OrgDraft): Record<string, string> {
  const e: Record<string, string> = {};
  if (o.name.trim().length < 3) e.org_name = 'Ingresá el nombre de la institución.';
  if (o.cuit && !/^\d{2}-\d{8}-\d$/.test(o.cuit)) e.org_cuit = 'El CUIT debe tener el formato 30-12345678-9.';
  if (o.email && !/^\S+@\S+\.\S+$/.test(o.email)) e.org_email = 'Revisá el correo.';
  return e;
}

export function validateRep(r: RepDraft): Record<string, string> {
  const e: Record<string, string> = {};
  if (r.full_name.trim().length < 3) e.rep_name = 'Ingresá nombre y apellido.';
  if (r.position.trim().length < 2) e.rep_position = 'Ingresá el cargo.';
  if (!r.valid_from) e.rep_from = 'Indicá desde cuándo está en funciones.';
  if (r.valid_from && r.valid_to && r.valid_to < r.valid_from) e.rep_to = 'No puede ser anterior al inicio.';
  return e;
}

export async function createOrg(o: OrgDraft): Promise<Organization> {
  const s = (v: string) => (v.trim() === '' ? null : v.trim());
  const r = await api.post<{ data: Organization }>('/parties', { name: o.name.trim(), kind: o.kind, cuit: s(o.cuit), email: s(o.email), address: s(o.address) });
  return r.data;
}

export async function createRep(r: RepDraft, owner: { unit_id: number } | { organization_id: number }): Promise<Representative> {
  const res = await api.post<{ data: Representative }>('/representatives', {
    ...owner, full_name: r.full_name.trim(), position: r.position.trim(), valid_from: r.valid_from, valid_to: r.valid_to || null,
  });
  return res.data;
}

const grid = { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(200px, 100%), 1fr))', gap: 12 } as const;
const inv = (errors: Record<string, string>, k: string) => (errors[k] ? { 'aria-invalid': true, 'aria-describedby': `${k}-err` } : {});

export function OrgFields({ o, set, errors }: { o: OrgDraft; set: (p: Partial<OrgDraft>) => void; errors: Record<string, string> }) {
  return (
    <fieldset className="subform">
      <legend>Nueva institución</legend>
      <Field id="org_name" label="Nombre" required error={errors.org_name}>
        <input className="input" id="org_name" value={o.name} maxLength={160} onChange={(e) => set({ name: e.target.value })} {...inv(errors, 'org_name')} />
      </Field>
      <div style={grid}>
        <Field id="org_kind" label="Tipo">
          <select className="input" id="org_kind" value={o.kind} onChange={(e) => set({ kind: e.target.value })}>
            {Object.entries(ORG_KIND_LABEL).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </select>
        </Field>
        <Field id="org_cuit" label="CUIT" error={errors.org_cuit}>
          <input className="input mono" id="org_cuit" value={o.cuit} inputMode="numeric" maxLength={13} placeholder="30-12345678-9" onChange={(e) => set({ cuit: e.target.value })} {...inv(errors, 'org_cuit')} />
        </Field>
      </div>
      <div style={grid}>
        <Field id="org_email" label="Correo" error={errors.org_email}>
          <input className="input" id="org_email" type="email" value={o.email} maxLength={120} onChange={(e) => set({ email: e.target.value })} {...inv(errors, 'org_email')} />
        </Field>
        <Field id="org_address" label="Domicilio">
          <input className="input" id="org_address" value={o.address} maxLength={160} onChange={(e) => set({ address: e.target.value })} />
        </Field>
      </div>
    </fieldset>
  );
}

export function RepFields({ r, set, errors }: { r: RepDraft; set: (p: Partial<RepDraft>) => void; errors: Record<string, string> }) {
  return (
    <fieldset className="subform">
      <legend>Nuevo representante</legend>
      <div style={grid}>
        <Field id="rep_name" label="Nombre y apellido" required error={errors.rep_name}>
          <input className="input" id="rep_name" value={r.full_name} maxLength={120} onChange={(e) => set({ full_name: e.target.value })} {...inv(errors, 'rep_name')} />
        </Field>
        <Field id="rep_position" label="Cargo" required error={errors.rep_position}>
          <input className="input" id="rep_position" value={r.position} maxLength={80} placeholder="Intendente, Gerente, Decano…" onChange={(e) => set({ position: e.target.value })} {...inv(errors, 'rep_position')} />
        </Field>
      </div>
      <div style={grid}>
        <Field id="rep_from" label="En funciones desde" required error={errors.rep_from}>
          <input className="input" id="rep_from" type="date" value={r.valid_from} onChange={(e) => set({ valid_from: e.target.value })} {...inv(errors, 'rep_from')} />
        </Field>
        <Field id="rep_to" label="Hasta" error={errors.rep_to}>
          <input className="input" id="rep_to" type="date" value={r.valid_to} onChange={(e) => set({ valid_to: e.target.value })} {...inv(errors, 'rep_to')} />
        </Field>
      </div>
    </fieldset>
  );
}
