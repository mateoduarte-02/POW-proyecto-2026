'use client';

import { usePathname, useRouter } from 'next/navigation';
import { useEffect } from 'react';
import { Shell } from '@/components/layout/Shell';
import { Loading } from '@/components/ui/ui';
import { useAuth } from '@/contexts/auth';

/** Todas las pantallas internas requieren sesión: no hay portal público. */
export default function AppLayout({ children }: { children: React.ReactNode }) {
  const { user, ready } = useAuth();
  const router = useRouter();
  const path = usePathname();
  const adminRestricted = user?.role === 'admin' &&
    (path === '/' || path === '/revision' || path === '/alertas' || path === '/sincronizacion' || path === '/convenios/nuevo');
  const gestionRestricted = user?.role === 'gestion' && path === '/revision';

  useEffect(() => {
    if (ready && !user) router.replace('/login');
    else if (ready && (adminRestricted || gestionRestricted)) router.replace('/convenios');
  }, [ready, user, router, adminRestricted, gestionRestricted]);

  if (!ready || !user || adminRestricted || gestionRestricted) {
    return <div style={{ maxWidth: 480, margin: '20vh auto' }}><Loading rows={3} /></div>;
  }
  return <Shell>{children}</Shell>;
}
