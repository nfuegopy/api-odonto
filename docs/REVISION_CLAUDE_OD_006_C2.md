# OD-006-C2 — dictamen recibido y decisiones de integración

Fuente: informe real de Claude pegado por el propietario. Veredicto **APTO PARA G02c**, solo cinco archivos autorizados leídos; sin escrituras, MySQL o pruebas declaradas. No se atribuye a Codex la autoría de ese dictamen.

Resumen de hallazgos: PK/FK int unsigned compatibles y dependencia usuarios.persona_id satisfecha por G02b. Preservar UNIQUE/default/comment legacy. Confirmar precisión/default de CreateDateColumn y usar nombres de constraints generados por estrategia TypeORM para nuevas tablas. Configuración TIMESTAMP/UTC/explicit_defaults_for_timestamp pendiente DB1. Servicios validateUser/login/refresh legacy no garantizan cuenta activa/verificada, tokens siguen plaintext y rotación buscar/guardar puede admitir carrera: corregir por futuros tickets funcionales, no G02c.

Codex verificó sin conexión únicamente ColumnMetadata.js:230–240 y MysqlDriver.js:193–196 de TypeORM instalado: type timestamp explícito se conserva y CreateDateColumn hereda precisión 6 y CURRENT_TIMESTAMP(6). No se construyó/inicializó DataSource ni se ejecutó SQL. Column fecha_creacion normal sin precision explícita permanece timestamp(0) según declaración/default actual; comportamiento servidor a verificar después.

DefaultNamingStrategy se invocó como utilidad pura local, sin driver/conexión, para cuatro UNIQUE y cuatro FK; valores exactos incorporados en OD-006-G02c-AGY.md. En nuevas FKs usuarios se preserva acción implícita NO ACTION; en InnoDB equivale a RESTRICT, sin usar esa equivalencia para alterar bloques G02a/b ya aceptados. Tokens CASCADE transitorio de 01 queda intacto hasta 08.

El señalamiento de nombres no obliga a reabrir G02a/b: constraints descriptivos aceptados tienen el comportamiento requerido. La coherencia de nombres con metadata final sigue pendiente antes de DB1; planificar mapping explícito o normalización en su ticket, nunca usar synchronize ni cambiar por sorpresa archivos aceptados en esta unidad.

G02c corregido preparado, **no iniciado**. No reabrir OD-007 ni realizar otra auditoría completa. Requisitos de auth/hash/rotación y UTC permanecen gates posteriores, no se declaran implementados.
