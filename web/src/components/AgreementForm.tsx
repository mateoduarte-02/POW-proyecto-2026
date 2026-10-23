'use client';

import { useAuth } from '@/lib/auth';
import type { AgreementTypeValue } from '@/lib/types';
import { Field } from './ui';

export interface AgreementDraft {
  title: string; unit_id: string; is_internal: boolean;
  object: string; scope: string; obligations: string; termination_conditions: string; legal_framework: string;
  resolution_body: string; resolution_number: string; resolution_year: string; file_reference: string;
  renewal_conditions: string; confidentiality: string; notes: string;
  starts_at: string; ends_at: string; notice_days: string;
}

export const emptyDraft = (unitId = ''): AgreementDraft => ({
  title: '', unit_id: unitId, is_internal: false, object: '', scope: '', obligations: '', termination_conditions: '',
  legal_framework: '', resolution_body: '', resolution_number: '', resolution_year: '', file_reference: '',
  renewal_conditions: '', confidentiality: 'ninguna', notes: '', starts_at: '', ends_at: '', notice_days: '60',
});

/** Convierte el borrador del formulario al JSON que espera la API. */
export function toPayload(d: AgreementDraft): Record<string, unknown> {
  const n = (v: string) => (v === '' ? null : Number(v));
  const s = (v: string) => (v.trim() === '' ? null : v.trim());
  return {
    title: d.title.trim(), unit_id: Number(d.unit_id), is_internal: d.is_internal,
    object: s(d.object), scope: s(d.scope), obligations: s(d.obligations), termination_conditions: s(d.termination_conditions),
    legal_framework: s(d.legal_framework), resolution_body: s(d.resolution_body), resolution_number: n(d.resolution_number),
    resolution_year: n(d.resolution_year), file_reference: s(d.file_reference), renewal_conditions: s(d.renewal_conditions),
    confidentiality: d.confidentiality, notes: s(d.notes), starts_at: s(d.starts_at), ends_at: s(d.ends_at), notice_days: n(d.notice_days),
  };
}

/** Validación del lado cliente (la API vuelve a validar todo). */
export function validateDraft(d: AgreementDraft): Record<string, string> {
  const e: Record<string, string> = {};
  if (d.title.trim().length < 5) e.title = 'Ingresá un título de al menos 5 caracteres.';
  if (!d.unit_id) e.unit_id = 'Elegí la unidad responsable.';
  if (d.starts_at && d.ends_at && d.ends_at < d.starts_at) e.ends_at = 'El vencimiento no puede ser anterior al inicio.';
  const anyRes = d.resolution_body || d.resolution_number || d.resolution_year;
  if (anyRes && !(d.resolution_body && d.resolution_number && d.resolution_year)) e.resolution_number = 'Completá órgano, número y año de la resolución.';
  if (d.notice_days && (Number(d.notice_days) < 0 || Number(d.notice_days) > 730)) e.notice_days = 'Entre 0 y 730 días.';
  return e;
}

export function AgreementFields({ d, set, errors, type }: {
  d: AgreementDraft; set: (patch: Partial<AgreementDraft>) => void; errors: Record<string, string>; type?: AgreementTypeValue;
}) {
  const { user, units, catalog } = useAuth();
  const allowedUnits = user?.scope === 'global' ? units : units.filter((u) => u.id === user?.unit?.id);
  const isFramework = type === 'marco_colaboracion' || type === 'marco_pasantia';
  const inv = (k: string) => (errors[k] ? { 'aria-invalid': true, 'aria-describedby': `${k}-err` } : {});
  const ta = (k: keyof AgreementDraft, rows = 3) => (
    <textarea className="input" id={k} rows={rows} value={d[k] as string} onChange={(e) => set({ [k]: e.target.value } as Partial<AgreementDraft>)} />
  );

  return (
    <>
      <div style={{ padding: '20px 22px', display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(260px, 100%), 1fr))', gap: 16, borderBottom: '1px solid var(--line)' }}>
        <div style={{ gridColumn: '1 / -1' }}>
          <Field id="title" label="Título" required error={errors.title}>
            <input className="input" id="title" value={d.title} onChange={(e) => set({ title: e.target.value })} maxLength={200} {...inv('title')} />
          </Field>
        </div>
        <Field id="unit_id" label="Unidad responsable" required error={errors.unit_id}>
          <select className="input" id="unit_id" value={d.unit_id} onChange={(e) => set({ unit_id: e.target.value })} {...inv('unit_id')}>
            <option value="">Elegí una unidad</option>
            {allowedUnits.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
          </select>
        </Field>
        <Field id="confidentiality" label="Confidencialidad">
          <select className="input" id="confidentiality" value={d.confidentiality} onChange={(e) => set({ confidentiality: e.target.value })}>
            <option value="ninguna">Sin cláusula</option>
            <option value="estandar">Cláusula estándar</option>
            <option value="reservada">Reservada</option>
          </select>
        </Field>
        {type === 'especifico_pasantia' && (
          <label style={{ gridColumn: '1 / -1', display: 'flex', gap: 10, alignItems: 'flex-start', cursor: 'pointer' }}>
            <input type="checkbox" checked={d.is_internal} onChange={(e) => set({ is_internal: e.target.checked })} style={{ width: 18, height: 18, marginTop: 1 }} />
            <span style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
              <span style={{ fontWeight: 500 }}>Práctica educativa interna</span>
              <span className="help">Se realiza dentro de la propia UNLPam (Res. CS 135/2021). Las partes son la unidad receptora y la unidad académica de origen.</span>
            </span>
          </label>
        )}
        <div style={{ gridColumn: '1 / -1' }}><Field id="object" label="Objeto">{ta('object')}</Field></div>
        <div style={{ gridColumn: '1 / -1' }}><Field id="scope" label="Alcance">{ta('scope', 2)}</Field></div>
        <div style={{ gridColumn: '1 / -1' }}>
          <Field id="obligations" label="Obligaciones" help={isFramework ? 'En un convenio marco normalmente no hay obligaciones de hacer ni económicas directas.' : undefined}>{ta('obligations', 2)}</Field>
        </div>
        <div style={{ gridColumn: '1 / -1' }}><Field id="termination_conditions" label="Condiciones de rescisión">{ta('termination_conditions', 2)}</Field></div>
        <Field id="legal_framework" label="Marco legal">
          <input className="input" id="legal_framework" value={d.legal_framework} onChange={(e) => set({ legal_framework: e.target.value })} placeholder={type?.includes('pasantia') ? 'Ley 26.427 de Pasantías Educativas' : ''} />
        </Field>
        <Field id="file_reference" label="Expediente / referencia SUDOCU" help="Texto de referencia. No hay conexión con SUDOCU.">
          <input className="input" id="file_reference" value={d.file_reference} onChange={(e) => set({ file_reference: e.target.value })} placeholder="Expte. N.º 733/2026" maxLength={60} />
        </Field>
      </div>

      <fieldset style={{ padding: '20px 22px', display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(180px, 100%), 1fr))', gap: 16, borderBottom: '1px solid var(--line)' }}>
        <legend className="sr-only">Resolución aprobatoria</legend>
        <div className="eyebrow" aria-hidden="true" style={{ gridColumn: '1 / -1' }}>Resolución aprobatoria</div>
        <Field id="resolution_body" label="Órgano emisor">
          <select className="input" id="resolution_body" value={d.resolution_body} onChange={(e) => set({ resolution_body: e.target.value })}>
            <option value="">Sin resolución todavía</option>
            {catalog?.resolution_bodies.map((b) => <option key={b.value} value={b.value}>{b.label}</option>)}
          </select>
        </Field>
        <Field id="resolution_number" label="Número" error={errors.resolution_number}>
          <input className="input" id="resolution_number" inputMode="numeric" value={d.resolution_number} onChange={(e) => set({ resolution_number: e.target.value.replace(/\D/g, '') })} {...inv('resolution_number')} />
        </Field>
        <Field id="resolution_year" label="Año">
          <input className="input" id="resolution_year" inputMode="numeric" maxLength={4} value={d.resolution_year} onChange={(e) => set({ resolution_year: e.target.value.replace(/\D/g, '') })} />
        </Field>
      </fieldset>

      <fieldset style={{ padding: '20px 22px', display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(180px, 100%), 1fr))', gap: 16, borderBottom: '1px solid var(--line)' }}>
        <legend className="sr-only">Plazos</legend>
        <div className="eyebrow" aria-hidden="true" style={{ gridColumn: '1 / -1' }}>Plazos</div>
        <Field id="starts_at" label="Inicio"><input className="input" id="starts_at" type="date" value={d.starts_at} onChange={(e) => set({ starts_at: e.target.value })} /></Field>
        <Field id="ends_at" label="Vencimiento" error={errors.ends_at} help="Vacío = sin vencimiento registrado.">
          <input className="input" id="ends_at" type="date" value={d.ends_at} onChange={(e) => set({ ends_at: e.target.value })} {...inv('ends_at')} />
        </Field>
        <Field id="notice_days" label="Preaviso (días)" error={errors.notice_days}>
          <input className="input" id="notice_days" type="number" min={0} max={730} value={d.notice_days} onChange={(e) => set({ notice_days: e.target.value })} {...inv('notice_days')} />
        </Field>
        <div style={{ gridColumn: '1 / -1' }}><Field id="renewal_conditions" label="Condiciones de renovación">{ta('renewal_conditions', 2)}</Field></div>
        <div style={{ gridColumn: '1 / -1' }}><Field id="notes" label="Notas internas">{ta('notes', 2)}</Field></div>
      </fieldset>
    </>
  );
}
