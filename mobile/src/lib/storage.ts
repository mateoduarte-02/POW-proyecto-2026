import AsyncStorage from '@react-native-async-storage/async-storage';
import type { Agreement } from './types';

/**
 * Persistencia local para consulta sin conexión. Se guarda solo el resumen
 * de los convenios visibles para el usuario; se borra al cerrar sesión.
 */
const KEY = 'convenios.cache.agreements';

export async function cacheAgreements(list: Agreement[]) {
  try {
    const current = await cachedAgreements();
    const map = new Map(current.map((a) => [a.id, a]));
    list.forEach((a) => map.set(a.id, { ...map.get(a.id), ...a }));
    await AsyncStorage.setItem(KEY, JSON.stringify([...map.values()]));
  } catch { /* opcional */ }
}

export async function cachedAgreements(): Promise<Agreement[]> {
  try { return JSON.parse((await AsyncStorage.getItem(KEY)) ?? '[]'); } catch { return []; }
}

export async function cachedAgreement(id: number) {
  return (await cachedAgreements()).find((a) => a.id === id);
}
