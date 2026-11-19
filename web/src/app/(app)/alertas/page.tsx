'use client';

import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { Icon } from '@/components/ui/Icon';
import { Empty, ErrorBox, Loading, PageHeader } from '@/components/ui/ui';
import { api } from '@/services/api';
import { fmtDateTime } from '@/shared/format';
import type { AlertItem } from '@/shared/types';

const KIND: Record<string, { icon: string; tone: string; label: string }> = {
  vencido: { icon: 'clock', tone: 'danger', label: 'Vencido' },
  vencimiento: { icon: 'clock', tone: 'warn', label: 'Vencimiento' },
  preaviso: { icon: 'clock', tone: 'warn', label: 'Preaviso' },
  revision_asignada: { icon: 'review', tone: 'acc', label: 'Revisión' },
  cambio_estado: { icon: 'arrow', tone: '', label: 'Cambio de estado' },
  observacion: { icon: 'review', tone: 'warn', label: 'Observación' },
};

export default function AlertasPage() {
  const [list, setList] = useState<AlertItem[] | null>(null);
  const [onlyUnread, setOnlyUnread] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try { setList((await api.get<{ data: AlertItem[] }>('/alerts', { unread: onlyUnread ? 1 : undefined })).data); }
    catch { setError('No se pudieron cargar las alertas.'); }
  }, [onlyUnread]);
  useEffect(() => { load(); }, [load]);

  const markRead = async (id: number) => { await api.post(`/alerts/${id}/read`).catch(() => {}); setList((l) => l?.map((a) => (a.id === id ? { ...a, read: true } : a)) ?? null); };
  const markAll = async () => { await api.post('/alerts/read-all').catch(() => {}); load(); };

  return (
    <>
      <PageHeader title="Alertas"
        actions={<>
          <button className="chip" aria-pressed={onlyUnread} onClick={() => setOnlyUnread((v) => !v)}>Solo sin leer</button>
          <button className="btn" onClick={markAll}>Marcar todas como leídas</button>
        </>} />
      {error && <ErrorBox message={error} onRetry={load} />}
      <section className="card">
        {!list && !error && <Loading />}
        {list?.length === 0 && <Empty icon="bell" title="No hay alertas" text="Te avisaremos cuando un convenio entre en preaviso, cambie de estado o te asignen una revisión." />}
        {list?.map((al) => {
          const k = KIND[al.kind] ?? KIND.cambio_estado;
          return (
            <div className="li" key={al.id} style={{ alignItems: 'center', flexWrap: 'wrap', background: al.read ? undefined : 'var(--surface-2)' }}>
              <div className={`ico-box ${k.tone}`}><Icon name={k.icon} label={k.label} /></div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 2, flex: '1 1 320px', minWidth: 0 }}>
                <span style={{ fontWeight: al.read ? 400 : 600 }}>{al.title}</span>
                {/* Datos mínimos del aviso: título del convenio, tipo, estado y la fecha relevante */}
                {al.agreement && <span className="sub">{al.agreement.title} · {al.agreement.type_label} · {al.agreement.status_label}</span>}
                {/* Si el texto del aviso repite el título del convenio, no lo mostramos dos veces */}
                {!(al.agreement && al.body.startsWith(al.agreement.title)) && <span className="sub">{al.body}</span>}
              </div>
              <span className="sub" style={{ flex: 'none' }}>{fmtDateTime(al.created_at)}</span>
              {al.link && <Link className="btn" href={al.link} onClick={() => markRead(al.id)}>Abrir ficha</Link>}
              {!al.read && <button className="btn quiet" onClick={() => markRead(al.id)} aria-label="Marcar como leída"><Icon name="check" /></button>}
            </div>
          );
        })}
      </section>
    </>
  );
}
