/**
 * Cliente HTTP de la API REST.
 *
 * Seguridad: se usa un token Bearer guardado en sessionStorage (se borra al
 * cerrar la pestaña). No se usan cookies, por lo que un sitio de terceros no
 * puede disparar peticiones autenticadas (protección equivalente a CSRF).
 */
export const API_URL = (process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:8000/api').replace(/\/$/, '');
const TOKEN_KEY = 'convenios.token';

export class ApiError extends Error {
  constructor(
    message: string,
    public status: number,
    public code?: string,
    public errors?: Record<string, string[]>,
    public body?: unknown,
  ) { super(message); }

  /** Primer mensaje de validación de un campo, si existe. */
  field(name: string): string | undefined { return this.errors?.[name]?.[0]; }
}

/** Error de red (sin conexión o servidor caído). */
export class OfflineError extends Error {
  constructor() { super('Sin conexión con el servidor.'); }
}

export function getToken(): string | null {
  if (typeof window === 'undefined') return null;
  try { return sessionStorage.getItem(TOKEN_KEY); } catch { return null; }
}
export function setToken(t: string | null) {
  try { if (t) sessionStorage.setItem(TOKEN_KEY, t); else sessionStorage.removeItem(TOKEN_KEY); } catch { /* sin storage */ }
}

let onUnauthorized: (() => void) | null = null;
export function setUnauthorizedHandler(fn: () => void) { onUnauthorized = fn; }

type Query = Record<string, string | number | boolean | undefined | null | (string | number)[]>;

export function qs(params?: Query): string {
  if (!params) return '';
  const sp = new URLSearchParams();
  Object.entries(params).forEach(([k, v]) => {
    if (v === undefined || v === null || v === '') return;
    if (Array.isArray(v)) v.forEach((x) => sp.append(`${k}[]`, String(x)));
    else sp.set(k, String(v));
  });
  const s = sp.toString();
  return s ? `?${s}` : '';
}

async function request<T>(method: string, path: string, body?: unknown, init?: RequestInit): Promise<T> {
  const headers: Record<string, string> = { Accept: 'application/json' };
  const token = getToken();
  if (token) headers.Authorization = `Bearer ${token}`;
  const isForm = typeof FormData !== 'undefined' && body instanceof FormData;
  if (body !== undefined && !isForm) headers['Content-Type'] = 'application/json';

  let res: Response;
  try {
    res = await fetch(`${API_URL}${path}`, {
      method, headers, body: body === undefined ? undefined : isForm ? (body as FormData) : JSON.stringify(body), ...init,
    });
  } catch {
    throw new OfflineError();
  }

  if (res.status === 204) return undefined as T;
  const data = await res.json().catch(() => ({}));

  if (!res.ok) {
    if (res.status === 401 && path !== '/auth/login') onUnauthorized?.();
    const d = data as { message?: string; code?: string; errors?: Record<string, string[]> };
    throw new ApiError(d.message ?? `Error ${res.status}`, res.status, d.code, d.errors, data);
  }
  return data as T;
}

export const api = {
  get: <T>(path: string, params?: Query) => request<T>('GET', path + qs(params)),
  post: <T>(path: string, body?: unknown) => request<T>('POST', path, body ?? {}),
  put: <T>(path: string, body?: unknown) => request<T>('PUT', path, body),
  patch: <T>(path: string, body?: unknown) => request<T>('PATCH', path, body),
  del: <T>(path: string) => request<T>('DELETE', path),
  upload: <T>(path: string, form: FormData) => request<T>('POST', path, form),
};

/** Descarga autenticada de un archivo (PDF o CSV) sin exponer el token en la URL. */
export async function downloadFile(path: string, fallbackName: string): Promise<void> {
  const token = getToken();
  let res: Response;
  try {
    res = await fetch(path.startsWith('http') ? path : `${API_URL}${path}`, { headers: { Authorization: `Bearer ${token}`, Accept: '*/*' } });
  } catch { throw new OfflineError(); }
  if (!res.ok) {
    const d = await res.json().catch(() => ({}));
    throw new ApiError((d as { message?: string }).message ?? 'No se pudo descargar.', res.status);
  }
  const blob = await res.blob();
  const cd = res.headers.get('Content-Disposition') ?? '';
  const match = /filename="?([^";]+)"?/i.exec(cd);
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = match?.[1] ?? fallbackName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}
