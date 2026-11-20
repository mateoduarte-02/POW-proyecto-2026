import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Crypto from 'expo-crypto';
import type { Agreement } from './types';

const QUEUE_KEY = 'convenios.sync.queue';

export type PendingOperation = {
  client_op_id: string;
  action: 'create';
  data: Record<string, unknown>;
  label: string;
  created_at: string;
  state: 'pending' | 'conflict' | 'rejected';
  server?: Agreement;
  errors?: Record<string, string[]>;
};

export async function getPendingOperations(): Promise<PendingOperation[]> {
  const stored = await AsyncStorage.getItem(QUEUE_KEY);
  if (!stored) return [];
  const parsed: unknown = JSON.parse(stored);
  if (!Array.isArray(parsed)) throw new Error('La cola local de sincronización tiene un formato inválido.');
  return parsed as PendingOperation[];
}

export async function savePendingOperations(operations: PendingOperation[]) {
  await AsyncStorage.setItem(QUEUE_KEY, JSON.stringify(operations));
}

export async function enqueueAgreement(data: Record<string, unknown>, label: string) {
  const operations = await getPendingOperations();
  const operation: PendingOperation = {
    client_op_id: Crypto.randomUUID(),
    action: 'create',
    data,
    label,
    created_at: new Date().toISOString(),
    state: 'pending',
  };
  await savePendingOperations([...operations, operation]);
}

export async function discardPendingOperation(id: string) {
  const operations = await getPendingOperations();
  await savePendingOperations(operations.filter((operation) => operation.client_op_id !== id));
}
