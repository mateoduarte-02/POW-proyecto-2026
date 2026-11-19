'use client';

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { api, getToken, setToken, setUnauthorizedHandler } from '@/services/api';
import { clearLocalData } from '@/services/offline';
import type { Catalog, Role, Unit, User } from '@/shared/types';

interface AuthState {
  user: User | null;
  ready: boolean;
  units: Unit[];
  catalog: Catalog | null;
  login: (email: string, password: string) => Promise<void>;
  logout: (reason?: string) => Promise<void>;
  can: (...roles: Role[]) => boolean;
}

const Ctx = createContext<AuthState | null>(null);
const IDLE_MS = 30 * 60 * 1000; // cierre de sesión por inactividad

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const [user, setUser] = useState<User | null>(null);
  const [ready, setReady] = useState(false);
  const [units, setUnits] = useState<Unit[]>([]);
  const [catalog, setCatalog] = useState<Catalog | null>(null);
  const idle = useRef<ReturnType<typeof setTimeout> | null>(null);

  const loadCatalogs = useCallback(async () => {
    const [u, c] = await Promise.all([api.get<{ data: Unit[] }>('/units'), api.get<Catalog>('/catalog')]);
    setUnits(u.data);
    setCatalog(c);
    try { localStorage.setItem('convenios.catalog', JSON.stringify({ units: u.data, catalog: c })); } catch { /* opcional */ }
  }, []);

  const logout = useCallback(async (reason?: string) => {
    try { if (getToken()) await api.post('/auth/logout'); } catch { /* sin conexión */ }
    setToken(null);
    setUser(null);
    await clearLocalData();
    try { localStorage.removeItem('convenios.user'); } catch { /* opcional */ }
    router.replace(reason ? `/login?motivo=${encodeURIComponent(reason)}` : '/login');
  }, [router]);

  // Restaura sesión al cargar
  useEffect(() => {
    setUnauthorizedHandler(() => { setToken(null); setUser(null); router.replace('/login?motivo=vencida'); });
    (async () => {
      if (!getToken()) { setReady(true); return; }
      try {
        const me = await api.get<{ user: User }>('/auth/me');
        setUser(me.user);
        localStorage.setItem('convenios.user', JSON.stringify(me.user));
        await loadCatalogs();
      } catch {
        // Sin conexión: usar los datos guardados para trabajar offline.
        try {
          const u = localStorage.getItem('convenios.user');
          const c = localStorage.getItem('convenios.catalog');
          if (u) setUser(JSON.parse(u));
          if (c) { const p = JSON.parse(c); setUnits(p.units); setCatalog(p.catalog); }
        } catch { /* nada */ }
      } finally {
        setReady(true);
      }
    })();
  }, [loadCatalogs, router]);

  // Cierre por inactividad
  useEffect(() => {
    if (!user) return;
    const reset = () => {
      if (idle.current) clearTimeout(idle.current);
      idle.current = setTimeout(() => logout('inactividad'), IDLE_MS);
    };
    const events = ['pointerdown', 'keydown', 'scroll'];
    events.forEach((e) => window.addEventListener(e, reset, { passive: true }));
    reset();
    return () => { events.forEach((e) => window.removeEventListener(e, reset)); if (idle.current) clearTimeout(idle.current); };
  }, [user, logout]);

  const login = useCallback(async (email: string, password: string) => {
    const res = await api.post<{ token: string; user: User }>('/auth/login', { email, password, device_name: 'web' });
    setToken(res.token);
    setUser(res.user);
    localStorage.setItem('convenios.user', JSON.stringify(res.user));
    await loadCatalogs();
  }, [loadCatalogs]);

  const can = useCallback((...roles: Role[]) => !!user && roles.includes(user.role), [user]);

  const value = useMemo(() => ({ user, ready, units, catalog, login, logout, can }), [user, ready, units, catalog, login, logout, can]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useAuth() {
  const v = useContext(Ctx);
  if (!v) throw new Error('useAuth fuera de AuthProvider');
  return v;
}
