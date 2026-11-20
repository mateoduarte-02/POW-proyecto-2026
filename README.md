# Sistema de Gestión de Convenios — UNLPam

Trabajo Integrador Final de **Programación Orientada a la Web** y **Laboratorio de Aplicaciones Móviles**
(Facultad de Ingeniería, UNLPam).

El sistema administra convenios de colaboración y de pasantías: instrumentos marco y específicos, adendas, renovaciones y sustituciones.
Incluye sus partes y representantes, personas vinculadas, documentos, circuito de revisión, plazos, alertas y estadísticas.
Está formado por tres partes que comparten una misma API REST:

| Carpeta | Tecnología | Rol |
|---|---|---|
| `backend/` | PHP 8.2+ · Laravel 12 · Sanctum · MySQL 8 | API REST, reglas de negocio, seguridad, documentos, alertas |
| `web/` | Next.js 15 · React 19 · TypeScript · IndexedDB | Plataforma web de gestión (escritorio, tableta y móvil) |
| `mobile/` | React Native · Expo SDK 58 · Expo Router | App de consulta, lector QR, avisos, geolocalización por sede |
| `docs/` | Markdown · PDF · PNG | Arquitectura, API, modelo de datos, permisos, pruebas, diagrama de secuencia y manual de usuario |

> **Datos ficticios.** La estructura institucional (unidades y ciudades de la UNLPam) es real.
> Todas las personas, autoridades, organizaciones, convenios, CUIT y documentos son inventados.
> El sistema no se conecta con SUDOCU ni con otros sistemas de la Universidad, no hace firma digital ni envía correos.

---

## Requisitos

- PHP 8.2 o superior con las extensiones `pdo_mysql`, `mbstring`, `fileinfo`, `openssl` y Composer 2
- MySQL 8 (o MariaDB 10.6+)
- Node.js 20 o superior y npm
- Para la app: la aplicación **Expo Go** en un teléfono, o un emulador Android/iOS

## Instalación y ejecución desde cero

### 1. Base de datos

```sql
CREATE DATABASE convenios_unlpam CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
CREATE USER 'convenios'@'localhost' IDENTIFIED BY 'cambiar_esta_clave';
GRANT ALL ON convenios_unlpam.* TO 'convenios'@'localhost';
```

### 2. API (Laravel)

```bash
cd backend
composer install
cp .env.example .env          # revisar credenciales de MySQL
php artisan key:generate
php artisan migrate --seed    # crea tablas y carga los datos de demostración
php artisan serve             # http://localhost:8000
```

Alertas de vencimiento: `php artisan alerts:scan` las genera en el momento.
En desarrollo, `php artisan schedule:work` las ejecuta todos los días a las 07:00.

Pruebas automáticas (usan SQLite en memoria, no tocan MySQL): `php artisan test`

### 3. Web (Next.js)

```bash
cd web
npm install
cp .env.example .env.local    # NEXT_PUBLIC_API_URL=http://localhost:8000/api
npm run dev                   # http://localhost:3000
```

Producción: `npm run build && npm start`.

### 4. App móvil (Expo)

```bash
cd mobile
npm install
npx expo start
```

Para conectar la app con la API, configurá la dirección en `app.json → expo.extra.apiUrl` (o con la variable `EXPO_PUBLIC_API_URL`):

- Emulador Android: `http://10.0.2.2:8000/api` (valor por defecto)
- Teléfono físico: `http://IP-DE-TU-PC:8000/api`. En ese caso levantá la API con `php artisan serve --host=0.0.0.0`.

Abrí la app con Expo Go escaneando el QR de la terminal.
Cámara, ubicación, notificaciones locales, almacenamiento seguro y huella funcionan en Expo Go.
Face ID en iOS requiere un *development build* (`npx expo run:ios`).

Después de ingresar correo y contraseña en la app, cada persona elige cómo verificar: código por notificación push, PIN o biometría. El PIN se valida contra un hash del servidor; la biometría habilita una clave privada P-256 protegida por el sistema operativo y el servidor valida la firma del desafío con la clave pública. La clave privada nunca se envía. Si no configuraste los métodos locales, el primer ingreso de esa cuenta completa el alta con un código por correo y pide crear el PIN; la biometría es opcional. Un mismo teléfono puede vincular varias cuentas y conserva los factores de cada una por separado al cerrar sesión.

El código por correo se usa para vincular un teléfono nuevo o recuperar el alta del dispositivo. Con la configuración de demostración (`MAIL_MAILER=log`), queda en `backend\storage\logs\laravel.log`; para entregarlo a una casilla real, configurá SMTP en `backend\.env`. Un código push solo se envía al dispositivo registrado cuando la persona elige Push.

Las notificaciones locales de prueba funcionan en Expo Go; las remotas (como el código MFA) no funcionan en Expo Go para Android desde SDK 53. El proyecto ya incluye el ID EAS y un perfil `development`. Para habilitar push remoto en Android:

1. En Firebase Console, creá una app Android con el package `ar.edu.unlpam.convenios.demo` y descargá `google-services.json`. Colocalo en `mobile\google-services.json`; `mobile\app.json` ya apunta a esa ruta. Este archivo de configuración del cliente es distinto de la clave privada de cuenta de servicio FCM v1.
2. Desde `mobile`, iniciá sesión con la cuenta EAS que tiene acceso al proyecto (`npx eas-cli@latest login`) y verificá en EAS Project > Credentials > Android que esté cargada la clave privada de cuenta de servicio FCM v1. Esa clave es para que Expo envíe pushes; no la copies al repositorio ni la uses como `google-services.json`.
3. Generá el *development build*: `npx eas-cli@latest build --profile development --platform android`.
4. Instalá el APK resultante en cada teléfono, aceptá los permisos y usá la app instalada (no Expo Go). Cada cuenta completa su vinculación con un código por correo en el primer ingreso; después puede elegir Push, PIN o biometría. En teléfonos compartidos, los factores quedan separados por cuenta.

El proyecto debe estar asociado a EAS (`expo.extra.eas.projectId` y `expo.owner` en `mobile\app.json`). Si EAS pide configurar el proyecto, usá el UUID existente `1bf099d5-9937-42b8-94dd-f5df557e7c44`; no crees otro proyecto.
El registro se asocia a cada cuenta y al identificador seguro del teléfono; el token push de una instalación puede recibir códigos de varias cuentas. Si se cambia de teléfono o se pierde el vínculo seguro, se solicitará nuevamente el código inicial por correo. Si falla el push, la pantalla de verificación muestra el error para permitir elegir otro método; los errores del proveedor quedan en `backend\storage\logs\laravel.log` sin guardar el código ni el token push.

En **Avisos** hay tres botones para simular una cancelación, un convenio pendiente de firma y novedades. Cada botón programa una notificación local inmediata solo en el teléfono que lo pulsó; no modifica convenios ni espera un período de tiempo. Al tocarla se abre la sección relacionada, incluso si la app estaba cerrada. Los compañeros pueden probarlas desde sus propios teléfonos.

El inicio muestra hasta 10 movimientos recientes y, para Gestión, hasta 10 convenios aprobados pendientes de firma. Administración no accede al panel de Inicio; puede consultar/exportar el registro, revisar auditorías y administrar usuarios, pero no operar sobre convenios.

## Usuarios de prueba

Todos usan la contraseña `Demo1234!`.

| Correo | Rol | Alcance |
|---|---|---|
| `admin@unlpam.example` | Administración | Global |
| `gestion.fi@unlpam.example` | Gestión | Facultad de Ingeniería |
| `revision@unlpam.example` | Autoridad firmante | Global |
| `consulta.fa@unlpam.example` | Consulta | Facultad de Agronomía |

En la app, después del primer código por correo se configura un PIN de 4 dígitos y, si el teléfono lo permite, se puede activar la biometría. En los ingresos siguientes, ambos se ofrecen junto con Push.

## Recorrido sugerido para la demo

1. **Web, como `gestion.fi@`:** crear un convenio con **+ Crear nueva institución…** (y su representante), agregar la parte UNLPam, una persona y el PDF principal, y enviarlo a revisión. Como `revision@` (Autoridad firmante), aprobarlo y registrar la firma.
2. **App móvil, como `revision@`:** abrir *Revisión* y `CE-PAS-2026-044`. Resolver la observación y, en el requisito de 24 h semanales, elegir *Resolver restricción* e ingresar el fundamento de la excepción ficticia; luego aprobar el convenio.
3. **Web, como `admin@`:** consultar y exportar el registro y, en *Usuarios*, crear un usuario y asignarle rol y unidad.
4. **Concurrencia:** abrir el mismo borrador en dos pestañas y editar en ambas. La segunda recibe el aviso de conflicto.
5. **Sin conexión:** cortar la red (DevTools → Offline) y editar un borrador. El cambio queda en *Sincronización* y se envía al reconectar.
6. **App:** desbloquear con PIN, ver la sede detectada (o elegirla a mano) y escanear el QR de una ficha (botón *Código QR* en la web).
   Esperar un minuto sin escanear para ver el cierre automático del lector.

## Documentación

- [Arquitectura y decisiones](docs/arquitectura.md): componentes, seguridad, trabajo sin conexión, accesibilidad, Atomic Design, innovación.
- [API REST](docs/api.md): recursos, métodos, validaciones, respuestas y errores.
- [Modelo de datos](docs/modelo-datos.md): diccionario de datos, relaciones y reglas.
- [Permisos y estados](docs/permisos-y-estados.md): matriz de permisos y circuito del trámite.
- [Pruebas y limitaciones](docs/pruebas.md)
- [Manual de usuario (PDF)](docs/Manual-de-usuario-Convenios-UNLPam.pdf): guía completa con capturas, para cada rol.
- [Diagrama de secuencia del flujo principal](docs/diagramas/diagrama-secuencia-flujo-principal.png): armar el convenio, enviarlo a revisión, aprobarlo y registrar la firma.
- [Informe de indagación](docs/informe-indagacion.md): referencias relevadas, necesidades y justificación.

## Entrega

Comprimir esta carpeta **sin** `node_modules/`, `vendor/`, `.next/` ni `.env`, con el nombre `GRUPO_XX_APELLIDO1_APELLIDO2_APELLIDO3.zip`.
