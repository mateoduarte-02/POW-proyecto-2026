import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Crypto from 'expo-crypto';
import * as LocalAuthentication from 'expo-local-authentication';
import * as SecureStore from 'expo-secure-store';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { api, loadToken, saveToken, setUnauthorizedHandler } from './api';
import { getMfaPushToken, PushTokenError, type MfaPushStatus } from './notifications';
import { clearSignatureReminders } from './signatureReminders';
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
export type Phase = 'loading' | 'signedOut' | 'mfa' | 'needsPin' | 'locked' | 'unlocked';

const PIN_HASH = 'convenios.pin.hash';
const PIN_SALT = 'convenios.pin.salt';
const BIO = 'convenios.bio.enabled';
const MFA_EMAIL = 'convenios.mfa.email';
const MFA_PUSH_SENT = 'convenios.mfa.push-sent';
const MFA_PUSH_TOKEN = 'convenios.mfa.push-token';
const MFA_PUSH_STATUS = 'convenios.mfa.push-status';
const MFA_PUSH_DETAIL = 'convenios.mfa.push-detail';
const MAX_ATTEMPTS = 5;
const LOCK_AFTER_MS = 60_000;

interface Session {
  phase: Phase; user: User | null; units: Unit[]; attemptsLeft: number; mfaEmail: string | null; mfaPushSent: boolean;
  mfaPushStatus: MfaPushStatus; mfaPushDetail: string | null;
  bioAvailable: boolean; bioEnabled: boolean;
  login: (email: string, password: string) => Promise<void>;
  verifyMfa: (code: string) => Promise<void>;
  cancelMfa: () => Promise<void>;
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
  const [mfaEmail, setMfaEmail] = useState<string | null>(null);
  const [mfaPushSent, setMfaPushSent] = useState(false);
  const [mfaPushStatus, setMfaPushStatus] = useState<MfaPushStatus>('token_unavailable');
  const [mfaPushDetail, setMfaPushDetail] = useState<string | null>(null);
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
    await Promise.all([SecureStore.deleteItemAsync(PIN_HASH), SecureStore.deleteItemAsync(PIN_SALT), SecureStore.deleteItemAsync(BIO), SecureStore.deleteItemAsync(MFA_EMAIL), SecureStore.deleteItemAsync(MFA_PUSH_SENT), SecureStore.deleteItemAsync(MFA_PUSH_TOKEN), SecureStore.deleteItemAsync(MFA_PUSH_STATUS), SecureStore.deleteItemAsync(MFA_PUSH_DETAIL)]);
    await clearSignatureReminders();
    await AsyncStorage.multiRemove(['convenios.profile', 'convenios.cache.agreements', 'convenios.cache.dashboard', 'convenios.alerts.since']);
    setUser(null); setMfaEmail(null); setMfaPushSent(false); setMfaPushStatus('token_unavailable'); setMfaPushDetail(null); setPhase('signedOut'); setAttempts(MAX_ATTEMPTS);
  }, []);

  useEffect(() => {
    setUnauthorizedHandler(() => { saveToken(null); setPhase('signedOut'); });
    (async () => {
      const hw = (await LocalAuthentication.hasHardwareAsync()) && (await LocalAuthentication.isEnrolledAsync());
      setBioAvailable(hw);
      setBioEnabledState((await SecureStore.getItemAsync(BIO)) === '1' && hw);
      const token = await loadToken();
      if (!token) {
        const pendingEmail = await SecureStore.getItemAsync(MFA_EMAIL);
        if (pendingEmail) {
          setMfaEmail(pendingEmail);
          setMfaPushSent((await SecureStore.getItemAsync(MFA_PUSH_SENT)) === '1');
          setMfaPushStatus((await SecureStore.getItemAsync(MFA_PUSH_STATUS) as MfaPushStatus | null) ?? 'token_unavailable');
          setMfaPushDetail(await SecureStore.getItemAsync(MFA_PUSH_DETAIL));
          setPhase('mfa');
        }
        else setPhase('signedOut');
        return;
      }
      const hasPin = !!(await SecureStore.getItemAsync(PIN_HASH));
      await loadProfile();
      setPhase(hasPin ? 'locked' : 'needsPin');
    })();
  }, []);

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
    let pushToken: string | null = null;
    let tokenFailure: { status: MfaPushStatus; detail: string } | null = null;
    try {
      pushToken = await getMfaPushToken();
    } catch (error) {
      const status = error instanceof PushTokenError ? error.status : 'token_error';
      const detail = error instanceof Error ? error.message : String(error);
      console.warn('No se pudo obtener el token push de MFA.', { status, detail });
      tokenFailure = { status, detail };
    }

    const res = await api.post<{ mfa_required: true; email: string; push_sent: boolean; push_status: MfaPushStatus }>('/auth/mobile/login', {
      email, password, device_name: 'app-movil', push_token: pushToken ?? undefined,
    });
    const pushStatus = pushToken ? res.push_status : tokenFailure?.status ?? res.push_status;
    const pushDetail = tokenFailure?.detail ?? null;
    await SecureStore.setItemAsync(MFA_EMAIL, res.email);
    await SecureStore.setItemAsync(MFA_PUSH_SENT, pushStatus === 'sent' ? '1' : '0');
    await SecureStore.setItemAsync(MFA_PUSH_STATUS, pushStatus);
    if (pushDetail) await SecureStore.setItemAsync(MFA_PUSH_DETAIL, pushDetail);
    else await SecureStore.deleteItemAsync(MFA_PUSH_DETAIL);
    if (pushToken) await SecureStore.setItemAsync(MFA_PUSH_TOKEN, pushToken);
    else await SecureStore.deleteItemAsync(MFA_PUSH_TOKEN);
    setMfaEmail(res.email); setMfaPushSent(pushStatus === 'sent'); setMfaPushStatus(pushStatus); setMfaPushDetail(pushDetail); setPhase('mfa');
  }, []);

  const verifyMfa = useCallback(async (code: string) => {
    if (!mfaEmail) throw new Error('No hay un inicio de sesión pendiente.');
    const pushToken = await SecureStore.getItemAsync(MFA_PUSH_TOKEN);
    const res = await api.post<{ token: string; user: User }>('/auth/mfa/verify', {
      email: mfaEmail, code, device_name: 'app-movil', push_token: pushToken ?? undefined,
    });
    await saveToken(res.token);
    await Promise.all([SecureStore.deleteItemAsync(MFA_EMAIL), SecureStore.deleteItemAsync(MFA_PUSH_SENT), SecureStore.deleteItemAsync(MFA_PUSH_TOKEN), SecureStore.deleteItemAsync(MFA_PUSH_STATUS), SecureStore.deleteItemAsync(MFA_PUSH_DETAIL)]);
    setMfaEmail(null); setMfaPushSent(false); setMfaPushStatus('token_unavailable'); setMfaPushDetail(null); setUser(res.user);
    await loadProfile();
    setAttempts(MAX_ATTEMPTS);
    setPhase((await SecureStore.getItemAsync(PIN_HASH)) ? 'unlocked' : 'needsPin');
  }, [loadProfile, mfaEmail]);

  const cancelMfa = useCallback(async () => {
    await Promise.all([SecureStore.deleteItemAsync(MFA_EMAIL), SecureStore.deleteItemAsync(MFA_PUSH_SENT), SecureStore.deleteItemAsync(MFA_PUSH_TOKEN), SecureStore.deleteItemAsync(MFA_PUSH_STATUS), SecureStore.deleteItemAsync(MFA_PUSH_DETAIL)]);
    setMfaEmail(null); setMfaPushSent(false); setMfaPushStatus('token_unavailable'); setMfaPushDetail(null); setPhase('signedOut');
  }, []);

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

  const value = useMemo(() => ({ phase, user, units, attemptsLeft, mfaEmail, mfaPushSent, mfaPushStatus, mfaPushDetail, bioAvailable, bioEnabled, login, verifyMfa, cancelMfa, setPin, unlockWithPin, unlockWithBiometrics, setBioEnabled, lock, logout }),
    [phase, user, units, attemptsLeft, mfaEmail, mfaPushSent, mfaPushStatus, mfaPushDetail, bioAvailable, bioEnabled, login, verifyMfa, cancelMfa, setPin, unlockWithPin, unlockWithBiometrics, setBioEnabled, lock, logout]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useSession() {
  const v = useContext(Ctx);
  if (!v) throw new Error('useSession fuera de SessionProvider');
  return v;
}
