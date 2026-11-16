import type { Agreement, Status } from './types';

/** "2026-10-20" → "20/10/2026" (sin pasar por Date para evitar corrimientos de zona horaria). */
export function fmtDate(iso?: string | null): string {
  if (!iso) return '—';
  const [y, m, d] = iso.slice(0, 10).split('-');
  return `${d}/${m}/${y}`;
}

export function fmtDateTime(iso?: string | null): string {
  if (!iso) return '—';
  const dt = new Date(iso);
  return dt.toLocaleString('es-AR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
}

export function fmtBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${Math.round(n / 1024)} KB`;
  return `${(n / 1024 / 1024).toFixed(1).replace('.', ',')} MB`;
}

export const badgeClass = (s: Status) => `badge b-${s}`;

/** Texto secundario del vencimiento, consistente en web y app. */
export function validityText(a: Pick<Agreement, 'validity' | 'days_to_end' | 'status'>): { text: string; tone: '' | 'warn' | 'danger' } {
  if (a.validity === 'vencido') return { text: `Vencido hace ${Math.abs(a.days_to_end ?? 0)} días`, tone: 'danger' };
  if (a.validity === 'por_vencer') return { text: `Vence en ${a.days_to_end} días`, tone: 'warn' };
  if (a.validity === 'sin_vencimiento') return { text: 'Vigente', tone: '' };
  if (a.status === 'borrador' || a.status === 'revision' || a.status === 'aprobado') return { text: 'Sujeto a firma', tone: '' };
  return { text: '', tone: '' };
}

export const ROLE_LABEL: Record<string, string> = {
  admin: 'Administración', gestion: 'Gestión', revision: 'Revisión', consulta: 'Consulta',
};

/** Qué puede hacer cada rol (se muestra en la administración de usuarios). */
export const ROLE_HELP: Record<string, string> = {
  admin: 'Todo lo de gestión y revisión en cualquier unidad; además archiva convenios y administra usuarios.',
  gestion: 'Carga y edita los convenios de su unidad (partes, personas, documentos), los envía a revisión y registra la firma.',
  revision: 'Revisa los convenios asignados: deja observaciones, los devuelve para corrección o los aprueba.',
  consulta: 'Solo lectura: ve los convenios, el panel y los documentos de su alcance, sin modificar nada.',
};

export const ORG_KIND_LABEL: Record<string, string> = {
  publica: 'Organismo público', privada: 'Empresa privada', universidad: 'Universidad', ong: 'ONG / fundación', otra: 'Otra',
};

export const RELATION_LABEL: Record<string, [string, string]> = {
  // [visto desde el instrumento nuevo, visto desde el antecedente]
  enmarca: ['Se enmarca en', 'Específico derivado'],
  modifica: ['Modifica a', 'Modificado por'],
  renueva: ['Renueva a', 'Renovado por'],
  sustituye: ['Sustituye a', 'Sustituido por'],
};

export const CATEGORY_LABEL: Record<string, string> = {
  principal: 'Principal', anexo: 'Anexo', dictamen: 'Dictamen', resolucion: 'Resolución', otro: 'Otro',
};

export const PERSON_ROLE_LABEL: Record<string, string> = {
  responsable: 'Responsable', pasante: 'Pasante', tutor_docente: 'Tutor/a docente',
  tutor_organizacion: 'Tutor/a de la organización', investigador: 'Investigador/a', otro: 'Otro',
};
