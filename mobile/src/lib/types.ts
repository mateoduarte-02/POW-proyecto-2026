export type Status = 'borrador' | 'revision' | 'aprobado' | 'firmado' | 'rescindido' | 'archivado';

export interface User { id: number; name: string; email: string; role: 'admin' | 'gestion' | 'revision' | 'consulta'; unit: { id: number; name: string } | null; scope: 'global' | 'unidad' }
export interface Campus { id: number; name: string; city: string; latitude: number; longitude: number; radius_m: number }
export interface Unit { id: number; code: string; name: string; campuses: Campus[] }

export interface Agreement {
  id: number; code: string; title: string; type_label: string; status: Status; status_label: string;
  unit?: { id: number; name: string }; unit_id: number; counterparts: string[];
  signed_at: string | null; ends_at: string | null; ends_label: string; notice_date: string | null;
  days_to_end: number | null; validity: string; version: number; updated_at: string;
  legal_framework?: string | null; resolution_label?: string | null; file_reference?: string | null;
  parties?: { id: number; role: string; name: string; representative: { full_name: string; position: string } | null }[];
  documents?: { id: number; category: string; version: number; original_name: string; size_bytes: number; sha256: string }[];
}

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
