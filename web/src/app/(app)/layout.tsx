'use client';

import { useRouter } from 'next/navigation';
import { useEffect } from 'react';
import { Shell } from '@/components/Shell';
import { Loading } from '@/components/ui';
import { useAuth } from '@/lib/auth';

/** Todas las pantallas internas requieren sesión: no hay portal público. */
export default function AppLayout({ children }: { children: React.ReactNode }) {
  const { user, ready } = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (ready && !user) router.replace('/login');
  }, [ready, user, router]);

  if (!ready || !user) {
    return <div style={{ maxWidth: 480, margin: '20vh auto' }}><Loading rows={3} /></div>;
  }
  return <Shell>{children}</Shell>;
}
