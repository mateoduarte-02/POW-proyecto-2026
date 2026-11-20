import { useEffect, useState } from 'react';
import { BackHandler, KeyboardAvoidingView, Platform, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AppText } from '@/components/atoms/AppText';
import { Button } from '@/components/atoms/Button';
import { Banner } from '@/components/molecules/Banner';
import { Keypad, PinDots } from '@/components/molecules/PinPad';
import { ApiError, OfflineError } from '@/lib/api';
import { useSession, type LoginMethod } from '@/lib/session';
import { useTheme } from '@/lib/theme';

export default function VerifyScreen() {
  const { loginMethods, loginPushSent, startPushLogin, verifyDeviceLogin, cancelDeviceLogin, bioAvailable } = useSession();
  const { c, fontScale } = useTheme();
  const insets = useSafeAreaInsets();
  const [selected, setSelected] = useState<LoginMethod | null>(null);
  const [pin, setPin] = useState('');
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      if (busy) return true;
      void cancelDeviceLogin();
      return true;
    });
    return () => subscription.remove();
  }, [busy, cancelDeviceLogin]);

  const showError = (reason: unknown) => setError(
    reason instanceof OfflineError ? reason.message
      : reason instanceof ApiError ? reason.message
        : reason instanceof Error ? reason.message : 'No se pudo verificar tu identidad.',
  );

  const choose = async (method: LoginMethod) => {
    setError(null);
    setSelected(method);
    if (method === 'push') {
      setBusy(true);
      try { await startPushLogin(); }
      catch (reason) { showError(reason); setSelected(null); }
      finally { setBusy(false); }
    } else if (method === 'biometric') {
      setBusy(true);
      try { await verifyDeviceLogin('biometric'); }
      catch (reason) { showError(reason); setSelected(null); }
      finally { setBusy(false); }
    }
  };

  const submitPin = async (value: string) => {
    setError(null);
    setBusy(true);
    try { await verifyDeviceLogin('pin', value); }
    catch (reason) { showError(reason); setPin(''); }
    finally { setBusy(false); }
  };

  const submitCode = async () => {
    if (!/^\d{6}$/.test(code)) { setError('Ingresá el código de 6 dígitos que llegó por notificación.'); return; }
    setError(null);
    setBusy(true);
    try { await verifyDeviceLogin('push', code); }
    catch (reason) { showError(reason); setCode(''); }
    finally { setBusy(false); }
  };

  const methods = loginMethods.filter((method) => method !== 'biometric' || bioAvailable);
  const inputStyle = {
    height: 54, borderWidth: 1, borderColor: c.line2, borderRadius: 8, paddingHorizontal: 12,
    color: c.ink, backgroundColor: c.surface, fontSize: 24 * fontScale, letterSpacing: 8 * fontScale, textAlign: 'center' as const,
  };

  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: c.bg }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <View style={{ flex: 1, padding: 24, paddingTop: insets.top + 32, paddingBottom: insets.bottom + 24, gap: 20 }}>
        <View style={{ gap: 8 }}>
          <AppText variant="display" accessibilityRole="header">¿Con qué querés verificar?</AppText>
          <AppText variant="body">Elegí una opción para confirmar tu identidad en este teléfono.</AppText>
        </View>
        {error && <Banner tone="danger" text={error} />}
        {!selected && (
          <View style={{ gap: 10 }}>
            {methods.includes('push') && <Button label="Notificación push" variant="secondary" icon="bell" onPress={() => choose('push')} loading={busy} />}
            {methods.includes('pin') && <Button label="PIN" variant="secondary" icon="lock" onPress={() => choose('pin')} />}
            {methods.includes('biometric') && <Button label="Biometría" variant="secondary" icon="finger" onPress={() => choose('biometric')} />}
          </View>
        )}
        {selected === 'pin' && (
          <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: 18 }}>
            <AppText variant="heading">Ingresá tu PIN</AppText>
            <PinDots length={4} filled={pin.length} />
            <Keypad
              onDigit={(digit) => {
                if (busy) return;
                const next = (pin + digit).slice(0, 4);
                setPin(next);
                if (next.length === 4) {
                  setPin('');
                  void submitPin(next);
                }
              }}
              onDelete={() => setPin((value) => value.slice(0, -1))}
            />
            <Button label="Elegir otro método" variant="quiet" onPress={() => { setSelected(null); setPin(''); setError(null); }} />
          </View>
        )}
        {selected === 'push' && loginPushSent && (
          <View style={{ gap: 14 }}>
            <AppText variant="body">Ingresá el código de seis dígitos enviado por la notificación de Convenios UNLPam.</AppText>
            <TextInput
              accessibilityLabel="Código de verificación de seis dígitos"
              value={code}
              onChangeText={(value) => setCode(value.replace(/\D/g, '').slice(0, 6))}
              keyboardType="number-pad"
              textContentType="oneTimeCode"
              autoComplete="one-time-code"
              maxLength={6}
              onSubmitEditing={submitCode}
              returnKeyType="done"
              style={inputStyle}
            />
            <Button label="Verificar código" onPress={submitCode} loading={busy} />
            <Button label="Elegir otro método" variant="quiet" onPress={() => { setSelected(null); setCode(''); setError(null); }} />
          </View>
        )}
        <View style={{ marginTop: 'auto' }}>
          <Button label="Cancelar e ingresar otra vez" variant="quiet" onPress={cancelDeviceLogin} disabled={busy} />
        </View>
      </View>
    </KeyboardAvoidingView>
  );
}
