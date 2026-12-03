# Allegranza Smart Inventory

Gestión comercial para **120 viviendas** de Allegranza, Popayán. Frontend estático en GitHub Pages, autenticación e inventario en Supabase.

## Nueva dirección

**GitHub Pages:** https://danieldiaz-maestria.github.io/allegranza_inventory_intelligent/

El código y la publicación automática se gestionan desde la rama `main`, mediante [GitHub Actions](https://github.com/danieldiaz-maestria/allegranza_inventory_intelligent/actions). La base de datos no se traslada: se conserva el proyecto de Supabase `kbnxwuznzjeaeocinfeb`.

**La primera activación de GitHub Pages requiere una configuración del propietario:**

1. Abrir [Settings → Pages](https://github.com/danieldiaz-maestria/allegranza_inventory_intelligent/settings/pages).
2. En **Build and deployment → Source**, seleccionar **GitHub Actions**.
3. Abrir [Actions](https://github.com/danieldiaz-maestria/allegranza_inventory_intelligent/actions/workflows/pages.yml), seleccionar **Run workflow** para la rama `main`. Los siguientes cambios en `main` se despliegan automáticamente.

El workflow `.github/workflows/pages.yml` ejecuta pruebas y publica solo `index.html`, `styles.css`, `app.js` y `assets/`. No sube código administrativo de Supabase.

## Configurar las redirecciones de Supabase Auth

Abrir [Supabase → Authentication → URL Configuration](https://supabase.com/dashboard/project/kbnxwuznzjeaeocinfeb/auth/url-configuration) y configurar:

- **Site URL:** `https://danieldiaz-maestria.github.io/allegranza_inventory_intelligent/`
- **Redirect URLs:** añadir `https://danieldiaz-maestria.github.io/allegranza_inventory_intelligent/`

Guardar. Esta configuración es necesaria para el regreso tras confirmar un correo o aceptar una invitación. El formulario público ya envía el redirect a GitHub Pages y la función Edge `allegranza-invite-asesor` acepta el origen `https://danieldiaz-maestria.github.io` y redirige al nuevo sitio.

Los usuarios existentes volverán a iniciar sesión porque el dominio de GitHub Pages dispone de su propio almacenamiento local. **Sus cuentas, permisos, reservas y ventas siguen en Supabase.**

## Permisos

- **Público / registrado sin aprobación:** plano con los estados de las viviendas, sin precios ni detalles internos.
- **Asesor activo:** consulta precios **solo de viviendas habilitadas**, además de las reservas y ventas que tiene asignadas.
- **Administrador:** ve precios completos, listas y auditoría; en «Vendedores y usuarios» habilita un perfil confirmado mediante «Activar como vendedor».

La protección se aplica desde Supabase; la vista pública utiliza `allegranza_public_snapshot`, los vendedores utilizan `allegranza_advisor_snapshot` y las operaciones comerciales pasan por funciones de base de datos autorizadas.

## Estructura

- `index.html`, `styles.css`, `app.js`: aplicación web.
- `assets/`: plano real limpio y coordenadas del mapa.
- `.github/workflows/pages.yml`: publicación automática por GitHub Pages.
- `.github/workflows/validate.yml` y `scripts/check-ui.cjs`: comprobación de sintaxis y estructura.
- `supabase/functions/allegranza-invite-asesor/index.ts`: envío seguro de invitaciones.

## Consideraciones

- Las X antiguas del plano no se toman como ventas confirmadas.
- Las asignaciones iniciales y las ventas reales deben verificarse antes de operar comercialmente.
- GitHub Pages ofrece alojamiento estático: la seguridad y persistencia de datos dependen de Supabase, no de funciones de servidor alojadas en Pages.
