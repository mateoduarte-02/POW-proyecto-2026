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

type Group = 'estado' | 'tipo' | 'unidad' | 'anio';

/** Un solo cuadro de estadísticas: se elige cómo agrupar y se muestra una tabla con cantidad y porcentaje. */
function Stats({ d, showUnits }: { d: Dashboard; showUnits: boolean }) {
  const [group, setGroup] = useState<Group>('estado');
  const groups: { key: Group; label: string; col: string; rows: { label: string; n: number }[] }[] = [
    { key: 'estado', label: 'Estado', col: 'Estado', rows: d.by_status },
    { key: 'tipo', label: 'Tipo', col: 'Tipo de instrumento', rows: d.by_type },
    ...(showUnits ? [{ key: 'unidad' as Group, label: 'Unidad', col: 'Unidad', rows: d.by_unit.map((u) => ({ label: u.name, n: u.n })) }] : []),
    { key: 'anio', label: 'Año de firma', col: 'Año de firma', rows: d.by_signing_year.map((y) => ({ label: String(y.year), n: y.n })) },
  ];
  const g = groups.find((x) => x.key === group) ?? groups[0];
  const total = g.rows.reduce((acc, r) => acc + r.n, 0);
  const pct = (n: number) => (total ? `${Math.round((n / total) * 100)} %` : '—');

  return (
    <section className="card" aria-labelledby="h-stats">
      <div className="card-h">
        <h2 id="h-stats">Estadísticas</h2>
        <div className="seg" role="group" aria-label="Agrupar por">
          {groups.map((x) => (
            <button key={x.key} type="button" aria-pressed={group === x.key} onClick={() => setGroup(x.key)}>{x.label}</button>
          ))}
        </div>
      </div>
      {g.rows.length === 0 ? (
        <div className="empty"><span className="sub">Sin datos para mostrar.</span></div>
      ) : (
        <table className="stats">
          <thead><tr><th scope="col">{g.col}</th><th scope="col" className="n">Cantidad</th><th scope="col" className="n">% del total</th></tr></thead>
          <tbody>
            {g.rows.map((r) => <tr key={r.label}><td>{r.label}</td><td className="n">{r.n}</td><td className="n">{pct(r.n)}</td></tr>)}
          </tbody>
          <tfoot><tr><th scope="row">Total</th><td className="n">{total}</td><td className="n">100 %</td></tr></tfoot>
        </table>
      )}
    </section>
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
            <Stats d={d} showUnits={user?.scope === 'global'} />
          </div>
        </>
      )}
    </>
  );
}
