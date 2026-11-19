'use client';

import { useEffect, useRef } from 'react';
import { badgeClass, validityText } from '@/shared/format';
import type { Agreement, Status } from '@/shared/types';
import { Icon } from './Icon';

export function StatusBadge({ status, label }: { status: Status; label: string }) {
  return <span className={badgeClass(status)}>{label}</span>;
}

export function ValidityLine({ a }: { a: Pick<Agreement, 'validity' | 'days_to_end' | 'status' | 'ends_label'> }) {
  const v = validityText(a);
  return (
    <>
      <span style={{ fontVariantNumeric: 'tabular-nums' }}>{a.ends_label}</span>
      {v.text && <span className={`vsub ${v.tone}`}>{v.text}</span>}
    </>
  );
}

export function PageHeader({ title, subtitle, actions, eyebrow }: { title: string; subtitle?: string; actions?: React.ReactNode; eyebrow?: string }) {
  return (
    <div style={{ display: 'flex', alignItems: 'flex-end', justifyContent: 'space-between', gap: 16, flexWrap: 'wrap' }}>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
        {eyebrow && <span className="sub">{eyebrow}</span>}
        <h1>{title}</h1>
        {subtitle && <span className="sub">{subtitle}</span>}
      </div>
      {actions && <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>{actions}</div>}
    </div>
  );
}

export function Empty({ icon = 'search', title, text, action }: { icon?: string; title: string; text?: string; action?: React.ReactNode }) {
  return (
    <div className="empty">
      <div className="ico-box"><Icon name={icon} /></div>
      <strong style={{ fontWeight: 600 }}>{title}</strong>
      {text && <span className="sub">{text}</span>}
      {action}
    </div>
  );
}

export function Loading({ rows = 4 }: { rows?: number }) {
  return (
    <div aria-busy="true" aria-label="Cargando" style={{ padding: 18, display: 'flex', flexDirection: 'column', gap: 12 }}>
      {Array.from({ length: rows }).map((_, i) => <div key={i} className="skeleton" style={{ width: `${90 - i * 12}%` }} />)}
    </div>
  );
}

export function ErrorBox({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div className="banner danger" role="alert">
      <Icon name="alert" />
      <span style={{ flex: 1 }}>{message}</span>
      {onRetry && <button className="btn" onClick={onRetry}>Reintentar</button>}
    </div>
  );
}

/** Diálogo modal accesible: foco inicial, Escape para cerrar, foco devuelto al cerrar. */
export function Dialog({ title, onClose, children, footer }: { title: string; onClose: () => void; children: React.ReactNode; footer: React.ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  // onClose se guarda en una ref: si el efecto dependiera de él, cada render del padre
  // (por ejemplo, al tipear en un campo) devolvería el foco al primer control.
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  useEffect(() => {
    const prev = document.activeElement as HTMLElement | null;
    const first = ref.current?.querySelector<HTMLElement>('input, textarea, select, button');
    first?.focus();
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') closeRef.current(); };
    document.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('keydown', onKey); prev?.focus(); };
  }, []);
  return (
    <div className="dialog-backdrop" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="dialog" role="dialog" aria-modal="true" aria-labelledby="dlg-title" ref={ref}>
        <div className="card-h"><h2 id="dlg-title">{title}</h2>
          <button className="iconbtn" aria-label="Cerrar" onClick={onClose}><Icon name="x" /></button>
        </div>
        <div className="dialog-b">{children}</div>
        <div className="dialog-f">{footer}</div>
      </div>
    </div>
  );
}

export function Field({ id, label, required, error, help, children }: { id: string; label: string; required?: boolean; error?: string; help?: string; children: React.ReactNode }) {
  return (
    <div className="field">
      <label className="label" htmlFor={id}>{label}{required && <span className="req" aria-hidden="true"> *</span>}</label>
      {children}
      {error ? <span className="err" id={`${id}-err`}>{error}</span> : help ? <span className="help" id={`${id}-help`}>{help}</span> : null}
    </div>
  );
}
