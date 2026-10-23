'use client';

import { useCallback, useEffect, useState } from 'react';
import { Icon } from '@/components/Icon';
import { Empty, PageHeader } from '@/components/ui';
import { OfflineError } from '@/lib/api';
import { fmtDateTime } from '@/lib/format';
import { getQueue, onQueueChange, reapplyOnServerVersion, removeOp, syncNow, type PendingOp } from '@/lib/offline';
import { useToast } from '@/lib/toast';

const STATE: Record<PendingOp['state'], { label: string; cls: string }> = {
  pending: { label: 'Pendiente de envío', cls: 'tag' },
  conflict: { label: 'Conflicto', cls: 'badge b-revision' },
  rejected: { label: 'Rechazado', cls: 'badge b-rescindido' },
};

/**
 * Cola de cambios hechos sin conexión. Los conflictos se resuelven de forma
 * explícita: conservar la versión del servidor o reaplicar mis cambios sobre ella.
 */
export default function SyncPage() {
  const toast = useToast();
  const [ops, setOps] = useState<PendingOp[]>([]);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => setOps(await getQueue()), []);
  useEffect(() => { load(); return onQueueChange(load); }, [load]);

  const run = async () => {
    setBusy(true);
    try {
      const r = await syncNow();
      toast(`Sincronización: ${r.applied} aplicados, ${r.conflicts} con conflicto, ${r.rejected} rechazados.`);
    } catch (e) { toast(e instanceof OfflineError ? 'Seguís sin conexión. Se reintentará automáticamente.' : 'No se pudo sincronizar.', 'error'); }
    finally { setBusy(false); }
  };

  return (
    <>
      <PageHeader title="Sincronización" subtitle="Cambios guardados en este equipo mientras no había conexión."
        actions={<button className="btn primary" onClick={run} disabled={busy || ops.length === 0}><Icon name="sync" />{busy ? 'Sincronizando…' : 'Sincronizar ahora'}</button>} />
      <div className="banner"><Icon name="shield" /><span className="help" style={{ fontSize: 13 }}>Cada edición viaja con la versión sobre la que se hizo. Si alguien guardó una versión más nueva, el cambio no se aplica: queda acá como conflicto para que decidas.</span></div>
      <section className="card">
        {ops.length === 0 && <Empty icon="check" title="No hay cambios pendientes" text="Todo lo que hiciste está sincronizado con el servidor." />}
        {ops.map((op) => (
          <div className="li" key={op.client_op_id} style={{ flexWrap: 'wrap', alignItems: 'center' }}>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 4, flex: '1 1 320px', minWidth: 0 }}>
              <span style={{ fontWeight: 500 }}>{op.label}</span>
              <span className="sub">{fmtDateTime(op.created_at)}{op.version ? ` · editado sobre la versión ${op.version}` : ''}</span>
              {op.state === 'conflict' && op.server && <span className="sub">El servidor tiene la versión {op.server.version}: «{op.server.title}».</span>}
              {op.state === 'rejected' && op.errors && <span className="err">{Object.values(op.errors).flat().join(' ')}</span>}
            </div>
            <span className={STATE[op.state].cls}>{STATE[op.state].label}</span>
            {op.state === 'conflict' && (
              <>
                <button className="btn" onClick={() => removeOp(op.client_op_id)}>Conservar la del servidor</button>
                <button className="btn primary" onClick={() => reapplyOnServerVersion(op)}>Reaplicar mis cambios</button>
              </>
            )}
            {op.state !== 'conflict' && <button className="btn quiet danger" onClick={() => { if (confirm('¿Descartar este cambio?')) removeOp(op.client_op_id); }}>Descartar</button>}
          </div>
        ))}
      </section>
    </>
  );
}
