'use client';

import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { Icon } from '@/components/Icon';
import { ErrorBox, Loading, PageHeader, ValidityLine } from '@/components/ui';
import { api, OfflineError } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import type { Agreement } from '@/lib/types';

interface Dashboard {
  totals: { all: number; signed: number; current: number; in_review: number; expiring: number; expired: number; unique_people: number };
  by_status: { value: string; label: string; n: number }[];
  by_type: { value: string; label: string; n: number }[];
  by_unit: { id: number; name: string; n: number }[];
  by_signing_year: { year: number; n: number }[];
  upcoming: Agreement[];
  expired_list: Agreement[];
  alert_window_days: number;
  scope: string;
}

function Bars({ items }: { items: { label: string; n: number }[] }) {
  const max = Math.max(1, ...items.map((i) => i.n));
  return (
    <div style={{ padding: '16px 18px', display: 'flex', flexDirection: 'column', gap: 12 }}>
      {items.map((i) => (
        <div key={i.label} style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <span style={{ width: 'clamp(90px, 40%, 210px)', fontSize: 13, color: 'var(--ink-2)', flex: 'none', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }} title={i.label}>{i.label}</span>
          <div className="track" role="img" aria-label={`${i.label}: ${i.n}`}><div className="bar" style={{ width: `${(i.n / max) * 100}%` }} /></div>
          <span style={{ width: 28, textAlign: 'right', fontVariantNumeric: 'tabular-nums', fontWeight: 500 }}>{i.n}</span>
        </div>
      ))}
    </div>
  );
}

export default function DashboardPage() {
  const { user } = useAuth();
  const [d, setD] = useState<Dashboard | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try { setD(await api.get<Dashboard>('/dashboard')); }
    catch (e) { setError(e instanceof OfflineError ? 'Sin conexión: las estadísticas requieren el servidor. El registro sigue disponible desde la copia local.' : 'No se pudieron cargar las estadísticas.'); }
  }, []);
  useEffect(() => { load(); }, [load]);

  const today = new Date().toLocaleDateString('es-AR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  const deadlines = d ? [...d.expired_list, ...d.upcoming] : [];

  return (
    <>
      <PageHeader eyebrow={today.charAt(0).toUpperCase() + today.slice(1)} title="Panel general"
        subtitle={d ? `Alcance: ${d.scope === 'global' ? 'todas las unidades' : d.scope}` : undefined}
        actions={<Link className="btn" href="/convenios">Ir al registro</Link>} />

      {error && <ErrorBox message={error} onRetry={load} />}
      {!d && !error && <div className="card"><Loading /></div>}

      {d && (
        <>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(150px, 100%), 1fr))', gap: 12 }}>
            <div className="card kpi"><span className="sub">Convenios vigentes</span><span className="kpi-n">{d.totals.current}</span><span className="vsub">De {d.totals.signed} firmados</span></div>
            <div className="card kpi"><span className="sub">En revisión</span><span className="kpi-n">{d.totals.in_review}</span><span className="vsub">{d.totals.all} instrumentos en total</span></div>
            <div className="card kpi"><span className="sub">Vencen en {d.alert_window_days} días</span><span className="kpi-n">{d.totals.expiring}</span>
              <span className={`vsub ${d.totals.expired ? 'danger' : ''}`}>{d.totals.expired ? `${d.totals.expired} ${d.totals.expired === 1 ? 'vencido' : 'vencidos'} sin renovar` : 'Sin vencidos'}</span></div>
            <div className="card kpi"><span className="sub">Personas vinculadas</span><span className="kpi-n">{d.totals.unique_people}</span><span className="vsub">Únicas, dentro de tu alcance</span></div>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(360px, 100%), 1fr))', gap: 16, alignItems: 'start' }}>
            <section className="card" aria-labelledby="h-plazos">
              <div className="card-h"><h2 id="h-plazos">Plazos próximos y vencidos</h2><Link className="btn quiet" href="/alertas">Ver alertas</Link></div>
              {deadlines.length === 0 && <div className="empty"><span className="sub">No hay vencimientos en los próximos {d.alert_window_days} días.</span></div>}
              {deadlines.map((a) => (
                <div className="li li-stack" key={a.id}>
                  <div className={`ico-box ${a.validity === 'vencido' ? 'danger' : 'warn'}`}><Icon name="clock" /></div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 2, flex: 1, minWidth: 0 }}>
                    <Link className="lnk" href={`/convenios/${a.id}`}>{a.title}</Link>
                    <span className="sub"><span className="mono">{a.code}</span> · {a.unit?.name}</span>
                  </div>
                  <div className="li-end" style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 2, flex: 'none' }}><ValidityLine a={a} /></div>
                </div>
              ))}
            </section>
            <section className="card" aria-labelledby="h-estado">
              <div className="card-h"><h2 id="h-estado">Convenios por estado</h2></div>
              <Bars items={d.by_status} />
            </section>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(320px, 100%), 1fr))', gap: 16, alignItems: 'start' }}>
            <section className="card" aria-labelledby="h-tipo">
              <div className="card-h"><h2 id="h-tipo">Por tipo de instrumento</h2></div>
              <Bars items={d.by_type} />
            </section>
            {user?.scope === 'global' && (
              <section className="card" aria-labelledby="h-unidad">
                <div className="card-h"><h2 id="h-unidad">Por unidad</h2></div>
                <Bars items={d.by_unit.map((u) => ({ label: u.name, n: u.n }))} />
              </section>
            )}
            <section className="card" aria-labelledby="h-anio">
              <div className="card-h"><h2 id="h-anio">Por año de firma</h2></div>
              {d.by_signing_year.length ? <Bars items={d.by_signing_year.map((y) => ({ label: String(y.year), n: y.n }))} /> : <div className="empty"><span className="sub">Sin convenios firmados.</span></div>}
            </section>
          </div>
        </>
      )}
    </>
  );
}
