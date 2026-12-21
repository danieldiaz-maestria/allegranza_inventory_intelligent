# Notificaciones de cuentas de vendedores

- Al confirmar correo, se crea un único aviso para danieldiaz@unicauca.edu.co, administrador activo y verificado.
- Al activar un vendedor se avisa de su activación al mismo administrador; no se envía correo de bienvenida al vendedor.
- La primera transición de cada tipo se registra una sola vez. Cron procesa cada dos minutos y reintenta hasta ocho veces. Los correos de separación y venta conservan su flujo anterior.
- La cola y el token del trabajador son privados; los RPC solo son accesibles al rol de servicio.
- La función requiere `RESEND_API_KEY` y utiliza `Allegranza <onboarding@resend.dev>` si no hay un remitente alternativo configurado. Incluso con un dominio verificado, solo envía a danieldiaz@unicauca.edu.co.
- Una respuesta exitosa de Resend significa aceptación por el proveedor, no entrega comprobada a bandeja de entrada.
- Para monitorear: consultar `allegranza_private.account_mail` como administrador de base de datos, sin exponerla a clientes. Si se agotan reintentos, corregir la causa y revisar/reprocesar manualmente.
- El despliegue de la función usa `verify_jwt=false` porque autentica la llamada cron con un token aleatorio almacenado en Vault y validado por RPC privado.

La prueba SQL de regresión crea una cuenta temporal dentro de una subtransacción que siempre se revierte; comprueba destinatarios, confirmación, activación, deduplicación, reclamación y reintento sin enviar correo real.
