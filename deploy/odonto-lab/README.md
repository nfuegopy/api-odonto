# Orquestación reproducible `odonto-lab` (D-02 / D-03)

Esta carpeta versiona la composición Docker Compose y la plantilla de entorno del
laboratorio aislado `odonto-lab` **sin secretos**, manteniendo separados los
repositorios `api` y `frontend` (sin crear un tercer repositorio).

## Desde qué directorio ejecutar los comandos

Todos los comandos se ejecutan desde la raíz del repositorio **API**:

```powershell
cd "D:\VisualStudio Proyectos\Varios Proyectos\Odontologica\sistema-odontologico\api"
```

Reemplazá `<ENV_FILE>` por la ruta a tu archivo `.env` **fuera de Git** (copiado
desde `deploy/odonto-lab/.env.example`), por ejemplo:
`..\..\.ai-local\secrets\odonto-lab.env`.

## Orden obligatorio de despliegue / inicialización (D-02)

1. **Backup** verificable de la base destino (si ya tiene datos).
2. **Levantar infraestructura base** (`mysql` y `mailpit`) y construir imágenes:
   ```powershell
   docker compose -f deploy/odonto-lab/docker-compose.yml --env-file "<ENV_FILE>" up -d --build mysql mailpit
   ```
3. **Verificar base destino (solo lectura)** y ejecutar migraciones pendientes de forma explícita:
   ```powershell
   # Dry-run (lista pendientes sin aplicar)
   docker compose -f deploy/odonto-lab/docker-compose.yml --env-file "<ENV_FILE>" run --rm --no-deps api npm run db:migrate -- --database=odontologia_lab --confirm=odontologia_lab

   # Aplicar migraciones 01..16 (incluye catálogo completo de roles y permisos, D-01)
   docker compose -f deploy/odonto-lab/docker-compose.yml --env-file "<ENV_FILE>" run --rm --no-deps api npm run db:migrate -- --apply --database=odontologia_lab --confirm=odontologia_lab
   ```
4. **Verificar roles y permisos** (solo lectura):
   ```powershell
   docker compose -f deploy/odonto-lab/docker-compose.yml --env-file "<ENV_FILE>" run --rm --no-deps api npm run db:check
   ```
   Esperado: `16/16` migraciones, `14` permisos en `clinic_permissions` y:
   - `clinic_admin`: `12`
   - `dentist`: `7`
   - `receptionist`: `7`
   - `staff_future`: `0`
5. **Arrancar API, Web y Nginx** (con `SCHEMA_CHECK_MODE=strict`, la API aborta si falta alguna migración):
   ```powershell
   docker compose -f deploy/odonto-lab/docker-compose.yml --env-file "<ENV_FILE>" up -d --build api web nginx
   docker compose -f deploy/odonto-lab/docker-compose.yml --env-file "<ENV_FILE>" ps
   ```
6. **Pruebas funcionales** sobre `http://127.0.0.1:18100` (Mailpit en `http://127.0.0.1:18025`).

## Detener únicamente `odonto-lab`

```powershell
docker compose -f deploy/odonto-lab/docker-compose.yml --env-file "<ENV_FILE>" down
```

(No usar `-v` salvo autorización expresa para borrar los volúmenes del laboratorio.)

## Notas de seguridad

- `SCHEMA_CHECK_MODE=strict` es el valor por defecto cuando `NODE_ENV=production`.
- Si una base está desactualizada, la API **no arranca** y registra un error operativo claro sin exponer credenciales.
- Nunca versionar archivos `.env` reales, contraseñas, tokens, claves ni volcados `.sql`.
