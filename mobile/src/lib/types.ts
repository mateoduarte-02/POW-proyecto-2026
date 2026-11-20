export type Status = 'borrador' | 'revision' | 'aprobado' | 'firmado' | 'rescindido' | 'archivado';

export interface User { id: number; name: string; email: string; role: 'admin' | 'gestion' | 'revision' | 'consulta'; unit: { id: number; name: string } | null; scope: 'global' | 'unidad' }
export interface Campus { id: number; name: string; city: string; latitude: number; longitude: number; radius_m: number }
export interface Unit { id: number; code: string; name: string; campuses: Campus[] }

export interface Agreement {
  id: number; code: string; title: string; type_label: string; status: Status; status_label: string;
  type?: string; object?: string | null;
  unit?: { id: number; name: string }; unit_id: number; counterparts: string[];
  signed_at: string | null; ends_at: string | null; ends_label: string; notice_date: string | null;
  days_to_end: number | null; validity: string; version: number; updated_at: string;
  legal_framework?: string | null; resolution_label?: string | null; resolution_year?: number | null; file_reference?: string | null;
  signed_at_time?: string | null; signed_latitude?: number | null; signed_longitude?: number | null; signature_data?: SignatureData | null;
  parties?: { id: number; role: string; name: string; representative: { full_name: string; position: string } | null }[];
  documents?: {
    id: number; category: string; version: number; original_name: string; size_bytes: number; sha256: string;
    verification_mark?: {
      generated_by: string; source: 'mobile' | 'web'; source_label: string; uploaded_by: string | null;
      uploaded_by_email: string | null; agreement_code: string | null; uploaded_at: string | null; sha256: string;
    };
  }[];
  antecedents?: AgreementLink[]; derived?: AgreementLink[];
}

export interface AgreementLink {
  link_id: number; relation: 'enmarca' | 'modifica' | 'renueva' | 'sustituye';
  agreement: { id: number; code: string; title: string; type: string; type_label: string; status: Status; status_label: string; unit_id: number } | null;
}

export interface SignatureData { strokes: { x: number; y: number }[][] }
export interface Profile { id: number; name: string; email: string; role: User['role']; photo_url: string | null; photo_extension: string | null; signature: SignatureData | null }
export interface Observation {
  id: number; agreement_id: number; status_at: string; author: string | null; body: string;
  response: string | null; responded_by: string | null; responded_at: string | null;
  resolved_by: string | null; resolved_at: string | null; pending: boolean; created_at: string;
}
export interface PendingSignature { agreement: Agreement; pending_since: string | null }

export interface AlertItem {
  id: number; kind: string; title: string; body: string; read: boolean; created_at: string; link: string | null;
  agreement: { id: number; code: string; title: string; type_label: string; status_label: string } | null;
}

export interface Dashboard {
  totals: { current: number; in_review: number; expiring: number; expired: number; signed_last_year: number | null };
  upcoming: Agreement[];
  expired_list: Agreement[];
  by_unit: { id: number; n: number }[];
  recent_movements: { id: number; from_status: string | null; to_status: string; reason: string; created_at: string; user: string | null; agreement: Agreement }[];
  pending_signatures: Agreement[];
}
