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

### Flujo principal (diagrama de secuencia)

Recorrido completo de un convenio: se arma, se envía a revisión, la autoridad firmante lo aprueba y se registra la firma.

![Diagrama de secuencia del flujo principal](diagramas/diagrama-secuencia-flujo-principal.png)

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
- **Expediente.** La UNLPam tramita expedientes en SUDOCU. Acá se guarda solo el número de expediente como texto, sin integración, porque el alcance del TP la excluye.
- **Pasantías.** El verificador controla el máximo de 20 h semanales de la Ley 26.427 (art. 13). El valor se configura en `config/convenios.php`.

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
| QR | Contiene `UNLPAM-CONV:` + un token aleatorio de 40 caracteres, sin datos del convenio. La API permite regenerarlo para invalidar el anterior (la web no lo ofrece). Si el usuario no tiene permiso, la API responde 404 para no revelar que el convenio existe. |
| Concurrencia | Bloqueo optimista con `version`: una edición basada en una versión vieja recibe 409 y no sobrescribe. |
| Auditoría | `audit_logs` registra login, altas, ediciones, vínculos, cambios de estado (con su fundamento), observaciones, exportaciones, aperturas por QR y descargas. |
| Privacidad | Datos de prueba mínimos y ficticios. Los DNI se enmascaran en listados. La ubicación se procesa en el teléfono y nunca se envía. Al cerrar sesión se borran la caché local y el token; los factores se conservan separados por cuenta en el almacenamiento seguro. |
| App móvil | Después de contraseña se elige Push, PIN o biometría. Cada cuenta se vincula por separado al teléfono con un código inicial por correo; el mismo teléfono puede usar varias cuentas sin compartir factores. Los códigos tienen hash, vencen a los 5 minutos y permiten 5 intentos. El PIN tiene hash bcrypt en servidor y hash local con sal, ambos por cuenta. La biometría protege una clave privada P-256 por cuenta en `expo-secure-store`; solo la clave pública se registra en el servidor, que valida firmas ligadas a un nonce de un solo uso. Consulta puede ver convenios, PDFs y la bandeja de revisión en modo lectura; su sincronización solo descarga datos. No ve Impacto ni registra firmas. Bloqueo local al volver del segundo plano tras 60 s. |

## 4. Trabajo sin conexión y sincronización

**Web (IndexedDB, `web/src/services/offline.ts`):**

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
Autoridad firmante puede aprobar y registrar firmas con conexión; la app no tiene cola de escritura.

## 5. Notificaciones

- **Disparadores** (servidor): revisión asignada, cambio de estado, observación nueva y escaneo diario de plazos (`alerts:scan`).
  El escaneo genera alertas de vencimiento dentro de la ventana configurada (90 días), de ingreso en preaviso y de vencido.
  Una clave de deduplicación evita repetirlas.
- **Contenido mínimo:** código y título, tipo, estado o fecha y enlace a la ficha (`link`).
  Al abrir la ficha, el servidor vuelve a comprobar el permiso.
- **Web:** contador en la barra lateral y la campana, más la pantalla *Alertas*.
- **App:** consulta `GET /alerts?since=` al abrirse y cada 2 minutos mientras está activa, y muestra cada aviso nuevo como **notificación local**. Al tocarla se abre la ficha.
- **Verificación móvil:** después de validar la contraseña, la API ofrece los métodos que fueron vinculados en ese teléfono. Push envía un código solo al token previamente registrado; PIN se valida con su hash del servidor; biometría autoriza una clave privada local protegida por el sistema operativo y el backend verifica una firma P-256 de un desafío único. Un teléfono nuevo requiere una verificación de correo inicial antes de vincular el token o registrar los métodos locales. Push con la app cerrada requiere un proyecto EAS compartido, un build nativo y credenciales de notificaciones Android/iOS.

## 6. Experiencia de uso y accesibilidad (WCAG 2.1 / ISO 9241-210)

- **Diseño centrado en las personas:** cuatro perfiles con tareas distintas.
  - Gestión: alta y carga.
  - Autoridad firmante: bandeja de revisión y verificador; aprueba y registra firmas.
  - Consulta: búsqueda y exportación.
  - Administración: consulta de convenios, exportación CSV, auditoría y gestión de usuarios; sin paneles ni operaciones sobre convenios.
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
| Propósito | Según rol: Gestión opera convenios; Administración consulta/exporta, revisa auditorías y gestiona usuarios | Consulta rápida en movimiento, lectura de QR y contexto de sede; Autoridad firmante también puede aprobar y registrar firmas |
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

**Necesidad.** El revisor descubre tarde, ya en la revisión, problemas que se podían detectar al cargar el convenio: que falte una parte, que no esté el PDF principal o que una pasantía tenga más horas que las permitidas. Cada devolución agrega días al trámite.

**Solución.** `ComplianceChecker` revisa tres reglas y las muestra en la ficha y en la bandeja de revisión:
1. Al menos **dos partes** registradas.
2. **Documento principal** adjunto en PDF.
3. En pasantías, ningún pasante con más de **20 h semanales** (Ley 26.427, art. 13).

Si alguna no se cumple, el servidor rechaza la aprobación y la web explica cuál falta.

**Validación con escenarios.** Los datos de prueba incluyen `CE-PAS-2026-044`, con una pasante de 24 h semanales. El verificador lo marca y la bandeja de revisión deshabilita "Aprobar". La prueba automática `test_verificador_bloquea_pasantia_con_mas_de_20_horas` lo comprueba.

## 10. Sostenibilidad institucional (adaptación de monetización)

La pestaña **Impacto** de la app estima las horas administrativas que se ahorran por mes.
El cálculo usa supuestos explícitos y editables:
- búsqueda de antecedentes: de 20 a 3 minutos;
- control de vencimientos: de 15 a 1 minuto;
- circuito de revisión: de 25 a 10 minutos.

No hay cobros.
