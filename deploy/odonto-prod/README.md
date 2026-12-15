# Despliegue Docker PRODUCCIÓN — OdontoMy API (`odonto-prod`)

Entorno aislado de **Producción** (`https://odonto.acbldeveloper.com` / `https://api-odonto.acbldeveloper.com`), separado de QA (`odonto-qa`, puerto `19132`, base `u548533417_odonto_qa`).

## 1. Validaciones previas (solo lectura)
- Confirmar recursos del VPS KVM 2 (`free -h`, `df -hT`, `docker ps`).
- Verificar que el puerto loopback `19133` esté libre (`ss -tulpn | grep -E ':19133\b'`).
- Verificar que `odonto-qa`, `minecraft-vanilla`, NFS y el sitio principal de Hostinger no se afecten.

## 2. Preparación de secretos (fuera de Git, `chmod 600`)
```bash
sudo install -d -m 750 /opt/odonto-prod
sudo install -d -m 700 /etc/odonto-prod
sudo cp deploy/odonto-prod/docker-compose.yml /opt/odonto-prod/docker-compose.yml
sudo cp deploy/odonto-prod/.env.example /etc/odonto-prod/prod.env
sudo chmod 600 /etc/odonto-prod/prod.env
```
Completar credenciales exclusivas de `u548533417_odonto_prod`, `PROD_JWT_SECRET`, `PROD_API_KEY` y SMTP real.

## 3. Promoción de la misma imagen aprobada en QA
```bash
docker tag odonto-qa-api:<SHA_APROBADO> odonto-prod-api:<SHA_APROBADO>
```

## 4. Inicialización de base nueva (`u548533417_odonto_prod`)
1. Respaldo previo si la base ya contiene datos (`mysqldump --single-transaction --routines --triggers | age ...`).
2. `node dist/database/cli/run-migrations.js --apply --database=u548533417_odonto_prod --confirm=u548533417_odonto_prod`
3. `node dist/database/seeds/run-geo-seeds.js --apply --database=u548533417_odonto_prod --confirm=u548533417_odonto_prod`
4. `node dist/database/seeds/run-seeds.js --apply --database=u548533417_odonto_prod --confirm=u548533417_odonto_prod`
5. `node dist/database/seeds/run-clinical-seeds.js --apply --database=u548533417_odonto_prod --confirm=u548533417_odonto_prod`
6. `node dist/database/cli/run-migrations.js --check` (`21/21`, `clinic_permissions=18`, `staff_future=0`).

## 5. Arranque, salud y rollback
```bash
# Arrancar solo PROD
docker compose -f /opt/odonto-prod/docker-compose.yml --env-file /etc/odonto-prod/prod.env up -d
curl -fsS http://127.0.0.1:19133/ && echo " OK"

# Rollback inmediato de aplicación (sin revertir migraciones con datos)
# Solo si la versión anterior admite el esquema: la API 3bb6c3f no admite la migración 21.
# Volver PROD_API_IMAGE a la etiqueta anterior y ejecutar:
docker compose -f /opt/odonto-prod/docker-compose.yml --env-file /etc/odonto-prod/prod.env up -d
```

Luego ejecutar el bootstrap seguro de `platform_admin` (`account:create-pending` → activar desde correo → `bootstrap:platform-admin`).
