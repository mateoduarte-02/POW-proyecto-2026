'use client';

import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useState } from 'react';
import { Icon } from '@/components/Icon';
import { ApiError, OfflineError } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { useTheme } from '@/lib/theme';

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
    <div style={{ display: 'flex', flexWrap: 'wrap', minHeight: '100vh' }}>
      <section style={{ flex: '1 1 420px', background: 'var(--panel)', color: 'var(--panel-ink)', padding: '48px clamp(24px, 5vw, 56px)', display: 'flex', flexDirection: 'column', justifyContent: 'space-between', gap: 48 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <div className="mark" style={{ borderColor: 'var(--panel-ink)', width: 36, height: 36, fontSize: 13 }} aria-hidden="true">UN</div>
          <div style={{ display: 'flex', flexDirection: 'column', lineHeight: 1.25 }}>
            <span style={{ fontWeight: 600 }}>Universidad Nacional de La Pampa</span>
            <span style={{ fontSize: 12.5, color: 'var(--panel-ink-2)' }}>Sistema de Gestión de Convenios</span>
          </div>
        </div>
        <div style={{ maxWidth: 460, display: 'flex', flexDirection: 'column', gap: 20 }}>
          <h1 style={{ fontSize: 34, lineHeight: 1.15, letterSpacing: '-.02em' }}>Registro y seguimiento de convenios institucionales</h1>
          <p style={{ margin: 0, color: 'var(--panel-ink-2)', fontSize: 15, lineHeight: 1.6 }}>
            Convenios marco y específicos de colaboración y pasantía, adendas y renovaciones, con su documentación, circuito de revisión y plazos.
          </p>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10, paddingTop: 18, borderTop: '1px solid rgba(255,255,255,.14)', fontSize: 13.5, color: 'var(--panel-ink-2)' }}>
            <span>Acceso interno · requiere autenticación</span>
            <span>Permisos por rol y unidad académica</span>
          </div>
        </div>
        <span style={{ fontSize: 12, color: 'var(--panel-ink-2)' }}>Entorno académico de demostración. Todos los datos son ficticios.</span>
      </section>
      <section style={{ flex: '1 1 420px', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '48px 24px', position: 'relative' }}>
        <button className="iconbtn" style={{ position: 'absolute', top: 16, right: 16 }} onClick={toggle} aria-label={theme === 'dark' ? 'Cambiar a modo claro' : 'Cambiar a modo oscuro'}>
          <Icon name={theme === 'dark' ? 'sun' : 'moon'} />
        </button>
        <form onSubmit={submit} noValidate style={{ width: '100%', maxWidth: 380, display: 'flex', flexDirection: 'column', gap: 18 }}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            <h2 style={{ fontSize: 22 }}>Ingresar</h2>
            <p style={{ margin: 0, color: 'var(--ink-3)' }}>Usá tu cuenta institucional.</p>
          </div>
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
          <p className="help" style={{ margin: 0 }}>La sesión se cierra tras 30 minutos de inactividad. Usuarios de prueba en el README.</p>
        </form>
      </section>
    </div>
  );
}

export default function LoginPage() {
  return <Suspense><LoginForm /></Suspense>;
}
