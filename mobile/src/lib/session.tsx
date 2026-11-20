import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Crypto from 'expo-crypto';
import * as LocalAuthentication from 'expo-local-authentication';
import * as SecureStore from 'expo-secure-store';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { api, ApiError, downloadAuthenticatedFile, loadToken, saveToken, setUnauthorizedHandler } from './api';
import { clearBiometricKey, getDeviceId, registerBiometricKey, signDeviceChallenge } from './deviceAuth';
import { getMfaPushToken, PushTokenError, type MfaPushStatus } from './notifications';
import { clearSignatureReminders } from './signatureReminders';
import type { Profile, Unit, User } from './types';

/**
 * Mecanismos de identificación/desbloqueo implementados:
 *  1. Contraseña de la cuenta (login contra la API).
 *  2. PIN local de 4 dígitos (se guarda solo su hash SHA-256 con sal en SecureStore).
 *  3. Biometría del dispositivo (huella / rostro) cuando está disponible y la persona la activa.
 *
 * La app se bloquea al volver de segundo plano tras 60 s. Con 5 PIN incorrectos
 * se descarta la sesión y se vuelve a pedir la contraseña.
 */
export type Phase = 'loading' | 'signedOut' | 'mfa' | 'chooseMethod' | 'needsPin' | 'locked' | 'unlocked';
export type LoginMethod = 'push' | 'pin' | 'biometric';

const PIN_HASH = 'convenios.pin.hash';
const PIN_SALT = 'convenios.pin.salt';
const BIO = 'convenios.bio.enabled';
const ACTIVE_ACCOUNT_ID = 'convenios.active-account-id';
const MFA_EMAIL = 'convenios.mfa.email';
const MFA_PUSH_SENT = 'convenios.mfa.push-sent';
const MFA_PUSH_TOKEN = 'convenios.mfa.push-token';
const MFA_PUSH_STATUS = 'convenios.mfa.push-status';
const MFA_PUSH_DETAIL = 'convenios.mfa.push-detail';
const LOGIN_CHALLENGE = 'convenios.login.challenge';
const MAX_ATTEMPTS = 5;
const LOCK_AFTER_MS = 60_000;

function accountStorageKey(key: string, userId: number): string {
  return `${key}.${userId}`;
}

function isExpiredLoginChallenge(error: unknown): boolean {
  return error instanceof ApiError && error.status === 422 && error.message.includes('El inicio venció o ya no es válido.');
}

async function migrateLegacyLocalAuth(userId: number): Promise<void> {
  for (const key of [PIN_HASH, PIN_SALT, BIO]) {
    const scopedKey = accountStorageKey(key, userId);
    if (await SecureStore.getItemAsync(scopedKey)) continue;
    const legacyValue = await SecureStore.getItemAsync(key);
    if (legacyValue) {
      await SecureStore.setItemAsync(scopedKey, legacyValue);
      await SecureStore.deleteItemAsync(key);
    }
  }
}

async function clearLegacyLocalAuth(): Promise<void> {
  await Promise.all([SecureStore.deleteItemAsync(PIN_HASH), SecureStore.deleteItemAsync(PIN_SALT), SecureStore.deleteItemAsync(BIO)]);
}

interface Session {
  phase: Phase; user: User | null; units: Unit[]; profilePhotoUri: string | null; setProfilePhotoUri: (uri: string | null) => void; attemptsLeft: number; mfaEmail: string | null; mfaPushSent: boolean;
  mfaPushStatus: MfaPushStatus; mfaPushDetail: string | null;
  loginChallengeId: string | null; loginChallengeNonce: string | null; loginAccountId: number | null; loginMethods: LoginMethod[]; loginPushSent: boolean;
  bioAvailable: boolean; bioEnabled: boolean;
  login: (email: string, password: string) => Promise<void>;
  verifyMfa: (code: string) => Promise<void>;
  cancelMfa: () => Promise<void>;
  startPushLogin: () => Promise<void>;
  verifyDeviceLogin: (method: LoginMethod, credential?: string) => Promise<void>;
  cancelDeviceLogin: () => Promise<void>;
  setPin: (pin: string, enableBio: boolean) => Promise<void>;
  unlockWithPin: (pin: string) => Promise<boolean>;
  unlockWithBiometrics: () => Promise<boolean>;
  setBioEnabled: (v: boolean) => Promise<boolean>;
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
  const [accountId, setAccountId] = useState<number | null>(null);
  const [units, setUnits] = useState<Unit[]>([]);
  const [profilePhotoUri, setProfilePhotoUriState] = useState<string | null>(null);
  const profilePhotoOwnerId = useRef<number | null>(null);
  const profilePhotoUriRef = useRef<string | null>(null);
  const [mfaEmail, setMfaEmail] = useState<string | null>(null);
  const [mfaPushSent, setMfaPushSent] = useState(false);
  const [mfaPushStatus, setMfaPushStatus] = useState<MfaPushStatus>('token_unavailable');
  const [mfaPushDetail, setMfaPushDetail] = useState<string | null>(null);
  const [loginChallengeId, setLoginChallengeId] = useState<string | null>(null);
  const [loginChallengeNonce, setLoginChallengeNonce] = useState<string | null>(null);
  const [loginAccountId, setLoginAccountId] = useState<number | null>(null);
  const [loginMethods, setLoginMethods] = useState<LoginMethod[]>([]);
  const [loginPushSent, setLoginPushSent] = useState(false);
  const [attemptsLeft, setAttempts] = useState(MAX_ATTEMPTS);
  const [bioAvailable, setBioAvailable] = useState(false);
  const [bioEnabled, setBioEnabledState] = useState(false);
  const backgroundAt = useRef<number | null>(null);

  const setProfilePhotoUri = useCallback((uri: string | null) => {
    profilePhotoUriRef.current = uri;
    setProfilePhotoUriState(uri);
  }, []);

  const loadProfile = useCallback(async (): Promise<User | null> => {
    try {
      const [me, u] = await Promise.all([api.get<{ user: User }>('/auth/me'), api.get<{ data: Unit[] }>('/units')]);
      setUser(me.user); setUnits(u.data);
      let nextPhotoUri = profilePhotoOwnerId.current === me.user.id ? profilePhotoUriRef.current : null;
      try {
        const profile = await api.get<{ data: Profile }>('/profile');
        if (profile.data.photo_url) {
          nextPhotoUri = await downloadAuthenticatedFile(
            '/profile/photo',
            `profile-${me.user.id}.${profile.data.photo_extension ?? 'jpg'}`,
          );
        } else {
          nextPhotoUri = null;
        }
      } catch (error) {
        console.warn('No se pudo cargar la miniatura del perfil.', error);
      }
      profilePhotoOwnerId.current = me.user.id;
      setProfilePhotoUri(nextPhotoUri);
      await AsyncStorage.setItem('convenios.profile', JSON.stringify({ user: me.user, units: u.data, profilePhotoUri: nextPhotoUri }));
      return me.user;
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) {
        await SecureStore.deleteItemAsync(ACTIVE_ACCOUNT_ID);
        profilePhotoOwnerId.current = null;
        setProfilePhotoUri(null);
        return null;
      }
      const cached = await AsyncStorage.getItem('convenios.profile');
      if (cached) {
        const p = JSON.parse(cached) as { user: User; units: Unit[]; profilePhotoUri?: string | null };
        setUser(p.user); setUnits(p.units);
        profilePhotoOwnerId.current = p.user.id;
        setProfilePhotoUri(p.profilePhotoUri ?? null);
        return p.user;
      }
      return null;
    }
  }, [setProfilePhotoUri]);

  const activateAccount = useCallback(async (userId: number, nextUser?: User, migrateLegacy = false) => {
    if (profilePhotoOwnerId.current !== userId) setProfilePhotoUri(null);
    profilePhotoOwnerId.current = userId;
    setAccountId(userId);
    if (nextUser) setUser(nextUser);
    await SecureStore.setItemAsync(ACTIVE_ACCOUNT_ID, String(userId));
    if (migrateLegacy) await migrateLegacyLocalAuth(userId);
    else await clearLegacyLocalAuth();
    setBioEnabledState((await SecureStore.getItemAsync(accountStorageKey(BIO, userId))) === '1');
  }, [setProfilePhotoUri]);

  const logout = useCallback(async () => {
    try { await api.post('/auth/logout'); } catch { /* sin conexión */ }
    await saveToken(null);
    await Promise.all([SecureStore.deleteItemAsync(ACTIVE_ACCOUNT_ID), SecureStore.deleteItemAsync(MFA_EMAIL), SecureStore.deleteItemAsync(MFA_PUSH_SENT), SecureStore.deleteItemAsync(MFA_PUSH_TOKEN), SecureStore.deleteItemAsync(MFA_PUSH_STATUS), SecureStore.deleteItemAsync(MFA_PUSH_DETAIL), SecureStore.deleteItemAsync(LOGIN_CHALLENGE)]);
    await clearSignatureReminders();
    await AsyncStorage.multiRemove(['convenios.profile', 'convenios.cache.agreements', 'convenios.cache.dashboard', 'convenios.alerts.since', 'convenios.sync.last', 'convenios.sync.queue']);
    profilePhotoOwnerId.current = null;
    setProfilePhotoUri(null);
    setUser(null); setAccountId(null); setMfaEmail(null); setMfaPushSent(false); setMfaPushStatus('token_unavailable'); setMfaPushDetail(null);
    setLoginChallengeId(null); setLoginChallengeNonce(null); setLoginAccountId(null); setLoginMethods([]); setLoginPushSent(false);
    setBioEnabledState(false); setPhase('signedOut'); setAttempts(MAX_ATTEMPTS);
  }, [setProfilePhotoUri]);

  useEffect(() => {
    setUnauthorizedHandler(() => {
      void saveToken(null);
      void SecureStore.deleteItemAsync(ACTIVE_ACCOUNT_ID);
      profilePhotoOwnerId.current = null;
      setProfilePhotoUri(null);
      setUser(null); setAccountId(null); setBioEnabledState(false); setPhase('signedOut');
    });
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
        } else {
          await SecureStore.deleteItemAsync(LOGIN_CHALLENGE);
          setLoginChallengeId(null); setLoginChallengeNonce(null); setLoginAccountId(null); setLoginMethods([]); setLoginPushSent(false);
          setPhase('signedOut');
        }
        return;
      }
      const profileUser = await loadProfile();
      const storedAccountId = Number(await SecureStore.getItemAsync(ACTIVE_ACCOUNT_ID));
      const validStoredAccountId = Number.isSafeInteger(storedAccountId) && storedAccountId > 0 ? storedAccountId : null;
      const currentAccountId = validStoredAccountId ?? profileUser?.id ?? null;
      if (currentAccountId === null) {
        setPhase('signedOut');
        return;
      }
      const activeProfile = profileUser?.id === currentAccountId ? profileUser : undefined;
      if (!activeProfile) {
        setUser(null);
        setUnits([]);
      }
      const canMigrateLegacy = activeProfile !== undefined || (profileUser === null && validStoredAccountId === currentAccountId);
      await activateAccount(currentAccountId, activeProfile, canMigrateLegacy);
      const hasPin = !!(await SecureStore.getItemAsync(accountStorageKey(PIN_HASH, currentAccountId)));
      setPhase(hasPin ? 'locked' : 'needsPin');
    })();
  }, [activateAccount, loadProfile, setProfilePhotoUri]);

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
    await SecureStore.deleteItemAsync(LOGIN_CHALLENGE);
    const deviceId = await getDeviceId();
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

    const res = await api.post<{
      mfa_required?: true;
      email?: string;
      push_sent?: boolean;
      push_status?: MfaPushStatus;
      challenge_required?: true;
      challenge_id?: string;
      nonce?: string;
      expires_at?: string;
      user_id?: number;
      methods?: LoginMethod[];
    }>('/auth/mobile/login', {
      email, password, device_name: 'app-movil', device_id: deviceId, push_token: pushToken ?? undefined,
    });
    if (res.challenge_required && res.challenge_id && res.nonce && res.expires_at && res.methods) {
      if (!res.user_id) throw new Error('El servidor no indicó a qué cuenta pertenece el desafío.');
      const pending = { challengeId: res.challenge_id, nonce: res.nonce, userId: res.user_id, expiresAt: res.expires_at, methods: res.methods };
      await SecureStore.setItemAsync(LOGIN_CHALLENGE, JSON.stringify(pending));
      setLoginChallengeId(pending.challengeId); setLoginChallengeNonce(pending.nonce);
      setLoginAccountId(pending.userId); setLoginMethods(pending.methods); setLoginPushSent(false); setPhase('chooseMethod');
      return;
    }
    const emailForMfa = res.email;
    if (!res.mfa_required || !emailForMfa) throw new Error('El servidor no devolvió un método de verificación válido.');
    const pushStatus = pushToken
      ? res.push_status ?? 'token_unavailable'
      : tokenFailure?.status ?? res.push_status ?? 'token_unavailable';
    const pushDetail = tokenFailure?.detail ?? null;
    await SecureStore.setItemAsync(MFA_EMAIL, emailForMfa);
    await SecureStore.setItemAsync(MFA_PUSH_SENT, pushStatus === 'sent' ? '1' : '0');
    await SecureStore.setItemAsync(MFA_PUSH_STATUS, pushStatus);
    if (pushDetail) await SecureStore.setItemAsync(MFA_PUSH_DETAIL, pushDetail);
    else await SecureStore.deleteItemAsync(MFA_PUSH_DETAIL);
    if (pushToken) await SecureStore.setItemAsync(MFA_PUSH_TOKEN, pushToken);
    else await SecureStore.deleteItemAsync(MFA_PUSH_TOKEN);
    setMfaEmail(emailForMfa); setMfaPushSent(pushStatus === 'sent'); setMfaPushStatus(pushStatus); setMfaPushDetail(pushDetail); setPhase('mfa');
  }, []);

  const verifyMfa = useCallback(async (code: string) => {
    if (!mfaEmail) throw new Error('No hay un inicio de sesión pendiente.');
    const pushToken = await SecureStore.getItemAsync(MFA_PUSH_TOKEN);
    const res = await api.post<{ token: string; user: User; device_setup_required: boolean }>('/auth/mfa/verify', {
      email: mfaEmail, code, device_id: await getDeviceId(), device_name: 'app-movil', push_token: pushToken ?? undefined,
    });
    await saveToken(res.token);
    await Promise.all([SecureStore.deleteItemAsync(MFA_EMAIL), SecureStore.deleteItemAsync(MFA_PUSH_SENT), SecureStore.deleteItemAsync(MFA_PUSH_TOKEN), SecureStore.deleteItemAsync(MFA_PUSH_STATUS), SecureStore.deleteItemAsync(MFA_PUSH_DETAIL), SecureStore.deleteItemAsync(LOGIN_CHALLENGE)]);
    setMfaEmail(null); setMfaPushSent(false); setMfaPushStatus('token_unavailable'); setMfaPushDetail(null);
    await activateAccount(res.user.id, res.user);
    await loadProfile();
    setAttempts(MAX_ATTEMPTS);
    setPhase(res.device_setup_required ? 'needsPin' : (await SecureStore.getItemAsync(accountStorageKey(PIN_HASH, res.user.id))) ? 'unlocked' : 'needsPin');
  }, [activateAccount, loadProfile, mfaEmail]);

  const cancelMfa = useCallback(async () => {
    await Promise.all([SecureStore.deleteItemAsync(MFA_EMAIL), SecureStore.deleteItemAsync(MFA_PUSH_SENT), SecureStore.deleteItemAsync(MFA_PUSH_TOKEN), SecureStore.deleteItemAsync(MFA_PUSH_STATUS), SecureStore.deleteItemAsync(MFA_PUSH_DETAIL), SecureStore.deleteItemAsync(LOGIN_CHALLENGE)]);
    setMfaEmail(null); setMfaPushSent(false); setMfaPushStatus('token_unavailable'); setMfaPushDetail(null); setPhase('signedOut');
  }, []);

  const startPushLogin = useCallback(async () => {
    if (!loginChallengeId) {
      await SecureStore.deleteItemAsync(LOGIN_CHALLENGE);
      setLoginChallengeNonce(null); setLoginAccountId(null); setLoginMethods([]); setLoginPushSent(false); setPhase('signedOut');
      throw new Error('El desafío de inicio no está disponible. Ingresá nuevamente.');
    }
    try {
      await api.post('/auth/mobile/login/push', { challenge_id: loginChallengeId });
      setLoginPushSent(true);
    } catch (error) {
      if (isExpiredLoginChallenge(error)) {
        await SecureStore.deleteItemAsync(LOGIN_CHALLENGE);
        setLoginChallengeId(null); setLoginChallengeNonce(null); setLoginAccountId(null); setLoginMethods([]); setLoginPushSent(false); setPhase('signedOut');
      }
      throw error;
    }
  }, [loginChallengeId]);

  const verifyDeviceLogin = useCallback(async (method: LoginMethod, credential?: string) => {
    if (!loginChallengeId || !loginChallengeNonce) {
      await SecureStore.deleteItemAsync(LOGIN_CHALLENGE);
      setLoginChallengeId(null); setLoginChallengeNonce(null); setLoginAccountId(null); setLoginMethods([]); setLoginPushSent(false); setPhase('signedOut');
      throw new Error('El desafío de inicio no está disponible. Ingresá nuevamente.');
    }
    let payload: Record<string, string> = { challenge_id: loginChallengeId, method, device_name: 'app-movil' };
    if (method === 'pin') payload.pin = credential ?? '';
    if (method === 'push') payload.code = credential ?? '';
    if (method === 'biometric') {
      if (!loginAccountId) {
        await SecureStore.deleteItemAsync(LOGIN_CHALLENGE);
        setLoginChallengeId(null); setLoginChallengeNonce(null); setLoginAccountId(null); setLoginMethods([]); setLoginPushSent(false); setPhase('signedOut');
        throw new Error('El desafío no identifica la cuenta. Ingresá nuevamente.');
      }
      payload.signature = await signDeviceChallenge(loginChallengeId, loginChallengeNonce, loginAccountId);
    }
    let res: { token: string; user: User; device_setup_required: boolean };
    try {
      res = await api.post<{ token: string; user: User; device_setup_required: boolean }>('/auth/mobile/login/verify', payload);
    } catch (error) {
      if (isExpiredLoginChallenge(error)) {
        await SecureStore.deleteItemAsync(LOGIN_CHALLENGE);
        setLoginChallengeId(null); setLoginChallengeNonce(null); setLoginAccountId(null); setLoginMethods([]); setLoginPushSent(false); setPhase('signedOut');
      }
      throw error;
    }
    await saveToken(res.token);
    await SecureStore.deleteItemAsync(LOGIN_CHALLENGE);
    setLoginChallengeId(null); setLoginChallengeNonce(null); setLoginAccountId(null); setLoginMethods([]); setLoginPushSent(false);
    if (method === 'biometric') {
      await SecureStore.setItemAsync(accountStorageKey(BIO, res.user.id), '1');
    }
    await activateAccount(res.user.id, res.user);
    await loadProfile();
    setAttempts(MAX_ATTEMPTS);
    setPhase(res.device_setup_required ? 'needsPin' : 'unlocked');
  }, [activateAccount, loadProfile, loginAccountId, loginChallengeId, loginChallengeNonce]);

  const cancelDeviceLogin = useCallback(async () => {
    await SecureStore.deleteItemAsync(LOGIN_CHALLENGE);
    setLoginChallengeId(null); setLoginChallengeNonce(null); setLoginAccountId(null); setLoginMethods([]); setLoginPushSent(false); setPhase('signedOut');
  }, []);

  const setPin = useCallback(async (pin: string, enableBio: boolean) => {
    if (accountId === null) throw new Error('No hay una cuenta activa para configurar la seguridad.');
    const salt = Crypto.randomUUID();
    const biometricPublicKey = enableBio && bioAvailable ? await registerBiometricKey(accountId) : null;
    await api.put('/auth/devices/credentials', {
      device_id: await getDeviceId(),
      pin,
      biometric_public_key: biometricPublicKey,
    });
    await SecureStore.setItemAsync(accountStorageKey(PIN_SALT, accountId), salt);
    await SecureStore.setItemAsync(accountStorageKey(PIN_HASH, accountId), await hashPin(pin, salt));
    await SecureStore.setItemAsync(accountStorageKey(BIO, accountId), enableBio && bioAvailable ? '1' : '0');
    setBioEnabledState(enableBio && bioAvailable);
    setPhase('unlocked');
  }, [accountId, bioAvailable]);

  const unlockWithPin = useCallback(async (pin: string) => {
    if (accountId === null) return false;
    const [salt, stored] = await Promise.all([
      SecureStore.getItemAsync(accountStorageKey(PIN_SALT, accountId)),
      SecureStore.getItemAsync(accountStorageKey(PIN_HASH, accountId)),
    ]);
    if (salt && stored && (await hashPin(pin, salt)) === stored) {
      setAttempts(MAX_ATTEMPTS); setPhase('unlocked'); return true;
    }
    const left = attemptsLeft - 1;
    setAttempts(left);
    if (left <= 0) await logout();
    return false;
  }, [accountId, attemptsLeft, logout]);

  const unlockWithBiometrics = useCallback(async () => {
    if (!bioAvailable || !bioEnabled) return false;
    const r = await LocalAuthentication.authenticateAsync({ promptMessage: 'Desbloquear Convenios UNLPam', cancelLabel: 'Usar PIN', disableDeviceFallback: true });
    if (r.success) { setAttempts(MAX_ATTEMPTS); setPhase('unlocked'); }
    return r.success;
  }, [bioAvailable, bioEnabled]);

  const setBioEnabled = useCallback(async (v: boolean) => {
    if (accountId === null) throw new Error('No hay una cuenta activa para configurar la biometría.');
    if (v) {
      const r = await LocalAuthentication.authenticateAsync({ promptMessage: 'Confirmá para activar la biometría', cancelLabel: 'Cancelar' });
      if (!r.success) return false;
      try {
        const key = await registerBiometricKey(accountId);
        await api.put('/auth/devices/credentials', { device_id: await getDeviceId(), biometric_public_key: key });
      } catch (error) {
        await clearBiometricKey(accountId).catch(() => {});
        throw error;
      }
    } else {
      const r = await LocalAuthentication.authenticateAsync({ promptMessage: 'Confirmá para desactivar la biometría', cancelLabel: 'Cancelar' });
      if (!r.success) return false;
      await api.put('/auth/devices/credentials', { device_id: await getDeviceId(), biometric_public_key: null });
    }
    await SecureStore.setItemAsync(accountStorageKey(BIO, accountId), v ? '1' : '0');
    setBioEnabledState(v);
    if (!v) await clearBiometricKey(accountId);
    return true;
  }, [accountId]);

  const lock = useCallback(() => setPhase((p) => (p === 'unlocked' ? 'locked' : p)), []);

  const value = useMemo(() => ({
    phase, user, units, profilePhotoUri, setProfilePhotoUri, attemptsLeft, mfaEmail, mfaPushSent, mfaPushStatus, mfaPushDetail,
    loginChallengeId, loginChallengeNonce, loginAccountId, loginMethods, loginPushSent, bioAvailable, bioEnabled,
    login, verifyMfa, cancelMfa, startPushLogin, verifyDeviceLogin, cancelDeviceLogin, setPin,
    unlockWithPin, unlockWithBiometrics, setBioEnabled, lock, logout,
  }), [
    phase, user, units, profilePhotoUri, setProfilePhotoUri, attemptsLeft, mfaEmail, mfaPushSent, mfaPushStatus, mfaPushDetail,
    loginChallengeId, loginChallengeNonce, loginAccountId, loginMethods, loginPushSent, bioAvailable, bioEnabled,
    login, verifyMfa, cancelMfa, startPushLogin, verifyDeviceLogin, cancelDeviceLogin, setPin,
    unlockWithPin, unlockWithBiometrics, setBioEnabled, lock, logout,
  ]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useSession() {
  const v = useContext(Ctx);
  if (!v) throw new Error('useSession fuera de SessionProvider');
  return v;
}
