# Modelo de datos

## Diagrama entidad-relación

```mermaid
erDiagram
    units {
        bigint id PK
        varchar code UK
        varchar name UK
        enum kind
        boolean active
        timestamp created_at
        timestamp updated_at
    }

    campuses {
        bigint id PK
        bigint unit_id FK
        varchar name
        varchar city
        varchar address
        decimal latitude
        decimal longitude
        smallint radius_m
        timestamp created_at
        timestamp updated_at
    }

    users {
        bigint id PK
        varchar name
        varchar email UK
        timestamp email_verified_at
        varchar password
        enum role
        bigint unit_id FK "Nullable"
        boolean active
        varchar remember_token
        timestamp created_at
        timestamp updated_at
    }

    organizations {
        bigint id PK
        varchar name
        varchar cuit UK
        enum kind
        varchar address
        varchar email
        timestamp created_at
        timestamp updated_at
    }

    representatives {
        bigint id PK
        bigint unit_id FK "Nullable"
        bigint organization_id FK "Nullable"
        varchar full_name
        varchar position
        date valid_from
        date valid_to
        timestamp created_at
        timestamp updated_at
    }

    agreements {
        bigint id PK
        varchar code UK
        varchar title
        varchar type
        boolean is_internal
        bigint unit_id FK
        text object
        text scope
        text obligations
        text termination_conditions
        varchar legal_framework
        varchar resolution_body
        int resolution_number
        smallint resolution_year
        varchar file_reference
        text renewal_conditions
        enum confidentiality
        text notes
        date signed_at
        date starts_at
        date ends_at
        smallint notice_days
        varchar status
        bigint reviewer_id FK "Nullable"
        varchar qr_token UK
        int version
        bigint created_by FK "Nullable"
        bigint updated_by FK "Nullable"
        timestamp created_at
        timestamp updated_at
    }

    agreement_links {
        bigint id PK
        bigint agreement_id FK
        bigint related_id FK
        enum relation
        bigint created_by FK "Nullable"
        timestamp created_at
        timestamp updated_at
    }

    agreement_parties {
        bigint id PK
        bigint agreement_id FK
        enum role
        bigint unit_id FK "Nullable"
        bigint organization_id FK "Nullable"
        bigint representative_id FK "Nullable"
        timestamp created_at
        timestamp updated_at
    }

    people {
        bigint id PK
        varchar full_name
        varchar document_number UK
        varchar email
        timestamp created_at
        timestamp updated_at
    }

    agreement_people {
        bigint id PK
        bigint agreement_id FK
        bigint person_id FK
        enum role
        date starts_at
        date ends_at
        varchar career
        tinyint weekly_hours
        decimal stipend_amount
        varchar insurance_policy
        bigint tutor_person_id FK "Nullable"
        timestamp created_at
        timestamp updated_at
    }

    documents {
        bigint id PK
        bigint agreement_id FK
        enum category
        smallint version
        varchar original_name
        varchar stored_path
        varchar mime
        int size_bytes
        char sha256
        bigint uploaded_by FK "Nullable"
        timestamp created_at
        timestamp updated_at
    }

    status_transitions {
        bigint id PK
        bigint agreement_id FK
        varchar from_status
        varchar to_status
        text reason
        bigint user_id FK "Nullable"
        timestamp created_at
    }

    review_observations {
        bigint id PK
        bigint agreement_id FK
        varchar status_at
        bigint author_id FK "Nullable"
        text body
        text response
        bigint responded_by FK "Nullable"
        timestamp responded_at
        bigint resolved_by FK "Nullable"
        timestamp resolved_at
        timestamp created_at
        timestamp updated_at
    }

    audit_logs {
        bigint id PK
        bigint user_id FK "Nullable"
        varchar action
        varchar subject_type
        bigint subject_id
        json meta
        varchar ip
        timestamp created_at
    }

    alerts {
        bigint id PK
        bigint user_id FK
        bigint agreement_id FK
        enum kind
        varchar title
        varchar body
        varchar dedupe_key
        timestamp read_at
        timestamp created_at
        timestamp updated_at
    }

    %% RELACIONES
    units ||--o{ campuses : "tiene sedes"
    units |o--o{ users : "pertenece a"
    units |o--o{ representatives : "autoridad de"
    organizations |o--o{ representatives : "representante de"

    units ||--o{ agreements : "responsable"
    users |o--o{ agreements : "revisor / crea / actualiza"
    
    agreements ||--o{ agreement_links : "instrumento nuevo"
    agreements ||--o{ agreement_links : "antecedente"
    users |o--o{ agreement_links : "crea"

    agreements ||--o{ agreement_parties : "tiene partes"
    units |o--o{ agreement_parties : "parte UNLPam"
    organizations |o--o{ agreement_parties : "contraparte"
    representatives |o--o{ agreement_parties : "firma por"

    agreements ||--o{ agreement_people : "involucra"
    people ||--o{ agreement_people : "participa como"
    people |o--o{ agreement_people : "es tutor de"

    agreements ||--o{ documents : "tiene adjuntos"
    users |o--o{ documents : "sube"

    agreements ||--o{ status_transitions : "historial de estados"
    users |o--o{ status_transitions : "ejecuta"

    agreements ||--o{ review_observations : "recibe observaciones"
    users |o--o{ review_observations : "observa"
    users |o--o{ review_observations : "responde"

    users |o--o{ audit_logs : "realiza accion"

    agreements ||--o{ alerts : "genera alerta"
    users ||--o{ alerts : "recibe alerta"
    ```

## Decisiones de modelado

- **Clave primaria técnica** (`id` autoincremental) más **código único legible** (`code`).
  El código no se reutiliza ni cambia. Su formato es `PREFIJO-AÑO-SECUENCIA`.
  - Prefijos: `CM-COL` (marco de colaboración), `CE-COL` (específico de colaboración), `CM-PAS` (marco de pasantía), `CE-PAS` (específico de pasantía) y `AD` (adenda).
  - La secuencia es correlativa por prefijo y año. Se calcula dentro de una transacción con bloqueo y además tiene índice único.
- **Instrumentos nuevos, no modificaciones.** Una adenda, renovación o sustitución es una fila nueva en `agreements`, con código y ficha propios.
  `agreement_links` registra la relación (`enmarca`, `modifica`, `renueva`, `sustituye`). Crear el vínculo nunca altera el registro anterior.
- **Unidad ≠ sede.** Una unidad puede tener varias sedes (Rectorado y Ciencias de la Salud en Santa Rosa y General Pico).
- **Representantes con período.** Una persona representa a una unidad u organización entre `valid_from` y `valid_to`.
  Permite verificar quién estaba en funciones a la fecha de firma y conservar el historial cuando cambian las autoridades.
- **Documentos versionados.** Cada carga es una fila con `version` correlativa dentro de su categoría y `sha256`. No se borran ni se reemplazan.
- **Estados como texto controlado** (enum en PHP con su matriz de transiciones). Cada cambio queda en `status_transitions` con su fundamento.
- **Bloqueo optimista.** `agreements.version` se incrementa en cada cambio. Las ediciones deben enviar la versión leída.
- **Alcance.** `users.unit_id` en `NULL` significa alcance global; con valor, el usuario solo ve los convenios de esa unidad.

## Diccionario de datos

### `agreements` — convenio o instrumento

| Campo | Formato | Oblig. | Validación | Significado |
|---|---|---|---|---|
| id | BIGINT PK | sí | autoincremental | Identificador técnico |
| code | VARCHAR(24) | sí | único, generado | Código legible (`CE-PAS-2026-044`) |
| title | VARCHAR(200) | sí | 5–200 caracteres | Título del instrumento |
| type | VARCHAR(40) | sí | `marco_colaboracion`, `especifico_colaboracion`, `marco_pasantia`, `especifico_pasantia`, `adenda` | Tipo de instrumento |
| is_internal | BOOLEAN | sí | predeterminado `false` | Marca de práctica interna (reservado; la web no lo usa) |
| unit_id | FK units | sí | dentro del alcance del usuario | Unidad responsable |
| object | TEXT | no | ≤ 5000 | Objeto |
| scope | TEXT | no | ≤ 5000 | Alcance |
| obligations | TEXT | no | ≤ 5000 | Obligaciones de las partes |
| termination_conditions | TEXT | no | ≤ 3000 | Condiciones de rescisión |
| legal_framework | VARCHAR(200) | no | | Marco legal (p. ej. Ley 26.427) |
| resolution_body | VARCHAR(30) | no | `asamblea`, `consejo_superior`, `rector`, `consejo_directivo`, `decanato`; obligatorio si hay número | Órgano que emitió la resolución |
| resolution_number | INT | no | 1–99999; obligatorio con el órgano | Número de resolución |
| resolution_year | SMALLINT | no | 1958 … año actual + 1 | Año de la resolución |
| file_reference | VARCHAR(60) | no | | Número de expediente (solo texto) |
| renewal_conditions | TEXT | no | ≤ 3000 | Condiciones de renovación |
| confidentiality | ENUM | sí | `ninguna`, `estandar`, `reservada` | Cláusula de confidencialidad |
| notes | TEXT | no | ≤ 3000 | Notas internas |
| signed_at | DATE | no* | no futura; *obligatoria para pasar a firmado | Fecha de firma |
| starts_at | DATE | no | | Inicio de vigencia |
| ends_at | DATE | no | ≥ `starts_at` | Vencimiento. Si falta, se muestra "Sin vencimiento registrado" |
| notice_days | SMALLINT | no | 0–730 | Días de preaviso antes del vencimiento |
| status | VARCHAR(20) | sí | ver circuito de estados | Estado del trámite |
| reviewer_id | FK users | no | rol `revision` (Autoridad firmante) | Revisor/a asignado/a |
| qr_token | VARCHAR(48) | sí | único, aleatorio | Referencia opaca para el QR |
| version | INT | sí | ≥ 1 | Control de concurrencia |
| created_by, updated_by | FK users | no | | Autoría |
| created_at, updated_at | TIMESTAMP | sí | | Auditoría básica |

Valores calculados (no se guardan):
- `notice_date` = `ends_at` − `notice_days`.
- `days_to_end` = días hasta el vencimiento.
- `validity` = `vigente` | `por_vencer` (dentro de la ventana de alerta) | `vencido` | `sin_vencimiento` | `no_aplica` (no firmado).

### `units` — unidades

| Campo | Formato | Oblig. | Significado |
|---|---|---|---|
| code | VARCHAR(12) único | sí | Sigla (REC, FA, FCS, FCEJ, FCEN, FCH, FCV, FI) |
| name | VARCHAR(120) único | sí | Nombre oficial |
| kind | ENUM | sí | `rectorado`, `facultad`, `organo` |
| active | BOOLEAN | sí | Si se ofrece en formularios |

### `campuses` — sedes

| Campo | Formato | Oblig. | Significado |
|---|---|---|---|
| unit_id | FK | sí | Unidad que funciona en la sede |
| name, city, address | VARCHAR | sí/sí/no | Identificación de la sede |
| latitude, longitude | DECIMAL(10,7) | sí | Coordenadas (aproximadas en la demo) |
| radius_m | SMALLINT | sí | Radio de reconocimiento, en metros |

### `users`

| Campo | Formato | Oblig. | Validación | Significado |
|---|---|---|---|---|
| name | VARCHAR | sí | | Nombre |
| email | VARCHAR único | sí | email | Usuario de ingreso |
| password | hash bcrypt | sí | ≥ 10, letras y números | Contraseña |
| role | ENUM | sí | `admin`, `gestion`, `revision`, `consulta` | Rol; `revision` se muestra como Autoridad firmante |
| unit_id | FK nullable | no | | `NULL` = alcance global |
| active | BOOLEAN | sí | | Desactivar revoca los tokens |

### `organizations` — instituciones contraparte

| Campo | Formato | Oblig. | Validación | Significado |
|---|---|---|---|---|
| name | VARCHAR(160) | sí | | Razón social o denominación |
| cuit | VARCHAR(13) único | no | `NN-NNNNNNNN-N` | CUIT (ficticio en la demo) |
| kind | ENUM | sí | `publica`, `privada`, `universidad`, `ong`, `otra` | Naturaleza |
| address, email | VARCHAR | no | email válido | Contacto |

### `representatives` — autoridades y representantes

| Campo | Formato | Oblig. | Validación | Significado |
|---|---|---|---|---|
| unit_id / organization_id | FK | uno de los dos | exactamente uno | A quién representa |
| full_name, position | VARCHAR | sí | | Nombre y cargo |
| valid_from | DATE | sí | | Inicio de funciones |
| valid_to | DATE | no | ≥ `valid_from` | Fin de funciones (`NULL` = en funciones) |

### `agreement_parties` — partes firmantes

| Campo | Formato | Oblig. | Significado |
|---|---|---|---|
| agreement_id | FK | sí | Convenio |
| role | ENUM | sí | `unlpam` o `contraparte` |
| unit_id / organization_id | FK | según el rol | Parte firmante |
| representative_id | FK | no | Quien firma por esa parte (debe pertenecer a ella) |

Regla: antes de enviar a revisión y de aprobar deben existir **al menos dos partes**.

### `people` y `agreement_people` — personas vinculadas

| Campo | Formato | Oblig. | Significado |
|---|---|---|---|
| people.full_name | VARCHAR | sí | Nombre |
| people.document_number | VARCHAR(12) único | no | DNI (ficticio, enmascarado en listados) |
| agreement_people.role | ENUM | sí | `responsable`, `pasante`, `tutor_docente`, `tutor_organizacion`, `investigador`, `otro` |
| starts_at / ends_at | DATE | no | Período de vinculación |
| career | VARCHAR | no | Carrera (pasantías) |
| weekly_hours | TINYINT | no | Carga horaria. El verificador bloquea más de 20 h |
| stipend_amount | DECIMAL(12,2) | no | Asignación estímulo |
| insurance_policy | VARCHAR | no | Póliza de seguro (advertencia si falta) |
| tutor_person_id | FK people | no | Tutor/a de la pasantía |

### `agreement_links` — relaciones entre instrumentos

| Campo | Formato | Oblig. | Validación | Significado |
|---|---|---|---|---|
| agreement_id | FK | sí | | Instrumento nuevo |
| related_id | FK | sí | ≠ `agreement_id`; sin ciclo directo | Antecedente |
| relation | ENUM | sí | ver reglas | Tipo de relación |

Reglas por tipo de relación:
- `enmarca`: solo un específico, hacia un marco de la misma familia que no esté rescindido ni archivado.
- `modifica`: solo una adenda, hacia un instrumento que ya no sea borrador.
- `renueva` y `sustituye`: el mismo tipo que el antecedente, y el antecedente debe estar firmado, rescindido o archivado.

### `documents`

| Campo | Formato | Oblig. | Validación | Significado |
|---|---|---|---|---|
| category | ENUM | sí | `principal`, `anexo`, `dictamen`, `resolucion`, `otro` | Clasificación |
| version | SMALLINT | sí | correlativa por categoría | Versión |
| original_name | VARCHAR(200) | sí | | Nombre del archivo subido |
| stored_path | VARCHAR | sí | nombre UUID en disco privado; no se expone | Ubicación interna |
| mime / size_bytes | | sí | `application/pdf`, ≤ 20 MB, firma `%PDF-` | Tipo y tamaño |
| sha256 | CHAR(64) | sí | | Huella de integridad |
| uploaded_by | FK users | no | | Quién lo cargó |

### `status_transitions`, `review_observations`, `audit_logs`, `alerts`

| Tabla | Campos principales | Propósito |
|---|---|---|
| status_transitions | from_status, to_status, **reason** (obligatorio), user_id, created_at | Historial de estados con su fundamento |
| review_observations | status_at, author_id, body, response, responded_by/at, resolved_by/at | Observaciones de revisión y su trazabilidad |
| audit_logs | user_id, action, subject_type/id, meta (JSON), ip, created_at | Acciones relevantes, descargas, exportaciones |
| alerts | user_id, agreement_id, kind, title, body, dedupe_key (único por usuario), read_at | Avisos del circuito y de plazos |

## Interoperabilidad

- **API:** JSON (UTF-8), fechas ISO 8601, valores de enumeración estables en `snake_case` acompañados de una etiqueta legible (`status` + `status_label`).
- **Exportación:** CSV RFC 4180 (separador coma, comillas dobles, BOM UTF-8 para Excel).
  Columnas: `codigo, titulo, tipo, estado, unidad, contrapartes, firma, inicio, vencimiento, preaviso, resolucion, expediente`.
- **QR:** texto `UNLPAM-CONV:<token>`, sin datos personales ni del convenio.