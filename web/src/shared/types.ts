// Tipos que reflejan las respuestas JSON de la API (ver docs/api.md).

export type Role = 'admin' | 'gestion' | 'revision' | 'consulta';
export type Status = 'borrador' | 'revision' | 'aprobado' | 'firmado' | 'rescindido' | 'archivado';
export type AgreementTypeValue =
  | 'marco_colaboracion' | 'especifico_colaboracion' | 'marco_pasantia' | 'especifico_pasantia' | 'adenda';
export type Validity = 'vigente' | 'por_vencer' | 'vencido' | 'sin_vencimiento' | 'no_aplica';

export interface User {
  id: number; name: string; email: string; role: Role;
  unit: { id: number; name: string } | null; scope: 'global' | 'unidad';
}

export interface Campus { id: number; name: string; city: string; address: string | null; latitude: number; longitude: number; radius_m: number }
export interface Unit { id: number; code: string; name: string; kind: string; campuses: Campus[] }
export interface Option<T = string> { value: T; label: string }

export interface Catalog {
  types: Option<AgreementTypeValue>[];
  statuses: Option<Status>[];
  resolution_bodies: Option[];
  document_categories: string[];
  person_roles: string[];
  transitions: Record<Status, Partial<Record<Status, Role[]>>>;
  internship_rules: { max_weekly_hours: number; min_months: number; max_months: number; max_interns_per_tutor: number };
  alert_window_days: number;
}

export interface AgreementBrief {
  id: number; code: string; title: string; type: AgreementTypeValue; type_label: string;
  status: Status; status_label: string; unit_id: number;
}

export interface Agreement extends AgreementBrief {
  is_internal: boolean;
  unit?: { id: number; code: string; name: string };
  counterparts: string[];
  signed_at: string | null; starts_at: string | null; ends_at: string | null; ends_label: string;
  notice_days: number | null; notice_date: string | null; days_to_end: number | null;
  validity: Validity; version: number; updated_at: string;
  // detalle
  object?: string | null; scope?: string | null; obligations?: string | null; termination_conditions?: string | null;
  legal_framework?: string | null; resolution_body?: string | null; resolution_number?: number | null;
  resolution_year?: number | null; resolution_label?: string | null; file_reference?: string | null;
  renewal_conditions?: string | null; confidentiality?: 'ninguna' | 'estandar' | 'reservada'; notes?: string | null;
  reviewer?: { id: number; name: string } | null;
  parties?: Party[]; people?: LinkedPerson[]; documents?: DocumentItem[];
  antecedents?: LinkItem[]; derived?: LinkItem[]; transitions?: Transition[];
}

export interface Party {
  id: number; role: 'unlpam' | 'contraparte'; name: string; unit_id: number | null; organization_id: number | null; cuit: string | null;
  representative: { id: number; full_name: string; position: string; valid_from: string | null; valid_to: string | null } | null;
}
export interface LinkedPerson {
  id: number; person_id: number; full_name: string; role: string; starts_at: string | null; ends_at: string | null;
  career: string | null; weekly_hours: number | null; stipend_amount: string | null; insurance_policy: string | null;
  tutor: { id: number; full_name: string } | null;
}
export interface DocumentItem {
  id: number; category: string; version: number; original_name: string; size_bytes: number; sha256: string;
  uploaded_by: string | null; created_at: string; download_url: string;
}
export interface LinkItem { link_id: number; relation: 'enmarca' | 'modifica' | 'renueva' | 'sustituye'; agreement: AgreementBrief | null }
export interface Transition { from: Status | null; to: Status; reason: string; user: string | null; at: string }
export interface Observation {
  id: number; agreement_id: number; status_at: Status; author: string | null; body: string;
  response: string | null; responded_by: string | null; responded_at: string | null;
  resolved_by: string | null; resolved_at: string | null; pending: boolean; created_at: string;
}
export interface Check { code: string; level: 'error' | 'warning' | 'ok'; message: string }
export interface AlertItem {
  id: number; kind: string; title: string; body: string; read: boolean; created_at: string; link: string | null;
  agreement: { id: number; code: string; title: string; type_label: string; status_label: string; ends_at: string | null } | null;
}
export interface Organization { id: number; name: string; cuit: string | null; kind: string }
export interface Representative { id: number; full_name: string; position: string; unit_id: number | null; organization_id: number | null; valid_from: string; valid_to: string | null }
export interface Paginated<T> { data: T[]; meta: { current_page: number; last_page: number; per_page: number; total: number; from: number | null; to: number | null } }
