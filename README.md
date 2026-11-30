# GymManager

*GymManager* es una página web diseñada para optimizar la administración y organización de gimnasios, integrando en una única plataforma la gestión de socios, planes de membresía, reservas de clases, control de asistencia y seguimiento de pagos.

El sistema busca **digitalizar procesos que comúnmente se realizan de forma manual o fragmentada**, permitiendo una administración más eficiente, trazable y segura tanto para los gestores del gimnasio como para los clientes.

El proyecto tiene como objetivo principal **desarrollar un sistema que centralice y automatice la gestión interna de un gimnasio**, garantizando control de membresías, reservas y estado financiero de los socios.

Dentro de todas las opciones, la web podrá registrar y administrar los clientes, gestionar planes de membresía con sus beneficios, precios y duraciones, junto a sus vencimientos y avisos de los mismos, administrar clases grupales junto a un profesional, permitir reservas/cancelaciones 
automáticos, gestionar pagos/detectar atrasos en estos, entre otros. 

Este proyecto **no está pensado para** creación de rutinas, o gestión personal de cada cliente, sino para la administración general de una empresa de un gimnasio.

## Despliegue público en Render

El repositorio incluye [render.yaml](./render.yaml), que crea una API Docker,
un sitio estático Vite y PostgreSQL administrado. Render asigna URLs públicas
`*.onrender.com`; no se necesita dominio propio. La API se publica en
`/health`, que devuelve `200` cuando también puede consultar PostgreSQL.

### Variables de producción

Render genera `JWT_SECRET` y enlaza `DATABASE_URL` desde la base administrada.
En el dashboard configurá los siguientes valores como secretos, nunca en Git:

| Variable | Uso |
| --- | --- |
| `FRONTEND_URL`, `APP_URL`, `CORS_ORIGINS` | URL pública del sitio frontend. `CORS_ORIGINS` puede contener varios orígenes separados por coma. |
| `MEMBERSHIP_EXPIRATION_REMINDER_WINDOW_MINUTES` | Minutos de aviso previo para planes normales; el valor predeterminado es `1440` (24 h). |
| `TRIAL_EXPIRATION_REMINDER_WINDOW_MINUTES` | Minutos de aviso previo para el Día de prueba; el valor predeterminado es `15`. |
| `BACKEND_PUBLIC_URL` | URL pública de la API; se usa para el webhook de Mercado Pago. |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_REFRESH_TOKEN`, `GMAIL_SENDER` | Credenciales OAuth y cuenta Gmail autorizada para las notificaciones. |
| `MP_ACCESS_TOKEN`, `MP_WEBHOOK_SECRET` | Credenciales **sandbox** y secreto del webhook de Mercado Pago. |
| `OPENAI_API_KEY`, `OPENAI_MODEL`, `OPENAI_TIMEOUT_MS` | Recomendaciones IA, exclusivamente del lado servidor. El modelo predeterminado es `gpt-6-luna` y el timeout es 10 s. |
| `DEMO_ADMIN_USERNAME`, `DEMO_ADMIN_PASSWORD` | Cuenta administrativa privada para la demostración. |
| `DEMO_USER_USERNAME`, `DEMO_USER_PASSWORD`, `DEMO_USER_EMAIL`, `DEMO_USER_DNI` | Socio privado sin membresía, destinado al checkout sandbox. |
| `DEMO_MEMBER_USERNAME`, `DEMO_MEMBER_PASSWORD`, `DEMO_MEMBER_EMAIL`, `DEMO_MEMBER_DNI` | Socio privado con plan activo y una reserva para mostrar el dashboard poblado. |
| `DEMO_INSTRUCTOR_USERNAME`, `DEMO_INSTRUCTOR_PASSWORD` | Cuenta privada del instructor activo para demostrar historial y asistencia. |
| `DEMO_NOTIFICATION_EMAIL` | Buzón de prueba controlado por el equipo que recibe los recordatorios de vencimiento del escenario demo. |
| `DB_SSL` | Definila en `true` únicamente si la URL de PostgreSQL elegida exige TLS. |

`VITE_API_URL` es la única variable del frontend y debe contener la URL pública
de la API. No uses prefijos `VITE_` para secretos: Vite los incorpora en el
bundle enviado al navegador.

GymManager envía correos mediante la API HTTPS de Gmail, compatible con Render
Free. Creá un cliente OAuth en Google Cloud con el permiso `gmail.send`,
autorizá la cuenta remitente una vez y cargá sus credenciales y refresh token
sólo desde el dashboard de Render. `GMAIL_SENDER` debe ser la dirección Gmail
autorizada. No copies claves o tokens en archivos, logs, respuestas HTTP o
evidencia de pruebas.
Si la aplicación OAuth permanece en modo **Testing**, Google hace vencer el
refresh token a los siete días. Antes de ese plazo, renovalo con el flujo OAuth
o completá la publicación/verificación que corresponda antes de usarla de
forma permanente.
`APP_URL` debe ser la URL pública del frontend para que los enlaces de los
recordatorios lleven al sitio publicado.

#### Recomendaciones IA en Render

Después de crear la API, en **Environment** configurá `OPENAI_API_KEY` como
secreto. Conservá `OPENAI_MODEL=gpt-6-luna` y `OPENAI_TIMEOUT_MS=10000`, o
ajustá esos dos valores de backend según la política de costo y latencia del
gimnasio. Guardá los cambios y ejecutá un deploy manual de la API. No cargues
la clave en el Static Site, en `VITE_API_URL`, en el repositorio ni en capturas
de evidencia.

### Crear y publicar

1. En Render, creá un Blueprint desde este repositorio y elegí la rama `dev`
   después de hacer merge del pull request. Completá los secretos solicitados
   por `render.yaml`.
2. Una vez creada la API, copiá su URL en `VITE_API_URL`, `BACKEND_PUBLIC_URL`.
   Copiá la URL del Static Site en `FRONTEND_URL`, `APP_URL`, `CORS_ORIGINS` y
   volvé a desplegar ambos servicios.
3. En Mercado Pago sandbox, registrá
   `https://<api>.onrender.com/payments/webhook` como URL de notificación.
4. El arranque de la API ejecuta `npm run db:bootstrap` de forma idempotente.
   El hook inicial ejecuta una única vez `npm run db:seed-demo`, con los datos
   privados configurados en Render. Para repetirlo de forma intencional, usá
   la Shell de Render y ejecutá `npm run db:seed-demo`.

El seed de Render requiere también `DEMO_INSTRUCTOR_USERNAME`,
`DEMO_INSTRUCTOR_PASSWORD` y `DEMO_NOTIFICATION_EMAIL`. Este último debe ser
un buzón de prueba que controle el equipo; el socio demo por vencer vence al
día siguiente para que el recordatorio manual pueda entregarse. No asignes
valores de muestra a estas variables: las credenciales y direcciones reales
permanecen únicamente en el dashboard de Render.

Para rollback, seleccioná el último deploy saludable de cada servicio en
Render y hacé **Rollback**. La base de datos es persistente: no se elimina ni
se repuebla durante un rollback.

### Checklist de smoke test

- Abrir `https://<api>.onrender.com/health` y guardar una captura de la
  respuesta `{ "status": "ok", "database": "ok" }`.
- Iniciar sesión con las cuentas privadas del demo; crear un plan y una clase
  recurrente, y verificar las instancias futuras creadas.
- Reservar y cancelar una instancia de la serie recurrente.
- Como socio, seleccionar un plan, completar checkout sandbox y confirmar
  webhook, membresía y correo de confirmación con vencimiento.
- Como socio, consultar una preferencia que coincida con una clase activa y
  futura con cupos; confirmar que el panel devuelve hasta tres opciones de la
  cartelera publicada.
- Guardar una captura del resultado y registrar solamente los nombres de las
  variables configuradas, el modelo y el timeout. Confirmar que la clave no
  aparece en el navegador, la respuesta HTTP, los logs ni la evidencia.

### Smoke test automático

Antes de la checklist manual, un script verifica en segundos que el despliegue está sano. Es **de solo lectura**: no crea ni modifica datos y no envía correos.

```bash
SMOKE_API_URL=https://<api>.onrender.com \
SMOKE_FRONTEND_URL=https://<frontend>.onrender.com \
SMOKE_USERNAME=<usuario demo> SMOKE_PASSWORD=<clave demo> \
npm run smoke
```

También se puede lanzar desde GitHub: **Actions → Smoke test de producción → Run workflow** (las URLs vienen cargadas y se pueden cambiar). Requiere los secretos del repositorio `SMOKE_USERNAME` y `SMOKE_PASSWORD`, con un usuario demo con rol socio (otro rol: variable `SMOKE_ROLE`). Si el servicio estaba dormido (plan gratuito de Render), la primera verificación puede tardar hasta un minuto.

| Verificación | Qué detecta cuando falla |
| --- | --- |
| Frontend publicado responde | El sitio estático no está publicado o devuelve error |
| API: `/health` y base | La API caída o sin conexión a PostgreSQL |
| CORS acepta el origen del frontend | `CORS_ORIGINS` mal configurado: el navegador bloquearía todas las llamadas |
| CORS rechaza orígenes ajenos | La API quedó abierta a cualquier sitio |
| Rutas protegidas exigen autenticación | `/plans` y `/classes` respondiendo sin token |
| Login con usuario demo | Usuario, clave o rol incorrectos, o falla de autenticación |
| Lectura de planes y clases | Las lecturas críticas no funcionan con una sesión válida |

**Cómo leer el resultado:** cada línea empieza con ✔ (correcta), ✖ (falló, con el motivo) o – (omitida). El comando termina con código 0 solo si todo pasó; cualquier ✖ da código 1, y omitir el login también falla salvo que se defina `SMOKE_SKIP_LOGIN=1`. El script nunca imprime contraseñas ni tokens, así que la salida se puede guardar como evidencia.

## Entorno local con Docker

Al usar `docker compose` en desarrollo, Docker carga el esquema y los datos
de demostración de `database/seed.sql` mediante `compose.override.yaml`. Las
credenciales locales son ficticias y solo sirven para desarrollo:

| Rol | Usuario | Contraseña | Escenario |
| --- | --- | --- | --- |
| Administrador | `admin1` | `123456` | Clases, asistencia, pagos y notificaciones. |
| Instructor | `instructor.demo` | `123456` | Historial y asistencia de Yoga. |
| Socio activo | `socio.activo` | `123456` | Plan Premium, apto aprobado y reserva futura. |
| Socio sin plan | `socio.sin-plan` | `123456` | Selección de plan y checkout sandbox. |
| Socio por vencer | `socio.por-vencer` | `123456` | Aviso de vencimiento y renovación. |
| Socio vencido | `socio.vencido` | `123456` | Membresía vencida e historial de pago. |

`compose.yaml` no carga datos demo. Para un despliegue productivo usá solo ese
archivo: `docker compose -f compose.yaml up -d`.

El backend y PostgreSQL se pueden ejecutar sin instalar PostgreSQL localmente. El frontend no forma parte de estos contenedores.

### Configuración inicial

1. Copiá el ejemplo de variables de entorno:

   ```powershell
   Copy-Item .env.example .env
   ```

2. Reemplazá `POSTGRES_PASSWORD` y `JWT_SECRET` por valores locales propios. Completá las variables de correo, Mercado Pago u OpenAI únicamente si vas a usar esas integraciones. Para las recomendaciones, configurá `OPENAI_API_KEY`, y opcionalmente `OPENAI_MODEL` (por defecto, `gpt-6-luna`) y `OPENAI_TIMEOUT_MS` (por defecto, `10000`).

El archivo `.env` está ignorado por Git. No subas secretos: solo se versiona `.env.example` con valores de ejemplo.

### Iniciar

```powershell
docker compose up --build -d
```

Compose crea una red interna, inicia PostgreSQL y espera su healthcheck antes de arrancar el backend. La API queda disponible en [http://localhost:3000](http://localhost:3000); podés confirmar su estado con:

```powershell
Invoke-RestMethod http://localhost:3000/
docker compose ps
docker compose logs -f backend
```

En la primera creación del volumen, PostgreSQL ejecuta `database/gymmanager.sql`
y, en desarrollo, `database/seed.sql`. El escenario contiene una única **Sede
Demo**, planes Básico/Premium, una serie semanal, clases futuras con cupo, una
clase premium llena, un instructor inactivo y clases históricas con asistencia.
Las fechas se calculan con la hora de Argentina.

### Detener y reiniciar

```powershell
docker compose stop
docker compose start
```

También podés detener y eliminar los contenedores sin perder datos:

```powershell
docker compose down
docker compose up -d
```

Los datos se conservan en el volumen nombrado `gymmanager-postgres-data`. Para crear una base completamente nueva (esto elimina todos los datos locales), usá:

```powershell
docker compose down -v
docker compose up --build -d
```

### Reaplicar los datos demo

El seed se puede ejecutar más de una vez sin duplicar sus entidades: actualiza
las fechas relativas y conserva las mismas claves funcionales para socios,
clases, reservas, pagos y ejecuciones de notificación. Para restablecer o
actualizar los datos demo sobre un volumen ya existente, ejecutá:

```powershell
docker compose exec -T db sh -c 'psql -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d "$POSTGRES_DB" -f /docker-entrypoint-initdb.d/02-demo-seed.sql'
```

Para reunir evidencia, recorré los tres roles de la tabla, comprobá la clase
llena y las clases con cupo, revisá asistencia y pagos desde Administración, y
consultá el historial de notificaciones. El seed no envía correos ni cobra
pagos: los registros sandbox ya están finalizados.

### Inicializaciones incrementales

`database/gymmanager.sql` se ejecuta solamente cuando PostgreSQL crea un volumen vacío. Para aplicar cambios idempotentes sobre una base que ya existe, agregalos en `src/initDb.js` y ejecutá:

```powershell
docker compose exec backend npm run db:migrate
```

El comando puede ejecutarse nuevamente sin volver a crear las tablas o columnas que ya existen.

### Contraseñas

Las contraseñas se guardan con hash bcrypt. Si tu base tiene contraseñas anteriores en texto plano, convertilas con:

```powershell
docker compose exec backend npm run db:hash-passwords
```

El comando es idempotente: saltea las que ya están hasheadas. Además, el login convierte automáticamente a hash cualquier contraseña en texto plano que quede, la primera vez que esa persona inicia sesión.

### Reglas de los planes

Cada plan define reglas estructuradas que el backend valida al crearlo o editarlo y aplica al reservar:

| Regla | Valores válidos | Significado |
| --- | --- | --- |
| Nombre | 1 a 50 caracteres, único entre planes activos | Cómo se muestra a los socios |
| Costo | Número entre 0 y 99.999.999,99 | Precio total en pesos |
| Duración y unidad | Entero mayor a 0 en minutos (hasta 1440), días (3650), semanas (520) o meses (120) | Define el vencimiento; el texto de duración se genera solo |
| Límite de reservas | Entero mayor o igual a 1, o vacío | Máximo de reservas futuras activas a la vez |
| Clases premium | Incluidas o no (por defecto, no) | Si el plan puede reservar clases premium; las estándar están disponibles para todos |
| Beneficios | Texto opcional de hasta 500 caracteres | Se muestra al socio y en el mail de confirmación |

**Límite vacío = sin límite.** El socio puede tener cualquier cantidad de reservas futuras activas. El valor 0 no se admite. Cancelar una reserva libera un lugar del límite.

Si se baja el límite de un plan que ya tienen socios, no se les cancelan las reservas existentes: el nuevo límite solo impide reservar más hasta volver a quedar por debajo.

Cuando una reserva se bloquea por el límite, el socio ve cuál es su plan, cuál es el límite y cuántas reservas activas ya tiene.

#### Clases premium

Cada clase es **estándar** (por defecto) o **premium**, y el administrador lo elige al crearla o editarla. Cada plan indica si incluye clases premium.

| Plan del socio | Clase estándar | Clase premium |
| --- | --- | --- |
| Sin clases premium (por ejemplo Básico) | Puede reservar | Rechazada con `403` y `code: "PREMIUM_REQUIRED"` |
| Con clases premium (por ejemplo Premium) | Puede reservar | Puede reservar si hay cupo y cumple las demás reglas |

- **La regla se valida solo en el backend** (`POST /bookings`), antes de contar cupo o límite de reservas. El frontend la explica (insignia "Premium", aviso en la cartelera y matriz "Qué incluye cada plan"), pero no es la fuente de verdad.
- **Valores por defecto:** la migración (`src/initDb.js`, idempotente) agrega `plans.includes_premium` y `classes.is_premium` en `FALSE`. Las clases y planes existentes quedan estándar, así que ninguna reserva actual se rompe.
- Al editar un plan o una clase sin enviar el campo, se conserva el valor actual.
- **Reservas ya confirmadas:** marcar una clase como premium, o cambiar de plan, no cancela reservas existentes; la regla se aplica a las reservas nuevas.
- **Datos demo** (`database/seed.sql`): planes Básico y Premium, la clase premium futura y llena `Spinning Premium demo · completo`, y socios Premium con apto aprobado para sus reservas. Las cuentas de recorrido están en la tabla de entorno local anterior.

## Pruebas automáticas

```bash
npm ci
npm test
```

No hace falta PostgreSQL, `.env` ni credenciales. La suite usa mocks y se ejecuta igual en tu máquina y en el CI (GitHub Actions corre este mismo comando en cada PR).

**Nunca toca datos ni servicios reales.** `npm test` carga antes de cada archivo `test-support/forbid-external-io.js`, que:

- bloquea toda conexión de red y `fetch` (base de datos, Gmail, OpenAI, Mercado Pago), de modo que un test que olvide mockear algo falla en lugar de conectarse;
- vacía las variables de conexión y de integraciones, aunque haya un `.env` local con valores reales.

Por eso conviene ejecutar la suite siempre con `npm test` y no con `node --test` directo.

Para correr un solo archivo: `npm test -- test/plans.test.js`.

### Qué cubre

| Regla crítica | Archivo |
| --- | --- |
| Vencimientos de membresía sin avisos duplicados (reclamo idempotente, fallos registrados, cron sin solapamiento) | `test/notifications.test.js` |
| Asignación de plan y cálculo de vencimiento; pago aprobado confirma una sola vez | `test/membership.test.js` |
| Límite de reservas del plan (bloqueo, dentro del límite, sin límite) y validación de planes | `test/plans.test.js` |
| Baja de instructores (bloqueo por clases pendientes, instructor inactivo no asignable) | `test/instructors.test.js` |
| Cancelación de clases: reservas canceladas en una transacción, aviso a cada socio, rollback ante error | `test/classes.test.js` |
| Clases recurrentes, login con contraseñas hasheadas, recomendaciones IA, healthcheck | `test/recurring-classes.test.js`, `test/auth.test.js`, `test/recommendations.test.js`, `test/health.test.js` |
| La propia garantía de aislamiento (sin red ni credenciales reales) | `test/no-external-io.test.js` |

La simulación de vencimientos (`src/testMembershipExpiration.js`) es solo de lectura (dry-run), pero consulta la base configurada en `.env`: no forma parte de la suite.
