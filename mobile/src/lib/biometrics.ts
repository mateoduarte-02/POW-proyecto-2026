import * as LocalAuthentication from 'expo-local-authentication';

export async function verifyBiometricIdentity(promptMessage: string): Promise<void> {
  const hasHardware = await LocalAuthentication.hasHardwareAsync();
  const isEnrolled = hasHardware && await LocalAuthentication.isEnrolledAsync();
  if (!hasHardware || !isEnrolled) {
    throw new Error('Configurá una huella o reconocimiento facial en este teléfono para continuar.');
  }

  const result = await LocalAuthentication.authenticateAsync({
    promptMessage,
    cancelLabel: 'Cancelar',
    disableDeviceFallback: true,
  });
  if (!result.success) {
    throw new Error(result.error === 'user_cancel' || result.error === 'app_cancel'
      ? 'Se canceló la verificación biométrica.'
      : 'No se pudo verificar tu identidad.');
  }
}
