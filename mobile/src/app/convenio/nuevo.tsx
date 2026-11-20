import { router } from 'expo-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Alert, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AppText } from '@/components/atoms/AppText';
import { Button } from '@/components/atoms/Button';
import { Card } from '@/components/atoms/Card';
import { IconButton } from '@/components/atoms/IconButton';
import { Banner } from '@/components/molecules/Banner';
import { ScreenHeader } from '@/components/organisms/ScreenHeader';
import { ApiError, api, OfflineError } from '@/lib/api';
import { fmtDate } from '@/lib/format';
import { cacheAgreements } from '@/lib/storage';
import { enqueueAgreement } from '@/lib/offlineQueue';
import { useSession } from '@/lib/session';
import { useTheme } from '@/lib/theme';
import type { Agreement, Unit } from '@/lib/types';

type AgreementType = 'marco_colaboracion' | 'especifico_colaboracion' | 'marco_pasantia' | 'especifico_pasantia' | 'adenda';
type Option<T extends string = string> = { value: T; label: string };
type Catalog = { types: Option<AgreementType>[]; resolution_bodies: Option[] };
type Organization = { id: number; name: string; cuit: string | null; kind: string };
type Representative = { id: number; full_name: string; position: string; valid_from: string; valid_to: string | null };
type Page<T> = { data: T[] };
type Draft = {
  title: string;
  unit_id: string;
  is_internal: boolean;
  legal_framework: string;
  resolution_body: string;
  file_reference: string;
  confidentiality: string;
  starts_at: string;
  ends_at: string;
  notice_days: string;
};
type OrganizationDraft = { name: string; kind: string; cuit: string; email: string; address: string };
type RepresentativeDraft = { full_name: string; position: string; valid_from: string; valid_to: string };
type SelectOption = { value: string; label: string };

const TYPES: Option<AgreementType>[] = [
  { value: 'marco_colaboracion', label: 'Marco de colaboración' },
  { value: 'especifico_colaboracion', label: 'Específico de colaboración' },
  { value: 'marco_pasantia', label: 'Marco de pasantía' },
  { value: 'especifico_pasantia', label: 'Específico de pasantía' },
  { value: 'adenda', label: 'Adenda' },
];
const RESOLUTION_BODIES: Option[] = [
  { value: 'asamblea', label: 'Asamblea Universitaria' },
  { value: 'consejo_superior', label: 'Consejo Superior' },
  { value: 'rector', label: 'Rector' },
  { value: 'consejo_directivo', label: 'Consejo Directivo' },
  { value: 'decanato', label: 'Decanato' },
];
const LEGAL_FRAMEWORKS = ['Estatuto universitario', 'Resolución de Consejo Superior', 'Régimen académico', 'Reglamentaciones específicas'];
const ORG_KINDS: Option[] = [
  { value: 'publica', label: 'Organismo público' },
  { value: 'privada', label: 'Empresa privada' },
  { value: 'universidad', label: 'Universidad' },
  { value: 'ong', label: 'ONG / fundación' },
  { value: 'otra', label: 'Otra' },
];
const CONFIDENTIALITIES: Option[] = [
  { value: 'ninguna', label: 'Sin cláusula' },
  { value: 'estandar', label: 'Cláusula estándar' },
  { value: 'reservada', label: 'Reservada' },
];
const RELATIONS: Partial<Record<AgreementType, { relation: string; label: string; types: AgreementType[] }>> = {
  especifico_colaboracion: { relation: 'enmarca', label: 'Convenio marco vinculado', types: ['marco_colaboracion'] },
  especifico_pasantia: { relation: 'enmarca', label: 'Convenio marco vinculado', types: ['marco_pasantia'] },
  adenda: { relation: 'modifica', label: 'Instrumento que modifica', types: ['marco_colaboracion', 'especifico_colaboracion', 'marco_pasantia', 'especifico_pasantia'] },
};
const NEW = '__nuevo__';
const emptyOrganization = (): OrganizationDraft => ({ name: '', kind: 'publica', cuit: '', email: '', address: '' });
const emptyRepresentative = (): RepresentativeDraft => ({ full_name: '', position: '', valid_from: '', valid_to: '' });

function today() {
  const date = new Date();
  date.setMinutes(date.getMinutes() - date.getTimezoneOffset());
  return date.toISOString().slice(0, 10);
}

function emptyDraft(unitId: string): Draft {
  return {
    title: '', unit_id: unitId, is_internal: false, legal_framework: '', resolution_body: 'consejo_superior',
    file_reference: '', confidentiality: 'ninguna', starts_at: today(), ends_at: '', notice_days: '60',
  };
}

function dateValid(value: string) {
  if (!value) return true;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00.000Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

function daysBetween(start: string, end: string): number | null {
  if (!start || !end || !dateValid(start) || !dateValid(end)) return null;
  return Math.round((Date.parse(`${end}T00:00:00.000Z`) - Date.parse(`${start}T00:00:00.000Z`)) / 86_400_000);
}

function suggestedNotice(start: string, end: string) {
  const days = daysBetween(start, end);
  if (days === null || days < 0) return '';
  return String(Math.min(730, days, Math.round(days / 2) + 5));
}

function validateDraft(draft: Draft) {
  const errors: Record<string, string> = {};
  if (draft.title.trim().length < 5) errors.title = 'Ingresá un título de al menos 5 caracteres.';
  if (!draft.unit_id) errors.unit_id = 'Elegí la unidad responsable.';
  if (draft.starts_at && !dateValid(draft.starts_at)) errors.starts_at = 'Ingresá una fecha válida con formato AAAA-MM-DD.';
  if (draft.ends_at && !dateValid(draft.ends_at)) errors.ends_at = 'Ingresá una fecha válida con formato AAAA-MM-DD.';
  if (dateValid(draft.starts_at) && dateValid(draft.ends_at) && draft.starts_at && draft.ends_at && draft.ends_at < draft.starts_at) {
    errors.ends_at = 'El vencimiento no puede ser anterior al inicio.';
  }
  const duration = daysBetween(draft.starts_at, draft.ends_at);
  const maxNotice = duration === null || duration < 0 ? 730 : Math.min(730, duration);
  if (draft.notice_days && (!/^\d+$/.test(draft.notice_days) || Number(draft.notice_days) > maxNotice)) {
    errors.notice_days = 'El preaviso no puede superar los días entre inicio y vencimiento (hasta 730).';
  }
  return errors;
}

function validateOrganization(value: OrganizationDraft) {
  const errors: Record<string, string> = {};
  if (value.name.trim().length < 3) errors.org_name = 'Ingresá el nombre de la institución.';
  if (value.cuit && !/^\d{2}-\d{8}-\d$/.test(value.cuit)) errors.org_cuit = 'El CUIT debe tener el formato 30-12345678-9.';
  if (value.email && !/^\S+@\S+\.\S+$/.test(value.email)) errors.org_email = 'Revisá el correo.';
  return errors;
}

function validateRepresentative(value: RepresentativeDraft) {
  const errors: Record<string, string> = {};
  if (value.full_name.trim().length < 3) errors.rep_name = 'Ingresá nombre y apellido.';
  if (value.position.trim().length < 2) errors.rep_position = 'Ingresá el cargo.';
  if (!value.valid_from || !dateValid(value.valid_from)) errors.rep_from = 'Indicá una fecha de inicio válida.';
  if (value.valid_to && !dateValid(value.valid_to)) errors.rep_to = 'Ingresá una fecha válida.';
  if (value.valid_from && value.valid_to && value.valid_to < value.valid_from) errors.rep_to = 'No puede ser anterior al inicio.';
  return errors;
}

function SelectField({ label, value, options, onChange, error, placeholder = 'Elegí una opción' }: {
  label: string; value: string; options: SelectOption[]; onChange: (value: string) => void; error?: string; placeholder?: string;
}) {
  const { c } = useTheme();
  const [visible, setVisible] = useState(false);
  const selected = options.find((option) => option.value === value);
  return (
    <View style={{ gap: 6 }}>
      <AppText variant="label">{label}</AppText>
      <Pressable onPress={() => setVisible(true)} accessibilityRole="button" accessibilityLabel={`${label}: ${selected?.label ?? placeholder}`}
        style={{ minHeight: 46, borderWidth: 1, borderColor: error ? c.danger : c.line2, borderRadius: 8, paddingHorizontal: 12, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', backgroundColor: c.surface }}>
        <AppText variant="body" numberOfLines={1} style={{ flex: 1, color: selected ? c.ink : c.ink3 }}>{selected?.label ?? placeholder}</AppText>
        <AppText variant="sub" style={{ color: c.ink3 }}>⌄</AppText>
      </Pressable>
      {error && <AppText variant="sub" tone="danger">{error}</AppText>}
      <Modal visible={visible} transparent animationType="slide" onRequestClose={() => setVisible(false)}>
        <View style={{ flex: 1, justifyContent: 'flex-end', backgroundColor: '#0008' }}>
          <View style={{ maxHeight: '75%', backgroundColor: c.bg, borderTopLeftRadius: 18, borderTopRightRadius: 18, padding: 16 }}>
            <AppText variant="heading" style={{ marginBottom: 10 }}>{label}</AppText>
            <ScrollView>
              {options.map((option) => {
                const isSelected = option.value === value;
                return (
                  <Pressable key={`${option.value}-${option.label}`} onPress={() => { onChange(option.value); setVisible(false); }}
                    accessibilityRole="button" accessibilityState={{ selected: isSelected }}
                    style={{ minHeight: 48, justifyContent: 'center', paddingHorizontal: 12, borderBottomWidth: 1, borderBottomColor: c.line, backgroundColor: isSelected ? c.accentSoft : 'transparent' }}>
                    <AppText variant="body" style={{ color: isSelected ? c.accent : c.ink }}>{option.label}</AppText>
                  </Pressable>
                );
              })}
            </ScrollView>
            <Button label="Cancelar" variant="quiet" onPress={() => setVisible(false)} style={{ marginTop: 8 }} />
          </View>
        </View>
      </Modal>
    </View>
  );
}

function CalendarDateField({ label, value, onChange, error, optional = false }: {
  label: string; value: string; onChange: (value: string) => void; error?: string; optional?: boolean;
}) {
  const { c, fontScale } = useTheme();
  const insets = useSafeAreaInsets();
  const [visible, setVisible] = useState(false);
  const [month, setMonth] = useState(() => new Date());
  const open = () => {
    const selected = value ? new Date(`${value}T00:00:00`) : new Date();
    setMonth(new Date(selected.getFullYear(), selected.getMonth(), 1));
    setVisible(true);
  };
  const year = month.getFullYear();
  const monthIndex = month.getMonth();
  const firstDay = (new Date(year, monthIndex, 1).getDay() + 6) % 7;
  const daysInMonth = new Date(year, monthIndex + 1, 0).getDate();
  const cellCount = Math.ceil((firstDay + daysInMonth) / 7) * 7;

  const selectDay = (day: number) => {
    onChange(`${year}-${String(monthIndex + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`);
    setVisible(false);
  };

  return (
    <View style={{ gap: 6 }}>
      <AppText variant="label">{label}</AppText>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
        <TextInput
          value={value ? fmtDate(value) : ''}
          editable={false}
          placeholder="dd/mm/aaaa"
          placeholderTextColor={c.ink3}
          accessibilityLabel={label}
          style={{ flex: 1, minHeight: 46, borderWidth: 1, borderColor: error ? c.danger : c.line2, borderRadius: 8, paddingHorizontal: 12, color: c.ink, backgroundColor: c.surface, fontSize: 15 * fontScale }}
        />
        <IconButton icon="calendar" label={`Seleccionar fecha para ${label}`} onPress={open} />
      </View>
      {error && <AppText variant="sub" tone="danger">{error}</AppText>}
      <Modal visible={visible} transparent animationType="slide" onRequestClose={() => setVisible(false)}>
        <View style={{ flex: 1, justifyContent: 'flex-end', backgroundColor: '#0008' }}>
          <View style={{ backgroundColor: c.bg, borderTopLeftRadius: 18, borderTopRightRadius: 18, padding: 16, paddingBottom: insets.bottom + 12 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
              <IconButton icon="left" label="Mes anterior" onPress={() => setMonth((current) => new Date(current.getFullYear(), current.getMonth() - 1, 1))} />
              <AppText variant="heading">{month.toLocaleDateString('es-AR', { month: 'long', year: 'numeric' })}</AppText>
              <IconButton icon="right" label="Mes siguiente" onPress={() => setMonth((current) => new Date(current.getFullYear(), current.getMonth() + 1, 1))} />
            </View>
            <View style={{ flexDirection: 'row', marginTop: 10 }}>
              {['L', 'M', 'X', 'J', 'V', 'S', 'D'].map((day, index) => (
                <View key={`${day}-${index}`} style={{ width: `${100 / 7}%`, alignItems: 'center', paddingVertical: 8 }}>
                  <AppText variant="sub">{day}</AppText>
                </View>
              ))}
            </View>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
              {Array.from({ length: cellCount }, (_, index) => {
                const day = index - firstDay + 1;
                if (day < 1 || day > daysInMonth) return <View key={`empty-${index}`} style={{ width: `${100 / 7}%`, minHeight: 44 }} />;
                const date = `${year}-${String(monthIndex + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
                const selected = date === value;
                return (
                  <Pressable key={date} onPress={() => selectDay(day)} accessibilityRole="button" accessibilityLabel={fmtDate(date)} accessibilityState={{ selected }}
                    style={{ width: `${100 / 7}%`, minHeight: 44, alignItems: 'center', justifyContent: 'center' }}>
                    <View style={{ width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center', backgroundColor: selected ? c.accent : 'transparent' }}>
                      <AppText variant="body" style={{ color: selected ? c.accentInk : c.ink }}>{day}</AppText>
                    </View>
                  </Pressable>
                );
              })}
            </View>
            <View style={{ flexDirection: 'row', gap: 8, marginTop: 8 }}>
              {optional && <Button label="Sin fecha" variant="quiet" onPress={() => { onChange(''); setVisible(false); }} style={{ flex: 1 }} />}
              <Button label="Cerrar" variant="secondary" onPress={() => setVisible(false)} style={{ flex: 1 }} />
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
}

export default function NuevoConvenioScreen() {
  const { c, fontScale } = useTheme();
  const { user, units } = useSession();
  const insets = useSafeAreaInsets();
  const [type, setType] = useState<AgreementType>('especifico_colaboracion');
  const [draft, setDraft] = useState(() => emptyDraft(user?.unit ? String(user.unit.id) : ''));
  const [catalog, setCatalog] = useState<Catalog | null>(null);
  const [catalogError, setCatalogError] = useState<string | null>(null);
  const [organizations, setOrganizations] = useState<Organization[]>([]);
  const [organizationsError, setOrganizationsError] = useState<string | null>(null);
  const [organizationId, setOrganizationId] = useState('');
  const [organizationDraft, setOrganizationDraft] = useState(emptyOrganization);
  const [representativeId, setRepresentativeId] = useState('');
  const [representativeDraft, setRepresentativeDraft] = useState(emptyRepresentative);
  const [representatives, setRepresentatives] = useState<Representative[]>([]);
  const [representativesError, setRepresentativesError] = useState<string | null>(null);
  const [relatedAgreements, setRelatedAgreements] = useState<Agreement[]>([]);
  const [relatedId, setRelatedId] = useState('');
  const [relatedError, setRelatedError] = useState<string | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const createdIds = useRef<{ organization?: number; representative?: number }>({});

  const isNewOrganization = organizationId === NEW;
  const isNewRepresentative = representativeId === NEW;
  const allowedUnits = useMemo(
    () => user?.scope === 'global' ? units : units.filter((unit) => unit.id === user?.unit?.id),
    [units, user?.scope, user?.unit?.id],
  );
  const compat = RELATIONS[type];

  useEffect(() => {
    if (user?.unit) setDraft((current) => current.unit_id ? current : { ...current, unit_id: String(user.unit?.id) });
  }, [user?.unit]);

  useEffect(() => {
    api.get<Catalog>('/catalog').then(setCatalog).catch((error: unknown) => {
      setCatalogError(error instanceof Error ? error.message : 'No se pudo cargar el catálogo de convenios.');
    });
    api.get<Page<Organization>>('/parties', { per_page: 100 }).then((response) => {
      setOrganizations(response.data);
      setOrganizationsError(null);
    }).catch((error: unknown) => {
      setOrganizationsError(error instanceof Error ? error.message : 'No se pudieron cargar las contrapartes.');
    });
  }, []);

  useEffect(() => {
    setRelatedId('');
    if (!compat) {
      setRelatedAgreements([]);
      setRelatedError(null);
      return;
    }
    api.get<Page<Agreement>>('/agreements', { per_page: 50, sort: 'code' }).then((response) => {
      setRelatedAgreements(response.data.filter((agreement) =>
        compat.types.includes(agreement.type as AgreementType) && ['aprobado', 'firmado', 'revision'].includes(agreement.status),
      ));
      setRelatedError(null);
    }).catch((error: unknown) => {
      setRelatedAgreements([]);
      setRelatedError(error instanceof Error ? error.message : 'No se pudieron cargar los convenios compatibles.');
    });
  }, [compat]);

  useEffect(() => {
    setRepresentativeId('');
    setRepresentativesError(null);
    if (!organizationId || organizationId === NEW) {
      setRepresentatives([]);
      return;
    }
    api.get<{ data: Representative[] }>('/representatives', { organization_id: organizationId }).then((response) => {
      setRepresentatives(response.data);
    }).catch((error: unknown) => {
      setRepresentatives([]);
      setRepresentativesError(error instanceof Error ? error.message : 'No se pudieron cargar los representantes.');
    });
  }, [organizationId]);

  const updateDraft = (values: Partial<Draft>) => {
    setDraft((current) => ({ ...current, ...values }));
    setErrors((current) => {
      const next = { ...current };
      Object.keys(values).forEach((key) => delete next[key]);
      delete next.form;
      return next;
    });
  };
  const updateOrganization = (values: Partial<OrganizationDraft>) => {
    setOrganizationDraft((current) => ({ ...current, ...values }));
    setErrors((current) => {
      const next = { ...current };
      Object.keys(values).forEach((key) => delete next[`org_${key}`]);
      delete next.form;
      return next;
    });
  };
  const updateRepresentative = (values: Partial<RepresentativeDraft>) => {
    setRepresentativeDraft((current) => ({ ...current, ...values }));
    setErrors((current) => {
      const next = { ...current };
      Object.keys(values).forEach((key) => delete next[`rep_${key === 'full_name' ? 'name' : key === 'valid_from' ? 'from' : key === 'valid_to' ? 'to' : key}`]);
      delete next.form;
      return next;
    });
  };

  const validate = () => ({
    ...validateDraft(draft),
    ...(isNewOrganization ? validateOrganization(organizationDraft) : {}),
    ...(isNewRepresentative ? validateRepresentative(representativeDraft) : {}),
  });

  const save = async () => {
    const validation = validate();
    setErrors(validation);
    if (Object.keys(validation).length) return;

    setBusy(true);
    try {
      let organization = organizationId && !isNewOrganization ? organizations.find((item) => String(item.id) === organizationId) : undefined;
      let resolvedOrganizationId = organization?.id ?? null;
      if (isNewOrganization) {
        if (!createdIds.current.organization) {
          const response = await api.post<{ data: Organization }>('/parties', {
            name: organizationDraft.name.trim(),
            kind: organizationDraft.kind,
            cuit: organizationDraft.cuit.trim() || null,
            email: organizationDraft.email.trim() || null,
            address: organizationDraft.address.trim() || null,
          });
          createdIds.current.organization = response.data.id;
          organization = response.data;
        }
        resolvedOrganizationId = createdIds.current.organization ?? null;
      }

      let representative = representativeId && !isNewRepresentative
        ? representatives.find((item) => String(item.id) === representativeId)
        : undefined;
      let resolvedRepresentativeId = representative?.id ?? null;
      if (isNewRepresentative && resolvedOrganizationId) {
        if (!createdIds.current.representative) {
          const response = await api.post<{ data: Representative }>('/representatives', {
            organization_id: resolvedOrganizationId,
            full_name: representativeDraft.full_name.trim(),
            position: representativeDraft.position.trim(),
            valid_from: representativeDraft.valid_from,
            valid_to: representativeDraft.valid_to || null,
          });
          createdIds.current.representative = response.data.id;
        }
        resolvedRepresentativeId = createdIds.current.representative ?? null;
      }

      const payload = {
        title: draft.title.trim(),
        unit_id: Number(draft.unit_id),
        is_internal: draft.is_internal,
        legal_framework: draft.legal_framework || null,
        resolution_body: draft.resolution_body || null,
        file_reference: draft.file_reference.trim() || null,
        confidentiality: draft.confidentiality,
        starts_at: draft.starts_at || null,
        ends_at: draft.ends_at || null,
        notice_days: draft.notice_days === '' ? null : Number(draft.notice_days),
        type,
        ...(relatedId && compat ? { related_id: Number(relatedId), relation: compat.relation } : {}),
      };
      const response = await api.post<{ data: Agreement }>('/agreements', payload);
      await cacheAgreements([response.data], true);

      let partyWarning = '';
      if (resolvedOrganizationId) {
        try {
          await api.post(`/agreements/${response.data.id}/parties`, {
            role: 'contraparte',
            organization_id: resolvedOrganizationId,
            representative_id: resolvedRepresentativeId,
          });
        } catch (error) {
          partyWarning = error instanceof Error ? ` El borrador se creó, pero no se pudo asociar la contraparte: ${error.message}` : ' El borrador se creó, pero no se pudo asociar la contraparte.';
        }
      }

      Alert.alert(
        'Borrador creado',
        `Se creó el convenio ${response.data.code}.${partyWarning}`,
        [{ text: 'Ver convenio', onPress: () => router.replace(`/convenio/${response.data.id}` as never) }],
      );
    } catch (error) {
      if (error instanceof OfflineError && !isNewOrganization && !isNewRepresentative && !organizationId && !relatedId) {
        try {
          await enqueueAgreement({
            title: draft.title.trim(),
            unit_id: Number(draft.unit_id),
            is_internal: draft.is_internal,
            legal_framework: draft.legal_framework || null,
            resolution_body: draft.resolution_body || null,
            file_reference: draft.file_reference.trim() || null,
            confidentiality: draft.confidentiality,
            starts_at: draft.starts_at || null,
            ends_at: draft.ends_at || null,
            notice_days: draft.notice_days === '' ? null : Number(draft.notice_days),
            type,
          }, `Alta: ${draft.title.trim()}`);
          router.replace('/(tabs)/sincronizacion' as never);
          return;
        } catch (queueError) {
          setErrors((current) => ({
            ...current,
            form: queueError instanceof Error ? queueError.message : 'No se pudo guardar el borrador sin conexión.',
          }));
          return;
        }
      } else if (error instanceof OfflineError) {
        setErrors((current) => ({
          ...current,
          form: 'Sin conexión no se pueden guardar contrapartes ni vínculos. Quitá esas selecciones e intentá guardar el borrador para enviarlo después.',
        }));
        return;
      }
      if (error instanceof ApiError && error.errors) {
        setErrors((current) => ({
          ...current,
          ...Object.fromEntries(Object.entries(error.errors ?? {}).map(([key, messages]) => [key, messages[0]])),
        }));
      }
      setErrors((current) => ({
        ...current,
        form: error instanceof OfflineError
          ? 'No hay conexión. Conectate a internet para guardar el convenio y sus datos asociados.'
          : error instanceof Error ? error.message : 'No se pudo guardar el convenio.',
      }));
    } finally {
      setBusy(false);
    }
  };

  const inputStyle = {
    minHeight: 46,
    borderWidth: 1,
    borderColor: c.line2,
    borderRadius: 8,
    paddingHorizontal: 12,
    color: c.ink,
    backgroundColor: c.surface,
    fontSize: 15 * fontScale,
  } as const;
  const field = (label: string, value: string, onChange: (value: string) => void, options?: {
    error?: string; placeholder?: string; keyboardType?: 'default' | 'email-address' | 'numbers-and-punctuation' | 'number-pad'; maxLength?: number;
  }) => (
    <View style={{ gap: 6 }}>
      <AppText variant="label">{label}</AppText>
      <TextInput value={value} onChangeText={onChange} placeholder={options?.placeholder} placeholderTextColor={c.ink3}
        keyboardType={options?.keyboardType ?? 'default'} maxLength={options?.maxLength} style={[inputStyle, options?.error ? { borderColor: c.danger } : undefined]} />
      {options?.error && <AppText variant="sub" tone="danger">{options.error}</AppText>}
    </View>
  );
  const typeOptions = catalog?.types.length ? catalog.types : TYPES;
  const resolutionOptions = catalog?.resolution_bodies.length ? catalog.resolution_bodies : RESOLUTION_BODIES;
  const unitOptions = [
    { value: '', label: 'Elegí una unidad' },
    ...allowedUnits.map((unit: Unit) => ({ value: String(unit.id), label: unit.name })),
  ];
  const organizationOptions: SelectOption[] = [
    { value: '', label: 'Elegir más tarde' },
    ...organizations.map((organization) => ({ value: String(organization.id), label: organization.name })),
    { value: NEW, label: '+ Crear nueva institución…' },
  ];
  const representativeOptions: SelectOption[] = [
    { value: '', label: 'Sin representante por ahora' },
    ...representatives.map((item) => ({
      value: String(item.id),
      label: `${item.full_name} — ${item.position} (desde ${item.valid_from})`,
    })),
    { value: NEW, label: '+ Agregar nuevo representante…' },
  ];
  const relatedOptions: SelectOption[] = [
    { value: '', label: 'Sin vincular por ahora' },
    ...relatedAgreements.map((agreement) => ({ value: String(agreement.id), label: `${agreement.code} · ${agreement.title}` })),
  ];

  if (user?.role !== 'gestion') {
    return (
      <View style={{ flex: 1, backgroundColor: c.bg }}>
        <ScreenHeader title="Nuevo convenio" back />
        <View style={{ padding: 16 }}><Banner tone="warn" text="Tu rol no permite crear convenios." /></View>
      </View>
    );
  }

  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <ScreenHeader title="Nuevo convenio" back />
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 16, gap: 12, paddingBottom: 16 }}>
          {errors.form && <Banner tone="danger" text={errors.form} />}
          {catalogError && <Banner tone="warn" text={`No se pudo actualizar el catálogo; se muestran las opciones disponibles en la app. ${catalogError}`} />}
          {organizationsError && <Banner tone="warn" text={`No se pudieron cargar las contrapartes. Podés crear el convenio sin asociar una. ${organizationsError}`} />}

          <Card style={{ padding: 14, gap: 10 }}>
            <AppText variant="label">Tipo de instrumento</AppText>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
              {typeOptions.map((option) => {
                const selected = option.value === type;
                return (
                  <Pressable key={option.value} onPress={() => setType(option.value)} accessibilityRole="button" accessibilityState={{ selected }}
                    style={{ minHeight: 40, paddingHorizontal: 12, borderRadius: 20, borderWidth: 1, borderColor: selected ? c.accent : c.line2, backgroundColor: selected ? c.accentSoft : c.surface, justifyContent: 'center' }}>
                    <AppText variant="sub" style={{ color: selected ? c.accent : c.ink }}>{option.label}</AppText>
                  </Pressable>
                );
              })}
            </ScrollView>
          </Card>

          <Card style={{ padding: 14, gap: 12 }}>
            <SelectField
              label="Contraparte"
              value={organizationId}
              options={organizationOptions}
              onChange={(value) => {
                if (value !== organizationId) createdIds.current = {};
                setOrganizationId(value);
              }}
            />
            {organizationId !== '' && (
              <>
                {isNewOrganization && (
                  <View style={{ gap: 12, padding: 12, borderWidth: 1, borderColor: c.line, borderRadius: 8 }}>
                    <AppText variant="label">Nueva institución</AppText>
                    {field('Nombre', organizationDraft.name, (name) => updateOrganization({ name }), { error: errors.org_name, maxLength: 160 })}
                    <SelectField label="Tipo" value={organizationDraft.kind} options={ORG_KINDS} onChange={(kind) => updateOrganization({ kind })} />
                    {field('CUIT', organizationDraft.cuit, (cuit) => updateOrganization({ cuit }), { error: errors.org_cuit, placeholder: '30-12345678-9', keyboardType: 'numbers-and-punctuation', maxLength: 13 })}
                    {field('Correo', organizationDraft.email, (email) => updateOrganization({ email }), { error: errors.org_email, keyboardType: 'email-address', maxLength: 120 })}
                    {field('Domicilio', organizationDraft.address, (address) => updateOrganization({ address }), { maxLength: 160 })}
                  </View>
                )}
                {!isNewOrganization && representativesError && <Banner tone="warn" text={representativesError} />}
                <SelectField
                  label="Representante de la contraparte"
                  value={representativeId}
                  options={representativeOptions}
                  onChange={(value) => {
                    if (value !== representativeId) createdIds.current.representative = undefined;
                    setRepresentativeId(value);
                  }}
                />
                {isNewRepresentative && (
                  <View style={{ gap: 12, padding: 12, borderWidth: 1, borderColor: c.line, borderRadius: 8 }}>
                    <AppText variant="label">Nuevo representante</AppText>
                    {field('Nombre y apellido', representativeDraft.full_name, (full_name) => updateRepresentative({ full_name }), { error: errors.rep_name, maxLength: 120 })}
                    {field('Cargo', representativeDraft.position, (position) => updateRepresentative({ position }), { error: errors.rep_position, maxLength: 80 })}
                    <CalendarDateField label="En funciones desde" value={representativeDraft.valid_from} onChange={(valid_from) => updateRepresentative({ valid_from })} error={errors.rep_from} />
                    <CalendarDateField label="Hasta (opcional)" value={representativeDraft.valid_to} onChange={(valid_to) => updateRepresentative({ valid_to })} error={errors.rep_to} optional />
                  </View>
                )}
              </>
            )}
            {compat && (
              <>
                {relatedError && <Banner tone="warn" text={relatedError} />}
                <SelectField label={compat.label} value={relatedId} options={relatedOptions} onChange={setRelatedId} />
              </>
            )}
          </Card>

          <Card style={{ padding: 14, gap: 12 }}>
            {field('Título *', draft.title, (title) => updateDraft({ title }), { error: errors.title, maxLength: 200 })}
            <SelectField label="Unidad responsable *" value={draft.unit_id} options={unitOptions} onChange={(unit_id) => updateDraft({ unit_id })} error={errors.unit_id} />
            <SelectField label="Confidencialidad" value={draft.confidentiality} options={CONFIDENTIALITIES} onChange={(confidentiality) => updateDraft({ confidentiality })} />
            <SelectField
              label="Marco legal"
              value={draft.legal_framework}
              options={[{ value: '', label: 'Sin indicar' }, ...LEGAL_FRAMEWORKS.map((value) => ({ value, label: value }))]}
              onChange={(legal_framework) => updateDraft({ legal_framework })}
            />
            {field('Expediente', draft.file_reference, (file_reference) => updateDraft({ file_reference }), { placeholder: 'Expte. N.º 733/2026', maxLength: 60 })}
          </Card>

          <Card style={{ padding: 14, gap: 12 }}>
            <AppText variant="eyebrow">Resolución aprobatoria</AppText>
            <SelectField label="Órgano emisor" value={draft.resolution_body} options={resolutionOptions} onChange={(resolution_body) => updateDraft({ resolution_body })} />
            <View style={{ gap: 6 }}>
              <AppText variant="label">Número</AppText>
              <TextInput value="Automático" editable={false} style={[inputStyle, { opacity: 0.65 }]} />
            </View>
          </Card>

          <Card style={{ padding: 14, gap: 12 }}>
            <AppText variant="eyebrow">Plazos</AppText>
            <CalendarDateField label="Inicio" value={draft.starts_at} onChange={(starts_at) => {
              const notice_days = suggestedNotice(starts_at, draft.ends_at);
              updateDraft({ starts_at, ...(notice_days ? { notice_days } : {}) });
            }} error={errors.starts_at} />
            <CalendarDateField label="Vencimiento" value={draft.ends_at} onChange={(ends_at) => {
              const notice_days = suggestedNotice(draft.starts_at, ends_at);
              updateDraft({ ends_at, ...(notice_days ? { notice_days } : {}) });
            }} error={errors.ends_at} optional />
            <AppText variant="sub">El vencimiento puede quedar vacío si el convenio no tiene fecha de finalización.</AppText>
            {field('Preaviso (días)', draft.notice_days, (notice_days) => updateDraft({ notice_days }), { error: errors.notice_days, keyboardType: 'number-pad', maxLength: 3 })}
            <AppText variant="sub">Sugerido: la mitad de la duración + 5 días, sin superar la duración total.</AppText>
          </Card>

        </ScrollView>
        <View style={{ flexDirection: 'row', gap: 8, paddingHorizontal: 16, paddingTop: 12, paddingBottom: Math.max(insets.bottom, 12) + 8, backgroundColor: c.bg, borderTopWidth: 1, borderTopColor: c.line }}>
          <Button label="Cancelar" variant="quiet" disabled={busy} onPress={() => router.back()} style={{ flex: 1 }} />
          <Button label={busy ? 'Guardando…' : 'Guardar borrador'} loading={busy} onPress={() => { void save(); }} style={{ flex: 1 }} />
        </View>
      </KeyboardAvoidingView>
    </View>
  );
}
