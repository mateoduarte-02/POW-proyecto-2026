'use client';

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import { Icon } from '@/components/ui/Icon';
import { Empty, ErrorBox, Loading, PageHeader, StatusBadge, ValidityLine } from '@/components/ui/ui';
import { api, downloadFile, OfflineError, qs } from '@/services/api';
import { useAuth } from '@/contexts/auth';
import { cacheAgreements, cachedAgreements } from '@/services/offline';
import { useToast } from '@/contexts/toast';
import type { Agreement, Paginated } from '@/shared/types';

const FILTER_KEYS = ['q', 'type', 'status', 'unit_id', 'signed_from', 'signed_to', 'ends_to', 'expiring_days', 'page'] as const;

function Registro() {
  const { units, catalog } = useAuth();
  const toast = useToast();
  const router = useRouter();
  const params = useSearchParams();
  const [res, setRes] = useState<Paginated<Agreement> | null>(null);
  const [offline, setOffline] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [q, setQ] = useState(params.get('q') ?? '');
  const [showFilters, setShowFilters] = useState(false);

  const filters = useMemo(() => Object.fromEntries(FILTER_KEYS.map((k) => [k, params.get(k) ?? ''])), [params]);

  const setFilter = (patch: Record<string, string>) => {
    const next = { ...filters, page: '', ...patch };
    router.replace(`/convenios${qs(next)}`, { scroll: false });
  };

  const load = useCallback(async () => {
    setError(null);
    try {
      const r = await api.get<Paginated<Agreement>>('/agreements', { ...filters, per_page: 20 });
      setRes(r); setOffline(false);
      cacheAgreements(r.data);
    } catch (e) {
      if (e instanceof OfflineError) {
        // Lectura sin conexión desde IndexedDB, con el mismo filtrado básico.
        const term = (filters.q || '').toLowerCase();
        const list = (await cachedAgreements()).filter((a) =>
          (!term || `${a.code} ${a.title} ${a.counterparts.join(' ')}`.toLowerCase().includes(term)) &&
          (!filters.type || a.type === filters.type) && (!filters.status || a.status === filters.status) &&
          (!filters.unit_id || String(a.unit_id) === filters.unit_id));
        setRes({ data: list, meta: { current_page: 1, last_page: 1, per_page: list.length, total: list.length, from: list.length ? 1 : null, to: list.length } });
        setOffline(true);
      } else setError('No se pudo cargar el registro.');
    }
  }, [filters]);

  useEffect(() => { load(); }, [load]);
  useEffect(() => { setQ(params.get('q') ?? ''); }, [params]);

  // Búsqueda con espera breve para no consultar en cada tecla
  useEffect(() => {
    const t = setTimeout(() => { if (q !== (params.get('q') ?? '')) setFilter({ q }); }, 350);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q]);

  const hasFilters = FILTER_KEYS.some((k) => k !== 'page' && filters[k]);
  const activeCount = (['type', 'unit_id', 'signed_from', 'signed_to', 'expiring_days'] as const).filter((k) => filters[k]).length;

  const exportCsv = async () => {
    try {
      const { page: _p, ...f } = filters; void _p;
      await downloadFile(`/agreements/export${qs(f)}`, 'convenios.csv');
      toast('Exportación lista. Las celdas que podían ejecutarse como fórmula se neutralizaron.');
    } catch (e) { toast(e instanceof Error ? e.message : 'No se pudo exportar.', 'error'); }
  };

  const statusChips = [{ value: '', label: 'Todos' }, ...(catalog?.statuses ?? [])];

  return (
    <>
      <PageHeader title="Convenios"
        actions={<button className="btn" onClick={exportCsv} disabled={offline}><Icon name="download" />Exportar CSV</button>} />

      {offline && <div className="banner warn" role="status"><Icon name="wifiOff" /><span>Sin conexión. Mostrás la última copia guardada en este equipo ({res?.data.length ?? 0} convenios).</span></div>}
      {error && <ErrorBox message={error} onRetry={load} />}

      <section className="card">
        <div style={{ padding: '14px 16px', display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'flex-end', borderBottom: '1px solid var(--line)' }}>
          <div className="field" style={{ flex: '2 1 240px' }}>
            <label className="label" htmlFor="q">Buscar</label>
            <input className="input" id="q" type="search" placeholder="Código, título, objeto o contraparte" value={q} onChange={(e) => setQ(e.target.value)} />
          </div>
          <button type="button" className="btn only-mobile" aria-expanded={showFilters} aria-controls="filtros" onClick={() => setShowFilters((v) => !v)}>
            <Icon name="list" />Filtros{activeCount ? ` (${activeCount})` : ''}
          </button>
          <div id="filtros" className={`filters-extra ${showFilters ? 'open' : ''}`}>
          <div className="field" style={{ flex: '1 1 190px' }}>
            <label className="label" htmlFor="ftype">Tipo</label>
            <select className="input" id="ftype" value={filters.type} onChange={(e) => setFilter({ type: e.target.value })}>
              <option value="">Todos los tipos</option>
              {catalog?.types.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
            </select>
          </div>
          <div className="field" style={{ flex: '1 1 220px' }}>
            <label className="label" htmlFor="funit">Unidad</label>
            <select className="input" id="funit" value={filters.unit_id} onChange={(e) => setFilter({ unit_id: e.target.value })}>
              <option value="">Todas las unidades</option>
              {units.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
            </select>
          </div>
          <div className="field" style={{ flex: '1 1 150px' }}>
            <label className="label" htmlFor="fsf">Firmado desde</label>
            <input className="input" id="fsf" type="date" value={filters.signed_from} onChange={(e) => setFilter({ signed_from: e.target.value })} />
          </div>
          <div className="field" style={{ flex: '1 1 150px' }}>
            <label className="label" htmlFor="fst">Firmado hasta</label>
            <input className="input" id="fst" type="date" value={filters.signed_to} onChange={(e) => setFilter({ signed_to: e.target.value })} />
          </div>
          <div className="field" style={{ flex: '1 1 170px' }}>
            <label className="label" htmlFor="fexp">Plazo</label>
            <select className="input" id="fexp" value={filters.expiring_days} onChange={(e) => setFilter({ expiring_days: e.target.value })}>
              <option value="">Cualquiera</option>
              <option value="30">Vence en 30 días</option>
              <option value="90">Vence en 90 días</option>
              <option value="180">Vence en 180 días</option>
            </select>
          </div>
          </div>
          {hasFilters && <button className="btn quiet" onClick={() => router.replace('/convenios')}>Limpiar filtros</button>}
        </div>
        <div role="group" aria-label="Filtrar por estado" className="chips-row" style={{ padding: '12px 16px', display: 'flex', gap: 8, flexWrap: 'wrap', borderBottom: '1px solid var(--line)' }}>
          {/* En el celular se usa este desplegable; en la compu, los botones */}
          <div className="field solo-cel" style={{ width: '100%' }}>
            <label className="label" htmlFor="festado">Estado</label>
            <select className="input" id="festado" value={filters.status} onChange={(e) => setFilter({ status: e.target.value })}>
              {statusChips.map((s) => <option key={s.value || 'all'} value={s.value}>{s.value ? s.label : 'Todos los estados'}</option>)}
            </select>
          </div>
          {statusChips.map((s) => (
            <button key={s.value || 'all'} className="chip solo-pc" aria-pressed={filters.status === s.value} onClick={() => setFilter({ status: s.value })}>{s.label}</button>
          ))}
        </div>

        {!res && !error && <Loading rows={6} />}
        {res && res.data.length > 0 && (
          <ul className="reg-cards" aria-label="Convenios">
            {res.data.map((a) => (
              <li key={a.id}>
                <Link className="reg-card" href={`/convenios/${a.id}`}>
                  <span style={{ display: 'flex', justifyContent: 'space-between', gap: 8, alignItems: 'center' }}>
                    <span className="mono" style={{ color: 'var(--ink-3)' }}>{a.code}</span>
                    <StatusBadge status={a.status} label={a.status_label} />
                  </span>
                  <span className="rt">{a.title}</span>
                  <span className="sub">{a.type_label} · {a.unit?.name}</span>
                  <span style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'baseline' }}><ValidityLine a={a} /></span>
                </Link>
              </li>
            ))}
          </ul>
        )}
        {res && res.data.length > 0 && (
          <div className="table-wrap reg-table">
            <div className="grid-t" role="table" aria-label="Convenios">
              <div className="row" role="row">
                <div className="th" role="columnheader">Convenio</div>
                <div className="th" role="columnheader">Tipo</div>
                <div className="th" role="columnheader">Unidad responsable</div>
                <div className="th" role="columnheader">Estado</div>
                <div className="th" role="columnheader">Vencimiento</div>
              </div>
              {res.data.map((a) => (
                <div className="row" role="row" key={a.id}>
                  <div className="td" role="cell">
                    <Link className="rowlink" href={`/convenios/${a.id}`}>
                      <span className="mono" style={{ color: 'var(--ink-3)' }}>{a.code}</span>
                      <span className="rt">{a.title}</span>
                      {a.counterparts.length > 0 && <span className="sub">{a.counterparts.join(' · ')}</span>}
                    </Link>
                  </div>
                  <div className="td" role="cell"><span style={{ color: 'var(--ink-2)' }}>{a.type_label}</span></div>
                  <div className="td" role="cell"><span style={{ color: 'var(--ink-2)' }}>{a.unit?.name}</span></div>
                  <div className="td" role="cell" style={{ alignItems: 'flex-start' }}><StatusBadge status={a.status} label={a.status_label} /></div>
                  <div className="td" role="cell"><ValidityLine a={a} /></div>
                </div>
              ))}
            </div>
          </div>
        )}
        {res && res.data.length === 0 && (
          <Empty title="Ningún convenio coincide con la búsqueda" text="Probá con otro término o quitá algún filtro."
            action={hasFilters ? <button className="btn" onClick={() => router.replace('/convenios')}>Limpiar filtros</button> : undefined} />
        )}
        {res && res.meta.total > 0 && (
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap', padding: '12px 16px', borderTop: '1px solid var(--line)' }}>
            <span className="sub">Mostrando {res.meta.from}–{res.meta.to} de {res.meta.total}</span>
            <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
              <button className="btn" aria-label="Página anterior" disabled={res.meta.current_page <= 1} onClick={() => setFilter({ page: String(res.meta.current_page - 1) })}><Icon name="left" /></button>
              <span className="sub">Página {res.meta.current_page} de {res.meta.last_page}</span>
              <button className="btn" aria-label="Página siguiente" disabled={res.meta.current_page >= res.meta.last_page} onClick={() => setFilter({ page: String(res.meta.current_page + 1) })}><Icon name="right" /></button>
            </div>
          </div>
        )}
      </section>
    </>
  );
}

export default function ConveniosPage() {
  return <Suspense fallback={<Loading />}><Registro /></Suspense>;
}
