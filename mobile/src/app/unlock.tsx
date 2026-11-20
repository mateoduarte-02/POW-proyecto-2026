import { useState } from 'react';
import { View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AppText } from '@/components/atoms/AppText';
import { Button } from '@/components/atoms/Button';
import { IconButton } from '@/components/atoms/IconButton';
import { Keypad, PinDots } from '@/components/molecules/PinPad';
import { useSession } from '@/lib/session';
import { useTheme } from '@/lib/theme';

/** Desbloqueo con PIN (mecanismo 2) o biometría (mecanismo 3). */
export default function UnlockScreen() {
  const { user, unlockWithPin, unlockWithBiometrics, bioEnabled, attemptsLeft, logout } = useSession();
  const { c, dark, toggle } = useTheme();
  const insets = useSafeAreaInsets();
  const [pin, setPin] = useState('');
  const [msg, setMsg] = useState<string | null>(null);
  const [bioBusy, setBioBusy] = useState(false);

  const onDigit = async (d: string) => {
    const next = (pin + d).slice(0, 4);
    setPin(next); setMsg(null);
    if (next.length === 4) {
      const ok = await unlockWithPin(next);
      setPin('');
      if (!ok) setMsg(attemptsLeft - 1 > 0 ? `PIN incorrecto. Te quedan ${attemptsLeft - 1} intentos.` : 'Demasiados intentos. Ingresá con tu contraseña.');
    }
  };

  const unlockWithBiometricsManually = async () => {
    setBioBusy(true);
    setMsg(null);
    try {
      if (!(await unlockWithBiometrics())) setMsg('No se pudo verificar la biometría. Probá con tu PIN.');
    } catch (error) {
      setMsg(error instanceof Error ? error.message : 'No se pudo verificar la biometría.');
    } finally { setBioBusy(false); }
  };

  return (
    <View style={{ flex: 1, backgroundColor: c.bg, alignItems: 'center', paddingTop: insets.top + 8, paddingBottom: insets.bottom + 16, paddingHorizontal: 24, gap: 22 }}>
      <View style={{ alignSelf: 'stretch', alignItems: 'flex-end', marginRight: -12 }}>
        <IconButton icon={dark ? 'sun' : 'moon'} label={dark ? 'Cambiar a modo claro' : 'Cambiar a modo oscuro'} onPress={toggle} />
      </View>
      <View style={{ alignItems: 'center', gap: 10, marginTop: 12 }}>
        <View style={{ width: 52, height: 52, borderWidth: 1.5, borderColor: c.ink, borderRadius: 6, alignItems: 'center', justifyContent: 'center' }}><AppText variant="label">UN</AppText></View>
        <AppText variant="title" accessibilityRole="header">Hola{user ? `, ${user.name.split(' ')[0]}` : ''}</AppText>
        <AppText variant="sub">Elegí cómo desbloquear la app</AppText>
      </View>
      <PinDots length={4} filled={pin.length} />
      <AppText variant="sub" tone="danger" accessibilityLiveRegion="assertive" style={{ minHeight: 18 }}>{msg ?? ''}</AppText>
      <View style={{ marginTop: 'auto' }}>
        <Keypad onDigit={onDigit} onDelete={() => setPin((p) => p.slice(0, -1))} />
      </View>
      {bioEnabled && <Button label="Desbloquear con biometría" variant="secondary" icon="finger" onPress={unlockWithBiometricsManually} loading={bioBusy} />}
      <Button label="Ingresar con contraseña" variant="quiet" onPress={logout} accessibilityHint="Cierra la sesión local y vuelve a la pantalla de contraseña" />
    </View>
  );
}
