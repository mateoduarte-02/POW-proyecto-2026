# Pruebas y limitaciones conocidas

## Pruebas automáticas de la API

`cd backend && php artisan test`: 24 pruebas de integración con SQLite en memoria y disco de archivos simulado.

| Archivo | Qué verifica |
|---|---|
| `AuthAndScopeTest` | Login con verificación MFA por correo antes de emitir token; el token push se registra solo tras verificar el correo y el código llega por push en inicios posteriores; credenciales inválidas; todas las rutas exigen sesión; un usuario de unidad solo ve su unidad; ficha ajena → 403; paneles restringidos para admin; exportación admin permitida; las estadísticas respetan el alcance; el rol consulta no puede crear |
| `AgreementRulesTest` | Código único y estado borrador al crear; edición con versión vieja → 409 sin sobrescribir; administración no puede crear, editar, gestionar partes, aprobar, devolver ni firmar; no se envía a revisión con una sola parte; Autoridad firmante (código `revision`) aprueba y registra la firma en el circuito completo; Gestión no puede registrar firmas; el verificador bloquea más de 20 h; una observación pendiente bloquea la aprobación; marco incompatible rechazado; la adenda no modifica el original |
| `DocumentsExportQrTest` | Rechazo de archivos que no son PDF; versionado y SHA-256; descarga con permiso y auditada; neutralización de fórmulas en CSV; la exportación solo incluye lo autorizado; QR opaco que respeta permisos; conflicto de versión en la sincronización; el escaneo de alertas no duplica |

## Verificación de los clientes

- Web: `npm run build` (compila, revisa tipos y lint) y `npx tsc --noEmit`.
- App: `npx tsc --noEmit` y `npx expo export --platform android` (genera el bundle completo).
- Notificaciones locales: se prueban en Expo Go o en un build nativo. Push MFA con la app cerrada en Android: requiere FCM v1 configurado en EAS, un development build instalado y que el teléfono haya completado antes una verificación MFA por correo; Expo Go no admite push remoto desde SDK 53.
- Para roles con permiso, en **Avisos** los botones de simulación generan notificaciones locales inmediatas solo en el dispositivo actual. Probá las tres con la app abierta y luego cerrada; al tocarlas deben volver a abrirla y navegar a Convenios, Inicio o Avisos. Administración no tiene acceso a Avisos ni recibe estas notificaciones.

## Ensayo del flujo completo en la web (13/11/2026)

Se recorrió el flujo de la demo de punta a punta en la web contra la API real (Laravel, base de prueba con los datos de demostración) con un script de Playwright:

| Paso | Usuario | Resultado |
|---|---|---|
| Crear un específico de colaboración con una **institución nueva** y su representante desde *Nuevo convenio* | `gestion.fi@` | Borrador `CE-COL-2026-059` creado, con la contraparte registrada |
| Agregar la parte UNLPam (Facultad de Ingeniería) con un **representante nuevo** | `gestion.fi@` | Dos partes registradas |
| Vincular una persona responsable nueva | `gestion.fi@` | OK |
| Adjuntar el PDF principal | `gestion.fi@` | OK, versión 1 con SHA-256 |
| Enviar a revisión con revisora asignada | `gestion.fi@` | Estado *En revisión* |
| Aprobar | `revision@` | Estado *Aprobado* |
| Registrar la firma (fecha de hoy) | `revision@` | Estado *Firmado*, transiciones en el historial |
| Crear un usuario de gestión, validar que pida unidad y cambiarle el rol | `admin@` | OK. El usuario nuevo ingresa y no ve *Usuarios* |

Durante el ensayo se corrigieron dos errores:
- Al tipear en un diálogo, el foco volvía al primer campo.
- Después de las 21 h, la fecha de firma por defecto era la del día siguiente (UTC), y el servidor la rechazaba por futura.

## Escenarios para pruebas con usuarios (DCU)

| # | Tarea | Perfil | Criterio de éxito | Qué registrar |
|---|---|---|---|---|
| 1 | Encontrar los convenios de Agronomía que vencen en 90 días y exportarlos | Consulta | Llega al CSV en menos de 1 minuto | Tiempo, errores, filtros usados |
| 2 | Cargar un específico de pasantía con pasante, tutor y PDF, y enviarlo a revisión | Gestión | Queda en revisión sin ayuda | Tiempo, campos con error, dudas |
| 3 | Revisar `CE-PAS-2026-044`, entender por qué no se puede aprobar y devolverlo | Revisión | Identifica el motivo y lo devuelve con observación | Si lee el verificador, tiempo |
| 4 | Registrar la firma de un convenio aprobado | Autoridad firmante | Fecha correcta y fundamento | Errores de fecha |
| 5 | Desde el teléfono, aprobar o firmar un convenio y abrir otro escaneando su QR | Autoridad firmante / cualquiera | La transición queda registrada; el QR abre la ficha en menos de 15 s | Problemas con permisos, fecha o cámara |
| 6 | Navegar todo el registro solo con teclado y lector de pantalla | Cualquiera | Completa la búsqueda y abre una ficha | Barreras de accesibilidad |

### Planilla para registrar las pruebas

Completar una fila por participante y tarea. Usar solo cuentas y datos ficticios. Estas pruebas las hace el grupo con personas reales; **no completar con datos inventados**.

| Fecha | Participante (perfil, sin nombre) | Escenario # | Dispositivo | Tiempo | ¿Completó sin ayuda? | Errores y dudas | Problemas de accesibilidad | Mejora propuesta |
|---|---|---|---|---|---|---|---|---|
| | | | | | | | | |
| | | | | | | | | |
| | | | | | | | | |

Al final, resumir los 3 problemas más frecuentes y qué se cambió en el diseño a partir de ellos (iteración del DCU).

## Limitaciones conocidas

- No hay firma digital, validación jurídica, OCR, correo automático de alertas de convenios ni integración con SUDOCU u otros sistemas de la UNLPam (fuera del alcance del TP). El único correo del sistema es el código MFA de inicio de sesión.
- Las alertas de convenios en la app son **locales** y se generan cuando consulta la API. El MFA puede enviar el código por push a dispositivos previamente verificados; registrar cada teléfono requiere validar por correo el primer inicio. El push requiere un proyecto EAS compartido, build nativo y credenciales de notificaciones Android/iOS.
- La app permite consultar convenios y, para Autoridad firmante, aprobar y registrar firmas. La edición, la carga de PDFs y la gestión de observaciones del circuito se hacen desde la web.
- La cola de escritura sin conexión de la web cubre altas y ediciones de ficha. Partes, documentos y transiciones requieren conexión.
- Las coordenadas de las sedes son aproximadas y sirven solo para la demostración. Se ajustan en `campuses`.
- Los límites del verificador de pasantías son configurables (`config/convenios.php`) y deben validarse con el área responsable antes de un uso real.
