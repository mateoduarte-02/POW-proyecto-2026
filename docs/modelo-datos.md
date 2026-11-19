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