import { ScrollView, Switch, View } from 'react-native';
import { AppText } from '@/components/atoms/AppText';
import { Button } from '@/components/atoms/Button';
import { Card } from '@/components/atoms/Card';
import { ScreenHeader } from '@/components/organisms/ScreenHeader';
import { API_URL } from '@/lib/api';
import { useSession } from '@/lib/session';
import { useTheme } from '@/lib/theme';

const ROLE: Record<string, string> = { admin: 'Administración', gestion: 'Gestión', revision: 'Autoridad firmante', consulta: 'Consulta' };

export default function AjustesScreen() {
  const { user, bioAvailable, bioEnabled, setBioEnabled, lock, logout } = useSession();
  const { c, dark, toggle } = useTheme();
  const row = (label: string, sub: string, control: React.ReactNode, last = false) => (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, borderBottomWidth: last ? 0 : 1, borderBottomColor: c.line }}>
      <View style={{ flex: 1 }}><AppText variant="label">{label}</AppText><AppText variant="sub">{sub}</AppText></View>
      {control}
    </View>
  );
  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <ScreenHeader title="Ajustes y seguridad" back showSettings={false} />
      <ScrollView contentContainerStyle={{ padding: 16, gap: 16 }}>
        <Card style={{ padding: 16, gap: 4 }}>
          <AppText variant="heading">{user?.name}</AppText>
          <AppText variant="sub">{user?.email}</AppText>
          <AppText variant="sub">{ROLE[user?.role ?? '']} · {user?.unit?.name ?? 'alcance global'}</AppText>
        </Card>
        <Card>
          {row('Modo oscuro', 'Conserva el contraste y la legibilidad', <Switch value={dark} onValueChange={toggle} accessibilityLabel="Modo oscuro" trackColor={{ true: c.accent, false: c.line2 }} />)}
          {row('Desbloqueo biométrico', bioAvailable ? 'Huella o rostro del dispositivo' : 'No disponible en este dispositivo',
            <Switch value={bioEnabled} disabled={!bioAvailable} onValueChange={setBioEnabled} accessibilityLabel="Desbloqueo biométrico" trackColor={{ true: c.accent, false: c.line2 }} />, true)}
        </Card>
        <Button label="Bloquear ahora" variant="secondary" icon="lock" onPress={lock} />
        <Button label="Cerrar sesión en este dispositivo" variant="danger" icon="logout" onPress={logout} accessibilityHint="Borra el PIN y la copia local de datos" />
        <AppText variant="sub" style={{ textAlign: 'center' }}>Servidor: {API_URL}</AppText>
      </ScrollView>
    </View>
  );
}
