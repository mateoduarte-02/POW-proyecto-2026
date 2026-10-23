import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Crypto from 'expo-crypto';
import * as LocalAuthentication from 'expo-local-authentication';
import * as SecureStore from 'expo-secure-store';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { api, loadToken, saveToken, setUnauthorizedHandler } from './api';
import type { Unit, User } from './types';

/**
 * Mecanismos de identificación/desbloqueo implementados:
 *  1. Contraseña de la cuenta (login contra la API).
 *  2. PIN local de 4 dígitos (se guarda solo su hash SHA-256 con sal en SecureStore).
 *  3. Biometría del dispositivo (huella / rostro) cuando está disponible y la persona la activa.
 *
 * La app se bloquea al volver de segundo plano tras 60 s. Con 5 PIN incorrectos
 * se descarta la sesión y se vuelve a pedir la contraseña.
 */
export type Phase = 'loading' | 'signedOut' | 'needsPin' | 'locked' | 'unlocked';

const PIN_HASH = 'convenios.pin.hash';
const PIN_SALT = 'convenios.pin.salt';
const BIO = 'convenios.bio.enabled';
const MAX_ATTEMPTS = 5;
const LOCK_AFTER_MS = 60_000;

interface Session {
  phase: Phase; user: User | null; units: Unit[]; attemptsLeft: number;
  bioAvailable: boolean; bioEnabled: boolean;
  login: (email: string, password: string) => Promise<void>;
  setPin: (pin: string, enableBio: boolean) => Promise<void>;
  unlockWithPin: (pin: string) => Promise<boolean>;
  unlockWithBiometrics: () => Promise<boolean>;
  setBioEnabled: (v: boolean) => Promise<void>;
  lock: () => void;
  logout: () => Promise<void>;
}

const Ctx = createContext<Session | null>(null);

async function hashPin(pin: string, salt: string) {
  return Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, `${salt}:${pin}`);
}

export function SessionProvider({ children }: { children: React.ReactNode }) {
  const [phase, setPhase] = useState<Phase>('loading');
  const [user, setUser] = useState<User | null>(null);
  const [units, setUnits] = useState<Unit[]>([]);
  const [attemptsLeft, setAttempts] = useState(MAX_ATTEMPTS);
  const [bioAvailable, setBioAvailable] = useState(false);
  const [bioEnabled, setBioEnabledState] = useState(false);
  const backgroundAt = useRef<number | null>(null);

  const loadProfile = useCallback(async () => {
    try {
      const [me, u] = await Promise.all([api.get<{ user: User }>('/auth/me'), api.get<{ data: Unit[] }>('/units')]);
      setUser(me.user); setUnits(u.data);
      await AsyncStorage.setItem('convenios.profile', JSON.stringify({ user: me.user, units: u.data }));
    } catch {
      const cached = await AsyncStorage.getItem('convenios.profile');
      if (cached) { const p = JSON.parse(cached); setUser(p.user); setUnits(p.units); }
    }
  }, []);

  const logout = useCallback(async () => {
    try { await api.post('/auth/logout'); } catch { /* sin conexión */ }
    await saveToken(null);
    await Promise.all([SecureStore.deleteItemAsync(PIN_HASH), SecureStore.deleteItemAsync(PIN_SALT), SecureStore.deleteItemAsync(BIO)]);
    await AsyncStorage.multiRemove(['convenios.profile', 'convenios.cache.agreements', 'convenios.alerts.since']);
    setUser(null); setPhase('signedOut'); setAttempts(MAX_ATTEMPTS);
  }, []);

  useEffect(() => {
    setUnauthorizedHandler(() => { saveToken(null); setPhase('signedOut'); });
    (async () => {
      const hw = (await LocalAuthentication.hasHardwareAsync()) && (await LocalAuthentication.isEnrolledAsync());
      setBioAvailable(hw);
      setBioEnabledState((await SecureStore.getItemAsync(BIO)) === '1' && hw);
      const token = await loadToken();
      if (!token) { setPhase('signedOut'); return; }
      const hasPin = !!(await SecureStore.getItemAsync(PIN_HASH));
      await loadProfile();
      setPhase(hasPin ? 'locked' : 'needsPin');
    })();
  }, [loadProfile]);

  // Bloqueo al volver de segundo plano
  useEffect(() => {
    const sub = AppState.addEventListener('change', (s) => {
      if (s === 'background' || s === 'inactive') backgroundAt.current = Date.now();
      if (s === 'active' && backgroundAt.current && Date.now() - backgroundAt.current > LOCK_AFTER_MS) {
        setPhase((p) => (p === 'unlocked' ? 'locked' : p));
      }
    });
    return () => sub.remove();
  }, []);

  const login = useCallback(async (email: string, password: string) => {
    const res = await api.post<{ token: string; user: User }>('/auth/login', { email, password, device_name: 'app-movil' });
    await saveToken(res.token);
    setUser(res.user);
    await loadProfile();
    setAttempts(MAX_ATTEMPTS);
    setPhase((await SecureStore.getItemAsync(PIN_HASH)) ? 'unlocked' : 'needsPin');
  }, [loadProfile]);

  const setPin = useCallback(async (pin: string, enableBio: boolean) => {
    const salt = Crypto.randomUUID();
    await SecureStore.setItemAsync(PIN_SALT, salt);
    await SecureStore.setItemAsync(PIN_HASH, await hashPin(pin, salt));
    await SecureStore.setItemAsync(BIO, enableBio && bioAvailable ? '1' : '0');
    setBioEnabledState(enableBio && bioAvailable);
    setPhase('unlocked');
  }, [bioAvailable]);

  const unlockWithPin = useCallback(async (pin: string) => {
    const [salt, stored] = await Promise.all([SecureStore.getItemAsync(PIN_SALT), SecureStore.getItemAsync(PIN_HASH)]);
    if (salt && stored && (await hashPin(pin, salt)) === stored) {
      setAttempts(MAX_ATTEMPTS); setPhase('unlocked'); return true;
    }
    const left = attemptsLeft - 1;
    setAttempts(left);
    if (left <= 0) await logout();
    return false;
  }, [attemptsLeft, logout]);

  const unlockWithBiometrics = useCallback(async () => {
    if (!bioAvailable || !bioEnabled) return false;
    const r = await LocalAuthentication.authenticateAsync({ promptMessage: 'Desbloquear Convenios UNLPam', cancelLabel: 'Usar PIN', disableDeviceFallback: true });
    if (r.success) { setAttempts(MAX_ATTEMPTS); setPhase('unlocked'); }
    return r.success;
  }, [bioAvailable, bioEnabled]);

  const setBioEnabled = useCallback(async (v: boolean) => {
    if (v) {
      const r = await LocalAuthentication.authenticateAsync({ promptMessage: 'Confirmá para activar la biometría', cancelLabel: 'Cancelar' });
      if (!r.success) return;
    }
    await SecureStore.setItemAsync(BIO, v ? '1' : '0');
    setBioEnabledState(v);
  }, []);

  const lock = useCallback(() => setPhase((p) => (p === 'unlocked' ? 'locked' : p)), []);

  const value = useMemo(() => ({ phase, user, units, attemptsLeft, bioAvailable, bioEnabled, login, setPin, unlockWithPin, unlockWithBiometrics, setBioEnabled, lock, logout }),
    [phase, user, units, attemptsLeft, bioAvailable, bioEnabled, login, setPin, unlockWithPin, unlockWithBiometrics, setBioEnabled, lock, logout]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useSession() {
  const v = useContext(Ctx);
  if (!v) throw new Error('useSession fuera de SessionProvider');
  return v;
}
