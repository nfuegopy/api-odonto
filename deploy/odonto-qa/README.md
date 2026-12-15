# Despliegue Docker QA — OdontoMy API (`odonto-qa`)

Configuración aislada de **QA** para la API NestJS de **OdontoMy** en el VPS Ubuntu 24.04 (Docker Engine 29.1.3), conectándose exclusivamente a **MariaDB 12.3.4 de Hostinger** (`u548533417_odonto_qa`).

- **Sin MySQL/MariaDB local** en el VPS.
- **Sin Redis** (no se usa en la API: `ThrottlerModule` y `ScheduleModule` corren en memoria; los refresh tokens viven en MariaDB).
- **Sin Mailpit** (SMTP real obligatorio).
- **Sin tocar** `minecraft-vanilla`, NFS, Nginx existente ni `u548533417_odonto_prod`.

---

## 1. Presupuesto de memoria (VPS con `1,0 GiB` libre y `swap = 0`)

| Recurso | Valor |
|---|---|
| RAM total VPS | `3,8 GiB` |
| RAM disponible actual | `~1,0 GiB` (`swap = 0`) |
| Límite contenedor `odonto-qa-api` | **`384 MiB`** (`mem_limit: 384m`) |
| Límite heap V8 (`NODE_OPTIONS`) | **`256 MiB`** (`--max-old-space-size=256`) |
| Margen libre estimado para SO / Minecraft / NFS | **`~640 MiB`** |

> **Regla crítica:** **NO** compilar la imagen (`docker build` / `npm ci` / `nest build`) dentro del VPS. Con `1,0 GiB` libre y `swap = 0`, un build puede disparar el OOM killer y afectar `minecraft-vanilla` o NFS. Compilar en PC local o CI y transferir la imagen ya armada.

---

## 2. Compilar fuera del VPS y transferir la imagen

Desde tu PC (con Docker Desktop iniciado), en `sistema-odontologico/api`:

```powershell
# Reemplazar <SHA> por el commit corto publicado (p. ej. git rev-parse --short HEAD)
docker build --platform linux/amd64 -t odonto-qa-api:<SHA> .
docker save odonto-qa-api:<SHA> | gzip > odonto-qa-api-<SHA>.tar.gz
scp odonto-qa-api-<SHA>.tar.gz <usuario>@<vps>:/tmp/
```

En el VPS:

```bash
docker load < /tmp/odonto-qa-api-<SHA>.tar.gz
rm -f /tmp/odonto-qa-api-<SHA>.tar.gz
docker images odonto-qa-api
```

---

## 3. Preparación manual en el VPS (sin tocar otros servicios)

1. **Verificar que el puerto loopback `19132` esté libre** (si está ocupado, elegir otro en `QA_API_PORT`):
   ```bash
   ss -tulpn | grep -E ':19132\b' || echo "Puerto 19132 libre"
   ```

2. **Clonar o actualizar solo los archivos de despliegue de QA** (no hace falta instalar `node_modules` en el host):
   ```bash
   sudo install -d -m 750 /opt/odonto-qa
   # Copiar deploy/odonto-qa/docker-compose.yml a /opt/odonto-qa/docker-compose.yml
   ```

3. **Crear archivo de secretos fuera de Git (`chmod 600`):**
   ```bash
   sudo install -d -m 700 /etc/odonto-qa
   sudo cp deploy/odonto-qa/.env.example /etc/odonto-qa/qa.env
   sudo chmod 600 /etc/odonto-qa/qa.env
   sudo nano /etc/odonto-qa/qa.env
   ```
   Confirmar antes de seguir:
   - `QA_API_IMAGE=odonto-qa-api:<SHA>`
   - `QA_DB_HOST=srv2082.hstgr.io`
   - `QA_DB_DATABASE=u548533417_odonto_qa` (**nunca** `u548533417_odonto_prod`)
   - `QA_DB_USERNAME` / `QA_DB_PASSWORD` exclusivos de QA.
   - `QA_JWT_SECRET` y `QA_API_KEY` generados con `openssl rand -base64 32`.
   - `QA_MAIL_*` con SMTP real.

---

## 4. Migraciones manuales en QA (antes de levantar la API)

> **QA ya instalada con 17 migraciones:** seguir `ACTUALIZACION_MIGRACIONES_19_A_22.md`. Los pasos de abajo son para una base nueva.

> Ejecutar **solo** cuando se autorice migrar QA. No usar jamás con `u548533417_odonto_prod`.

```bash
# 1. Dry-run (solo lectura, no modifica QA)
docker compose -f /opt/odonto-qa/docker-compose.yml --env-file /etc/odonto-qa/qa.env \
  run --rm --no-deps api npm run db:migrate -- \
  --database=u548533417_odonto_qa --confirm=u548533417_odonto_qa

# 2. Aplicar todas las migraciones en QA
docker compose -f /opt/odonto-qa/docker-compose.yml --env-file /etc/odonto-qa/qa.env \
  run --rm --no-deps api npm run db:migrate -- --apply \
  --database=u548533417_odonto_qa --confirm=u548533417_odonto_qa

# 3. Verificar esquema y catálogo congelado
docker compose -f /opt/odonto-qa/docker-compose.yml --env-file /etc/odonto-qa/qa.env \
  run --rm --no-deps api npm run db:check
```

Resultado esperado de `db:check`: `21/21`, `clinic_permissions=18`, `clinic_admin=14`, `dentist=10`, `receptionist=7`, `staff_future=0`.

---

## 5. Arranque y verificación de salud y memoria

```bash
# Levantar únicamente odonto-qa
docker compose -f /opt/odonto-qa/docker-compose.yml --env-file /etc/odonto-qa/qa.env up -d

# Estado y healthcheck
docker compose -f /opt/odonto-qa/docker-compose.yml --env-file /etc/odonto-qa/qa.env ps
curl -fsS http://127.0.0.1:19132/ && echo " OK"

# Consumo real de RAM de odonto-qa-api y del VPS
docker stats --no-stream odonto-qa-api
free -h

# Logs recientes (sin secretos)
docker compose -f /opt/odonto-qa/docker-compose.yml --env-file /etc/odonto-qa/qa.env logs --tail=80 api
```

Confirmar que `minecraft-vanilla`, NFS y Nginx existentes siguen intactos (`docker ps`).

---

## 6. Actualización y rollback

**Actualizar a una nueva versión `<SHA_NUEVO>`:**
1. Cargar la nueva imagen `odonto-qa-api:<SHA_NUEVO>` (conservando la etiqueta anterior `odonto-qa-api:<SHA_ANTERIOR>`).
2. Si hay nuevas migraciones: ejecutar dry-run y `--apply` en QA.
3. Cambiar `QA_API_IMAGE=odonto-qa-api:<SHA_NUEVO>` en `/etc/odonto-qa/qa.env`.
4. Recrear solo el contenedor QA:
   ```bash
   docker compose -f /opt/odonto-qa/docker-compose.yml --env-file /etc/odonto-qa/qa.env up -d
   ```

**Rollback inmediato de código:**

> Solo si la versión anterior admite el esquema vigente. La API `3bb6c3f` **no** admite la migración 21: en ese caso hay que restaurar también el respaldo. Ver `ACTUALIZACION_MIGRACIONES_19_A_22.md`.

1. Volver `QA_API_IMAGE=odonto-qa-api:<SHA_ANTERIOR>` en `/etc/odonto-qa/qa.env`.
2. Ejecutar:
   ```bash
   docker compose -f /opt/odonto-qa/docker-compose.yml --env-file /etc/odonto-qa/qa.env up -d
   ```
3. Verificar `ps`, `curl -fsS http://127.0.0.1:19132/` y `logs`.

*(Detener QA por completo sin afectar otros contenedores: `docker compose -f /opt/odonto-qa/docker-compose.yml --env-file /etc/odonto-qa/qa.env down`.)*
