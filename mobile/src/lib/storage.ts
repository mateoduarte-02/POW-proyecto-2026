import AsyncStorage from '@react-native-async-storage/async-storage';
import type { Agreement, Dashboard } from './types';

/**
 * Persistencia local para consulta sin conexión. Se guarda solo el resumen
 * de los convenios visibles para el usuario; se borra al cerrar sesión.
 */
const KEY = 'convenios.cache.agreements';
const DASHBOARD_KEY = 'convenios.cache.dashboard';

export async function cacheAgreements(list: Agreement[], required = false) {
  try {
    const current = await cachedAgreements();
    const map = new Map(current.map((a) => [a.id, a]));
    list.forEach((a) => map.set(a.id, { ...map.get(a.id), ...a }));
    await AsyncStorage.setItem(KEY, JSON.stringify([...map.values()]));
  } catch (error) {
    if (required) throw error;
  }
}

export async function cachedAgreements(): Promise<Agreement[]> {
  try { return JSON.parse((await AsyncStorage.getItem(KEY)) ?? '[]'); } catch { return []; }
}

export async function cachedAgreement(id: number) {
  return (await cachedAgreements()).find((a) => a.id === id);
}

export async function cacheDashboard(dashboard: Dashboard) {
  try {
    await AsyncStorage.setItem(DASHBOARD_KEY, JSON.stringify(dashboard));
    await cacheAgreements([...dashboard.upcoming, ...dashboard.expired_list, ...dashboard.pending_signatures, ...dashboard.recent_movements.map((m) => m.agreement)]);
  } catch (error) {
    console.warn('No se pudo guardar la copia local del inicio.', error);
  }
}

export async function cachedDashboard(): Promise<Dashboard | null> {
  try {
    const value = await AsyncStorage.getItem(DASHBOARD_KEY);
    return value ? JSON.parse(value) as Dashboard : null;
  } catch {
    console.warn('No se pudo leer la copia local del inicio.');
    return null;
  }
}
