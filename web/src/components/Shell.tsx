'use client';

import Image from 'next/image';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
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
  const online = useOnline();
  const [alerts, setAlerts] = useState(0);
  const [pending, setPending] = useState(0);

  const refreshCounts = useCallback(async () => {
    try {
      const a = await api.get<{ unread: number }>('/alerts', { unread: 1 });
      setAlerts(a.unread);
    } catch { /* sin conexión */ }
  }, []);

  useEffect(() => {
    if (user?.role === 'admin') return;
    refreshCounts();
    const t = setInterval(refreshCounts, 60_000);
    return () => clearInterval(t);
  }, [refreshCounts, path, user?.role]);

  // Cola de sincronización: se vacía al recuperar la conexión.
  useEffect(() => {
    const update = async () => setPending((await getQueue()).length);
    update();
    return onQueueChange(update);
  }, []);
  useEffect(() => {
    if (user?.role === 'admin') return;
    if (!online) return;
    syncNow().then((r) => {
      if (r.applied) toast(`Se sincronizaron ${r.applied} cambios hechos sin conexión.`);
      if (r.conflicts) toast(`${r.conflicts} cambios tienen conflicto con la versión del servidor. Revisalos en Sincronización.`, 'error');
    }).catch(() => {});
  }, [online, toast, user?.role]);

  // Link del menú lateral. Se marca como activo si estamos en esa sección.
  const nav = (href: string, label: string, icon: string) => {
    let activo = path.startsWith(href);
    if (href === '/') activo = path === '/';
    return (
      <Link className="nav" href={href} aria-current={activo ? 'page' : undefined}>
        <Icon name={icon} />{label}
      </Link>
    );
  };

  // Iniciales para el circulito del usuario (ej: "Lucía Ferreyra" -> "LF")
  let iniciales = '';
  if (user) iniciales = user.name.split(' ').map((p) => p[0]).slice(0, 2).join('');

  return (
    <div className="shell">
      <a href="#contenido" className="skip">Saltar al contenido</a>
      <aside className="side">
        <div className="side-top">
          <Image src="/unlpam-emblema.png" alt="" width={22} height={38} priority style={{ transform: 'translateY(-8px)' }} />
          <div className="side-brand-text">
            <strong>Convenios</strong>
            <span>UNLPam</span>
          </div>
          <div className="side-icons">
            {!online && <span className="tag offline" role="status"><Icon name="wifiOff" size={14} />Sin conexión</span>}
            {user?.role !== 'admin' && (
              <Link className="iconbtn" href="/alertas" aria-label={alerts > 0 ? `Alertas: ${alerts} sin leer` : 'Alertas'}>
                <Icon name="bell" />
                {alerts > 0 && <span className="pip" aria-hidden="true">{alerts > 9 ? '9+' : alerts}</span>}
              </Link>
            )}
            <button className="iconbtn" onClick={toggle} aria-label={theme === 'dark' ? 'Cambiar a modo claro' : 'Cambiar a modo oscuro'}>
              <Icon name={theme === 'dark' ? 'sun' : 'moon'} />
            </button>
          </div>
        </div>

        {can('gestion') && (
          <Link className="btn primary" href="/convenios/nuevo"><Icon name="plus" />Nuevo convenio</Link>
        )}

        <nav aria-label="Principal" className="side-nav">
          {user?.role !== 'admin' && nav('/', 'Inicio', 'home')}
          {nav('/convenios', 'Convenios', 'file')}
          {user?.role !== 'admin' && user?.role !== 'gestion' && nav('/revision', 'Revisión', 'review')}
          {user?.role !== 'admin' && nav('/alertas', 'Alertas', 'bell')}
          {user?.role !== 'admin' && nav('/sincronizacion', pending > 0 ? `Sincronización (${pending})` : 'Sincronización', 'sync')}
          {user?.role === 'admin' && user.scope === 'global' && nav('/usuarios', 'Usuarios', 'users')}
        </nav>

        <div className="side-user">
          <div className="avatar" aria-hidden="true">{iniciales}</div>
          <div className="side-user-text">
            <span className="nombre">{user?.name}</span>
            <span className="sub">{ROLE_LABEL[user?.role ?? '']} · {user?.unit?.name ?? 'todas las unidades'}</span>
          </div>
          <button className="iconbtn" aria-label="Cerrar sesión" onClick={() => logout()}><Icon name="logout" /></button>
        </div>
      </aside>

      <main id="contenido" className="content" tabIndex={-1}>
        {children}
      </main>
    </div>
  );
}
