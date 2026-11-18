# Informe de indagación — Gestión de convenios en la UNLPam

> Borrador para revisar en grupo antes de la entrega. Ocupa unas 4 o 5 páginas impresas.
> Las referencias se analizaron a partir de su **documentación pública**. Donde el grupo use algún sistema en primera persona (por ejemplo, SUDOCU en la UNLPam), conviene sumar esas observaciones propias.

## 1. Contexto y actores

Un **convenio** es un acuerdo formal entre la universidad (Rectorado o una unidad académica) y otra institución: un organismo público, una empresa, una ONG u otra universidad. En la práctica aparecen tres familias de instrumentos:

- **Convenio marco:** declara la voluntad de colaborar, sin obligaciones concretas. Es el paraguas de otros instrumentos.
- **Convenio específico:** se firma dentro de un marco, con objeto, plazos y obligaciones definidas. Puede ser de colaboración (investigación, extensión, asistencia técnica) o de **pasantía**.
- **Adenda, renovación o sustitución:** instrumentos nuevos que modifican, extienden o reemplazan a uno anterior sin borrarlo.

Las pasantías se rigen por la **Ley 26.427**. La institución educativa y la organización firman un convenio, y cada estudiante firma un **acuerdo individual** (arts. 6 y 8). La carga es de hasta **20 horas semanales** y la duración va de **2 a 12 meses**, renovable hasta 6 meses más con un nuevo acuerdo (art. 13). La ley exige además ART y cobertura de salud (arts. 14 y 15), y designa **tutores** por la organización y **docentes guía** por la institución (arts. 17 y 18).

**Actores del circuito y su relación con el sistema**

| Actor | Tareas en el circuito | Rol en el sistema |
|---|---|---|
| Personal administrativo de una facultad o del Rectorado | Redacta el borrador, carga partes, personas y documentos y sigue el trámite | Gestión (alcance: su unidad) |
| Asesoría legal / área revisora | Controla requisitos, deja observaciones, aprueba, devuelve o registra la firma | Autoridad firmante |
| Secretarías y autoridades (decanato, Rectorado) | Consultan el estado, vencimientos y estadísticas | Consulta |
| Administración del sistema | Consulta/exporta el registro, consulta auditorías y gestiona usuarios | Administración (global) |
| Contraparte, pasantes y tutores | No usan el sistema. Son **datos** del convenio | — |

Decidimos que los pasantes **no tengan cuenta**. Así se minimizan los datos personales expuestos y se evita un portal público, que el enunciado excluye.

## 2. Referencias relevadas

| | **Registro de convenios y contratos — UNC** | **SUDOCU (expediente electrónico universitario)** | **Archivo de convenios — UNED (España)** | **Circuitos de pasantías (Ley 26.427)** |
|---|---|---|---|---|
| Qué es | Registro web de convenios y contratos de la Universidad Nacional de Córdoba, con un proyecto de mejora | Sistema de documentos, expedientes y trámites desarrollado por la UNGS e integrado a SIU-Araí. Lo usan varias universidades nacionales, entre ellas la UNLPam | Aplicación de consulta con los convenios firmados desde 1972, digitalizados y descriptos | Procedimientos y reglamentos de pasantías de universidades nacionales |
| Actores | Áreas centrales (Contrataciones, Jurídicos, Auditoría), dependencias y Consejo Superior | Usuarios de mesa de entradas, áreas y autoridades que firman | Archivo General y Oficina de Convenios | Institución, organización, pasante, tutor y docente guía |
| Funciones destacadas | Listados con filtros por dependencia y objeto | Expedientes con todo su circuito, edición colaborativa, firma electrónica y digital, API para integrarse | PDF completo de cada convenio, informe económico, funciones según el perfil | Convenio más acuerdo individual, límites de horas y duración, cobertura obligatoria |
| Navegación | Consulta organizada en solapas y filtros | Centrada en el expediente y su recorrido | Búsqueda en un archivo, con acceso autenticado | En papel o formularios, sin sistema único |
| Problemas detectados | Registros desconectados entre áreas. Listados que no ayudan a decidir. Sin seguimiento de vencimientos. Criterios dispersos | Sistema genérico de expedientes, no modela el **dominio** del convenio (tipos, partes, vigencias, antecedentes) | Desde 2025 los convenios nuevos se piden por correo: el registro quedó partido en dos | Las reglas (20 h, 2 a 12 meses) se controlan a mano y los vencimientos dependen de la memoria de las personas |

**Qué tomamos de cada una**

- **UNC:** un registro único con filtros útiles para decidir, no solo listados. Por eso tenemos panel de estadísticas, plazos y exportación filtrada.
- **SUDOCU:** registrar todo el recorrido del trámite y su fundamento. Por eso cada transición queda en el historial con su motivo y su autor.
- **UNED:** el PDF completo forma parte del registro y el acceso depende del perfil. Por eso los documentos son privados, versionados y descargables solo con permiso.
- **Pasantías:** las reglas de la ley se controlan **antes** de aprobar. De ahí sale el verificador de requisitos, que es la innovación del sistema.

## 3. Necesidades priorizadas

| Prioridad | Necesidad | Cómo la resuelve el sistema |
|---|---|---|
| Alta | Saber qué vence y qué ya venció | Cálculo de vencimiento y preaviso, panel de plazos y alertas automáticas |
| Alta | No aprobar convenios incompletos o que violan la ley | Verificador: 2 partes como mínimo, documento principal y máximo de 20 h semanales en pasantías |
| Alta | Ver cada convenio con sus antecedentes | Vínculos marco → específico → adenda o renovación, sin modificar el original |
| Alta | Que cada unidad vea solo lo suyo | Roles y alcance por unidad, controlados en el servidor |
| Media | Seguir la revisión sin correos sueltos | Observaciones vinculadas al trámite, con responsable, fecha, respuesta y resolución |
| Media | Trabajar con mala conexión | Copia local (IndexedDB) y cola de sincronización con manejo de conflictos |
| Media | Encontrar y exportar información | Búsqueda, filtros, paginación y CSV con las fórmulas neutralizadas |
| Baja | Consultar en movimiento | App móvil con lector QR y acceso por sede |

## 4. Modelo de datos (resumen)

El detalle está en [modelo-datos.md](modelo-datos.md), con el diccionario de datos.

- **`agreements`:** cada instrumento con su **código único** `TIPO-AÑO-NNN` (por ejemplo, `CE-PAS-2026-044`), tipo, unidad responsable, estado, fechas, preaviso, resolución y **versión**, que sirve para detectar ediciones concurrentes.
- **`agreement_links`:** relación con antecedentes (`enmarca`, `modifica`, `renueva`, `sustituye`). Crear una adenda **no altera** el registro anterior.
- **`agreement_parties` y `representatives`:** partes firmantes y quién firma, con período de funciones.
- **`people` y `agreement_people`:** personas y su rol en el convenio, con datos de pasantía (carrera, horas, seguro, tutor).
- **`documents`:** archivo privado con categoría, número de versión y SHA-256.
- **`status_transitions`, `review_observations`, `audit_logs` y `alerts`:** trazabilidad completa.

**Estados:** borrador → revisión → aprobado → firmado → rescindido o archivado. Cada transición exige un fundamento y respeta la matriz de [permisos-y-estados.md](permisos-y-estados.md).

## 5. Justificación de la arquitectura

- **Una sola API REST (Laravel + MySQL)** para web y app. Las reglas de negocio viven en el servidor, así que ningún cliente puede saltearlas.
- **Web en Next.js:** es la herramienta de trabajo diario en las oficinas, con formularios largos, tablas y paneles. Es responsive para tablets y celulares.
- **App en React Native (Expo):** pensada para consultar fuera de la oficina, con lector QR, desbloqueo por PIN o biometría, aviso por sede y notificaciones.
- **Sin conexión:** la web guarda una copia en IndexedDB y una cola de cambios. Cada edición viaja con su `version`; si el servidor tiene una más nueva, se marca **conflicto** y la persona decide qué hacer. Nada se pisa en silencio.
- **Seguridad:**
  - autenticación por token;
  - autorización por rol y unidad en cada consulta, descarga y estadística;
  - documentos fuera del acceso público, verificados como PDF y con huella SHA-256;
  - auditoría de acciones y descargas;
  - QR con una referencia opaca, sin datos del convenio.

Más detalle en [arquitectura.md](arquitectura.md).

## 6. Usabilidad, accesibilidad y privacidad

**En las referencias**
- **UNC:** muchos listados y poca ayuda para decidir; la información queda repartida entre sistemas.
- **SUDOCU:** es potente, pero genérico. Para saber si un convenio está vigente hay que leer el expediente.
- **UNED:** el acceso por perfil está bien resuelto, pero el corte de 2025 obliga a consultar por dos vías distintas.

**En nuestra solución**
- **WCAG 2.1:**
  - etiquetas asociadas a cada control y foco visible;
  - enlace "Saltar al contenido" y navegación completa por teclado;
  - diálogos que toman el foco al abrirse y lo devuelven al cerrarse (Escape cierra);
  - contraste verificado en modo claro y oscuro;
  - mensajes de error que dicen qué corregir.
- **ISO 9241-210 (diseño centrado en las personas):**
  - las tareas se pensaron por perfil;
  - el verificador explica **por qué** no se puede aprobar;
  - los estados vacíos y de carga están diseñados;
  - las acciones irreversibles piden confirmación y fundamento.
- **Privacidad:**
  - solo datos ficticios y los mínimos necesarios;
  - acceso por rol y unidad;
  - documentos privados;
  - sin portal público;
  - los pasantes no tienen cuenta.

## 7. Fuentes

- Universidad Nacional de Córdoba. [Proyecto de perfeccionamiento del sistema de convenios y contratos](https://www.unc.edu.ar/sites/default/files/proyecto-perfeccionamiento-convenios-y-contratos-2010.pdf).
- Universidad Nacional de La Plata. [SUDOCU: qué es y funcionalidad](https://unlp.edu.ar/wp-content/uploads/2023/10/SUDOCU-Que-es-y-funcionalidad-1.pdf).
- UNLPam. [Módulo de Gestión — SUDOCU](https://www.unlpam.edu.ar/images/CoordinacionPlaneamiento/sudocu/M%C3%B3dulo%20de%20Gesti%C3%B3n%20-%20SUDOCU.pdf).
- UNED. [Archivo General: convenios](https://www.uned.es/universidad/inicio/unidad/archivo-general/convenios.html).
- [Ley 26.427 — Sistema de Pasantías Educativas](https://www.argentina.gob.ar/normativa/nacional/148599/texto).
- Universidad Nacional del Sur. [Pasantías y PPS: informativo general](https://www.diec.uns.edu.ar/docs/docentes/pasantias_pps/Pasant%C3%ADas_y_PPS_Informativo_General-Rev3.pdf).
- UNLPam. [Actos resolutivos](https://actosresolutivos.unlpam.edu.ar/): resoluciones públicas, usadas solo como referencia de formato (órgano, número y año). No se copiaron datos.
