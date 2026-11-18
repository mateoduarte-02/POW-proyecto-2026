# Permisos y circuito de estados

## Roles y alcance

Cada usuario tiene un **rol** y un **alcance**:
- **Global** (`unit_id` vacío): ve todas las unidades.
- **Unidad:** solo ve los convenios cuya unidad responsable es la suya.

El alcance se aplica en el servidor a fichas, búsquedas, exportaciones, estadísticas, alertas, lectura de QR y descargas.

## Matriz de permisos

| Acción | Administración | Gestión | Revisión | Consulta |
|---|:-:|:-:|:-:|:-:|
| Ver registro, fichas y panel (en su alcance) | ✔ | ✔ | ✔ | ✔ |
| Exportar CSV (en su alcance) | ✔ | ✔ | ✔ | ✔ |
| Descargar documentos (auditado) | ✔ | ✔ | ✔ | ✔ |
| Abrir convenio por QR | ✔ | ✔ | ✔ | ✔ |
| Crear convenio (en unidades de su alcance) | ✔ | ✔ | — | — |
| Editar la ficha (solo en borrador) | ✔ | ✔ | — | — |
| Partes, personas, vínculos y documentos | ✔ | ✔ | — | — |
| Crear instituciones contraparte y representantes | ✔ | ✔ | — | — |
| Enviar a revisión (borrador → revisión) | ✔ | ✔ | — | — |
| Agregar observaciones y marcarlas resueltas | ✔ | — | ✔ | — |
| Responder observaciones | ✔ | ✔ | — | — |
| Aprobar (revisión → aprobado) | ✔ | — | ✔ | — |
| Devolver para corrección (revisión → borrador) | ✔ | — | ✔ | — |
| Registrar firma (aprobado → firmado) | — | — | ✔ | — |
| Volver un aprobado a borrador | ✔ | — | — | — |
| Rescindir (firmado → rescindido) | ✔ | ✔ | — | — |
| Archivar | ✔ | — | — | — |
| Regenerar el QR (solo por API) | ✔ | ✔ | — | — |
| Ver la auditoría del convenio | ✔ | — | — | — |
| Administrar usuarios, roles y alcance (pantalla *Usuarios*) | ✔ (global) | — | — | — |

## Circuito de estados

```mermaid
stateDiagram-v2
  [*] --> borrador: alta (código único)
  borrador --> revision: enviar a revisión<br/>≥ 2 partes
  revision --> borrador: devolver con observación
  revision --> aprobado: aprobar<br/>sin observaciones pendientes<br/>verificador sin bloqueantes
  aprobado --> borrador: volver a borrador (admin)
  aprobado --> firmado: registrar firma<br/>fecha de firma no futura
  firmado --> rescindido: rescindir
  firmado --> archivado: archivar
  rescindido --> archivado: archivar
  archivado --> [*]
```

- Toda transición exige un **fundamento** de al menos 5 caracteres, que queda en `status_transitions` y en la auditoría.
- La **aprobación es administrativa**: no equivale a firma digital ni a certificación de legalidad.
- Al registrar la firma, si el convenio no tenía fecha de inicio, se toma la fecha de firma.
- El código QR solo existe para convenios **firmados**.
- Al crear un convenio se le asigna solo el **número de resolución**: el siguiente del año en curso (órgano por defecto: Consejo Superior).
- Cada cambio de estado genera alertas para gestión y administración de la unidad.
  Al pasar a revisión con revisor asignado, se le avisa a esa persona.
- La matriz de transiciones está en `backend/app/Enums/AgreementStatus.php` (`TRANSITIONS`).
  La web la recibe en `GET /catalog` para mostrar solo los botones permitidos, y el servidor la vuelve a validar.
