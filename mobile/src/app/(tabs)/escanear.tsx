import { CameraView, useCameraPermissions } from 'expo-camera';
import * as Haptics from 'expo-haptics';
import { router, useIsFocused } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { AppText } from '@/components/atoms/AppText';
import { Button } from '@/components/atoms/Button';
import { Card } from '@/components/atoms/Card';
import { Icon } from '@/components/atoms/Icon';
import { Banner } from '@/components/molecules/Banner';
import { ScreenHeader } from '@/components/organisms/ScreenHeader';
import { api, ApiError, OfflineError } from '@/lib/api';
import { useTheme } from '@/lib/theme';
import type { Agreement } from '@/lib/types';

const PREFIX = 'UNLPAM-CONV:';
const TIMEOUT_S = 60;

/**
 * Lector QR. El código solo contiene una referencia opaca (UNLPAM-CONV:token);
 * la API resuelve el token y abre la ficha solo si el usuario tiene permiso.
 * Si no se reconoce un código en un minuto, se cierra el lector con un mensaje.
 */
export default function ScanScreen() {
  const { c } = useTheme();
  const focused = useIsFocused();
  const [permission, requestPermission] = useCameraPermissions();
  const [left, setLeft] = useState(TIMEOUT_S);
  const [msg, setMsg] = useState<string | null>(null);
  const busy = useRef(false);

  // Cuenta regresiva: se reinicia cada vez que la pantalla toma foco.
  useEffect(() => {
    if (!focused || !permission?.granted) return;
    setLeft(TIMEOUT_S); setMsg(null); busy.current = false;
    const t = setInterval(() => setLeft((s) => s - 1), 1000);
    return () => clearInterval(t);
  }, [focused, permission?.granted]);

  useEffect(() => {
    if (focused && left <= 0) router.replace({ pathname: '/(tabs)', params: { qrTimeout: '1' } } as never);
  }, [left, focused]);

  const onScan = useCallback(async ({ data }: { data: string }) => {
    if (busy.current) return;
    busy.current = true;
    if (!data.startsWith(PREFIX)) {
      setMsg('Este código no corresponde a un convenio de la UNLPam.');
      setTimeout(() => { busy.current = false; }, 1500);
      return;
    }
    try {
      const r = await api.get<{ data: Agreement }>(`/qr/${encodeURIComponent(data)}`);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      router.push(`/convenio/${r.data.id}`);
    } catch (e) {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {});
      setMsg(e instanceof OfflineError ? 'Sin conexión: no se puede verificar el código.' : e instanceof ApiError && e.status === 404 ? 'Código no reconocido o sin permiso para ver ese convenio.' : 'No se pudo leer el código.');
      setTimeout(() => { busy.current = false; }, 1500);
    }
  }, []);

  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <ScreenHeader title="Escanear código" />
      <View style={{ flex: 1, padding: 16, gap: 14 }}>
        {!permission ? null : !permission.granted ? (
          <Card style={{ padding: 20, gap: 12 }}>
            <Icon name="qr" size={28} color={c.accent} />
            <AppText variant="heading">Necesitamos acceso a la cámara</AppText>
            <AppText variant="sub">Se usa solo para leer el código QR de un convenio. No se toman ni guardan fotos.</AppText>
            <Button label="Permitir cámara" onPress={requestPermission} />
          </Card>
        ) : (
          <>
            <View style={{ height: 360, borderRadius: 12, overflow: 'hidden', backgroundColor: c.camera }} accessible accessibilityLabel="Vista de la cámara para leer el código QR">
              {focused && (
                <CameraView style={{ flex: 1 }} facing="back" barcodeScannerSettings={{ barcodeTypes: ['qr'] }} onBarcodeScanned={onScan} />
              )}
              <View pointerEvents="none" style={{ position: 'absolute', inset: 0, alignItems: 'center', justifyContent: 'center' }}>
                <Svg width={220} height={220} viewBox="0 0 220 220"><Path d="M4 48V4h44M172 4h44v44M216 172v44h-44M48 216H4v-44" stroke="#FFFFFF" strokeWidth={4} strokeLinecap="round" fill="none" /></Svg>
              </View>
              <AppText variant="sub" style={{ position: 'absolute', bottom: 14, left: 0, right: 0, textAlign: 'center', color: '#D7DCE2' }}>Apuntá al código del convenio</AppText>
            </View>
            <Card style={{ padding: 14, flexDirection: 'row', gap: 10, alignItems: 'center' }}>
              <Icon name="clock" color={c.ink3} />
              <AppText variant="body" style={{ flex: 1, fontSize: 14 }} accessibilityLiveRegion={left <= 10 ? 'polite' : 'none'}>
                El lector se cierra en <AppText variant="label">{`0:${String(Math.max(0, left)).padStart(2, '0')}`}</AppText> si no detecta un código.
              </AppText>
            </Card>
            {msg && <Banner tone="danger" text={msg} />}
            <AppText variant="sub">El QR solo contiene una referencia opaca. La ficha se abre si tu usuario tiene permiso sobre ese convenio.</AppText>
            <Button label="Cancelar" variant="secondary" onPress={() => router.replace('/(tabs)' as never)} style={{ marginTop: 'auto' }} />
          </>
        )}
      </View>
    </View>
  );
}
