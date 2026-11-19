'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { Icon } from '@/components/ui/Icon';
import { Dialog, Empty, ErrorBox, Field, Loading, PageHeader } from '@/components/ui/ui';
import { api, ApiError } from '@/services/api';
import { useAuth } from '@/contexts/auth';
import { ROLE_HELP, ROLE_LABEL } from '@/shared/format';
import { useToast } from '@/contexts/toast';
import type { Role } from '@/shared/types';

interface UserRow { id: number; name: string; email: string; role: Role; unit: string | null; unit_id: number | null; active: boolean }
interface Draft { name: string; email: string; password: string; role: Role; unit_id: string; active: boolean }

const ROLES: Role[] = ['admin', 'gestion', 'revision', 'consulta'];
const blank = (): Draft => ({ name: '', email: '', password: '', role: 'consulta', unit_id: '', active: true });

/**
 * Administración de usuarios: alta, rol, unidad y estado.
 * Solo la ve la administración con alcance global; el servidor vuelve a controlarlo (403).
 */
export default function UsuariosPage() {
  const { user, units } = useAuth();
  const toast = useToast();
  const [rows, setRows] = useState<UserRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [q, setQ] = useState('');
  const [roleFilter, setRoleFilter] = useState('');
  const [editing, setEditing] = useState<UserRow | 'new' | null>(null);
  const [d, setD] = useState<Draft>(blank());
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);

  const isAdmin = user?.role === 'admin' && user.scope === 'global';

  const load = useCallback(async () => {
    setError(null);
    try { setRows((await api.get<{ data: UserRow[] }>('/users')).data); }
    catch (e) { setError(e instanceof ApiError && e.status === 403 ? 'Solo la administración global gestiona usuarios.' : 'No se pudo cargar la lista de usuarios.'); }
  }, []);
  useEffect(() => { if (isAdmin) load(); }, [isAdmin, load]);

  const shown = useMemo(() => (rows ?? []).filter((r) =>
    (!roleFilter || r.role === roleFilter) &&
    (!q || `${r.name} ${r.email} ${r.unit ?? ''}`.toLowerCase().includes(q.toLowerCase()))), [rows, q, roleFilter]);

  if (!isAdmin) {
    return <div className="banner warn" role="alert"><Icon name="shield" />Solo la administración con alcance global puede gestionar usuarios.</div>;
  }

  const openNew = () => { setD(blank()); setErrors({}); setEditing('new'); };
  const openEdit = (r: UserRow) => {
    setD({ name: r.name, email: r.email, password: '', role: r.role, unit_id: r.unit_id ? String(r.unit_id) : '', active: r.active });
    setErrors({}); setEditing(r);
  };
  const set = (p: Partial<Draft>) => { setD((x) => ({ ...x, ...p })); setErrors((e) => { const n = { ...e }; Object.keys(p).forEach((k) => delete n[k]); return n; }); };
  const isNew = editing === 'new';
  const isSelf = editing !== 'new' && editing?.id === user?.id;

  const validate = () => {
    const e: Record<string, string> = {};
    if (d.name.trim().length < 3) e.name = 'Ingresá nombre y apellido.';
    if (isNew && !/^\S+@\S+\.\S+$/.test(d.email)) e.email = 'Ingresá un correo válido.';
    if ((isNew || d.password) && !(d.password.length >= 10 && /[a-zA-Z]/.test(d.password) && /\d/.test(d.password))) {
      e.password = 'Mínimo 10 caracteres, con letras y números.';
    }
    if (d.role === 'gestion' && !d.unit_id) e.unit_id = 'Gestión trabaja sobre una unidad: elegí cuál.';
    return e;
  };

  const save = async () => {
    const v = validate();
    setErrors(v);
    if (Object.keys(v).length) { document.getElementById(Object.keys(v)[0])?.focus(); return; }
    setBusy(true);
    const unit_id = d.unit_id ? Number(d.unit_id) : null;
    try {
      if (isNew) {
        await api.post('/users', { name: d.name.trim(), email: d.email.trim().toLowerCase(), password: d.password, role: d.role, unit_id });
        toast(`Usuario ${d.email} creado con rol ${ROLE_LABEL[d.role]}.`);
      } else if (editing) {
        await api.patch(`/users/${editing.id}`, {
          name: d.name.trim(), role: d.role, unit_id, active: d.active, ...(d.password ? { password: d.password } : {}),
        });
        toast('Cambios guardados.');
      }
      setEditing(null); load();
    } catch (e) {
      if (e instanceof ApiError && e.errors) setErrors(Object.fromEntries(Object.entries(e.errors).map(([k, m]) => [k, m[0]])));
      toast(e instanceof ApiError ? e.message : 'No se pudo guardar.', 'error');
    } finally { setBusy(false); }
  };

  const toggleActive = async (r: UserRow) => {
    if (r.id === user?.id) return;
    if (r.active && !confirm(`¿Desactivar a ${r.name}? Se cierran sus sesiones abiertas y no podrá ingresar.`)) return;
    try {
      await api.patch(`/users/${r.id}`, { active: !r.active });
      if (r.active) setRows((current) => current?.filter((item) => item.id !== r.id) ?? null);
      toast(r.active ? 'Usuario desactivado.' : 'Usuario reactivado.');
      load();
    } catch (e) { toast(e instanceof ApiError ? e.message : 'No se pudo actualizar.', 'error'); }
  };

  return (
    <>
      <PageHeader title="Usuarios y roles"
        actions={<button className="btn primary" onClick={openNew}><Icon name="plus" />Nuevo usuario</button>} />

      <section className="card" aria-labelledby="h-roles">
        <div className="card-h"><h2 id="h-roles">Qué puede hacer cada rol</h2></div>
        <div style={{ padding: '14px 18px', display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(220px, 100%), 1fr))', gap: 14 }}>
          {ROLES.map((r) => (
            <div key={r} style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
              <strong style={{ fontWeight: 600 }}>{ROLE_LABEL[r]}</strong>
              <span className="sub">{ROLE_HELP[r]}</span>
            </div>
          ))}
        </div>
      </section>

      {error && <ErrorBox message={error} onRetry={load} />}

      <section className="card">
        <div style={{ padding: '14px 18px', display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'flex-end', borderBottom: '1px solid var(--line)' }}>
          <Field id="u-q" label="Buscar">
            <input className="input" id="u-q" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Nombre, correo o unidad" style={{ minWidth: 240 }} />
          </Field>
          <Field id="u-role" label="Rol">
            <select className="input" id="u-role" value={roleFilter} onChange={(e) => setRoleFilter(e.target.value)}>
              <option value="">Todos</option>
              {ROLES.map((r) => <option key={r} value={r}>{ROLE_LABEL[r]}</option>)}
            </select>
          </Field>
          <span className="sub" style={{ marginLeft: 'auto' }} role="status">{rows ? `${shown.length} de ${rows.length} usuarios` : ''}</span>
        </div>

        {!rows && !error && <Loading />}
        {rows && shown.length === 0 && <Empty title="No hay usuarios que coincidan" text="Probá con otro texto o quitá el filtro de rol." />}

        {rows && shown.length > 0 && (
          <div className="table-wrap">
            <table className="utable">
              <thead>
                <tr><th scope="col">Nombre</th><th scope="col">Rol</th><th scope="col">Alcance</th><th scope="col">Estado</th><th scope="col"><span className="sr-only">Acciones</span></th></tr>
              </thead>
              <tbody>
                {shown.map((r) => (
                  <tr key={r.id} className={r.active ? '' : 'off'}>
                    <td className="u-nombre">
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                        <span style={{ fontWeight: 500 }}>{r.name}{r.id === user?.id && <span className="sub"> (vos)</span>}</span>
                        <span className="sub">{r.email}</span>
                      </div>
                    </td>
                    <td className="u-rol"><span className="tag">{ROLE_LABEL[r.role]}</span></td>
                    <td className="u-alcance">{r.unit ?? <span className="sub">Global</span>}</td>
                    <td className="u-estado">{r.active ? <span className="badge b-firmado">Activo</span> : <span className="badge b-archivado">Inactivo</span>}</td>
                    <td className="u-acciones" style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                      <button className="btn quiet" onClick={() => openEdit(r)} aria-label={`Editar ${r.name}`}><Icon name="edit" />Editar</button>
                      {r.id !== user?.id && (
                        <button className={`btn quiet ${r.active ? 'danger' : ''}`} onClick={() => toggleActive(r)}>{r.active ? 'Desactivar' : 'Reactivar'}</button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {editing && (
        <Dialog title={editing === 'new' ? 'Nuevo usuario' : `Editar ${editing.name}`} onClose={() => setEditing(null)} footer={<>
          <button className="btn quiet" onClick={() => setEditing(null)}>Cancelar</button>
          <button className="btn primary" onClick={save} disabled={busy}>{busy ? 'Guardando…' : isNew ? 'Crear usuario' : 'Guardar cambios'}</button>
        </>}>
          <Field id="name" label="Nombre y apellido" required error={errors.name}>
            <input className="input" id="name" value={d.name} maxLength={120} onChange={(e) => set({ name: e.target.value })} aria-invalid={!!errors.name} />
          </Field>
          <Field id="email" label="Correo institucional" required={isNew} error={errors.email} help={isNew ? undefined : 'El correo no se puede cambiar.'}>
            <input className="input" id="email" type="email" value={d.email} maxLength={120} disabled={!isNew} placeholder="nombre@unlpam.example" onChange={(e) => set({ email: e.target.value })} aria-invalid={!!errors.email} />
          </Field>
          <Field id="password" label={isNew ? 'Contraseña inicial' : 'Nueva contraseña'} required={isNew} error={errors.password} help={isNew ? 'Mínimo 10 caracteres, con letras y números.' : 'Dejala vacía para no cambiarla.'}>
            <input className="input" id="password" type="password" autoComplete="new-password" value={d.password} onChange={(e) => set({ password: e.target.value })} aria-invalid={!!errors.password} />
          </Field>
          <Field id="role" label="Rol" required>
            <select className="input" id="role" value={d.role} disabled={isSelf} onChange={(e) => set({ role: e.target.value as Role })}>
              {ROLES.map((r) => <option key={r} value={r}>{ROLE_LABEL[r]}</option>)}
            </select>
          </Field>
          <Field id="unit_id" label="Alcance" error={errors.unit_id} help={isSelf ? 'No podés cambiar tu propio rol ni tu alcance.' : undefined}>
            <select className="input" id="unit_id" value={d.unit_id} disabled={isSelf} onChange={(e) => set({ unit_id: e.target.value })} aria-invalid={!!errors.unit_id}>
              <option value="">Global (todas las unidades)</option>
              {units.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
            </select>
          </Field>
          {!isNew && !isSelf && (
            <label style={{ display: 'flex', gap: 10, alignItems: 'center', cursor: 'pointer' }}>
              <input type="checkbox" checked={d.active} onChange={(e) => set({ active: e.target.checked })} style={{ width: 18, height: 18 }} />
              <span>Usuario activo</span>
            </label>
          )}
        </Dialog>
      )}
    </>
  );
}
