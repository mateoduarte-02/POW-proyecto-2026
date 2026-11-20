import { useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AppText } from '@/components/atoms/AppText';
import { Button } from '@/components/atoms/Button';
import { IconButton } from '@/components/atoms/IconButton';
import { Banner } from '@/components/molecules/Banner';
import { ApiError, OfflineError } from '@/lib/api';
import { useSession } from '@/lib/session';
import { useTheme } from '@/lib/theme';

/** Mecanismo 1: contraseña de la cuenta institucional. */
export default function LoginScreen() {
  const { login } = useSession();
  const { c, dark, toggle, fontScale } = useTheme();
  const insets = useSafeAreaInsets();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async () => {
    setError(null);
    if (!email.trim() || !password) { setError('Completá correo y contraseña.'); return; }
    setBusy(true);
    try { await login(email.trim(), password); }
    catch (e) {
      if (e instanceof OfflineError) {
        setError('No hay conexión con el servidor. Revisá la dirección de la API en app.json.');
      } else if (e instanceof ApiError && (e.status === 401 || e.status === 422)) {
        setError('Correo o contraseña incorrectos.');
      } else if (e instanceof ApiError && e.status === 404) {
        setError('La API no tiene la ruta de inicio móvil. Reiniciá el servidor backend para que cargue los cambios.');
      } else if (e instanceof ApiError && (e.status === 429 || e.status === 503)) {
        setError(e.message);
      } else if (e instanceof ApiError && e.status >= 500) {
        setError(`Error del servidor (${e.status}). Aplicá las migraciones pendientes y revisá backend\\storage\\logs\\laravel.log.`);
      } else {
        setError(e instanceof ApiError ? e.message : 'No se pudo iniciar sesión. Revisá los datos e intentá nuevamente.');
      }
    } finally { setBusy(false); }
  };

  const input = { height: 48, borderWidth: 1, borderColor: c.line2, borderRadius: 8, paddingHorizontal: 12, color: c.ink, backgroundColor: c.surface, fontSize: 15 * fontScale } as const;

  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: c.bg }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView contentContainerStyle={{ flexGrow: 1, padding: 24, paddingTop: insets.top + 12, gap: 24 }} keyboardShouldPersistTaps="handled">
        <View style={{ alignItems: 'flex-end', marginRight: -12 }}>
          <IconButton icon={dark ? 'sun' : 'moon'} label={dark ? 'Cambiar a modo claro' : 'Cambiar a modo oscuro'} onPress={toggle} />
        </View>
        <View style={{ gap: 10, marginTop: 24 }}>
          <View style={{ width: 48, height: 48, borderWidth: 1.5, borderColor: c.ink, borderRadius: 6, alignItems: 'center', justifyContent: 'center' }}><AppText variant="label">UN</AppText></View>
          <AppText variant="display" accessibilityRole="header">Convenios</AppText>
          <AppText variant="body" tone="muted">Universidad Nacional de La Pampa · uso interno</AppText>
        </View>
        {error && <Banner tone="danger" text={error} />}
        <View style={{ gap: 6 }}>
          <AppText variant="label" nativeID="lbl-email">Correo institucional</AppText>
          <TextInput accessibilityLabelledBy="lbl-email" accessibilityLabel="Correo institucional" value={email} onChangeText={setEmail} autoCapitalize="none" autoComplete="email" keyboardType="email-address" textContentType="username" style={input} />
        </View>
        <View style={{ gap: 6 }}>
          <AppText variant="label" nativeID="lbl-pass">Contraseña</AppText>
          <TextInput accessibilityLabelledBy="lbl-pass" accessibilityLabel="Contraseña" value={password} onChangeText={setPassword} secureTextEntry textContentType="password" autoComplete="password" onSubmitEditing={submit} returnKeyType="go" style={input} />
        </View>
        <Button label={busy ? 'Ingresando…' : 'Ingresar'} onPress={submit} loading={busy} />
        <AppText variant="sub" style={{ marginTop: 'auto' }}>Después de tu contraseña vas a poder elegir Push, PIN o biometría. Al ingresar por primera vez desde un teléfono, se pide un código por correo para vincularlo.</AppText>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
