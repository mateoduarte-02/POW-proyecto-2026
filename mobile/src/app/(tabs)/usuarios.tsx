import { useCallback, useMemo, useState } from 'react';
import { Alert, KeyboardAvoidingView, Modal, Platform, Pressable, RefreshControl, ScrollView, TextInput, View } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AppText } from '@/components/atoms/AppText';
import { Button } from '@/components/atoms/Button';
import { Card } from '@/components/atoms/Card';
import { Banner } from '@/components/molecules/Banner';
import { ScreenHeader } from '@/components/organisms/ScreenHeader';
import { ApiError, api, OfflineError } from '@/lib/api';
import { useSession } from '@/lib/session';
import { useTheme } from '@/lib/theme';
import type { Unit, User } from '@/lib/types';

type Role = User['role'];
type UserRow = {
  id: number;
  name: string;
  email: string;
  role: Role;
  unit: string | null;
  unit_id: number | null;
  active: boolean;
};
type Draft = {
  name: string;
  email: string;
  password: string;
  role: Role;
  unit_id: number | null;
};

const ROLES: Role[] = ['admin', 'gestion', 'revision', 'consulta'];
const ROLE_LABEL: Record<Role, string> = {
  admin: 'Administración',
  gestion: 'Gestión',
  revision: 'Autoridad firmante',
  consulta: 'Consulta',
};
const emptyDraft = (): Draft => ({ name: '', email: '', password: '', role: 'consulta', unit_id: null });

export default function UsuariosScreen() {
  const { c, fontScale } = useTheme();
  const { user, units } = useSession();
  const insets = useSafeAreaInsets();
  const [rows, setRows] = useState<UserRow[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [roleFilter, setRoleFilter] = useState<Role | null>(null);
  const [editing, setEditing] = useState<UserRow | 'new' | null>(null);
  const [draft, setDraft] = useState<Draft>(emptyDraft());
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  const isAdmin = user?.role === 'admin' && user.scope === 'global';
  const isNew = editing === 'new';
  const isSelf = !!editing && typeof editing === 'object' && editing.id === user?.id;

  const load = useCallback(async () => {
    setLoadError(null);
    try {
      const response = await api.get<{ data: UserRow[] }>('/users');
      setRows(response.data);
    } catch (error) {
      const message = error instanceof ApiError && error.status === 403
        ? 'Solo la Administración global puede gestionar usuarios.'
        : error instanceof OfflineError
          ? error.message
          : error instanceof ApiError
            ? error.message
            : 'No se pudo cargar la lista de usuarios.';
      setLoadError(message);
    }
  }, []);

  useFocusEffect(useCallback(() => {
    if (isAdmin) void load();
  }, [isAdmin, load]));

  const visibleRows = useMemo(() => (rows ?? []).filter((row) => {
    const text = `${row.name} ${row.email} ${row.unit ?? ''}`.toLocaleLowerCase();
    return (!roleFilter || row.role === roleFilter) && (!query.trim() || text.includes(query.trim().toLocaleLowerCase()));
  }), [query, roleFilter, rows]);

  const closeEditor = () => {
    if (busy) return;
    setEditing(null);
    setFieldErrors({});
  };

  const openNew = () => {
    setDraft(emptyDraft());
    setFieldErrors({});
    setEditing('new');
  };

  const openEdit = (row: UserRow) => {
    setDraft({ name: row.name, email: row.email, password: '', role: row.role, unit_id: row.unit_id });
    setFieldErrors({});
    setEditing(row);
  };

  const updateDraft = (values: Partial<Draft>) => {
    setDraft((current) => ({ ...current, ...values }));
    setFieldErrors((current) => {
      const next = { ...current };
      Object.keys(values).forEach((key) => delete next[key]);
      delete next.form;
      return next;
    });
  };

  const validate = () => {
    const errors: Record<string, string> = {};
    if (draft.name.trim().length < 3) errors.name = 'Ingresá nombre y apellido.';
    if (isNew && !/^\S+@\S+\.\S+$/.test(draft.email.trim())) errors.email = 'Ingresá un correo válido.';
    if ((isNew || draft.password) && !(draft.password.length >= 10 && /[a-zA-Z]/.test(draft.password) && /\d/.test(draft.password))) {
      errors.password = 'Usá al menos 10 caracteres, con letras y números.';
    }
    if (draft.role === 'gestion' && !draft.unit_id) errors.unit_id = 'Gestión requiere una unidad.';
    return errors;
  };

  const save = async () => {
    const errors = validate();
    setFieldErrors(errors);
    if (Object.keys(errors).length) return;

    setBusy(true);
    try {
      if (isNew) {
        await api.post('/users', {
          name: draft.name.trim(),
          email: draft.email.trim().toLowerCase(),
          password: draft.password,
          role: draft.role,
          unit_id: draft.unit_id,
        });
      } else if (editing && typeof editing === 'object') {
        await api.patch(`/users/${editing.id}`, {
          name: draft.name.trim(),
          role: draft.role,
          unit_id: draft.unit_id,
          ...(draft.password ? { password: draft.password } : {}),
        });
      }
      setEditing(null);
      setFieldErrors({});
      await load();
    } catch (error) {
      if (error instanceof ApiError && error.errors) {
        setFieldErrors(Object.fromEntries(Object.entries(error.errors).map(([key, messages]) => [key, messages[0]])));
      }
      setFieldErrors((current) => ({
        ...current,
        form: error instanceof ApiError ? error.message : 'No se pudo guardar el usuario.',
      }));
    } finally {
      setBusy(false);
    }
  };

  const deactivate = (row: UserRow) => {
    if (row.id === user?.id) return;
    Alert.alert(
      'Desactivar usuario',
      `¿Desactivar a ${row.name}? Se cerrarán sus sesiones abiertas y no podrá ingresar.`,
      [
        { text: 'Cancelar', style: 'cancel' },
        {
          text: 'Desactivar',
          style: 'destructive',
          onPress: () => { void (async () => {
            try {
              await api.patch(`/users/${row.id}`, { active: false });
              setRows((current) => current?.filter((item) => item.id !== row.id) ?? null);
            } catch (error) {
              Alert.alert('No se pudo desactivar', error instanceof ApiError ? error.message : 'Revisá la conexión e intentá nuevamente.');
            }
          })(); },
        },
      ],
    );
  };

  const selectStyle = (selected: boolean) => ({
    paddingHorizontal: 12,
    minHeight: 40,
    justifyContent: 'center' as const,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: selected ? c.accent : c.line2,
    backgroundColor: selected ? c.accentSoft : c.surface,
  });

  const fieldLabel = (label: string, required = false) => (
    <AppText variant="label">{label}{required ? ' *' : ''}</AppText>
  );

  const inputStyle = {
    minHeight: 46,
    borderWidth: 1,
    borderColor: c.line2,
    borderRadius: 8,
    paddingHorizontal: 12,
    color: c.ink,
    backgroundColor: c.surface,
    fontSize: 15 * fontScale,
  };

  if (!isAdmin) {
    return (
      <View style={{ flex: 1, backgroundColor: c.bg }}>
        <ScreenHeader title="Usuarios" />
        <View style={{ padding: 16 }}>
          <Banner tone="warn" text="Solo la Administración global puede gestionar usuarios." />
        </View>
      </View>
    );
  }

  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <ScreenHeader title="Usuarios y roles" />
      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ padding: 16, gap: 12, paddingBottom: 28 }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={async () => {
          setRefreshing(true);
          await load();
          setRefreshing(false);
        }} />}
      >
        <Button label="Nuevo usuario" icon="users" onPress={openNew} />

        <View style={{ gap: 8 }}>
          <AppText variant="label">Buscar usuario</AppText>
          <TextInput
            accessibilityLabel="Buscar por nombre, correo o unidad"
            value={query}
            onChangeText={setQuery}
            placeholder="Nombre, correo o unidad"
            placeholderTextColor={c.ink3}
            autoCorrect={false}
            returnKeyType="search"
            style={inputStyle}
          />
        </View>

        <View style={{ gap: 8 }}>
          <AppText variant="label">Filtrar por rol</AppText>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
            <Pressable onPress={() => setRoleFilter(null)} accessibilityRole="button" accessibilityState={{ selected: roleFilter === null }} style={selectStyle(roleFilter === null)}>
              <AppText variant="sub">Todos</AppText>
            </Pressable>
            {ROLES.map((role) => (
              <Pressable key={role} onPress={() => setRoleFilter(role)} accessibilityRole="button" accessibilityState={{ selected: roleFilter === role }} style={selectStyle(roleFilter === role)}>
                <AppText variant="sub">{ROLE_LABEL[role]}</AppText>
              </Pressable>
            ))}
          </ScrollView>
        </View>

        {rows && <AppText variant="sub" accessibilityLiveRegion="polite">{visibleRows.length} de {rows.length} usuarios</AppText>}
        {loadError && <Banner tone="danger" text={loadError} />}
        {loadError && <Button label="Reintentar" variant="secondary" onPress={() => { void load(); }} />}
        {!rows && !loadError && <AppText variant="sub">Cargando usuarios…</AppText>}
        {rows && visibleRows.length === 0 && (
          <Card style={{ padding: 20, alignItems: 'center' }}>
            <AppText variant="sub">No hay usuarios que coincidan con la búsqueda.</AppText>
          </Card>
        )}

        {visibleRows.map((row) => (
          <Card key={row.id} style={{ padding: 14, gap: 8 }}>
            <View style={{ gap: 3 }}>
              <AppText variant="heading">{row.name}{row.id === user?.id ? ' (vos)' : ''}</AppText>
              <AppText variant="sub">{row.email}</AppText>
            </View>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              <View style={selectStyle(false)}><AppText variant="sub">{ROLE_LABEL[row.role]}</AppText></View>
              <View style={selectStyle(false)}><AppText variant="sub">{row.unit ?? 'Global'}</AppText></View>
              <View style={selectStyle(false)}><AppText variant="sub" tone="ok">Activo</AppText></View>
            </View>
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <Button label="Editar" icon="settings" variant="secondary" onPress={() => openEdit(row)} style={{ flex: 1 }} />
              {row.id !== user.id && <Button label="Desactivar" variant="danger" onPress={() => deactivate(row)} style={{ flex: 1 }} />}
            </View>
          </Card>
        ))}
      </ScrollView>

      <Modal visible={editing !== null} transparent animationType="slide" onRequestClose={closeEditor}>
        <KeyboardAvoidingView style={{ flex: 1, justifyContent: 'flex-end', backgroundColor: '#0008' }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          <View style={{ maxHeight: '92%', backgroundColor: c.bg, borderTopLeftRadius: 18, borderTopRightRadius: 18, paddingTop: 16, paddingHorizontal: 16, paddingBottom: insets.bottom + 12 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 }}>
              <AppText variant="heading">{isNew ? 'Nuevo usuario' : `Editar ${editing && typeof editing === 'object' ? editing.name : ''}`}</AppText>
              <Pressable onPress={closeEditor} accessibilityRole="button" accessibilityLabel="Cerrar formulario" hitSlop={8} style={{ padding: 8 }}>
                <AppText variant="label" tone="accent">Cerrar</AppText>
              </Pressable>
            </View>
            <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: 14, paddingBottom: 8 }}>
              {fieldErrors.form && <Banner tone="danger" text={fieldErrors.form} />}

              <View style={{ gap: 6 }}>
                {fieldLabel('Nombre y apellido', true)}
                <TextInput value={draft.name} onChangeText={(name) => updateDraft({ name })} maxLength={120} style={inputStyle} accessibilityLabel="Nombre y apellido" />
                {fieldErrors.name && <AppText variant="sub" tone="danger">{fieldErrors.name}</AppText>}
              </View>

              <View style={{ gap: 6 }}>
                {fieldLabel('Correo institucional', isNew)}
                <TextInput
                  value={draft.email}
                  onChangeText={(email) => updateDraft({ email })}
                  editable={isNew}
                  autoCapitalize="none"
                  autoCorrect={false}
                  keyboardType="email-address"
                  maxLength={120}
                  placeholder="nombre@unlpam.example"
                  placeholderTextColor={c.ink3}
                  style={[inputStyle, !isNew && { opacity: 0.6 }]}
                  accessibilityLabel="Correo institucional"
                />
                {fieldErrors.email && <AppText variant="sub" tone="danger">{fieldErrors.email}</AppText>}
              </View>

              <View style={{ gap: 6 }}>
                {fieldLabel(isNew ? 'Contraseña inicial' : 'Nueva contraseña', isNew)}
                <TextInput
                  value={draft.password}
                  onChangeText={(password) => updateDraft({ password })}
                  secureTextEntry
                  autoCapitalize="none"
                  autoComplete="new-password"
                  placeholder={isNew ? 'Mínimo 10 caracteres, letras y números' : 'Dejala vacía para no cambiarla'}
                  placeholderTextColor={c.ink3}
                  style={inputStyle}
                  accessibilityLabel={isNew ? 'Contraseña inicial' : 'Nueva contraseña'}
                />
                {fieldErrors.password && <AppText variant="sub" tone="danger">{fieldErrors.password}</AppText>}
              </View>

              <View style={{ gap: 8 }}>
                {fieldLabel('Rol', true)}
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                  {ROLES.map((role) => (
                    <Pressable
                      key={role}
                      disabled={isSelf}
                      onPress={() => updateDraft({ role })}
                      accessibilityRole="button"
                      accessibilityState={{ selected: draft.role === role, disabled: isSelf }}
                      style={[selectStyle(draft.role === role), isSelf && { opacity: 0.6 }]}
                    >
                      <AppText variant="sub">{ROLE_LABEL[role]}</AppText>
                    </Pressable>
                  ))}
                </View>
                {fieldErrors.role && <AppText variant="sub" tone="danger">{fieldErrors.role}</AppText>}
              </View>

              <View style={{ gap: 8 }}>
                {fieldLabel('Alcance')}
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                  <Pressable disabled={isSelf || draft.role === 'gestion'} onPress={() => updateDraft({ unit_id: null })} accessibilityRole="button" accessibilityState={{ selected: draft.unit_id === null }} style={[selectStyle(draft.unit_id === null), (isSelf || draft.role === 'gestion') && { opacity: 0.6 }]}>
                    <AppText variant="sub">Global</AppText>
                  </Pressable>
                  {units.map((unit: Unit) => (
                    <Pressable key={unit.id} disabled={isSelf} onPress={() => updateDraft({ unit_id: unit.id })} accessibilityRole="button" accessibilityState={{ selected: draft.unit_id === unit.id, disabled: isSelf }} style={[selectStyle(draft.unit_id === unit.id), isSelf && { opacity: 0.6 }]}>
                      <AppText variant="sub">{unit.name}</AppText>
                    </Pressable>
                  ))}
                </View>
                {fieldErrors.unit_id && <AppText variant="sub" tone="danger">{fieldErrors.unit_id}</AppText>}
              </View>

              {!isNew && isSelf && <AppText variant="sub">No podés cambiar tu propio rol ni alcance.</AppText>}
              <View style={{ flexDirection: 'row', gap: 8 }}>
                <Button label="Cancelar" variant="quiet" onPress={closeEditor} disabled={busy} style={{ flex: 1 }} />
                <Button label={busy ? 'Guardando…' : isNew ? 'Crear usuario' : 'Guardar cambios'} onPress={() => { void save(); }} loading={busy} style={{ flex: 1 }} />
              </View>
            </ScrollView>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </View>
  );
}
