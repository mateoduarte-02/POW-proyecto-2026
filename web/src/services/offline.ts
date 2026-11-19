/**
 * Persistencia local y sincronización (trabajo sin conexión).
 *
 * IndexedDB guarda:
 *  - agreements: copia del registro visible para el usuario (lectura offline)
 *  - queue:      operaciones pendientes (altas y ediciones hechas sin conexión)
 *  - meta:       fecha del último pull
 *
 * Resolución de conflictos: cada edición viaja con la `version` sobre la que se
 * hizo. Si el servidor tiene una versión más nueva, la operación queda marcada
 * como "conflicto" con la copia del servidor y la persona elige qué conservar.
 * Nada se sobrescribe en silencio.
 */
import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import { api } from './api';
import type { Agreement } from '@/shared/types';

export interface PendingOp {
  client_op_id: string;
  action: 'create' | 'update';
  agreement_id?: number;
  version?: number;
  data: Record<string, unknown>;
  label: string;                  // texto para mostrar en la cola
  created_at: string;
  state: 'pending' | 'conflict' | 'rejected';
  server?: Agreement;             // copia del servidor si hubo conflicto
  errors?: Record<string, string[]>;
}

interface ConveniosDB extends DBSchema {
  agreements: { key: number; value: Agreement };
  queue: { key: string; value: PendingOp };
  meta: { key: string; value: string };
}

let dbPromise: Promise<IDBPDatabase<ConveniosDB>> | null = null;
function db() {
  if (typeof indexedDB === 'undefined') throw new Error('IndexedDB no disponible');
  dbPromise ??= openDB<ConveniosDB>('convenios-unlpam', 1, {
    upgrade(d) {
      d.createObjectStore('agreements', { keyPath: 'id' });
      d.createObjectStore('queue', { keyPath: 'client_op_id' });
      d.createObjectStore('meta');
    },
  });
  return dbPromise;
}

const listeners = new Set<() => void>();
export function onQueueChange(fn: () => void) { listeners.add(fn); return () => { listeners.delete(fn); }; }
const notify = () => listeners.forEach((fn) => fn());

export async function cacheAgreements(list: Agreement[]) {
  try {
    const d = await db();
    const tx = d.transaction('agreements', 'readwrite');
    await Promise.all(list.map((a) => tx.store.put(a)));
    await tx.done;
  } catch { /* la caché es opcional */ }
}

export async function cachedAgreements(): Promise<Agreement[]> {
  try { return (await (await db()).getAll('agreements')).sort((a, b) => b.updated_at.localeCompare(a.updated_at)); } catch { return []; }
}

export async function cachedAgreement(id: number): Promise<Agreement | undefined> {
  try { return await (await db()).get('agreements', id); } catch { return undefined; }
}

export async function enqueue(op: Omit<PendingOp, 'client_op_id' | 'created_at' | 'state'>) {
  const full: PendingOp = { ...op, client_op_id: crypto.randomUUID(), created_at: new Date().toISOString(), state: 'pending' };
  await (await db()).put('queue', full);
  notify();
  return full;
}

export async function getQueue(): Promise<PendingOp[]> {
  try { return (await (await db()).getAll('queue')).sort((a, b) => a.created_at.localeCompare(b.created_at)); } catch { return []; }
}

export async function removeOp(id: string) { await (await db()).delete('queue', id); notify(); }

/** Reaplica mis cambios sobre la versión actual del servidor (resolución de conflicto). */
export async function reapplyOnServerVersion(op: PendingOp) {
  if (!op.server) return;
  await (await db()).put('queue', { ...op, version: op.server.version, state: 'pending', server: undefined, errors: undefined });
  notify();
}

/** Clave para limpiar la caché local al cerrar sesión (privacidad en equipos compartidos). */
export async function clearLocalData() {
  try {
    const d = await db();
    await Promise.all([d.clear('agreements'), d.clear('queue'), d.clear('meta')]);
    notify();
  } catch { /* sin IndexedDB */ }
}

let syncing = false;

/** Envía la cola pendiente y trae los cambios del servidor. */
export async function syncNow(): Promise<{ applied: number; conflicts: number; rejected: number }> {
  if (syncing) return { applied: 0, conflicts: 0, rejected: 0 };
  syncing = true;
  try {
    const d = await db();
    const pending = (await getQueue()).filter((o) => o.state === 'pending');
    let applied = 0, conflicts = 0, rejected = 0;

    if (pending.length) {
      const res = await api.post<{ results: { client_op_id: string; status: string; agreement?: Agreement; server?: Agreement; errors?: Record<string, string[]> }[] }>(
        '/sync/push', { operations: pending.map(({ client_op_id, action, agreement_id, version, data }) => ({ client_op_id, action, agreement_id, version, data })) },
      );
      for (const r of res.results) {
        const op = pending.find((o) => o.client_op_id === r.client_op_id);
        if (!op) continue;
        if (r.status === 'applied') {
          applied++;
          await d.delete('queue', op.client_op_id);
          if (r.agreement) await d.put('agreements', r.agreement);
        } else if (r.status === 'conflict') {
          conflicts++;
          await d.put('queue', { ...op, state: 'conflict', server: r.server });
        } else {
          rejected++;
          await d.put('queue', { ...op, state: 'rejected', errors: r.errors });
        }
      }
    }

    const since = await d.get('meta', 'last_pull');
    const pull = await api.get<{ server_time: string; agreements: { data?: Agreement[] } | Agreement[] }>('/sync/pull', { since });
    const list = Array.isArray(pull.agreements) ? pull.agreements : pull.agreements.data ?? [];
    await cacheAgreements(list);
    await d.put('meta', pull.server_time, 'last_pull');

    notify();
    return { applied, conflicts, rejected };
  } finally {
    syncing = false;
  }
}
