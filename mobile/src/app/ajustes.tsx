import { useCallback, useEffect, useState } from 'react';
import { Alert, Image, ScrollView, Switch, View } from 'react-native';
import { router } from 'expo-router';
import * as ImagePicker from 'expo-image-picker';
import { AppText } from '@/components/atoms/AppText';
import { Button, fullWidthActionButtonStyle } from '@/components/atoms/Button';
import { Card } from '@/components/atoms/Card';
import { Banner } from '@/components/molecules/Banner';
import { SignaturePad } from '@/components/molecules/SignaturePad';
import { ScreenHeader } from '@/components/organisms/ScreenHeader';
import { API_URL, api, downloadAuthenticatedFile } from '@/lib/api';
import { verifyBiometricIdentity } from '@/lib/biometrics';
import { useSession } from '@/lib/session';
import { useTheme } from '@/lib/theme';
import type { Profile, SignatureData } from '@/lib/types';

const ROLE: Record<string, string> = { admin: 'Administración', gestion: 'Gestión', revision: 'Autoridad firmante', consulta: 'Consulta' };

export default function AjustesScreen() {
  const { user, bioAvailable, bioEnabled, setBioEnabled, setProfilePhotoUri, lock, logout } = useSession();
  const { c, dark, toggle, fontScale, setFontScale } = useTheme();
  const [profile, setProfile] = useState<Profile | null>(null);
  const [photoUri, setPhotoUri] = useState<string | null>(null);
  const [selectedPhoto, setSelectedPhoto] = useState<ImagePicker.ImagePickerAsset | null>(null);
  const [signature, setSignature] = useState<SignatureData | null>(null);
  const [profileError, setProfileError] = useState<string | null>(null);
  const [profileNotice, setProfileNotice] = useState<string | null>(null);
  const [profileBusy, setProfileBusy] = useState(false);

  const updateBiometric = async (enabled: boolean) => {
    setProfileBusy(true);
    setProfileError(null);
    try {
      if (await setBioEnabled(enabled)) {
        setProfileNotice(enabled ? 'Verificación biométrica activada.' : 'Verificación biométrica desactivada.');
      }
    } catch (error) {
      setProfileError(error instanceof Error ? error.message : 'No se pudo actualizar la verificación biométrica.');
    } finally { setProfileBusy(false); }
  };

  const loadProfile = useCallback(async () => {
    try {
      const response = await api.get<{ data: Profile }>('/profile');
      setProfile(response.data);
      setSignature(response.data.signature);
      setProfileError(null);
      setProfileNotice(null);
      if (response.data.photo_url) {
        const uri = await downloadAuthenticatedFile('/profile/photo', `profile-${response.data.id}.${response.data.photo_extension ?? 'jpg'}`);
        setPhotoUri(uri);
        setProfilePhotoUri(uri);
      } else {
        setPhotoUri(null);
        setProfilePhotoUri(null);
      }
    } catch (error) {
      setProfileError(error instanceof Error ? error.message : 'No se pudo cargar el perfil.');
    }
  }, [setProfilePhotoUri]);

  useEffect(() => { loadProfile(); }, [loadProfile]);

  const choosePhoto = async () => {
    try {
      const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!permission.granted) {
        setProfileError('Habilitá el acceso a tus fotos para elegir una imagen de perfil.');
        return;
      }
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'], allowsEditing: false, quality: 0.8,
      });
      if (result.canceled || !result.assets[0]) return;

      setProfileError(null);
      setProfileNotice(null);
      setSelectedPhoto(result.assets[0]);
    } catch (error) {
      setProfileError(error instanceof Error ? error.message : 'No se pudo seleccionar la foto.');
    }
  };

  const uploadPhoto = async () => {
    if (!selectedPhoto) return;
    if (selectedPhoto.fileSize != null && selectedPhoto.fileSize > 5 * 1024 * 1024) {
      setProfileError('La foto supera el máximo de 5 MB.');
      return;
    }
    const fileName = selectedPhoto.fileName?.toLowerCase() ?? '';
    const mimeType = selectedPhoto.mimeType?.toLowerCase()
      ?? (fileName.endsWith('.png') ? 'image/png' : fileName.endsWith('.webp') ? 'image/webp' : 'image/jpeg');
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(mimeType)) {
      setProfileError('Elegí una imagen JPEG, PNG o WebP.');
      return;
    }

    setProfileBusy(true);
    setProfileError(null);
    try {
      const response = await api.upload<{ data: Profile }>('/profile/photo', {
        uri: selectedPhoto.uri,
        mimeType,
        fieldName: 'photo',
      });
      setProfile(response.data);
      setSignature(response.data.signature);
      setPhotoUri(selectedPhoto.uri);
      setProfilePhotoUri(selectedPhoto.uri);
      setSelectedPhoto(null);
      setProfileNotice('Foto de perfil guardada.');
    } catch (error) {
      setProfileError(error instanceof Error ? error.message : 'No se pudo guardar la foto.');
    } finally { setProfileBusy(false); }
  };

  const saveSignature = async () => {
    if (!signature || signature.strokes.length === 0 || signature.strokes.some((stroke) => stroke.length < 2)) {
      setProfileError('Dibujá una firma completa antes de guardarla.');
      return;
    }
    setProfileBusy(true);
    try {
      await verifyBiometricIdentity('Verificá tu identidad para guardar la firma de identidad');
      const response = await api.put<{ data: Profile }>('/profile/signature', { signature });
      setProfile(response.data);
      setProfileError(null);
      setProfileNotice('Firma de identidad guardada.');
    } catch (error) {
      setProfileError(error instanceof Error ? error.message : 'No se pudo guardar la firma.');
    } finally { setProfileBusy(false); }
  };

  const removeSavedSignature = async () => {
    setProfileBusy(true);
    try {
      await verifyBiometricIdentity('Verificá tu identidad para eliminar la firma de identidad');
      const response = await api.delete<{ data: Profile }>('/profile/signature');
      setProfile(response.data);
      setSignature(null);
      setProfileError(null);
      setProfileNotice('Firma de identidad eliminada.');
    } catch (error) {
      setProfileError(error instanceof Error ? error.message : 'No se pudo eliminar la firma.');
    } finally { setProfileBusy(false); }
  };

  const deleteSignature = () => {
    Alert.alert('Eliminar firma guardada', 'La firma de identidad se eliminará de tu perfil.', [
      { text: 'Cancelar', style: 'cancel' },
      { text: 'Eliminar', style: 'destructive', onPress: () => { void removeSavedSignature(); } },
    ]);
  };

  const row = (label: string, sub: string, control: React.ReactNode, last = false) => (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, borderBottomWidth: last ? 0 : 1, borderBottomColor: c.line }}>
      <View style={{ flex: 1 }}><AppText variant="label">{label}</AppText><AppText variant="sub">{sub}</AppText></View>
      {control}
    </View>
  );
  const initials = user?.name.split(' ').map((part) => part[0]).slice(0, 2).join('');

  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <ScreenHeader title="Ajustes y seguridad" back showSettings={false} />
      <ScrollView contentContainerStyle={{ padding: 16, gap: 16 }}>
        {profileError && <Banner tone="danger" text={profileError} />}
        {profileNotice && <Banner tone="info" text={profileNotice} />}
        <Card style={{ padding: 16, gap: 12 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
            {(selectedPhoto?.uri ?? photoUri) ? (
              <Image source={{ uri: selectedPhoto?.uri ?? photoUri! }} accessibilityLabel="Foto de perfil" style={{ width: 72, height: 72, borderRadius: 36 }} />
            ) : (
              <View accessibilityLabel="Sin foto de perfil" style={{ width: 72, height: 72, borderRadius: 36, backgroundColor: c.accentSoft, alignItems: 'center', justifyContent: 'center' }}>
                <AppText variant="title" tone="accent">{initials}</AppText>
              </View>
            )}
            <View style={{ flex: 1, gap: 4 }}>
              <AppText variant="heading">{user?.name}</AppText>
              <AppText variant="sub">{user?.email}</AppText>
              <AppText variant="sub">{ROLE[user?.role ?? '']} · {user?.unit?.name ?? 'alcance global'}</AppText>
            </View>
          </View>
          <Button label={selectedPhoto ? 'Seleccionar otra foto' : profile?.photo_url ? 'Cambiar foto de perfil' : 'Agregar foto de perfil'} variant="secondary" onPress={choosePhoto} loading={profileBusy} />
          {selectedPhoto && (
            <>
              <Button label="Cargar" onPress={uploadPhoto} loading={profileBusy} style={fullWidthActionButtonStyle} />
              <Button label="Cancelar" variant="quiet" onPress={() => setSelectedPhoto(null)} disabled={profileBusy} style={fullWidthActionButtonStyle} />
            </>
          )}
        </Card>
        {user?.role === 'revision' && (
          <Card style={{ padding: 14, gap: 10 }}>
            <AppText variant="heading">Firma de identidad</AppText>
            <AppText variant="sub">Se guarda en tu perfil para usarla al firmar desde esta cuenta.</AppText>
            <SignaturePad value={signature} onChange={setSignature} label="Dibujá tu firma de identidad" />
            <View style={{ gap: 8 }}>
              <Button label="Borrar trazo" variant="quiet" onPress={() => setSignature(null)} style={fullWidthActionButtonStyle} />
              <Button label="Guardar firma" onPress={saveSignature} loading={profileBusy} style={fullWidthActionButtonStyle} />
            </View>
            {profile?.signature && <Button label="Eliminar firma guardada" variant="danger" onPress={deleteSignature} disabled={profileBusy} style={fullWidthActionButtonStyle} />}
          </Card>
        )}
        <Card>
          {row('Modo oscuro', 'Conserva el contraste y la legibilidad', <Switch value={dark} onValueChange={toggle} accessibilityLabel="Modo oscuro" trackColor={{ true: c.accent, false: c.line2 }} />)}
          {row('Verificación biométrica', bioAvailable ? 'Huella o rostro del dispositivo' : 'No disponible en este dispositivo',
            <Switch value={bioEnabled} disabled={!bioAvailable || profileBusy} onValueChange={updateBiometric} accessibilityLabel="Verificación biométrica" trackColor={{ true: c.accent, false: c.line2 }} />, true)}
        </Card>
        <Card style={{ padding: 14, gap: 10 }}>
          <AppText variant="heading">Manual y ayuda</AppText>
          <AppText variant="sub">Instrucciones para usar la app según tu perfil y los permisos disponibles.</AppText>
          <Button label="Abrir manual de usuario" variant="secondary" icon="help" onPress={() => router.push('/ayuda')} />
        </Card>
        <Card style={{ padding: 14, gap: 10 }}>
          <AppText variant="label">Tamaño de letra en la app</AppText>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
            <Button label="A−" variant="secondary" disabled={fontScale <= 0.85} onPress={() => setFontScale(fontScale - 0.1)} />
            <AppText variant="heading">{Math.round(fontScale * 100)}%</AppText>
            <Button label="A+" variant="secondary" disabled={fontScale >= 1.4} onPress={() => setFontScale(fontScale + 0.1)} />
          </View>
        </Card>
        <Button label="Bloquear ahora" variant="secondary" icon="lock" onPress={lock} />
        <Button label="Cerrar sesión en este dispositivo" variant="danger" icon="logout" onPress={logout} accessibilityHint="Cierra la sesión y borra la copia local de datos; conserva los métodos de verificación de cada cuenta" />
        <AppText variant="sub" style={{ textAlign: 'center' }}>Servidor: {API_URL}</AppText>
      </ScrollView>
    </View>
  );
}
