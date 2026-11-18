# Manual breve de uso — Web

Guía para las personas que usan el sistema desde la computadora. Para instalarlo y levantarlo, ver [COMO-CORRERLO.md](../COMO-CORRERLO.md).

> Todos los datos del sistema son **ficticios**. No cargues convenios, documentos ni datos personales reales.

## 1. Ingresar

Abrí `http://localhost:3000` e ingresá con tu correo institucional y tu contraseña. Los usuarios de prueba están en el [README](../README.md#usuarios-de-prueba).

- La sesión se cierra sola tras **30 minutos sin actividad**.
- El botón de la luna, en el menú lateral junto a la campana, cambia entre **modo claro y oscuro**.

![Pantalla de ingreso](img/01-login.png)

## 2. Qué ve cada rol

| Rol | Qué puede hacer |
|---|---|
| **Administración** | Consulta convenios de todas las unidades, exporta el registro CSV, consulta auditorías y administra usuarios. No ve los paneles operativos ni puede modificar o cambiar estados de convenios. |
| **Gestión** | Carga y edita los convenios de su unidad (partes, personas, documentos) y los envía a revisión. No tiene acceso al panel Revisión ni registra firmas. |
| **Autoridad firmante** | Revisa convenios: deja observaciones, los devuelve para corrección, los aprueba y registra su firma. |
| **Consulta** | Solo lectura: ve convenios, panel y documentos de su alcance, sin modificar nada. |

El **alcance** limita lo que cada persona ve: *global* (todas las unidades) o una *unidad* en particular. La matriz completa está en [permisos-y-estados.md](permisos-y-estados.md).

## 3. Panel general (Inicio)

Muestra:
- los **convenios vigentes**, en revisión y por vencer;
- las **personas vinculadas**;
- los **plazos próximos y vencidos**;
- las estadísticas **por estado, tipo, unidad y año de firma**.

Todo respeta tu alcance. Este panel no está disponible para Administración.

![Panel general](img/02-panel.png)

## 4. Buscar convenios (Registro)

En **Convenios**:
- **Buscá** por código, título, objeto o contraparte.
- **Filtrá** por tipo, unidad, fechas de firma, plazo y estado (los chips de arriba de la tabla).
- **Exportar CSV** descarga exactamente los resultados filtrados.
- Hacé clic en un convenio para abrir su **ficha**.

![Registro de convenios](img/03-registro.png)

## 5. Cargar un convenio nuevo (Gestión)

1. Tocá **Nuevo convenio** y elegí el **tipo de instrumento**.
2. En **Contraparte**, elegí una institución existente o **+ Crear nueva institución…** y completá sus datos: nombre, tipo, CUIT, correo y domicilio.
3. En **Representante de la contraparte**, elegí quién firma o **+ Agregar nuevo representante…**, con nombre, cargo y desde cuándo está en funciones.
4. Si es un específico o una adenda, vinculá el **convenio marco** o el instrumento que modifica.
5. Completá **título, unidad, marco legal, expediente y plazos**. El número de resolución se asigna solo; el inicio viene con la fecha de hoy y el preaviso se calcula solo (la mitad de la duración + 5 días).
6. Hacé clic en **Guardar borrador**. El sistema le asigna un **código único** (por ejemplo, `CE-COL-2026-059`).

![Nuevo convenio con institución nueva](img/04-nuevo-convenio.png)

## 6. Completar la ficha

La ficha muestra el estado del trámite (la etiqueta de color junto al código), los plazos y el **verificador de requisitos**. Administración puede consultar la ficha, sus documentos y su auditoría, pero no editarla ni realizar acciones operativas. El verificador controla tres cosas antes de aprobar: al menos dos partes, el documento principal y, en pasantías, el máximo de 20 h semanales. Las pestañas son:

- **Partes:** **Agregar parte** registra a la UNLPam (la unidad que corresponda) y a cada contraparte con su representante. También acá se pueden crear instituciones o representantes nuevos. **Antes de aprobar tiene que haber al menos dos partes.**
- **Personas:** responsables, pasantes y tutores. En pasantías se completan carrera, horas semanales, seguro y tutor. El verificador bloquea más de 20 h semanales.
- **Documentos:** se adjuntan PDF de hasta 20 MB, con su categoría (principal, anexo, dictamen, resolución u otro). Cada carga queda como una versión nueva con su huella SHA-256, y las anteriores se conservan.
- **Vínculos:** marco, adenda, renovación o sustitución. El instrumento original nunca se modifica.
- **Observaciones e Historial:** quién hizo qué y cuándo, con el fundamento de cada cambio de estado.

![Partes del convenio](img/06-partes.png)

![Documentos](img/07-documentos.png)

## 7. Circuito del trámite

| Paso | Quién | Botón | Qué pide |
|---|---|---|---|
| Enviar a revisión | Gestión | **Enviar a revisión** | Fundamento y, opcionalmente, revisor/a asignado/a |
| Aprobar | Autoridad firmante | **Aprobar** (en la ficha o en *Revisión*) | Fundamento. Se bloquea si hay observaciones pendientes o requisitos sin cumplir |
| Devolver | Autoridad firmante | **Devolver para corrección** | La observación, que queda vinculada al trámite |
| Registrar firma | Autoridad firmante | **Registrar firma** | Fecha de firma (no futura) y fundamento |
| Rescindir | Gestión | **Rescindir** | Fundamento |

La aprobación es **administrativa**: no equivale a firma digital ni a certificación de legalidad.

## 8. Bandeja de revisión (Revisión)

Lista los convenios en revisión. Al elegir uno se ven sus datos, el verificador y las observaciones. Desde ahí se agrega una observación, se devuelve para corrección o se aprueba. Este panel no está disponible para Gestión ni Administración. Autoridad firmante también puede aprobar y registrar firmas desde la ficha móvil.

![Bandeja de revisión](img/08-revision.png)

## 9. Alertas

La campana del menú lateral y la sección **Alertas** (no disponibles para Administración) avisan cuando:
- se te asigna una revisión;
- un convenio cambia de estado;
- un convenio entra en **preaviso** o está por **vencer**.

Cada aviso tiene **Abrir ficha** y se puede marcar como leído.

![Alertas](img/09-alertas.png)

## 10. Trabajo sin conexión

Si se corta la conexión, aparece **Sin conexión** en el menú lateral. Gestión puede seguir consultando la copia local y cargar o editar borradores: quedan en **Sincronización** y se envían solos al volver la conexión. Administración no accede al panel de Sincronización.

Si alguien guardó una versión más nueva mientras tanto, el cambio **no se pisa**: queda como conflicto para que elijas entre conservar la versión del servidor o reaplicar tus cambios.

![Sincronización](img/11-sincronizacion.png)

## 11. Usuarios y roles (solo Administración global)

En **Usuarios**:
- **Nuevo usuario** crea una cuenta con nombre, correo, contraseña inicial, **rol** y **alcance**.
- **Editar** cambia el rol, la unidad o la contraseña.
- **Desactivar** impide el ingreso, cierra las sesiones abiertas y quita al usuario del listado visible. El registro queda conservado en la base de datos con estado inactivo.

Gestión siempre trabaja sobre una unidad. Los cargos como decano o secretaría se representan con estos cuatro roles.

![Usuarios y roles](img/10-usuarios.png)

## 12. Código QR

En la ficha de un convenio **firmado**, **Código QR** muestra un código que la app del celular puede escanear para abrir ese convenio. El QR no contiene datos del convenio, solo una referencia opaca, y la app abre la ficha únicamente si el usuario tiene permiso.
