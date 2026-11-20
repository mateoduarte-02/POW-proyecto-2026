import { ScrollView, View } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { AppText } from '@/components/atoms/AppText';
import { Card } from '@/components/atoms/Card';
import { ScreenHeader } from '@/components/organisms/ScreenHeader';
import { useSession } from '@/lib/session';
import { useTheme } from '@/lib/theme';
import type { User } from '@/lib/types';

const ROLE_LABEL: Record<User['role'], string> = {
  admin: 'Administración',
  gestion: 'Gestión',
  revision: 'Autoridad firmante',
  consulta: 'Consulta',
};

const ROLE_GUIDE: Record<User['role'], { title: string; body: string }[]> = {
  admin: [
    { title: 'Usuarios', body: 'Desde Usuarios podés buscar, crear, editar o desactivar cuentas, de acuerdo con tu alcance.' },
    { title: 'Consulta de convenios', body: 'Usá filtros y abrí una ficha para revisar los datos, descargar documentos y consultar el historial disponible.' },
    { title: 'Ajustes', body: 'Configurá el aspecto, el tamaño de letra, la foto de perfil y tus métodos de acceso. Este rol no registra firmas de identidad.' },
  ],
  gestion: [
    { title: 'Crear convenios', body: 'En Convenios aplicá filtros y elegí Nuevo convenio. Completá los datos y guardá el borrador para continuar más tarde.' },
    { title: 'Adjuntar documentación', body: 'En la ficha del convenio elegí una categoría, seleccioná un PDF y tocá Cargar documentación. Cada envío crea una versión nueva; el API registra origen, usuario, fecha, convenio y SHA-256.' },
    { title: 'Observaciones', body: 'Revisá los comentarios de la autoridad firmante y respondé desde la ficha. La app reemplaza automáticamente los textos detectados como ofensivos por “comentario ofensivo”.' },
  ],
  revision: [
    { title: 'Revisar convenios', body: 'Entrá en Revisión para consultar los trámites pendientes, revisar requisitos y abrir las observaciones asociadas.' },
    { title: 'Resolver y aprobar', body: 'Marcá observaciones y restricciones como resueltas cuando corresponda. El convenio se puede aprobar cuando no queden requisitos bloqueantes.' },
    { title: 'Firmar', body: 'Registrá y guardá primero tu firma de identidad en Ajustes. Para firmar un convenio aprobado, verificá tu identidad, ingresá el fundamento y confirmá la fecha; la app registra también hora y ubicación.' },
  ],
  consulta: [
    { title: 'Consultar', body: 'Buscá convenios con filtros, abrí una ficha y revisá su estado, partes, fechas, documentos y observaciones disponibles.' },
    { title: 'Descargar documentos', body: 'En la ficha tocá Abrir o compartir PDF. La descarga requiere conexión y respeta los permisos de tu cuenta.' },
    { title: 'Solo lectura', body: 'Este perfil no crea ni modifica convenios, no aprueba ni firma y no registra una firma de identidad.' },
  ],
};

const CONTEXT: Record<string, { title: string; body: string }> = {
  inicio: { title: 'Inicio', body: 'Consultá el resumen de actividad y los accesos disponibles para tu rol. Deslizá hacia abajo para actualizar los datos.' },
  convenios: { title: 'Convenios', body: 'Usá la búsqueda y los filtros para localizar un convenio. Tocá un resultado para abrir su ficha; Gestión también puede iniciar uno nuevo.' },
  convenio: { title: 'Ficha de convenio', body: 'La ficha reúne el estado, las partes, los documentos y las observaciones. Gestión puede adjuntar PDFs; cada documento muestra la constancia de carga generada por el servidor.' },
  'crear-convenio': { title: 'Crear convenio', body: 'Completá los campos obligatorios y seleccioná las opciones ofrecidas. Podés guardar un borrador y retomarlo desde la ficha correspondiente.' },
  revision: { title: 'Revisión y firma', body: 'Revisá los requisitos y observaciones antes de aprobar. Para firmar, necesitás una firma de identidad previamente guardada y una verificación biométrica válida.' },
  usuarios: { title: 'Usuarios', body: 'Buscá por nombre o correo. Abrí una cuenta para editar sus datos o estado, respetando los permisos de administración.' },
  qr: { title: 'Escáner QR', body: 'Enfocá el código del convenio con la cámara. El resultado abre la ficha si tu cuenta tiene permiso para consultarla.' },
  avisos: { title: 'Avisos', body: 'Revisá las notificaciones pendientes y tocá una para abrir el elemento relacionado. Podés actualizar la lista desde la pantalla.' },
  sincronizacion: { title: 'Sincronización', body: 'Revisá el estado de la conexión y de los cambios pendientes. Actualizá cuando tengas conexión para enviar y recibir cambios autorizados.' },
  ajustes: { title: 'Ajustes', body: 'Administrá la foto de perfil, preferencias visuales y verificación biométrica. La firma de identidad solo está disponible para Autoridad firmante y requiere confirmación biométrica.' },
};

const COMMON_STEPS = [
  'Iniciá sesión con tu cuenta y elegí uno de los métodos de verificación que tengas habilitados.',
  'Usá la campanita para los avisos y el ícono de ayuda del encabezado para instrucciones de la sección actual.',
  'En Ajustes podés cambiar el tema, el tamaño de letra, revisar este manual o cerrar la sesión.',
];

export default function AyudaScreen() {
  const { section } = useLocalSearchParams<{ section?: string }>();
  const { user } = useSession();
  const { c } = useTheme();
  const activeSection = typeof section === 'string' ? CONTEXT[section] : null;
  const guide = user ? ROLE_GUIDE[user.role] : [];

  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <ScreenHeader title="Ayuda y manual" back />
      <ScrollView contentContainerStyle={{ padding: 16, gap: 14 }}>
        {activeSection && (
          <Card style={{ padding: 14, gap: 6 }}>
            <AppText variant="eyebrow">AYUDA DE ESTA SECCIÓN</AppText>
            <AppText variant="heading">{activeSection.title}</AppText>
            <AppText variant="body">{activeSection.body}</AppText>
          </Card>
        )}
        <Card style={{ padding: 14, gap: 8 }}>
          <AppText variant="heading">Manual de usuario</AppText>
          <AppText variant="sub">Perfil: {user ? ROLE_LABEL[user.role] : '—'}</AppText>
          {COMMON_STEPS.map((step, index) => (
            <View key={step} style={{ gap: 2 }}>
              <AppText variant="label">Paso {index + 1}</AppText>
              <AppText variant="body">{step}</AppText>
            </View>
          ))}
        </Card>
        {guide.map((item) => (
          <Card key={item.title} style={{ padding: 14, gap: 6 }}>
            <AppText variant="heading">{item.title}</AppText>
            <AppText variant="body">{item.body}</AppText>
          </Card>
        ))}
      </ScrollView>
    </View>
  );
}
