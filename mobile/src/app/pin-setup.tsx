import { useState } from 'react';
import { Switch, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AppText } from '@/components/atoms/AppText';
import { Button } from '@/components/atoms/Button';
import { Keypad, PinDots } from '@/components/molecules/PinPad';
import { useSession } from '@/lib/session';
import { useTheme } from '@/lib/theme';

/** Configuración del PIN local (mecanismo 2) y activación opcional de biometría (mecanismo 3). */
export default function PinSetupScreen() {
  const { setPin, bioAvailable, logout } = useSession();
  const { c } = useTheme();
  const insets = useSafeAreaInsets();
  const [first, setFirst] = useState<string | null>(null);
  const [pin, setPinValue] = useState('');
  const [msg, setMsg] = useState<string | null>(null);
  const [bio, setBio] = useState(bioAvailable);
  const [busy, setBusy] = useState(false);

  const onDigit = (d: string) => {
    const next = (pin + d).slice(0, 4);
    setPinValue(next); setMsg(null);
    if (next.length < 4) return;
    if (!first) {
      if (/^(\d)\1{3}$/.test(next) || ['1234', '4321', '0000'].includes(next)) { setMsg('Elegí un PIN menos predecible.'); setPinValue(''); return; }
      setFirst(next); setPinValue('');
    } else if (next === first) {
      setBusy(true);
      void setPin(next, bio).catch((error: unknown) => {
        setMsg(error instanceof Error ? error.message : 'No se pudo guardar la configuración de seguridad.');
        setFirst(null);
        setPinValue('');
      }).finally(() => setBusy(false));
    } else {
      setMsg('Los PIN no coinciden. Empezá de nuevo.'); setFirst(null); setPinValue('');
    }
  };

  return (
    <View style={{ flex: 1, backgroundColor: c.bg, alignItems: 'center', paddingTop: insets.top + 48, paddingBottom: insets.bottom + 24, paddingHorizontal: 24, gap: 24 }}>
      <View style={{ alignItems: 'center', gap: 8 }}>
        <AppText variant="title" accessibilityRole="header">{first ? 'Confirmá tu PIN' : 'Creá un PIN de 4 dígitos'}</AppText>
        <AppText variant="sub" style={{ textAlign: 'center' }}>Lo vas a poder elegir para ingresar desde este teléfono. Se guarda protegido en la app y como verificador seguro en el servidor.</AppText>
      </View>
      <PinDots length={4} filled={pin.length} />
      <AppText variant="sub" tone="danger" accessibilityLiveRegion="polite" style={{ minHeight: 18 }}>{msg ?? ''}</AppText>
      {bioAvailable && (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, alignSelf: 'stretch', justifyContent: 'space-between' }}>
          <AppText variant="label" style={{ flex: 1 }}>También desbloquear con huella o rostro</AppText>
          <Switch value={bio} onValueChange={setBio} disabled={busy} accessibilityLabel="Activar verificación biométrica" trackColor={{ true: c.accent, false: c.line2 }} />
        </View>
      )}
      <View style={{ marginTop: 'auto' }}>
        <Keypad onDigit={onDigit} onDelete={() => setPinValue((p) => p.slice(0, -1))} />
      </View>
      <Button label="Cancelar y cerrar sesión" variant="quiet" onPress={logout} disabled={busy} />
    </View>
  );
}
