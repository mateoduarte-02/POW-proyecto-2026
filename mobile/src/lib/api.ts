import Constants from 'expo-constants';
import * as SecureStore from 'expo-secure-store';

/**
 * Cliente de la misma API REST que usa la web.
 * El token se guarda en el almacenamiento seguro del sistema (Keychain/Keystore).
 * Emulador Android: 10.0.2.2 apunta al localhost de la computadora.
 */
export const API_URL = (process.env.EXPO_PUBLIC_API_URL ?? (Constants.expoConfig?.extra as { apiUrl?: string } | undefined)?.apiUrl ?? 'http://10.0.2.2:8000/api').replace(/\/$/, '');
const TOKEN_KEY = 'convenios.token';

export class ApiError extends Error {
  constructor(message: string, public status: number, public code?: string, public errors?: Record<string, string[]>) { super(message); }
}
export class OfflineError extends Error { constructor() { super('Sin conexión con el servidor.'); } }

let memToken: string | null = null;
let onUnauthorized: (() => void) | null = null;
export const setUnauthorizedHandler = (fn: () => void) => { onUnauthorized = fn; };

export async function loadToken() { memToken = await SecureStore.getItemAsync(TOKEN_KEY); return memToken; }
export async function saveToken(t: string | null) {
  memToken = t;
  if (t) await SecureStore.setItemAsync(TOKEN_KEY, t); else await SecureStore.deleteItemAsync(TOKEN_KEY);
}

async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
  const headers: Record<string, string> = { Accept: 'application/json' };
  if (memToken) headers.Authorization = `Bearer ${memToken}`;
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 12000);
  let res: Response;
  try {
    res = await fetch(`${API_URL}${path}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body), signal: ctrl.signal });
  } catch {
    throw new OfflineError();
  } finally { clearTimeout(timer); }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    if (res.status === 401 && path !== '/auth/login') onUnauthorized?.();
    const d = data as { message?: string; code?: string; errors?: Record<string, string[]> };
    throw new ApiError(d.message ?? `Error ${res.status}`, res.status, d.code, d.errors);
  }
  return data as T;
}

const qs = (p?: Record<string, string | number | undefined>) => {
  if (!p) return '';
  const s = Object.entries(p).filter(([, v]) => v !== undefined && v !== '').map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(String(v))}`).join('&');
  return s ? `?${s}` : '';
};

export const api = {
  get: <T>(path: string, params?: Record<string, string | number | undefined>) => request<T>('GET', path + qs(params)),
  post: <T>(path: string, body?: unknown) => request<T>('POST', path, body ?? {}),
};
