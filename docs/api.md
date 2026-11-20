# API REST

Base: `http://localhost:8000/api` · Formato: JSON (UTF-8) · Fechas: `YYYY-MM-DD` · Fechas y horas: ISO 8601.

Las rutas de acceso móvil indicadas abajo son públicas hasta emitir el token. Las rutas de datos requieren `Authorization: Bearer <token>` y `Accept: application/json`.

## Errores

| Código | Cuándo | Cuerpo |
|---|---|---|
| 401 | Sin token o token vencido | `{ "message": "Sesión vencida o no iniciada.", "code": "unauthenticated" }` |
| 403 | Rol o unidad sin permiso | `{ "message": "..." }` |
| 404 | Recurso inexistente (también QR sin permiso) | `{ "message": "...", "code": "not_found" }` |
| 409 | Edición sobre una versión vieja | `{ "message": "...", "code": "version_conflict", "current": { ...convenio vigente } }` |
| 422 | Validación de campos | `{ "message": "...", "errors": { "campo": ["mensaje"] } }` |
| 422 | Regla de negocio | `{ "message": "...", "code": "parties_min", "details": [ ... ] }` |
| 429 | Demasiados intentos | `{ "message": "Demasiados intentos. Esperá un minuto." }` |

Códigos de regla de negocio (`code`):
- Transiciones: `invalid_transition`, `forbidden_transition`, `reason_required`.
- Requisitos de aprobación: `parties_min`, `pending_observations`, `compliance_failed` (con `details`), `compliance_check_stale`, `invalid_compliance_resolution`.
- Firma: `signed_at_required`, `signed_at_future`, `signed_at_time_future`.
- Vínculos: `self_link`, `incompatible_framework`, `inactive_framework`, `not_specific`, `not_amendment`, `target_draft`, `type_mismatch`, `antecedent_not_signed`, `circular_link`.
- Partes y documentos: `representative_mismatch`, `invalid_pdf`.

## Autenticación — `/auth`

| Método | Ruta | Descripción |
|---|---|---|
| POST | `/auth/login` | `{ email, password, device_name? }` → `{ token, expires_at, user }`. Límite: 5 intentos por minuto. Solo web. |
| POST | `/auth/mobile/login` | `{ email, password, device_id, push_token? }` → teléfono nuevo para esa cuenta: `{ mfa_required, email, expires_at }`; dispositivo vinculado: `{ challenge_required, challenge_id, nonce, expires_at, user_id, methods }`. No emite token todavía. El vínculo y los factores se guardan por cuenta, de modo que un teléfono puede usarse con varias cuentas. |
| POST | `/auth/mfa/verify` | Alta inicial para esa cuenta: `{ email, code, device_id, push_token?, device_name? }` → token y `device_setup_required`. El código por correo vincula la cuenta al teléfono. |
| POST | `/auth/mobile/login/push` | `{ challenge_id }` → envía un código solo al push previamente vinculado a ese dispositivo. |
| POST | `/auth/mobile/login/verify` | `{ challenge_id, method, code? o pin? o signature?, device_name? }` → verifica Push, PIN o biometría y emite el token. PIN: 4 dígitos. Biometría: firma ECDSA P-256 del `challenge_id:nonce`; el móvil envía solo la firma, nunca la clave privada. El desafío vence a los 5 minutos y permite hasta 5 intentos. |
| GET | `/auth/me` | Usuario actual: `{ user: { id, name, email, role, unit, scope } }` |
| POST | `/auth/logout` | Revoca el token actual. |
| PUT | `/auth/devices/credentials` | Autenticado. `{ device_id, pin?, biometric_public_key? }` registra PIN (hash bcrypt) y/o el punto público P-256 en hexadecimal. |
| POST | `/auth/devices/credentials/reset` | Autenticado. `{ device_id }` elimina los factores locales de esa cuenta en ese teléfono. El cierre de sesión no los elimina. |

## Perfil móvil — `/profile`

Rutas autenticadas para el perfil del usuario actual; no alteran las rutas de administración de usuarios.

| Método | Ruta | Descripción |
|---|---|---|
| GET | `/profile` | `{ data: { id, name, email, role, photo_url, signature } }`. |
| POST | `/profile/photo` | `multipart/form-data`: `photo` (JPEG/PNG/WebP ≤ 5 MB). La foto queda en almacenamiento privado. |
| GET | `/profile/photo` | Entrega autenticada de la foto privada del usuario actual. |
| PUT | `/profile/signature` | `{ signature: { strokes: [[{ x, y }, ...], ...] } }`. Guarda el trazo de identidad. |
| DELETE | `/profile/signature` | Elimina el trazo guardado. |

## Catálogos

| Método | Ruta | Descripción |
|---|---|---|
| GET | `/units` | Unidades con sus sedes (`campuses`: nombre, ciudad, lat/lng, radio). |
| GET | `/catalog` | Tipos, estados, órganos emisores, categorías documentales, matriz de transiciones, reglas de pasantía y ventana de alertas. |

## Usuarios — `/users`

| Método | Ruta | Permiso | Descripción |
|---|---|---|---|
| GET | `/users` | admin global | Lista usuarios activos. Con `?role=revision`, cualquier usuario obtiene las autoridades firmantes activas disponibles para asignar. `revision` se conserva como código interno/API del rol. |
| POST | `/users` | admin global | `{ name, email, password (mín. 10, letras y números), role, unit_id? }` |
| PATCH | `/users/{id}` | admin global | Cambiar rol, unidad o contraseña, o desactivar (revoca los tokens). |

## Registros auxiliares

| Método | Ruta | Descripción |
|---|---|---|
| GET/POST | `/parties` | Instituciones firmantes. POST: `{ name, cuit? (30-12345678-9), kind, address?, email? }` |
| PUT | `/parties/{id}` | Editar institución. |
| GET/POST | `/representatives` | Autoridades con período. Filtros `unit_id` y `organization_id`. POST: `{ unit_id \| organization_id, full_name, position, valid_from, valid_to? }` |
| GET/POST | `/people` | Personas (solo las vinculadas a convenios de tu alcance; DNI enmascarado). POST: `{ full_name, document_number?, email? }` |

## Convenios — `/agreements`

### `GET /agreements`

Registro paginado y limitado al alcance del usuario.

| Parámetro | Tipo | Ejemplo |
|---|---|---|
| `q` | texto | busca en código, título, objeto y contraparte |
| `type[]`, `status[]`, `unit_id[]` | lista | `status[]=firmado&status[]=revision` |
| `signed_from`, `signed_to`, `ends_from`, `ends_to` | fecha | `2025-01-01` |
| `expiring_days` | 1–730 | firmados que vencen en los próximos N días |
| `expired` | bool | firmados ya vencidos |
| `sort` | `code`, `-ends_at`, `-updated_at` (predeterminado), … | |
| `per_page` | 5–50 | 20 |

Respuesta: `{ data: [Convenio], links, meta: { current_page, last_page, total, from, to } }`.

Cada convenio del listado incluye, además de los datos básicos, campos calculados de plazo:
- `ends_label`: fecha formateada o "Sin vencimiento registrado".
- `notice_date`: fecha de preaviso.
- `days_to_end`: días hasta el vencimiento.
- `validity`: `vigente` | `por_vencer` | `vencido` | `sin_vencimiento` | `no_aplica`.

### Resto de rutas

| Método | Ruta | Permiso | Descripción |
|---|---|---|---|
| POST | `/agreements` | gestión (unidad propia) | Alta como borrador. Body: campos de la ficha + `type` y, opcional, `related_id` + `relation` (vínculo inicial). Genera `code` único y registra la unidad como primera parte. |
| GET | `/agreements/{id}` | ver (alcance) | Ficha completa: partes, personas, documentos, antecedentes, derivados, transiciones. Queda auditado. |
| PUT | `/agreements/{id}` | editar (solo borrador) | Campos a cambiar + **`version` obligatoria**. 409 si cambió. |
| POST | `/agreements/{id}/transition` | según la matriz | `{ to, reason, signed_at? (firmado), reviewer_id? (revisión), version? }`. La app móvil puede añadir `signed_at_time`, `signed_latitude`, `signed_longitude` y `signature_data` al firmar; estos campos son opcionales para conservar compatibilidad con clientes existentes. |
| GET | `/agreements/{id}/compliance` | ver | `{ data: [{ key, code, level: error\|warning\|ok, message, resolved, resolution? }], blocking }`. `blocking` solo cuenta errores no resueltos; una resolución incluye fundamento, autoridad y fecha. |
| POST | `/agreements/{id}/compliance-resolutions` | revisión | `{ check_key, reason }` (fundamento de 5–2000 caracteres). Registra una excepción solo para un requisito que actualmente bloquea; queda auditada y solo aplica a esa clave/dato. |
| GET | `/agreements/{id}/qr` | ver | `{ payload: "UNLPAM-CONV:<token>" }` |
| POST | `/agreements/{id}/qr/rotate` | gestionar | Invalida el QR anterior. |
| GET | `/qr/{payload}` | ver | Resuelve el QR. 404 si no existe **o** si no hay permiso. |
| GET | `/agreements/export` | ver | CSV de los resultados filtrados autorizados (mismos filtros que el registro). Celdas con fórmulas neutralizadas. |
| GET | `/agreements/{id}/audit` | admin (en su alcance) | Últimas 200 acciones sobre el convenio y sus documentos. |

### Bandeja móvil de firmas

| Método | Ruta | Permiso | Descripción |
|---|---|---|---|
| GET | `/signatures/pending` | Autoridad firmante (`revision`, dentro del alcance) | Convenios aprobados paginados, con `pending_since` obtenido de la transición de aprobación. |

`signature_data` usa el mismo formato de trazos que el perfil. La fecha, hora, ubicación y trazo se guardan en la ficha; el trazo no constituye una firma digital certificada. Los campos nuevos son aditivos: los clientes existentes pueden continuar registrando firmas con `signed_at` solamente.

### Partes, personas y vínculos

| Método | Ruta | Descripción |
|---|---|---|
| POST | `/agreements/{id}/parties` | `{ role: unlpam\|contraparte, unit_id \| organization_id, representative_id? }`. El representante debe pertenecer a esa parte. |
| DELETE | `/agreements/{id}/parties/{partyId}` | Solo en borrador. |
| POST | `/agreements/{id}/people` | `{ person_id, role, starts_at?, ends_at?, career?, weekly_hours?, stipend_amount?, insurance_policy?, tutor_person_id? }` |
| DELETE | `/agreements/{id}/people/{linkId}` | Desvincular. |
| GET | `/agreements/{id}/links` | `{ antecedents: [...], derived: [...] }` |
| POST | `/agreements/{id}/links` | `{ related_id, relation: enmarca\|modifica\|renueva\|sustituye }`. Valida la compatibilidad y **no modifica el antecedente**. |
| DELETE | `/agreements/{id}/links/{linkId}` | Solo en borrador. |

## Documentos — `/documents`

| Método | Ruta | Descripción |
|---|---|---|
| GET | `/agreements/{id}/documents` | Versiones, de la más nueva a la más vieja; incluye `verification_mark` con origen, usuario, convenio, fecha y SHA-256 generados por el API. |
| POST | `/agreements/{id}/documents` | `multipart/form-data`: `file` (PDF ≤ 20 MB), `category` (principal\|anexo\|dictamen\|resolucion\|otro). |
| POST | `/mobile/agreements/{id}/documents` | Carga móvil con el mismo formato y permisos; el servidor marca el origen como `mobile` y devuelve la constancia de verificación junto con el documento. |
| GET | `/documents/{id}/download` | Descarga autenticada (encabezado `X-Content-SHA256`). Queda auditada. |

## Revisión

El rol visible **Autoridad firmante** conserva el código `revision` en la API.

| Método | Ruta | Permiso | Descripción |
|---|---|---|---|
| GET | `/reviews` | ver (excepto admin) | Bandeja: convenios en revisión dentro del alcance (`?mine=1`: solo los asignados a mí). |
| GET | `/agreements/{id}/observations` | ver | Observaciones con responsable, fecha, contenido, respuesta y resolución. |
| POST | `/agreements/{id}/observations` | revisión | `{ body }` |
| POST | `/mobile/agreements/{id}/observations` | revisión | `{ body }`; en la app móvil el API sustituye comentarios ofensivos por `comentario ofensivo`. |
| POST | `/agreements/{id}/return` | revisión | `{ body }` → crea la observación y devuelve el convenio a borrador. |
| POST | `/observations/{id}/respond` | gestión | `{ response }`: respuesta o corrección del equipo gestor. |
| POST | `/mobile/observations/{id}/respond` | gestión | `{ response }`; las respuestas ofensivas enviadas desde la app se sustituyen por `comentario ofensivo`. |
| POST | `/observations/{id}/resolve` | revisión | Marca la observación como resuelta. |

## Panel — `/dashboard`

`GET /dashboard` → totales, convenios por estado, por tipo, por unidad y por año de firma, próximos a vencer, vencidos y personas únicas.
Todo se calcula dentro del alcance del usuario. Administración recibe 403; el panel no forma parte de sus permisos.

## Alertas — `/alerts`

| Método | Ruta | Descripción |
|---|---|---|
| GET | `/alerts` | Todos excepto admin. Parámetros `?unread=1`, `?since=ISO8601`. Respuesta: `{ data: [{ id, kind, title, body, read, created_at, agreement: { id, code, title, type_label, status_label, ends_at }, link }], unread }` |
| POST | `/alerts/{id}/read` | Todos excepto admin: marcar como leída. |
| POST | `/alerts/read-all` | Todos excepto admin: marcar todas como leídas. |

Valores de `kind`: `revision_asignada`, `cambio_estado`, `observacion`, `preaviso`, `vencimiento`, `vencido`.

## Sincronización — `/sync`

| Método | Ruta | Descripción |
|---|---|---|
| GET | `/sync/pull?since=` | Todos excepto admin: `{ server_time, agreements: [...], organizations: [...] }` modificados desde `since`. |
| POST | `/sync/push` | Todos excepto admin: `{ operations: [{ client_op_id, action: create\|update, agreement_id?, version?, data }] }` → `{ results: [{ client_op_id, status: applied\|conflict\|rejected\|error, agreement?, server?, errors? }] }` |

El rol admin puede consultar y exportar convenios dentro de su alcance, descargar documentos y consultar auditorías. No puede acceder a `/dashboard`, `/reviews`, `/alerts` ni `/sync`, ni ejecutar operaciones de escritura sobre convenios.

## Ejemplo

```http
PUT /api/agreements/7
Authorization: Bearer unlpam_…
Content-Type: application/json

{ "title": "Relevamiento del arbolado urbano — etapa 1", "ends_at": "2027-06-30", "version": 3 }
```

```json
HTTP/1.1 409 Conflict
{
  "message": "El convenio fue modificado por otra persona después de que lo abriste. Revisá la versión actual antes de guardar.",
  "code": "version_conflict",
  "current": { "id": 7, "code": "CE-COL-2026-052", "title": "Relevamiento del arbolado urbano", "version": 4, "...": "..." }
}
```
