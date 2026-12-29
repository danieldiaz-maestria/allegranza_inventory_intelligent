# Allegranza Smart Inventory

Gestión comercial para **124 viviendas** de Allegranza, Popayán. Frontend estático en GitHub Pages, autenticación e inventario en Supabase.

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
- **Asesor activo:** consulta precios **solo de viviendas habilitadas**, además de las reservas y ventas que tiene asignadas. **No recibe números de lista comercial**: la función `allegranza_advisor_snapshot()` omite `list_no`, el filtro Lista no aparece y las fichas y tablas tampoco muestran dicha clasificación.
- **Administrador:** ve precios completos, listas y auditoría; en «Vendedores y usuarios» habilita un perfil confirmado mediante «Activar como vendedor».

La protección se aplica desde Supabase; la vista pública utiliza `allegranza_public_snapshot`, los vendedores utilizan `allegranza_advisor_snapshot` y las operaciones comerciales pasan por funciones de base de datos autorizadas.

## Estructura

- `index.html`, `styles.css`, `app.js`: aplicación web.
- `recorrido.html`, `assets/recorrido/`: recorrido 3D del conjunto y las viviendas. En `casas.json`, `tipo` elige el modelo de cada casa (1 medianera, 2 esquinera) y `m` es su posición.
- `assets/`: plano real limpio y coordenadas del mapa.
- `.github/workflows/pages.yml`: publicación automática por GitHub Pages.
- `.github/workflows/validate.yml` y `scripts/check-ui.cjs`: comprobación de sintaxis y estructura.
- `supabase/functions/allegranza-invite-asesor/index.ts`: envío seguro de invitaciones.

## Consideraciones

- Las X antiguas del plano no se toman como ventas confirmadas.
- Las asignaciones iniciales y las ventas reales deben verificarse antes de operar comercialmente.
- GitHub Pages ofrece alojamiento estático: la seguridad y persistencia de datos dependen de Supabase, no de funciones de servidor alojadas en Pages.

## Módulo Gestión de reservas

El administrador tiene la sección **Gestión de reservas**, con filtros por vivienda, vendedor y estado, y contadores de reservas activas, casas reservadas y casas con cupo completo.

- **Máximo tres reservas activas simultáneas por vivienda**; cada vendedor puede mantener una sola reserva activa sobre esa vivienda.
- **Reservar:** el vendedor usa la ficha de la vivienda; el administrador puede registrar una reserva seleccionando el vendedor responsable.
- **Liberar:** el vendedor libera exclusivamente su propia reserva; administración libera cualquiera. La vivienda sigue reservada mientras exista otra reserva activa.
- **Reasignar:** solo administración puede cambiar el responsable de una reserva individual.
- **Vender:** se selecciona cuál reserva ganó. El sistema registra la venta a favor de ese vendedor, cierra automáticamente las otras reservas activas y conserva todos los movimientos para auditoría.
- **Cuarta reserva:** la base de datos la rechaza de forma transaccional, aunque se envíen solicitudes simultáneas. La interfaz también muestra el contador `N / 3`.
- **Mis viviendas:** cada asesor ve sus reservas activas y sus casas vendidas, aun cuando otros asesores tengan reservas simultáneas de la misma casa.
- **Público:** ve el estado «Reservada» pero no accede a los nombres de los vendedores, fechas internas ni precios.

El origen de datos es `public.allegranza_reservations`. Las operaciones autorizadas se ejecutan con las funciones `allegranza_create_reservation`, `allegranza_release_reservation`, `allegranza_reassign_reservation` y `allegranza_sell_reservation`. No hay permisos directos de escritura para clientes. La política RLS permite a administración consultar todas las reservas y a cada asesor únicamente las suyas.

La regla limita **reservas activas**, no la cantidad de reservas históricas. No se ha definido un vencimiento automático. Las pruebas de base de datos se realizaron dentro de una transacción revertida: tres reservas aceptadas, cuarta rechazada y una venta que cerró las otras dos.

## Vista isométrica 2.5D

El plano interactivo cuenta ahora con un **selector de visualización**:
- **Vista isométrica (por defecto):** casas construidas con volúmenes SVG, fachadas, techos, sombras, etiquetas, estados y selección mediante ratón o teclado.
- **Plano original:** imagen limpia obtenida del PDF de Allegranza con los marcadores interactivos tradicionales.

**Las 124 casas utilizan las coordenadas actualizadas de la implantación v04 en `assets/lots.json`**. La geometría y las alturas de los edificios isométricos son representaciones esquemáticas: no son planos arquitectónicos, renders aprobados ni una reproducción exacta de fachadas, calles o equipamientos. No se han creado calles o zonas comunes ficticias.

El selector respeta filtros, zoom y fichas del proyecto. Los visitantes públicos solo ven ID y estado; el vendedor únicamente ve precios de viviendas habilitadas y el administrador conserva sus operaciones. La escena se redibuja cuando llegan nuevos estados desde Supabase, sin modificar datos.

Archivos principales:
- `assets/isometric.js`: motor SVG sin dependencias externas, con una casa volumétrica por cada entrada del inventario
- `scripts/check-isometric.cjs`: comprueba 124 viviendas, identificación única, selección accesible y ausencia de precios filtrados en SVG

GitHub Pages ejecuta ambas verificaciones antes de publicar.

## Experiencia de plano móvil y orientación horizontal (diciembre 2026)

- **Vista isométrica horizontal**: las posiciones de pantalla se calculan rotando la fila principal `A40 → A01` hasta quedar alineada de izquierda a derecha. **No se alteran las coordenadas oficiales** de `assets/lots.json`, ni se modifica el plano de origen del PDF, accesible desde «Plano original».
- **Tarjeta flotante de vivienda en celular**: tocar una casa muestra ID, estado y precio para usuarios autorizados. El público solo ve ID y estado; el asesor no puede ver precios de viviendas no habilitadas. La ficha completa se abre exclusivamente al pulsar «Ver ficha».
- **Altura de plano móvil reducida** a aproximadamente 265–325 píxeles, con filtros comerciales plegables y scroll interno del mapa.
- **Zoom real** con botones `+` (20 puntos porcentuales), `−` (20 puntos porcentuales) y `100 %` (restablecer), en el rango 60–260 %. El tamaño visual del SVG y plano se actualiza en píxeles para evitar el anterior límite CSS `min-width` que impedía reducir el mapa.
- **Pruebas**: el proyecto mantiene verificaciones en Chromium para móviles y escritorios. El nuevo test comprueba el mapa compacto, la ficha flotante y el precio por rol con datos de prueba, además de la horizontalidad de la escena y la integridad de las posiciones originales.
