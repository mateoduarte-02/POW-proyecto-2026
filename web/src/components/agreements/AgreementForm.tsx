'use client';

import { useAuth } from '@/contexts/auth';
import type { AgreementTypeValue } from '@/shared/types';
import { Field } from '@/components/ui/ui';

export interface AgreementDraft {
  title: string; unit_id: string; is_internal: boolean;
  legal_framework: string; resolution_body: string; file_reference: string; confidentiality: string;
  starts_at: string; ends_at: string; notice_days: string;
}

/** Opciones del select "Marco legal" (las mismas que acepta la API). */
export const MARCOS_LEGALES = ['Estatuto universitario', 'Resolución de Consejo Superior', 'Régimen académico', 'Reglamentaciones específicas'];

/** Fecha de hoy en formato AAAA-MM-DD (hora local, no UTC). */
export function hoy(): string {
  const f = new Date();
  f.setMinutes(f.getMinutes() - f.getTimezoneOffset()); // corrijo la zona horaria
  return f.toISOString().slice(0, 10);
}

function diasEntre(inicio: string, fin: string): number | null {
  if (!inicio || !fin) return null;
  const dias = Math.round((new Date(fin).getTime() - new Date(inicio).getTime()) / 86400000);
  return Number.isFinite(dias) ? dias : null;
}

function maxPreaviso(inicio: string, fin: string): number {
  const dias = diasEntre(inicio, fin);
  return dias === null || dias < 0 ? 730 : Math.min(730, dias);
}

/** Preaviso sugerido: la mitad de los días que dura el convenio + 5, sin superar su duración. */
export function preavisoSugerido(inicio: string, fin: string): string {
  const dias = diasEntre(inicio, fin);
  if (dias === null || dias < 0) return '';
  return String(Math.min(730, dias, Math.round(dias / 2) + 5));
}

export const emptyDraft = (unitId = ''): AgreementDraft => ({
  title: '', unit_id: unitId, is_internal: false, legal_framework: '', resolution_body: 'consejo_superior', file_reference: '',
  confidentiality: 'ninguna', starts_at: hoy(), ends_at: '', notice_days: '60',
});

/** Convierte el borrador del formulario al JSON que espera la API. */
export function toPayload(d: AgreementDraft): Record<string, unknown> {
  const n = (v: string) => (v === '' ? null : Number(v));
  const s = (v: string) => (v.trim() === '' ? null : v.trim());
  return {
    title: d.title.trim(), unit_id: Number(d.unit_id), is_internal: d.is_internal,
    legal_framework: s(d.legal_framework), resolution_body: s(d.resolution_body), file_reference: s(d.file_reference),
    confidentiality: d.confidentiality, starts_at: s(d.starts_at), ends_at: s(d.ends_at), notice_days: n(d.notice_days),
  };
}

/** Validación del lado cliente (la API vuelve a validar todo). */
export function validateDraft(d: AgreementDraft): Record<string, string> {
  const e: Record<string, string> = {};
  if (d.title.trim().length < 5) e.title = 'Ingresá un título de al menos 5 caracteres.';
  if (!d.unit_id) e.unit_id = 'Elegí la unidad responsable.';
  if (d.starts_at && d.ends_at && d.ends_at < d.starts_at) e.ends_at = 'El vencimiento no puede ser anterior al inicio.';
  if (d.notice_days && (Number(d.notice_days) < 0 || Number(d.notice_days) > maxPreaviso(d.starts_at, d.ends_at))) {
    e.notice_days = 'El preaviso no puede superar los días entre inicio y vencimiento (hasta 730).';
  }
  return e;
}

export function AgreementFields({ d, set, errors, resolucion }: {
  d: AgreementDraft; set: (patch: Partial<AgreementDraft>) => void; errors: Record<string, string>; type?: AgreementTypeValue;
  resolucion?: { number?: number | null; year?: number | null }; // número ya asignado (en la edición)
}) {
  const { user, units, catalog } = useAuth();
  const allowedUnits = user?.scope === 'global' ? units : units.filter((u) => u.id === user?.unit?.id);
  const inv = (k: string) => (errors[k] ? { 'aria-invalid': true, 'aria-describedby': `${k}-err` } : {});
  // Al cambiar una fecha, se recalcula el preaviso sugerido (después se puede cambiar a mano).
  const cambiarFecha = (campo: 'starts_at' | 'ends_at', valor: string) => {
    const inicio = campo === 'starts_at' ? valor : d.starts_at;
    const fin = campo === 'ends_at' ? valor : d.ends_at;
    const preaviso = preavisoSugerido(inicio, fin);
    set({ [campo]: valor, ...(preaviso ? { notice_days: preaviso } : {}) });
  };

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
        <Field id="legal_framework" label="Marco legal">
          <select className="input" id="legal_framework" value={d.legal_framework} onChange={(e) => set({ legal_framework: e.target.value })}>
            <option value="">Sin indicar</option>
            {MARCOS_LEGALES.map((m) => <option key={m} value={m}>{m}</option>)}
          </select>
        </Field>
        <Field id="file_reference" label="Expediente">
          <input className="input" id="file_reference" value={d.file_reference} onChange={(e) => set({ file_reference: e.target.value })} placeholder="Expte. N.º 733/2026" maxLength={60} />
        </Field>
      </div>

      <fieldset style={{ padding: '20px 22px', display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(180px, 100%), 1fr))', gap: 16, borderBottom: '1px solid var(--line)' }}>
        <legend className="sr-only">Resolución aprobatoria</legend>
        <div className="eyebrow" aria-hidden="true" style={{ gridColumn: '1 / -1' }}>Resolución aprobatoria</div>
        <Field id="resolution_body" label="Órgano emisor">
          <select className="input" id="resolution_body" value={d.resolution_body} onChange={(e) => set({ resolution_body: e.target.value })}>
            {catalog?.resolution_bodies.map((b) => <option key={b.value} value={b.value}>{b.label}</option>)}
          </select>
        </Field>
        <Field id="resolution_number" label="Número">
          <input className="input" id="resolution_number" value={resolucion?.number ? `${resolucion.number}/${resolucion.year}` : 'Automático'} readOnly disabled />
        </Field>
      </fieldset>

      <fieldset style={{ padding: '20px 22px', display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(180px, 100%), 1fr))', gap: 16, borderBottom: '1px solid var(--line)' }}>
        <legend className="sr-only">Plazos</legend>
        <div className="eyebrow" aria-hidden="true" style={{ gridColumn: '1 / -1' }}>Plazos</div>
        <Field id="starts_at" label="Inicio"><input className="input" id="starts_at" type="date" value={d.starts_at} onChange={(e) => cambiarFecha('starts_at', e.target.value)} /></Field>
        <Field id="ends_at" label="Vencimiento" error={errors.ends_at} help="Vacío = sin vencimiento registrado.">
          <input className="input" id="ends_at" type="date" value={d.ends_at} onChange={(e) => cambiarFecha('ends_at', e.target.value)} {...inv('ends_at')} />
        </Field>
        <Field id="notice_days" label="Preaviso (días)" error={errors.notice_days} help="Sugerido: la mitad de la duración + 5 días, sin superar la duración total.">
          <input className="input" id="notice_days" type="number" min={0} max={maxPreaviso(d.starts_at, d.ends_at)} value={d.notice_days} onChange={(e) => set({ notice_days: e.target.value })} {...inv('notice_days')} />
        </Field>
      </fieldset>
    </>
  );
}
