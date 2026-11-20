import { useState } from 'react';
import { KeyboardAvoidingView, Platform, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AppText } from '@/components/atoms/AppText';
import { Button } from '@/components/atoms/Button';
import { Banner } from '@/components/molecules/Banner';
import { ApiError, OfflineError } from '@/lib/api';
import { useSession } from '@/lib/session';
import { useTheme } from '@/lib/theme';

export default function MfaScreen() {
  const { mfaEmail, mfaPushStatus, mfaPushDetail, verifyMfa, cancelMfa } = useSession();
  const { c, fontScale } = useTheme();
  const insets = useSafeAreaInsets();
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async () => {
    if (!/^\d{6}$/.test(code)) { setError('Ingresá el código de 6 dígitos.'); return; }
    setError(null);
    setBusy(true);
    try { await verifyMfa(code); }
    catch (e) {
      setError(e instanceof OfflineError ? e.message : e instanceof ApiError ? e.message : 'No se pudo verificar el código.');
      setCode('');
    } finally { setBusy(false); }
  };

  const input = {
    height: 54, borderWidth: 1, borderColor: c.line2, borderRadius: 8, paddingHorizontal: 12,
    color: c.ink, backgroundColor: c.surface, fontSize: 24 * fontScale, letterSpacing: 8 * fontScale, textAlign: 'center' as const,
  };

  const pushStatusMessage: Record<typeof mfaPushStatus, string> = {
    sent: '',
    device_not_registered: 'Este token de teléfono no está registrado en el backend. Verificá el código del correo en este dispositivo para registrarlo; si ya lo hiciste, el token de esta instalación cambió.',
    token_unavailable: 'La app no proporcionó un token push. Revisá el permiso de notificaciones y la configuración del proyecto EAS.',
    permission_denied: 'El permiso de notificaciones está desactivado para esta app. Habilitalo en Ajustes de Android.',
    project_not_configured: 'La app instalada no tiene un ID de proyecto EAS. Reinstalá un build generado con la configuración actual.',
    native_module_unavailable: 'El build instalado no incluye el módulo nativo de notificaciones actualizado. Generá e instalá un nuevo development build.',
    token_error: 'La app no pudo obtener un token de Expo Push. El detalle del error está debajo.',
    provider_rejected: 'El backend recibió el token, pero Expo rechazó el envío. Revisá el nuevo error de Expo en el log del backend.',
    provider_unavailable: 'El backend no pudo conectarse con Expo Push. Revisá la conexión a Internet y el log del backend.',
  };

  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: c.bg }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <View style={{ flex: 1, padding: 24, paddingTop: insets.top + 32, paddingBottom: insets.bottom + 24, gap: 20 }}>
        <View style={{ gap: 8 }}>
          <AppText variant="display" accessibilityRole="header">Verificá tu identidad</AppText>
          <AppText variant="body">Ingresá el código enviado a {mfaEmail ?? 'tu correo'}. Es necesario para vincular este teléfono la primera vez o al cambiar de dispositivo. Después vas a poder elegir Push, PIN o biometría en cada ingreso. Vence en 5 minutos.</AppText>
        </View>
        {mfaPushStatus !== 'sent' && (
          <Banner
            tone="warn"
            text={`No se envió el código por push: ${pushStatusMessage[mfaPushStatus]}${mfaPushDetail ? ` Detalle: ${mfaPushDetail.slice(0, 300)}` : ''}`}
          />
        )}
        {error && <Banner tone="danger" text={error} />}
        <TextInput
          accessibilityLabel="Código de verificación de seis dígitos"
          value={code}
          onChangeText={(value) => setCode(value.replace(/\D/g, '').slice(0, 6))}
          keyboardType="number-pad"
          textContentType="oneTimeCode"
          autoComplete="one-time-code"
          maxLength={6}
          onSubmitEditing={submit}
          returnKeyType="done"
          style={input}
        />
        <Button label="Verificar" onPress={submit} loading={busy} />
        <AppText variant="sub">Al verificar este código se vincula el teléfono de forma segura. Si habilitaste notificaciones, podrás elegir el código push en los próximos ingresos.</AppText>
        <Button label="Cancelar e ingresar otra vez" variant="quiet" onPress={cancelMfa} />
      </View>
    </KeyboardAvoidingView>
  );
}
