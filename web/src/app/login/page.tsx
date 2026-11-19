'use client';

import Image from 'next/image';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useState } from 'react';
import { Icon } from '@/components/ui/Icon';
import { ApiError, OfflineError } from '@/services/api';
import { useAuth } from '@/contexts/auth';
import { useTheme } from '@/contexts/theme';

const REASONS: Record<string, string> = {
  inactividad: 'Cerramos tu sesión tras 30 minutos de inactividad.',
  vencida: 'Tu sesión venció. Ingresá nuevamente.',
};

function LoginForm() {
  const { login, user, ready } = useAuth();
  const { theme, toggle } = useTheme();
  const router = useRouter();
  const params = useSearchParams();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const reason = REASONS[params.get('motivo') ?? ''];

  useEffect(() => { if (ready && user) router.replace('/'); }, [ready, user, router]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!email || !password) { setError('Completá correo y contraseña.'); return; }
    setBusy(true);
    try {
      await login(email.trim(), password);
      router.replace('/');
    } catch (err) {
      if (err instanceof OfflineError) setError('No hay conexión con el servidor. Verificá que la API esté en ejecución.');
      else if (err instanceof ApiError && err.status === 429) setError(err.message);
      else setError('Correo o contraseña incorrectos.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="login-wrap">
      <section className="login-panel">
        <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
          {/* la llama es finita y el cuadrado queda abajo: subimos la imagen para que el cuadrado quede centrado con el texto */}
          <Image src="/unlpam-emblema.png" alt="" width={33} height={56} priority style={{ transform: 'translateY(-12px)' }} />
          <div style={{ display: 'flex', flexDirection: 'column', lineHeight: 1.25 }}>
            <span style={{ fontWeight: 600 }}>Universidad Nacional de La Pampa</span>
            <span style={{ fontSize: 12.5, color: 'var(--panel-ink-2)' }}>Sistema de Gestión de Convenios</span>
          </div>
        </div>
        <h1>Registro y seguimiento de convenios</h1>
      </section>
      <section style={{ flex: '1 1 420px', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '48px 24px', position: 'relative' }}>
        <button className="iconbtn" style={{ position: 'absolute', top: 16, right: 16 }} onClick={toggle} aria-label={theme === 'dark' ? 'Cambiar a modo claro' : 'Cambiar a modo oscuro'}>
          <Icon name={theme === 'dark' ? 'sun' : 'moon'} />
        </button>
        <form onSubmit={submit} noValidate style={{ width: '100%', maxWidth: 380, display: 'flex', flexDirection: 'column', gap: 18 }}>
          <h2 style={{ fontSize: 22 }}>Ingresar</h2>
          {reason && <div className="banner warn" role="status"><Icon name="clock" /><span>{reason}</span></div>}
          {error && <div className="banner danger" role="alert"><Icon name="alert" /><span>{error}</span></div>}
          <div className="field">
            <label className="label" htmlFor="email">Correo institucional</label>
            <input className="input" id="email" type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} aria-invalid={!!error} />
          </div>
          <div className="field">
            <label className="label" htmlFor="password">Contraseña</label>
            <input className="input" id="password" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} aria-invalid={!!error} />
          </div>
          <button className="btn primary" type="submit" disabled={busy} style={{ minHeight: 40 }}>{busy ? 'Ingresando…' : 'Ingresar'}</button>
        </form>
      </section>
    </div>
  );
}

export default function LoginPage() {
  return <Suspense><LoginForm /></Suspense>;
}
