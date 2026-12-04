# Allegranza · Plan profesional de diseño responsive

## 1. Diagnóstico verificado (04-12-2026)

La versión anterior usa `@media(max-width:1000px)` para comprimir la barra lateral en un menú horizontal y oculta `.sidebar .btn`. Eso hace desaparecer **Iniciar sesión** y **Cerrar sesión** precisamente en pantallas de portátil o cuando el navegador está reducido. La navegación en fila tampoco ofrece acceso consistente a todas las secciones. El mapa y las tablas necesitan desplazamiento dentro de sus propios paneles para no ensanchar la página.

La solución conserva HTML, CSS y JavaScript nativos, GitHub Pages y Supabase. **No cambia autorizaciones ni datos de los 120 inmuebles.**

## 2. Principios de experiencia

- **Acceso a la cuenta siempre visible:** botón de sesión en cabecera en todos los anchos; también dentro del menú lateral.
- **Navegación reconocible:** barra lateral persistente a partir de 1100 px; menú lateral de tipo *drawer* para pantallas más estrechas.
- **Roles intactos:** público (solo plano y estado), asesor (inventario activo, sus reservas y ventas) y administrador (módulos comerciales y permisos completos).
- **No duplicar lógica comercial:** ambos botones de sesión usan las funciones existentes `openAuth()` y `logout()`.
- **Seguridad:** ninguna navegación responsive revela información protegida por Supabase; no se duplican datos comerciales en el frontend.
- **Accesibilidad:** controles identificados, `aria-expanded`, `aria-controls`, teclado, cierre con Escape, contención del foco y retorno al disparador.
- **Rendimiento:** interfaz ligera sin librerías de diseño ni dependencias CSS; la vista isométrica SVG y el PDF original permanecen intactos.

## 3. Matriz de diseño

| Ventana | Menú | Cuenta | Contenido |
| --- | --- | --- | --- |
| >= 1440 px | Sidebar vertical fija y desplazable | Cabecera y sidebar | Plano y detalle lado a lado donde hay espacio |
| 1100–1439 px | Sidebar vertical persistente | Cabecera y sidebar | Plano y detalle uno debajo de otro para priorizar el mapa |
| 701–1099 px | Drawer lateral con oscurecimiento y cierre | Cabecera visible + drawer | Contenido de ancho completo, KPIs en dos columnas |
| 381–700 px | Drawer accesible | Cabecera segunda fila + drawer | Acciones con áreas táctiles de 42–46 px; tablas con scroll interno |
| 320–380 px | Drawer accesible | Botón de cabecera visible | Tipografía y separación adaptadas; sin scroll horizontal de la página |

### Navegación por teclado y accesibilidad

- `Tab` y `Shift+Tab` circulan por controles del drawer abierto.
- `Escape` cierra el drawer y devuelve el foco a «Abrir menú».
- El panel cerrado es `inert` y `aria-hidden`, evitando navegación accidental con teclado.
- Un cambio de tamaño a escritorio elimina el estado de drawer y restablece el menú permanente.
- Se respeta `prefers-reduced-motion`.

## 4. Componentes implementados

- `#sidebar`: navegación principal permanente o lateral desplegable.
- `#menuToggle`, `#menuClose`, `#navBackdrop`: controles de drawer.
- `#headerAuthButton`, `#headerLogoutButton`: acceso persistente a la sesión.
- `initializeNavigation`, `syncNavigation`, `openNavigation`, `closeNavigation`: control del layout en JavaScript.
- La cabecera se mantiene visible al desplazarse en pantallas menores de 1100 px.
- Formularios con alto máximo y scroll en pantallas de poca altura.
- Plano, zoom, tablas, reservas e inventario permanecen en sus módulos existentes.

## 5. Criterios de aceptación

1. En todas las vistas desde 320 hasta 1920 px, «Iniciar sesión» es visible sin abrir ningún menú cuando no hay sesión.
2. Una vez iniciada la sesión, «Cerrar sesión» es visible en cabecera y en menú.
3. En escritorio ≥1100 px, el sidebar está visible y el botón hamburguesa oculto.
4. En pantallas <1100 px, el sidebar parte cerrado, abre con ☰ y cierra por X, fondo, Escape o selección de navegación.
5. `aria-expanded` coincide con el estado de apertura y el foco vuelve al botón de apertura al cerrar con Escape.
6. No se produce overflow horizontal del documento (el mapa y tablas pueden tener scroll interno).
7. El administrador puede acceder a «Gestión de reservas» desde el drawer, el asesor ve «Mis viviendas» y el público no recibe esas opciones.
8. Registro y acceso no requieren una solicitud real a Supabase para los tests; se usan respuestas simuladas con IDs de prueba.
9. Se conservan el plano 2D, la vista isométrica y las 120 viviendas.
10. Los checks de JavaScript y Chromium deben concluir correctamente antes de dar por verificado el cambio.

## 6. Validación y mantenimiento

- `scripts/check-ui.cjs`: sintaxis JavaScript y estructura general.
- `scripts/check-isometric.cjs`: 120 casas, selección, y protección de precios en SVG.
- `scripts/check-responsive.cjs`: Chromium real con 11 anchos de pantalla, controles de sesión, drawer, ausencia de desbordamiento y navegación de administrador. Los datos de Supabase se simulan.
- `.github/workflows/responsive.yml`: comprobación automatizada y capturas de pantalla durante siete días.
- GitHub Pages continúa publicando desde `main` sin cambiar Netlify.

## 7. Evolución futura (fuera de este cambio)

Pruebas con usuarios en dispositivos reales, navegación de teclado por todas las tablas, revisión de contraste WCAG AA y refinamiento de gestos de desplazamiento/zoom de la vista isométrica.
