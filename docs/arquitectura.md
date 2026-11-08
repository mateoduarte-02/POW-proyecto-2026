# Arquitectura y decisiones de diseño

## 1. Vista general

```mermaid
flowchart LR
  subgraph Clientes
    W[Web Next.js<br/>IndexedDB + cola de sincronización]
    M[App Expo<br/>SecureStore + AsyncStorage]
  end
  subgraph Servidor
    A[API REST Laravel 12<br/>Sanctum · Policies · Servicios de dominio]
    S[(MySQL 8)]
    F[[Disco privado<br/>storage/app/private]]
    C{{Programador<br/>alerts:scan diario}}
  end
  W -- HTTPS + Bearer --> A
  M -- HTTPS + Bearer --> A
  A --> S
  A --> F
  C --> A
```

La web y la app son clientes de **una sola API**. Todas las reglas de negocio viven en el servidor:
estados, permisos, verificador de requisitos, relaciones entre instrumentos y códigos únicos.
Así los dos clientes se comportan igual. Los clientes solo validan para dar respuesta inmediata,
y el servidor vuelve a validar todo.

### Organización del backend (módulos)

| Capa | Ubicación | Responsabilidad |
|---|---|---|
| Enums de dominio | `app/Enums` | Tipos de instrumento, estados con su matriz de transiciones, órganos emisores. Agregar un tipo o estado nuevo = agregar un caso. |
| Modelos | `app/Models` | Relaciones Eloquent, alcance por unidad (`scopeVisibleTo`), filtros, cálculo de plazos. |
| Servicios | `app/Services` | `AgreementWorkflow` (transiciones), `ComplianceChecker` (verificador), `LinkService` (vínculos), `AlertService`, `AgreementCodeGenerator`. |
| Policies | `app/Policies/AgreementPolicy.php` | Matriz de permisos por rol y alcance. |
| Controladores | `app/Http/Controllers/Api` | HTTP fino: validan, autorizan, delegan en servicios, responden JSON. |
| Recursos | `app/Http/Resources` | Formato JSON estable para ambos clientes. |
| Configuración | `config/convenios.php` | Ventana de alertas, límites de pasantías, disco de documentos. |

## 2. Adaptaciones al contexto de la UNLPam

Antes de modelar se relevó el sitio institucional, el Sistema de Actos Resolutivos y la normativa sobre pasantías:

- **Siete facultades**, incluida la **Facultad de Ciencias de la Salud**, creada por la Asamblea Universitaria (Res. 01/2023).
  Se suman el Rectorado y los órganos de gobierno.
- **Unidad ≠ sede.** El Rectorado y Ciencias de la Salud funcionan en Santa Rosa y en General Pico.
  Por eso `campuses` es una tabla aparte (una unidad, muchas sedes) y la geolocalización trabaja por sede.
- **Resolución estructurada.** Los actos se identifican por órgano emisor, número y año
  (Asamblea Universitaria, Consejo Superior, Rector, Consejo Directivo, Decanato).
  Se guardan como tres campos y se muestran como "Resolución CS N.º 135/2021".
- **Expediente / SUDOCU.** La UNLPam tramita expedientes en SUDOCU (Res. 249/2020).
  Se registra la referencia como texto, sin integración, porque el alcance del TP la excluye.
- **Pasantías.** Los límites del validador provienen de la Ley 26.427 y del Régimen de Prácticas Educativas Internas (Res. CS 135/2021):
  hasta 20 h semanales, de 2 a 12 meses y hasta 10 pasantes por tutor/a.
  Las prácticas internas se marcan con `is_internal`. Sus dos partes son la unidad receptora y la unidad académica de origen,
  con lo cual se respeta la regla de "al menos dos partes".

## 3. Seguridad

| Requisito | Implementación |
|---|---|
| Autenticación para todo | Las rutas de datos requieren `auth:sanctum`; el login web, el inicio móvil y la verificación MFA son públicos. |
| Sesión | Token Bearer con vencimiento (8 h, configurable). La web cierra la sesión tras 30 min de inactividad. El usuario desactivado pierde sus tokens en el momento. |
| CSRF o equivalente | La API no usa cookies de sesión: el token viaja solo en `Authorization`, así que un sitio de terceros no puede generar peticiones autenticadas. CORS se limita al origen de la web (`CORS_ALLOWED_ORIGINS`). |
| Fuerza bruta | Límite de 5 intentos de login por minuto por correo e IP. La app descarta la sesión tras 5 PIN incorrectos. |
| Autorización en servidor | `AgreementPolicy` + `scopeVisibleTo` en fichas, búsquedas, exportación, estadísticas, alertas, QR y descargas. Un usuario de unidad nunca recibe datos de otra unidad. |
| Documentos | Solo PDF (extensión + MIME + firma binaria `%PDF-`), máximo 20 MB, nombre aleatorio en disco privado (`serve: false`), descarga autenticada y auditada, SHA-256 registrado. Nunca se sobrescriben: cada carga es una versión nueva. |
| CSV | Se neutraliza la inyección de fórmulas: las celdas que empiezan con `= + - @` o tabulación se anteponen con `'`. |
| QR | Contiene `UNLPAM-CONV:` + un token aleatorio de 40 caracteres, sin datos del convenio. Se puede regenerar para invalidar el anterior. Si el usuario no tiene permiso, la API responde 404 para no revelar que el convenio existe. |
| Concurrencia | Bloqueo optimista con `version`: una edición basada en una versión vieja recibe 409 y no sobrescribe. |
| Auditoría | `audit_logs` registra login, altas, ediciones, vínculos, cambios de estado (con su fundamento), observaciones, exportaciones, aperturas por QR y descargas. |
| Privacidad | Datos de prueba mínimos y ficticios. Los DNI se enmascaran en listados. La ubicación se procesa en el teléfono y nunca se envía. Al cerrar sesión se borran la caché local, el PIN y el token. |
| App móvil | MFA por código de correo antes de emitir el token; el código se guarda como hash y vence a los 5 minutos. Token en Keychain/Keystore (`expo-secure-store`). Del PIN se guarda solo su hash SHA-256 con sal. Bloqueo al volver de segundo plano tras 60 s. |

## 4. Trabajo sin conexión y sincronización

**Web (IndexedDB, `web/src/lib/offline.ts`):**

1. Cada lista o ficha consultada se guarda en el almacén `agreements`.
   Sin conexión, el registro y las fichas se leen desde ahí, con el mismo filtrado básico.
2. Las altas y ediciones hechas sin conexión van al almacén `queue`.
   Cada operación lleva un `client_op_id` y, si es una edición, la `version` sobre la que se hizo.
3. Al volver la conexión (evento `online`) se llama a `POST /sync/push`. El servidor aplica las operaciones en orden y devuelve una respuesta por cada una:
   - `applied`: se quita de la cola y se actualiza la caché.
   - `conflict`: el servidor tiene una versión más nueva. La operación queda marcada con la copia del servidor.
   - `rejected`: falló una validación o el convenio ya no es editable. Se muestra el motivo.
4. Después se llama a `GET /sync/pull?since=` para traer lo modificado por otros.

**Resolución de conflictos:** es explícita, nunca silenciosa. En *Sincronización*, la persona elige entre
"Conservar la del servidor" (descarta su cambio) o "Reaplicar mis cambios" (los reenvía sobre la versión actual).
Las transiciones de estado, los documentos y la revisión requieren conexión, porque dependen de reglas que solo el servidor puede garantizar.

**App (AsyncStorage):** guarda los convenios consultados, el perfil y la última copia del inicio para verlos sin conexión.
La app es de consulta, así que no tiene cola de escritura.

## 5. Notificaciones

- **Disparadores** (servidor): revisión asignada, cambio de estado, observación nueva y escaneo diario de plazos (`alerts:scan`).
  El escaneo genera alertas de vencimiento dentro de la ventana configurada (90 días), de ingreso en preaviso y de vencido.
  Una clave de deduplicación evita repetirlas.
- **Contenido mínimo:** código y título, tipo, estado o fecha y enlace a la ficha (`link`).
  Al abrir la ficha, el servidor vuelve a comprobar el permiso.
- **Web:** contador en la barra lateral y la campana, más la pantalla *Alertas*.
- **App:** consulta `GET /alerts?since=` al abrirse y cada 2 minutos mientras está activa, y muestra cada aviso nuevo como **notificación local**. Al tocarla se abre la ficha.
- **MFA móvil:** la API envía el código de verificación por correo y también por push al token presentado únicamente si ese dispositivo fue registrado tras una verificación por correo. El token Expo no se confía ni se registra antes de validar el código, ni se envía el código a otros dispositivos de la cuenta. Los avisos push pueden recibirse con la app cerrada; requieren un proyecto EAS compartido, un build nativo y credenciales de notificaciones Android/iOS.

## 6. Experiencia de uso y accesibilidad (WCAG 2.1 / ISO 9241-210)

- **Diseño centrado en las personas:** cuatro perfiles con tareas distintas.
  - Gestión: alta y carga.
  - Revisión: bandeja y verificador.
  - Consulta: búsqueda y exportación.
  - Administración: todo, más usuarios y auditoría.
- **Contraste:** todos los tokens de texto cumplen 4.5:1 en modo claro y oscuro. El modo claro es el predeterminado.
- **Estados no solo por color:** cada estado tiene etiqueta de texto y punto. Los niveles del verificador combinan ícono y texto.
- **Teclado y foco:** enlace "Saltar al contenido", foco visible, diálogos con foco inicial, cierre con Escape y devolución del foco. Las pestañas usan `role="tablist"`.
- **Formularios:** etiquetas asociadas, campos obligatorios marcados y errores junto al campo (`aria-invalid` y `aria-describedby`).
  Al enviar con errores, el foco va al primer campo con problema.
- **Prevención de errores:**
  - las transiciones piden fundamento y confirmación;
  - el verificador anticipa lo que bloqueará la aprobación;
  - la validación de PDF y tamaño ocurre antes de subir;
  - el PIN rechaza secuencias obvias.
- **Estados de interfaz:** carga (esqueletos), vacío con acción sugerida, error con reintento, sin conexión y sin permiso.
- **App:** áreas táctiles de al menos 44 px, `accessibilityLabel`/`Role`/`State` en todos los controles,
  regiones vivas para mensajes del PIN y del lector QR, y escalado de texto limitado a 1.6× para no romper el diseño.

## 7. Diferencias justificadas entre web y app

| Aspecto | Web | App |
|---|---|---|
| Propósito | Gestión completa: alta, edición, partes, personas, documentos, revisión, exportación | Consulta rápida en movimiento, lectura de QR, avisos, contexto de sede |
| Navegación | Barra lateral persistente + búsqueda global (se apila en pantallas angostas) | Pestañas inferiores (5 tareas frecuentes) + pila para fichas |
| Identificación | Contraseña | Contraseña + PIN local + biometría |
| Offline | Lectura y escritura con cola y resolución de conflictos | Lectura desde la caché |
| Funciones nativas | — | Cámara (QR), ubicación puntual, notificaciones locales, Keychain, vibración |

La edición de fichas largas y la carga de PDFs se resuelven mejor con teclado y pantalla grande.
En el teléfono, las tareas son breves y contextuales.

## 8. Atomic Design (app móvil)

| Nivel | Componentes | Composición |
|---|---|---|
| Átomos | `AppText`, `Icon`, `Button`, `IconButton`, `StatusBadge`, `Card` | Tokens de color, escala tipográfica, área táctil mínima |
| Moléculas | `ListRow` (AppText + Icon), `StatTile` (Card + AppText), `SearchField` (Icon + TextInput), `Banner` (Icon + AppText + IconButton), `PinDots` + `Keypad` (AppText + Icon + vibración), `Stepper` | Unidades de interacción reutilizables |
| Organismos | `AgreementList` (Card + ListRow + StatusBadge), `SedeCard` (Card + Button + lista de sedes + ubicación), `ScreenHeader` (AppText + IconButton) | Secciones completas usadas en varias pantallas |
| Pantallas | `src/app/**` (Expo Router) | Combinan organismos con datos de la API |

## 9. Innovación: verificador de requisitos

**Necesidad.** El revisor descubre tarde, ya en la revisión, problemas que se podían detectar al cargar el convenio.
Por ejemplo: una pasantía con más horas que las permitidas, un tutor con demasiados pasantes, un firmante que no estaba en funciones o una adenda sin el instrumento que modifica.
Cada devolución agrega días al trámite.

**Solución.** `ComplianceChecker` evalúa el convenio y devuelve controles clasificados en tres niveles:
- **Bloqueantes:**
  - menos de 2 partes;
  - falta el documento principal;
  - fechas incoherentes;
  - adenda sin el instrumento que modifica;
  - pasante con más de 20 h semanales;
  - duración fuera de 2 a 12 meses;
  - tutor con más de 10 pasantes activos.
- **Advertencias:**
  - específico sin marco vinculado;
  - falta póliza de seguro o tutor;
  - firmante fuera de su período de funciones a la fecha de firma.
- **Cumplidos.**

La aprobación se rechaza en el servidor si hay bloqueantes. Web y app muestran el mismo resultado.

**Validación con escenarios.** Los datos de prueba incluyen `CE-PAS-2026-044`, con una pasante de 24 h semanales.
El verificador lo marca y la bandeja de revisión deshabilita "Aprobar".
Las pruebas automáticas `test_verificador_bloquea_pasantia_con_mas_de_20_horas` y `test_aprobacion_bloqueada_por_observacion_pendiente` lo comprueban.

## 10. Sostenibilidad institucional (adaptación de monetización)

La pestaña **Impacto** de la app estima las horas administrativas que se ahorran por mes.
El cálculo usa supuestos explícitos y editables:
- búsqueda de antecedentes: de 20 a 3 minutos;
- control de vencimientos: de 15 a 1 minuto;
- circuito de revisión: de 25 a 10 minutos.

No hay cobros.
