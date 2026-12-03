# Allegranza Smart Inventory

Plataforma de gestión de inventario comercial para **120 viviendas** del proyecto residencial Allegranza (Popayán).

**Aplicación publicada:** https://allegranza-smart-inventory.netlify.app  
**Base de datos:** Supabase, proyecto `kbnxwuznzjeaeocinfeb`  
**Código:** GitHub, rama `main`, despliegue continuo con Netlify.

## Acceso por perfiles

- **Visitante sin cuenta o con correo sin verificar:** visualiza el plano simplificado y los estados públicos de las 120 viviendas. No recibe listas comerciales, precios, áreas ni datos de asesores.
- **Cuenta registrada y verificada, pero sin aprobación:** continúa en el modo público. Las nuevas cuentas se registran como `consulta` con `active=false`.
- **Vendedor activado:** ve el inventario y los precios individuales solo de viviendas habilitadas. La sección **Mis viviendas** incluye las reservas y ventas asignadas al vendedor. No consulta precios de casas no habilitadas.
- **Administrador:** consulta todas las viviendas y precios, modifica la habilitación de listas, gestiona reservas/ventas, consulta la auditoría y asigna vendedores a casas.

Las restricciones de precios se aplican desde PostgreSQL, no solo en JavaScript. La cuenta pública recibe datos mediante `allegranza_public_snapshot`. La cuenta vendedora obtiene precios filtrados mediante `allegranza_advisor_snapshot`. La lectura directa de `allegranza_prices`, `allegranza_settings` y `allegranza_houses` está reservada al administrador.

## Cómo habilitar un vendedor

1. El interesado abre la aplicación pública, hace clic en **Iniciar sesión → Crear cuenta pública**, se registra y verifica su correo.
2. Hasta que administración lo apruebe, verá únicamente los estados del plano.
3. Administración entra a **Vendedores y usuarios**, identifica la cuenta con el correo confirmado y pulsa **Activar como vendedor**.
4. La plataforma cambia el perfil a `role=asesor, active=true` mediante la función `allegranza_set_profile_role`. El vendedor recarga la página o inicia sesión nuevamente para ver las opciones comerciales.

Un administrador también puede **Invitar vendedor** por email. Esta invitación crea una cuenta pública pendiente: verificar el correo por sí solo NO activa el rol comercial. El administrador debe completar la aprobación.

## Propiedad y trazabilidad comercial

Cada casa almacena su estado, asesor responsable (`agent_id`), usuario que cambió el estado (`status_set_by`) y fecha del último cambio (`status_changed_at`). Un asesor no puede modificar reservas que pertenecen a otro asesor ni revertir una venta.

Cuando todas las viviendas de una tipología y lista están vendidas, se abre la siguiente lista de esa misma tipología, independientemente de las otras.

## Consideraciones operativas

- **Los estados visibles son los registrados en Supabase.** Las marcas X históricas del plano no se convierten automáticamente en ventas.
- Los estados públicos se actualizan mediante consultas periódicas; los perfiles comerciales tienen sincronización periódica y suscripción de eventos según sus permisos.
- `assets/lots.json` incluye únicamente identificadores y coordenadas (no precios ni listas).
- El historial de GitHub contiene versiones anteriores del archivo de referencia; para información reservada use exclusivamente Supabase.
- **El servicio de invitación está desplegado**, pero el correo real y el recorrido completo de un vendedor nuevo requieren una prueba funcional.
- Los datos de las casas, las asignaciones históricas y el inventario de ventas deben verificarse antes de usar el sistema en comercialización real.

## Verificación

GitHub Actions ejecuta `node scripts/check-ui.cjs` en cada cambio a `main` para verificar sintaxis JavaScript, elementos principales de UI y 120 identificadores únicos.

## Estructura

- `index.html`, `styles.css`, `app.js`: interfaz y lógica.
- `assets/lots.json`: coordenadas públicas de las viviendas.
- `assets/plano-allegranza.webp`: plano original referencial; el modo público no muestra sus anotaciones de listas.
- `supabase/functions/allegranza-invite-asesor/index.ts`: servicio privado de invitaciones.
- `netlify.toml`: configuración de despliegue.
