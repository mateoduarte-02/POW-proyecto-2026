'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { ROLE_LABEL } from '@/lib/format';
import { getQueue, onQueueChange, syncNow } from '@/lib/offline';
import { useTheme } from '@/lib/theme';
import { useToast } from '@/lib/toast';
import { Icon } from './Icon';

function useOnline() {
  const [online, setOnline] = useState(true);
  useEffect(() => {
    setOnline(navigator.onLine);
    const on = () => setOnline(true), off = () => setOnline(false);
    window.addEventListener('online', on); window.addEventListener('offline', off);
    return () => { window.removeEventListener('online', on); window.removeEventListener('offline', off); };
  }, []);
  return online;
}

export function Shell({ children }: { children: React.ReactNode }) {
  const { user, logout, can } = useAuth();
  const { theme, toggle } = useTheme();
  const toast = useToast();
  const path = usePathname();
  const router = useRouter();
  const online = useOnline();
  const [counts, setCounts] = useState({ review: 0, alerts: 0 });
  const [pending, setPending] = useState(0);
  const [q, setQ] = useState('');

  const refreshCounts = useCallback(async () => {
    try {
      const [r, a] = await Promise.all([
        api.get<{ data: unknown[] }>('/reviews'),
        api.get<{ unread: number }>('/alerts', { unread: 1 }),
      ]);
      setCounts({ review: r.data.length, alerts: a.unread });
    } catch { /* sin conexión */ }
  }, []);

  useEffect(() => { refreshCounts(); const t = setInterval(refreshCounts, 60_000); return () => clearInterval(t); }, [refreshCounts, path]);

  // Cola de sincronización: se vacía al recuperar la conexión.
  useEffect(() => {
    const update = async () => setPending((await getQueue()).length);
    update();
    return onQueueChange(update);
  }, []);
  useEffect(() => {
    if (!online) return;
    syncNow().then((r) => {
      if (r.applied) toast(`Se sincronizaron ${r.applied} cambios hechos sin conexión.`);
      if (r.conflicts) toast(`${r.conflicts} cambios tienen conflicto con la versión del servidor. Revisalos en Sincronización.`, 'error');
    }).catch(() => {});
  }, [online, toast]);

  const nav = (href: string, label: string, icon: string, count?: number) => {
    const active = href === '/' ? path === '/' : path.startsWith(href);
    return (
      <Link className="nav" href={href} aria-current={active ? 'page' : undefined}>
        <Icon name={icon} />{label}{count ? <span className="count" aria-label={`${count} pendientes`}>{count}</span> : null}
      </Link>
    );
  };

  const onSearch = (e: React.FormEvent) => {
    e.preventDefault();
    router.push(`/convenios?q=${encodeURIComponent(q)}`);
  };

  const initials = user?.name.split(' ').map((p) => p[0]).slice(0, 2).join('') ?? '';

  return (
    <div className="shell">
      <a href="#contenido" className="skip">Saltar al contenido</a>
      <aside className="side">
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '0 6px' }}>
          <div className="mark" aria-hidden="true">UN</div>
          <div className="side-brand-text" style={{ display: 'flex', flexDirection: 'column', lineHeight: 1.2 }}>
            <span style={{ fontWeight: 600 }}>Convenios</span>
            <span style={{ fontSize: 12, color: 'var(--ink-3)' }}>UNLPam</span>
          </div>
        </div>
        {can('admin', 'gestion') && (
          <Link className="btn primary" href="/convenios/nuevo" style={{ width: '100%' }}><Icon name="plus" />Nuevo convenio</Link>
        )}
        <nav aria-label="Principal" style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
          {nav('/', 'Inicio', 'home')}
          {nav('/convenios', 'Convenios', 'file')}
          {nav('/revision', 'Revisión', 'review', counts.review)}
          {nav('/alertas', 'Alertas', 'bell', counts.alerts)}
          {nav('/sincronizacion', 'Sincronización', 'sync', pending)}
        </nav>
        <div className="side-user" style={{ marginTop: 'auto', borderTop: '1px solid var(--line)', padding: '14px 6px 0', display: 'flex', alignItems: 'center', gap: 10 }}>
          <div aria-hidden="true" style={{ width: 32, height: 32, borderRadius: '50%', background: 'var(--accent-soft)', color: 'var(--accent)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 600, fontSize: 12.5, flex: 'none' }}>{initials}</div>
          <div className="side-user-text" style={{ display: 'flex', flexDirection: 'column', lineHeight: 1.25, minWidth: 0, flex: 1 }}>
            <span style={{ fontWeight: 500, fontSize: 13.5 }}>{user?.name}</span>
            <span style={{ fontSize: 12, color: 'var(--ink-3)' }}>{ROLE_LABEL[user?.role ?? '']} · {user?.unit?.name ?? 'alcance global'}</span>
          </div>
          <button className="iconbtn" aria-label="Cerrar sesión" onClick={() => logout()}><Icon name="logout" /></button>
        </div>
      </aside>

      <div className="main">
        <header className="topbar">
          <form role="search" onSubmit={onSearch} style={{ position: 'relative', flex: '1 1 260px', maxWidth: 420 }}>
            <span style={{ position: 'absolute', left: 10, top: 9, color: 'var(--ink-3)' }}><Icon name="search" /></span>
            <label htmlFor="gsearch" className="sr-only">Buscar convenios</label>
            <input id="gsearch" className="input" type="search" placeholder="Buscar por código, título o parte" style={{ paddingLeft: 34 }} value={q} onChange={(e) => setQ(e.target.value)} />
          </form>
          <div style={{ marginLeft: 'auto', display: 'flex', alignItems: 'center', gap: 6 }}>
            {!online && (
              <span className="tag" style={{ gap: 6, color: 'var(--warn)', borderColor: 'var(--warn)' }} role="status">
                <Icon name="wifiOff" size={14} />Sin conexión{pending ? ` · ${pending} pendientes` : ''}
              </span>
            )}
            <Link className="iconbtn" href="/alertas" aria-label={`Alertas${counts.alerts ? `: ${counts.alerts} sin leer` : ''}`}>
              <Icon name="bell" />{counts.alerts > 0 && <span className="pip" aria-hidden="true">{counts.alerts > 9 ? '9+' : counts.alerts}</span>}
            </Link>
            <button className="iconbtn" onClick={toggle} aria-label={theme === 'dark' ? 'Cambiar a modo claro' : 'Cambiar a modo oscuro'}>
              <Icon name={theme === 'dark' ? 'sun' : 'moon'} />
            </button>
          </div>
        </header>
        <main id="contenido" className="content" tabIndex={-1}>
          {children}
          <footer className="help" style={{ paddingTop: 8, display: 'flex', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
            <span>Sistema de Gestión de Convenios · UNLPam</span>
            <span>Uso interno · datos de demostración ficticios</span>
          </footer>
        </main>
      </div>
    </div>
  );
}
