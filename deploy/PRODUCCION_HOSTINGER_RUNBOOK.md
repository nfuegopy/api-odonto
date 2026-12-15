# Guía operativa de despliegue manual — Tesaia en VPS Hostinger (`https://odonto.acbldeveloper.com`)

## Control previo a QA y producción · 15/12/2026

El cambio solo se verificó en MySQL local. Requiere autorización independiente por entorno. Antes de migrar, inventariar versiones y permisos DDL, contrastar el registro de migraciones, revisar posibles objetos homónimos y confirmar que todas las clínicas existentes corresponden a odontología. Revisar bloqueo de la tabla clinic_personas en una copia representativa. Preparar respaldo consistente y cifrado del esquema, datos y documentos, registrar sumas de verificación, probar restauración aislada y comparar conteos y relaciones por clínica.

Probar primero en copia de QA con la misma versión de MariaDB. Verificar las migraciones 19 y 20 en orden, probar los seeds en copia dos veces y evitar resembra indiscriminada. Desplegar API y frontend compatibles en ventana coordinada. Mantener el menú anterior hasta validar los perfiles, activar CLINIC_DYNAMIC_MENU=1 y comprobar navegación, permisos, JWT, precios y PDF. Medir consultas y percentiles de latencia con las mismas rutas de referencia. Revisar errores 401, 403, 409 y 5xx. Para producción exigir aceptación de QA y ensayo de reversión.

**Migraciones 21 y 22.** Aplicar ambas antes de arrancar la API nueva. La 22 (Periodontograma) solo agrega tablas, dos permisos y dos menús, y otorga los permisos al rol `dentist` si conserva los de historia clínica. Ninguna se puede revertir. Falta probarlas en MariaDB: hacerlo en una copia de QA antes de publicar. Comprobar con `db:check`: 21/21 y 18 permisos.

**La API anterior no admite la migración 21.** `3bb6c3f` no puede agregar procedimientos a un plan sobre la base migrada. Volver atrás exige restaurar el respaldo junto con esa versión. Pasos completos para QA: `odonto-qa/ACTUALIZACION_MIGRACIONES_19_A_22.md`.

**Variables nuevas**

| Dónde | Variable | QA y Producción |
|---|---|---|
| API | `QA_CLINIC_DYNAMIC_MENU` / `PROD_CLINIC_DYNAMIC_MENU` | `0` al publicar, `1` después de validar los perfiles |
| Web | `MOSTRAR_PROXIMAS_INCORPORACIONES` | `false` o sin definir. Oculta la sección informativa del Inicio |

Ante una falla suspender escrituras, conservar evidencia y desactivar la navegación dinámica. Reponer las versiones anteriores compatibles y preservar las columnas y tablas nuevas. Evitar bajar a versiones sin control de especialidad si ya hay centros no odontológicos. Si hay corrupción, restaurar en una instancia independiente y conciliar las escrituras posteriores antes de un cambio autorizado. No ejecutar down ni reemplazar la base activa.

Mantener los dominios actuales. Para una migración futura revisar orígenes CORS, cookies de sesión y CSRF, SameSite y Secure, APP_URL, FRONTEND_URL, API_SEGURO_URL, Vite, enlaces de invitación, verificación y recuperación, remitentes, proxy, DNS, certificados, configuraciones de despliegue, cachés y redirecciones. Cambiar APP_NAME puede cambiar el nombre implícito de cookies y claves de caché. Fijar primero los identificadores técnicos vigentes.

> **Estado:** Guía preparada para ejecución **manual y controlada**. No modificar
> DNS, Hostinger, NFS, Minecraft ni otros servicios activos sin completar cada
> verificación previa.
>
> **Nombre visible:** **OdontoMy** (`https://odonto.acbldeveloper.com`).

---

## 1. Auditoría de recursos del VPS (solo lectura)

Ejecutar en el VPS antes de instalar o levantar nada:

```bash
hostnamectl
lsb_release -a
nproc
free -h
df -hT
uptime
```

Mínimo recomendado para el stack (API NestJS + Laravel PHP-FPM + Nginx + MySQL opcional): **>= 2 GB RAM libres** y **>= 15 GB disco libre** además de la holgura que necesitan los servicios existentes.

## 2. Inventario de servicios existentes (NFS, Minecraft y otros)

No detener ni reconfigurar servicios existentes:

```bash
systemctl list-units --type=service --state=running
ss -tulpn
ufw status verbose 2>/dev/null || sudo iptables -L -n -v
ps aux | grep -E "java|minecraft|nfs|nginx|caddy|apache|mysql|mariadb|docker" | grep -v grep
```

Registrar: puertos ocupados (especialmente `80`, `443`, `3306`, `2049`, `25565`), proxy inverso existente (Nginx/Caddy/Traefik) y consumo real de memoria/CPU.

## 3. Base de datos confirmada (Hostinger Business — MariaDB 12.3.4)

Entorno verificado desde el VPS:
- **Servidor:** `srv2082.hstgr.io:3306`
- **Motor:** MariaDB `12.3.4` (compatible con MySQL `8.0.40` mediante `jsonColumnTransformer` e `isCheckConstraintViolation`)
- **TLS:** obligatorio (`DB_SSL=true`, `rejectUnauthorized: true`, mínimo TLS 1.2; verificado `TLS_AES_256_GCM_SHA384` y certificado del servidor)
- **Zona horaria:** servidor UTC y `SET SESSION time_zone = '+00:00'` automático en cada conexión (`createUtcMysqlDriver()` + `timezone: 'Z'`)
- **Límites del hosting:** `wait_timeout=20s`, `interactive_timeout=20s`, `max_user_connections=75`
- **Bases creadas (vacías):**
  - QA: `u548533417_odonto_qa`
  - Producción: `u548533417_odonto_prod` *(mantener vacía hasta aprobar QA)*

**Prohibido:** copiar `odontologia_lab`, `odontologia_api_dev` o `odontologia_api_test` a QA o producción.

Variables de conexión obligatorias en entorno remoto (sin secretos en Git):

```env
DB_HOST=srv2082.hstgr.io
DB_PORT=3306
DB_DATABASE=<u548533417_odonto_qa|u548533417_odonto_prod>
DB_USERNAME=<usuario_dedicado_de_esa_base>
DB_PASSWORD=<password_en_archivo_600_fuera_de_git>
DB_SSL=true
# DB_SSL_CA_FILE=/ruta/a/ca.pem  # opcional solo si el sistema no incluye el CA
DB_POOL_MAX=5
DB_POOL_IDLE_TIMEOUT_MS=10000
DB_CONNECT_TIMEOUT_MS=10000
```

> `run-migrations.ts` y `runtime-typeorm.options.ts` rechazan de forma cerrada (`fail-closed`) cualquier host remoto sin `DB_SSL=true`. `DB_POOL_IDLE_TIMEOUT_MS=10000` mantiene las conexiones ociosas por debajo del `wait_timeout=20s` de Hostinger.

## 4. Instalación o reutilización segura de Docker

Comprobar primero si ya existe Docker:

```bash
docker --version && docker compose version && docker ps -a
```

Si ya existe, **reutilizarlo** sin alterar redes ni contenedores existentes. Si no existe, instalar Docker Engine + Compose V2 desde el repositorio oficial de Docker en Ubuntu 24.04 LTS y verificar con `systemctl status docker`.

## 5. Configuración de secretos fuera de Git

Crear directorio restringido fuera de los repositorios (ejemplo `/etc/odonto-prod/`):

```bash
sudo install -d -m 700 /etc/odonto-prod
```

Guardar allí `prod.env` con permisos `600`, partiendo de `deploy/odonto-lab/.env.example`:
- Contraseñas únicas aleatorias (`openssl rand -base64 32`) para `DB_PASSWORD` y `DB_ROOT_PASSWORD`.
- `JWT_SECRET` y `API_KEY` aleatorios largos (mín. 32 bytes).
- `APP_KEY` generado con `php artisan key:generate --show`.
- `SCHEMA_CHECK_MODE=strict`.
- `APP_ENV=production`, `APP_DEBUG=false`, `SESSION_SECURE_COOKIE=true`.
- **Nunca** subir `.env`, claves ni backups a Git.

## 6. Imágenes Docker de producción

Clonar ambos repositorios en el VPS (por ejemplo `/srv/odonto/api` y `/srv/odonto/frontend`) en la rama `a1` y construir localmente (o desde registry privado):

- API: `api/Dockerfile` (multi-stage Node 22 Alpine, usuario sin privilegios).
- Web: `frontend/Dockerfile` (multi-stage PHP 8.4-FPM + assets Vite).
- **No exponer** MySQL (`3306`) ni el puerto interno de NestJS (`9131`) a Internet; solo Nginx interno ligado a `127.0.0.1` detrás del proxy TLS del host.

## 7. Configuración HTTPS y proxy inverso

Apuntar el DNS de `odonto.acbldeveloper.com` al VPS (solo cuando el proxy esté listo).
En el proxy inverso del host (Nginx o Caddy):
- Certificado TLS automático (Let's Encrypt / Certbot) con renovación programada.
- Redirección `http://` → `https://`.
- Cabeceras `X-Forwarded-For`, `X-Forwarded-Proto https`, `Host`.
- HSTS y límites de tamaño de body (`client_max_body_size 10m`).
- Proxiar únicamente hacia el puerto loopback del Nginx interno del stack odontológico.

## 8. Configuración SMTP real (sin Mailpit)

**No desplegar ni usar Mailpit en producción.** Configurar SMTP real (p. ej. Hostinger Mail / proveedor transaccional):
- `MAIL_HOST`, `MAIL_PORT` (`465` con `MAIL_SECURE=true` o `587` con STARTTLS), `MAIL_IGNORE_TLS=false`.
- `MAIL_USER`, `MAIL_PASS` (en `/etc/odonto-prod/prod.env`).
- `MAIL_FROM` con dominio verificado (`SPF`, `DKIM` y `DMARC` en `acbldeveloper.com`).

## 9. Orden de migraciones y creación segura del administrador inicial

1. **Backup** (si la base ya tiene datos).
2. **Dry-run** (no modifica nada):
   ```bash
   docker compose ... run --rm --no-deps api npm run db:migrate -- --database=<PROD_DB> --confirm=<PROD_DB>
   ```
3. **Aplicar todas las migraciones:**
   ```bash
   docker compose ... run --rm --no-deps api npm run db:migrate -- --apply --database=<PROD_DB> --confirm=<PROD_DB>
   ```
4. **Verificar esquema y matriz de roles:**
   ```bash
   docker compose ... run --rm --no-deps api npm run db:check
   ```
   Esperado: `21/21`, `clinic_permissions=18`, `clinic_admin=14`, `dentist=10`, `receptionist=7`, `staff_future=0`.
5. **Arrancar `api`, `web` y `nginx`** (con `SCHEMA_CHECK_MODE=strict`).
6. **Bootstrap del primer `platform_admin`** mediante el CLI seguro `npm run bootstrap:platform-admin` (sin contraseñas en Git ni en el historial del shell).

## 10. Backups automáticos cifrados fuera del VPS

- `mysqldump --single-transaction --routines --triggers` diario desde cron/systemd timer.
- Cifrar inmediatamente con `age` o `gpg` (clave pública en el VPS; clave privada **solo fuera** del VPS).
- Subir a almacenamiento externo (S3/B2/R2 u otro servidor distinto al VPS).
- Retención sugerida: 7 diarios, 4 semanales, 6 mensuales.
- Incluir también el SQLite/sesiones/storage de Laravel si aplica.

## 11. Restauración de prueba

Antes de abrir el piloto privado (y luego mensualmente):
1. Descargar el último backup cifrado en un entorno aislado.
2. Descifrarlo y restaurarlo en una base temporal descartable.
3. Ejecutar `npm run db:check` y verificar conteos de tablas críticas (`clinics`, `clinic_personas`, `pacientes`, `consultas`, `migrations`).
4. Borrar la base temporal y documentar fecha y duración (RTO).

## 12. Despliegue y rollback

- Etiquetar imágenes con el hash corto del commit (`odonto-api:<sha>`, `odonto-web:<sha>`).
- **Backup antes de cada migración.**
- Para actualizar: `git pull --ff-only`, `build`, `db:migrate --apply` (si hay nuevas migraciones), `db:check`, `up -d`, verificar healthchecks.
- Para rollback de código: volver a las etiquetas anteriores y `up -d`, solo si esa versión admite el esquema vigente. (No revertir migraciones con datos en producción; restaurar backup si es imprescindible.)

## 13. Verificación funcional post-despliegue (datos sintéticos)

1. Login/logout y renovación de sesión sobre `https://odonto.acbldeveloper.com`.
2. Crear clínica ficticia de verificación.
3. Emitir invitación **de Recepción** (sin preselección automática, R-04) y verificar recepción del correo SMTP real.
4. Aceptar invitación y confirmar que Recepción ve pacientes/agenda pero recibe **403** en ficha, odontograma, tratamientos y empleados.
5. Probar alta de paciente/profesional/empleado reutilizando persona (`PersonaPicker`).
6. Desactivar empleado administrativo y confirmar que **no** se permite revocar odontólogos/admins/autorrevocación desde Empleados (N-01).
7. Verificar logs sin errores 500 ni exposición de secretos.
8. Confirmar que **NFS, Minecraft y los demás servicios del VPS** siguen funcionando con normalidad.
