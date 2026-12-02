# Allegranza Smart Inventory — primera versión

Plataforma web estática para administrar comercialmente **120 viviendas** del Proyecto Allegranza, con plano georreferenciado al PDF original, precios por listas, estado comercial, habilitación de grupos por tipología y sincronización con Supabase.

## Estado de esta versión

- **Supabase:** proyecto `kbnxwuznzjeaeocinfeb` operativo. Cuenta con 120 viviendas, 28 precios (7 listas × 4 tipologías), auditoría, 4 roles/estados comerciales y funciones RPC con permisos.
- **Netlify:** proyecto `allegranza-smart-inventory` creado, pero sin despliegue publicado. Es necesario publicar este paquete en el panel.
- **Frontend:** HTML/CSS/JavaScript sin dependencias, preparado para despliegue en Netlify. Contiene plano, 120 puntos clicables, filtros, panel de listas por tipología, catálogo, autenticación, registro de operaciones y suscripción de cambios en tiempo real con sincronización periódica como respaldo.
- **Inventario real inicial:** 0 ventas confirmadas. Los 17 símbolos X encontrados en el plano se conservan como **referencia gráfica**, no como ventas. Las 15 viviendas de la lista 0 aparecen habilitadas; las demás están pendientes de apertura comercial.

## Publicar en Netlify

1. Entrar a https://app.netlify.com/projects/allegranza-smart-inventory
2. Abrir **Deploys** y seleccionar **Deploy manually** / **Browse to upload** (si la interfaz ofrece estas opciones). Subir la carpeta `allegranza-smart-inventory` completa o su ZIP, de modo que `index.html` quede en la raíz del sitio.
3. Esperar a que Netlify confirme el despliegue. El enlace de producción será el dominio asociado al proyecto (verificar el estado antes de compartir).
4. Si Netlify solicita una configuración, este paquete **no requiere un comando de compilación**. La carpeta de publicación es `.` (raíz).
5. El acceso a datos reales requiere una cuenta aprobada en Supabase.

## Crear el primer administrador (paso necesario)

1. Abrir la aplicación publicada y pulsar **Iniciar sesión → Crear cuenta de consulta**.
2. Confirmar el correo electrónico si Supabase lo solicita.
3. Abrir Supabase Dashboard → SQL Editor y ejecutar esta sentencia, sustituyendo el correo por la dirección real autorizada:

```sql
update public.allegranza_profiles
set role = 'admin', active = true
where user_id = (
  select id from auth.users where email = 'CORREO_DEL_ADMINISTRADOR'
);
```

4. Cerrar y volver a iniciar sesión en la aplicación. El administrador podrá habilitar viviendas, abrir o cerrar grupos, registrar ventas y consultar auditoría.
5. Los siguientes asesores pueden registrarse desde la aplicación. El administrador autoriza roles a través de la función `allegranza_set_profile_role` o el SQL Editor. Ningún usuario recién registrado obtiene permisos por defecto.

## Reglas de liberación por tipología

Cuando todas las viviendas de un grupo `(tipología, lista)` tienen `status = 'vendida'`, una función transaccional abre la siguiente lista **que contenga viviendas de esa misma tipología**. Una tipología puede avanzar de Lista 0 a Lista 2 si no tiene casas en Lista 1. El administrador puede abrir o cerrar una vivienda individual o un grupo sin marcarla como vendida.

## Información extraída y pendientes por validar

- El plano contiene 120 posiciones y una distribución gráfica de 30 viviendas por etapa (1–4).
- Su tabla de listas indica: Lista 0 = 15, Lista 1 = 14, Lista 2 = 15, Lista 3 = 15, Lista 4 = 15, Lista 5 = 16, Lista 6 = 17, total **107**. El último Excel presenta diferencias en el reparto de algunas listas; **se conserva la asignación visible del plano** para los identificadores y el Excel para los precios.
- Las 13 viviendas adicionales son D01–D05, G07–G10 e I07–I10. Carecen de lista y permanecen no habilitadas por defecto. Su precio referencial es COP $435 millones, tomado del Excel.
- Las seis viviendas de 108 m² se han asignado provisionalmente a A01, A09, A10, A24, A25 y A40 mediante la simbología del plano. La asociación debe validarse con la constructora antes de iniciar operaciones reales.
- Una imagen de fondo basada en el PDF puede contener algunas X históricas. Los indicadores **circulares** son los estados controlados por la base de datos; no interpretar los símbolos del fondo como ventas.
- Falta confirmar el inventario real vendido/reservado para que el dashboard pase de datos iniciales a producción comercial.

## Seguridad

- Las tablas expuestas utilizan RLS; solo perfiles `active=true` pueden consultar el inventario.
- Nadie puede escribir directamente en las tablas comerciales desde un cliente público. Las operaciones pasan por RPC con verificación de rol, validaciones y registro de auditoría.
- No hay `service_role` en el frontend; la clave visible es `publishable`, como corresponde a Supabase.
- Un asesor no puede revertir una venta; la administración sí, quedando registrada la reversión.
- No es necesario registrar datos personales de compradores en esta primera versión.

## Archivos

`index.html`: interfaz. `styles.css`: diseño corporativo. `app.js`: lógica de consulta, autorización y operaciones. `assets/plano-allegranza.webp`: plano original optimizado. `assets/lots.json`: 120 coordenadas y datos de referencia para el modo demostración. `netlify.toml`: publicación y cabeceras de seguridad.