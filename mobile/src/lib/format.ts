import type { Agreement } from './types';

export function fmtDate(iso?: string | null) {
  if (!iso) return '—';
  const [y, m, d] = iso.slice(0, 10).split('-');
  return `${d}/${m}/${y}`;
}

export function validity(a: Pick<Agreement, 'validity' | 'days_to_end' | 'status'>): { text: string; tone: 'warn' | 'danger' | 'muted' } {
  if (a.validity === 'vencido') return { text: `Vencido hace ${Math.abs(a.days_to_end ?? 0)} días`, tone: 'danger' };
  if (a.validity === 'por_vencer') return { text: `Vence en ${a.days_to_end} días`, tone: 'warn' };
  if (a.validity === 'vigente' || a.validity === 'sin_vencimiento') return { text: 'Vigente', tone: 'muted' };
  if (['borrador', 'revision', 'aprobado'].includes(a.status)) return { text: 'Sujeto a firma', tone: 'muted' };
  return { text: '', tone: 'muted' };
}

export const fmtBytes = (n: number) => (n < 1024 * 1024 ? `${Math.round(n / 1024)} KB` : `${(n / 1024 / 1024).toFixed(1).replace('.', ',')} MB`);
