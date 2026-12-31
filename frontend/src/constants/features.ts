// Flags de build del frontend (variables VITE_* que Vite fija al compilar).

// Login con Google: visible salvo que el build lo apague explícitamente. Solo el entorno local
// (docker-compose.local.yml) usa VITE_GOOGLE_LOGIN=false; producción no la define.
export const GOOGLE_LOGIN_ENABLED = import.meta.env.VITE_GOOGLE_LOGIN !== 'false'

// Embudo web y sus permisos: apagado salvo que el build lo prenda (ver docs/entornos/produccion.md).
export const EMBUDO_WEB = import.meta.env.VITE_EMBUDO_WEB === 'true'

// "Probar panel" y /demo (datos ficticios) son para desarrollo: el build de producción no los incluye.
export const DEMO_ACTIVA = import.meta.env.DEV
