# Cómo correr el proyecto (para el grupo)

No hace falta instalar Composer ni tocar `php.ini`: el proyecto ya trae todo lo de PHP en `backend\vendor`.

## Necesitás

- **XAMPP** instalado en `C:\xampp` (de ahí se usan PHP y MySQL).
- **Node.js 20 o superior** (nodejs.org).

## La primera vez

1. Copiá la carpeta `convenios-unlpam` en una ruta **sin** OneDrive ni `htdocs`, por ejemplo `C:\Users\TuUsuario\Documents\convenios-unlpam`.
2. Abrí el panel de XAMPP e iniciá **MySQL** (y **Apache**, solo para usar phpMyAdmin).
3. Entrá a http://localhost/phpmyadmin, tocá **Nueva**, escribí `convenios_unlpam`, elegí `utf8mb4_unicode_ci` y tocá **Crear**.
4. Hacé doble clic en **`instalar.bat`** y esperá a que diga "Instalación terminada". Tarda unos minutos.

`instalar.bat` crea las tablas desde cero y carga los datos de prueba. Si lo volvés a ejecutar, **borra lo que hayas cargado** y deja la base como al principio.

## Cada vez que lo quieras usar

1. Iniciá **MySQL** en XAMPP.
2. Hacé doble clic en **`iniciar.bat`**.

Se abren dos ventanas negras (la API y la web) y después el navegador en http://localhost:3000. **No cierres esas ventanas** mientras usás el sistema; para apagarlo, cerralas.

## Usuarios de prueba

Todos usan la contraseña `Demo1234!`.

| Correo | Rol |
|---|---|
| `admin@unlpam.example` | Administración (consulta/exporta convenios y administra usuarios) |
| `gestion.fi@unlpam.example` | Gestión, Facultad de Ingeniería |
| `revision@unlpam.example` | Autoridad firmante |
| `consulta.fa@unlpam.example` | Consulta, Facultad de Agronomía |

## Si algo falla

| Mensaje | Qué hacer |
|---|---|
| `No se encontró PHP en C:\xampp\php\php.exe` | XAMPP está en otra carpeta: editá la línea `set "PHP=..."` de los dos `.bat`. |
| `SQLSTATE[HY000] [2002]` o "conexión rechazada" | MySQL no está iniciado en XAMPP. |
| `Unknown database 'convenios_unlpam'` | Falta crear la base (paso 3). |
| La web dice "No hay conexión con el servidor" | La ventana de la API está cerrada o mostró un error. |
| `Falta la carpeta backend\vendor` | Pedí la carpeta completa a quien tiene Composer. |
