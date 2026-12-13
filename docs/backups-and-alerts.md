# Respaldos y alertas

Dos piezas, las dos de bajo costo:

1. **Respaldo diario de la base de datos**: un workflow de GitHub Actions
   (`.github/workflows/db-backup.yml`) hace `pg_dump` de Neon todos los días
   a las 2:17 a. m. (hora de Nicaragua) y lo sube al bucket privado de R2
   `chatel-backups`.
2. **Alertas por correo**: el Worker `chatel-monitor` (`apps/monitor`) revisa
   cada 5 minutos que la API y la web respondan, que los Workers no estén
   fallando y que el respaldo sea reciente. Si algo falla, avisa por correo
   (Resend), por un canal de Slack, o por los dos: lo que esté configurado.

## Por qué GitHub Actions para el respaldo y no un Worker

`pg_dump` es un programa nativo de Postgres: no corre dentro de un Worker.
Hacerlo desde un Worker obligaría a escribir un exportador propio (tabla por
tabla, sin secuencias, extensiones ni triggers bien resueltos), y restaurarlo
sería frágil. GitHub Actions trae Docker, usa la imagen oficial `postgres:18`
(igual a la versión de Neon) y el archivo resultante se restaura con
`pg_restore` sin trucos. Cuesta unos 2 minutos al día de los 2,000 gratis al
mes de un repositorio privado.

Lo malo de GitHub Actions: el cron puede retrasarse y GitHub desactiva los
workflows programados si el repositorio pasa 60 días sin actividad. Por eso
el monitor revisa cada hora que el último respaldo tenga menos de 30 horas y
avisa si no.

## Retención

La define una regla de ciclo de vida del bucket `chatel-backups`, no el
workflow:

| Carpeta       | Qué guarda                        | Se borra a los |
| ------------- | --------------------------------- | -------------- |
| `db/daily/`   | un respaldo por día               | 30 días        |
| `db/monthly/` | el respaldo del día 1 de cada mes | 365 días       |

Además, Neon Free permite volver a cualquier momento de las **últimas 6
horas** (restauración de rama). Para un error reciente, eso es lo primero.

## Qué alerta y cuándo

| Revisión                                  | Frecuencia | Avisa cuando                                                                                                     |
| ----------------------------------------- | ---------- | ---------------------------------------------------------------------------------------------------------------- |
| API `https://api.chatelmarket.com/health` | 5 min      | falla 2 veces seguidas (10 min). Recuerda cada 6 h y avisa cuando se resuelve.                                   |
| Web `https://chatelmarket.com/terms`      | 5 min      | igual que la API                                                                                                 |
| Página de inicio (usa la base de datos)   | 30 min     | falla 1 vez                                                                                                      |
| Errores de `chatel-api` y `chatel-store`  | 5 min      | 5 o más respuestas 5xx o excepciones (incluye crons y colas) en 5 minutos. Máximo un correo por hora por Worker. |
| Último respaldo                           | 1 h        | tiene más de 30 horas, no existe o pesa menos de 1 KB. Un correo al día.                                         |

Cada revisión HTTP reintenta una vez a los 3 segundos antes de contar como
falla. Todos los avisos de una misma pasada van en un solo correo. La
página de inicio se revisa solo cada 30 minutos para que el monitor no
mantenga despierta la base de Neon por su cuenta.

Al desplegarlo por primera vez, el monitor manda un mensaje «Monitor activo»
con el estado actual a cada canal: si llega, las alertas funcionan.

Slack recibe alertas, no todos los registros de la API: mandar cada línea de
log a un canal lo llenaría de ruido y Slack limita los webhooks a un mensaje
por segundo. Los registros completos están en Cloudflare (abajo).

Para ver los detalles de un error: Cloudflare → Workers y Pages → el Worker
→ Observability.

## Configuración (una sola vez)

### Recursos de Cloudflare (ya creados)

- Bucket R2 `chatel-backups`, privado, con las reglas de retención de arriba.
- Namespace KV `chatel-monitor-state` (id en `apps/monitor/wrangler.jsonc`):
  guarda qué alertas ya se enviaron, en una sola clave.

### Secretos del respaldo en GitHub

En GitHub → el repositorio → Settings → Secrets and variables → Actions →
New repository secret:

| Secreto                                                   | Valor                                                                                                                                                |
| --------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| `BACKUP_DATABASE_URL`                                     | La cadena de conexión de Neon de la rama `production`, base `chatelstore`, **sin** «Connection pooling» (el host no debe tener `-pooler`).           |
| `R2_ACCOUNT_ID`                                           | El id de la cuenta de Cloudflare.                                                                                                                    |
| `R2_BACKUP_ACCESS_KEY_ID` y `R2_BACKUP_SECRET_ACCESS_KEY` | De un token de R2: Cloudflare → R2 → Manage API tokens → Create Account API token, permiso **Object Read & Write**, solo el bucket `chatel-backups`. |

Luego, en la pestaña Actions → «Respaldo de la base de datos» → Run
workflow, para probarlo sin esperar a la noche.

### Secretos del monitor en Cloudflare

| Secreto             | Valor                                                                                                                                          |
| ------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| `ALERT_EMAIL`       | El correo que recibe las alertas (se pueden poner varios separados por coma). Opcional si hay Slack.                                           |
| `RESEND_API_KEY`    | Una clave de Resend con permiso de envío para `chatelmarket.com`. Opcional si hay Slack.                                                       |
| `SLACK_WEBHOOK_URL` | La URL de un Incoming Webhook de Slack (ver abajo). Opcional si hay correo.                                                                    |
| `CF_API_TOKEN`      | Un token de Cloudflare (My Profile → API Tokens → Create Custom Token) con el permiso **Account → Account Analytics → Read** para esta cuenta. |

Hace falta al menos un canal: correo (`ALERT_EMAIL` y `RESEND_API_KEY`) o
Slack (`SLACK_WEBHOOK_URL`). Si uno de los dos falla, el otro sigue
llegando.

**Webhook de Slack** (en `chatelmarket.slack.com`): crea un canal, por ejemplo
`#alertas`. Luego en https://api.slack.com/apps → Create New App → From
scratch, nombre «Chatel Monitor», workspace Chatel Market → Incoming
Webhooks → actívalo → Add New Webhook to Workspace → elige el canal →
copia la URL (`https://hooks.slack.com/services/...`). Esa URL es un
secreto: quien la tenga puede escribir en el canal.

PowerShell, desde la raíz del repositorio:

```powershell
cd apps/monitor
npx wrangler secret put ALERT_EMAIL
npx wrangler secret put RESEND_API_KEY
npx wrangler secret put SLACK_WEBHOOK_URL
npx wrangler secret put CF_API_TOKEN
npx wrangler deploy
```

(En Git Bash los comandos son los mismos.) Para que se despliegue solo al
hacer push a `main`, crea un tercer trigger de Workers Builds con directorio
raíz `/apps/monitor`, comando de despliegue `npx wrangler deploy` y rutas
`apps/monitor/*`.

Probarlo en local: `pnpm --filter monitor dev:monitor` y luego abrir
`http://localhost:8787/__scheduled?cron=*/5+*+*+*+*`. Necesita los secretos
en `apps/monitor/.dev.vars`.

## Cómo restaurar

### Error reciente (menos de 6 horas)

Usa la restauración de Neon, no el respaldo: Neon Console → el proyecto →
Branches → `production` → Restore, y elige un momento antes del error. Neon
guarda el estado anterior como una rama de respaldo, así que se puede
deshacer.

### Desde un respaldo de R2

1. **Descarga el archivo.** Cloudflare → R2 → `chatel-backups` → `db/daily/`
   → el archivo → Download. O con Wrangler:

   ```powershell
   npx wrangler r2 object get chatel-backups/db/daily/chatel-2026-12-14T0817Z.dump --file chatel.dump --remote
   ```

2. **Restaura en una base nueva, nunca encima de la de producción.** En Neon
   Console → Databases → New database, en la rama `production`, nombre
   `chatelstore_restore`, dueño `neondb_owner`. Copia su cadena de conexión
   directa (sin pooler).

3. **Carga el respaldo** con la misma versión de Postgres (18). Con Docker
   Desktop, en PowerShell, desde la carpeta donde está `chatel.dump`:

   ```powershell
   $env:RESTORE_URL = "postgresql://neondb_owner:...@ep-....neon.tech/chatelstore_restore?sslmode=require"
   docker run --rm -e RESTORE_URL -v "${PWD}:/work" postgres:18 pg_restore --no-owner --no-privileges --exit-on-error -d $env:RESTORE_URL /work/chatel.dump
   ```

   En Git Bash: `docker run --rm -v "$PWD:/work" postgres:18 pg_restore --no-owner --no-privileges --exit-on-error -d "$RESTORE_URL" /work/chatel.dump`.

4. **Revisa** en el SQL Editor de Neon, sobre `chatelstore_restore`, que
   estén los datos esperados (por ejemplo `select count(*) from product;`,
   `select max(created_at) from orders;`).

5. **Cambia la app a la base restaurada.** Hay que cambiar el nombre de la
   base en dos lugares:
   - Cloudflare → Hyperdrive → `chatel-db` → Settings → base de datos
     `chatelstore_restore`.
   - El secreto `DATABASE_URL` del Worker `chatel-api`:
     `cd apps/api` y `npx wrangler secret put DATABASE_URL` con la cadena
     de `chatelstore_restore` (host con `-pooler`, como el actual).

   Y en el secreto `BACKUP_DATABASE_URL` de GitHub, para que los respaldos
   sigan a la base nueva. La base vieja queda intacta por si hace falta
   compararla; bórrala cuando ya no sirva.

Las migraciones vienen dentro del respaldo (tabla `drizzle.__drizzle_migrations`),
así que no hay que volver a correrlas.

### Qué no está en el respaldo

- Las imágenes y archivos de R2 (`chatel-public`, `chatel-private`). R2
  guarda varias copias de cada objeto, pero no protege de un borrado. Si
  hace falta, se puede añadir otro paso que copie esos buckets.
- Los secretos de los Workers y de GitHub. Guárdalos en un gestor de
  contraseñas.

El respaldo no está cifrado aparte: el bucket es privado y R2 cifra en
reposo. Contiene datos de clientes (correos, pedidos, hashes de
contraseñas), así que no lo descargues en equipos compartidos.
