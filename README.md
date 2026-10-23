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
| `docs/` | Markdown | Arquitectura, API, modelo de datos, permisos, pruebas |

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

## Usuarios de prueba

Todos usan la contraseña `Demo1234!`.

| Correo | Rol | Alcance |
|---|---|---|
| `admin@unlpam.example` | Administración | Global |
| `gestion.fi@unlpam.example` | Gestión | Facultad de Ingeniería |
| `revision@unlpam.example` | Revisión | Global |
| `consulta.fa@unlpam.example` | Consulta | Facultad de Agronomía |

En la app, después de la contraseña se configura un PIN de 4 dígitos y, si el teléfono lo permite, la biometría.

## Recorrido sugerido para la demo

1. **Web, como `gestion.fi@`:** crear un específico de pasantía, agregar contraparte y pasante, adjuntar el PDF principal y enviarlo a revisión.
2. **Web, como `revision@`:** abrir *Revisión*. El convenio `CE-PAS-2026-044` aparece bloqueado por el verificador porque la pasante tiene 24 h semanales. Devolverlo con una observación.
3. **Web, como `admin@`:** registrar la firma de `CM-COL-2026-018` (estado aprobado).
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

## Entrega

Comprimir esta carpeta **sin** `node_modules/`, `vendor/`, `.next/` ni `.env`, con el nombre `GRUPO_XX_APELLIDO1_APELLIDO2_APELLIDO3.zip`.
