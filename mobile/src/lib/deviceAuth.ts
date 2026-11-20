import { p256 } from '@noble/curves/p256';
import * as Crypto from 'expo-crypto';
import * as SecureStore from 'expo-secure-store';

const DEVICE_ID = 'convenios.device.id';
const BIOMETRIC_PRIVATE_KEY = (userId: number) => `convenios.device.biometric-key.${userId}`;
const LEGACY_BIOMETRIC_PRIVATE_KEY = 'convenios.device.biometric-key';
const BIOMETRIC_KEY_OPTIONS: SecureStore.SecureStoreOptions = {
  requireAuthentication: true,
  authenticationPrompt: 'Verificá tu identidad para ingresar',
};

function toHex(bytes: Uint8Array): string {
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
}

function fromHex(value: string): Uint8Array {
  return Uint8Array.from(value.match(/.{2}/g) ?? [], (byte) => Number.parseInt(byte, 16));
}

export async function getDeviceId(): Promise<string> {
  const existing = await SecureStore.getItemAsync(DEVICE_ID);
  if (existing) return existing;
  const deviceId = Crypto.randomUUID();
  await SecureStore.setItemAsync(DEVICE_ID, deviceId);
  return deviceId;
}

export async function registerBiometricKey(userId: number): Promise<string> {
  let privateKey: Uint8Array;
  do {
    privateKey = await Crypto.getRandomBytesAsync(32);
  } while (!p256.utils.isValidPrivateKey(privateKey));
  const publicKey = p256.getPublicKey(privateKey, false);
  await SecureStore.setItemAsync(BIOMETRIC_PRIVATE_KEY(userId), toHex(privateKey), BIOMETRIC_KEY_OPTIONS);
  return toHex(publicKey);
}

export async function clearBiometricKey(userId: number): Promise<void> {
  await SecureStore.deleteItemAsync(BIOMETRIC_PRIVATE_KEY(userId), BIOMETRIC_KEY_OPTIONS);
}

export async function signDeviceChallenge(challengeId: string, nonce: string, userId: number): Promise<string> {
  const keyName = BIOMETRIC_PRIVATE_KEY(userId);
  let privateKeyHex = await SecureStore.getItemAsync(keyName, BIOMETRIC_KEY_OPTIONS);
  if (!privateKeyHex) {
    privateKeyHex = await SecureStore.getItemAsync(LEGACY_BIOMETRIC_PRIVATE_KEY, BIOMETRIC_KEY_OPTIONS);
  }
  if (!privateKeyHex) throw new Error('No hay una biometría vinculada a este teléfono. Ingresá con otro método y volvé a configurarla.');
  const messageDigest = await Crypto.digestStringAsync(
    Crypto.CryptoDigestAlgorithm.SHA256,
    `${challengeId}:${nonce}`,
    { encoding: Crypto.CryptoEncoding.HEX },
  );
  return toHex(p256.sign(fromHex(messageDigest), fromHex(privateKeyHex)).toDERRawBytes());
}
