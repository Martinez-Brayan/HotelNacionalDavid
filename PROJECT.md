# Hotel Nacional David — notas del proyecto

## Changelog

### 2026-12-10
- `servidor/probar-ftp.js` (`npm run probar-ftp`): prueba el acceso al FTP del hotel desde el servidor de la web (conectar, subir un `.txt`, renombrar, borrar). Datos `FTP_*` en el `.env` del servidor. Probado contra un FTP simulado; falta contra el real. El envío automático del XML aún no existe.
- Dependencia nueva: `basic-ftp`.
- El FTP del hotel responde y exige cifrado (`FTP_SECURE=si`) con certificado propio: se confía solo en la huella guardada en `FTP_HUELLA`.

### 2026-12-05
- Publicado en el dominio del hotel (Plesk, Windows/IIS, iisnode). Reserva de prueba 30001 correcta, en modo prueba (no se envían correos).
- Quitada una copia del proyecto que había quedado dentro de `public` del servidor y dejaba ver el código.
- En el `web.config` del servidor: `httpErrors existingResponse="PassThrough"` para que lleguen los mensajes de validación.
- El proveedor de internet respondió que no administra el equipo de red del hotel; la apertura para el FTP la debe hacer el técnico del hotel.

### 2026-11-27
- La página se movió a `public/` (sin cambiar su contenido en el movimiento).
- Reservas: casilla obligatoria, política de cancelación, resumen con total (10%), mensaje de traslado y pregunta frecuente de cancelación corregida.
- Servidor Node.js (`app.js`, `servidor/`): validación, número de reserva, XML y correos al hotel y al huésped. Probado solo en modo prueba (sin envío real).
- Número de reserva (Localizer) consecutivo desde 30001 (`LOCALIZER_INICIAL`). Por confirmar con FrontHotel.
- `vercel.json`, `README.md`, `.gitignore`, `.env.example`, `package.json` (nodemailer).

## Cómo está el servidor
- Carpeta del sitio: `httpdocs`. Node.js: raíz de documentos `httpdocs/public`, raíz de la aplicación `httpdocs`, arranque `app.js`.
- `public/web.config` y `public/iisnode.js` existen **solo en el servidor**, no en este repositorio. No borrarlos.
- No borrar `httpdocs/datos`: de ahí sale la numeración de reservas.
- No ejecutar `npm start` en Plesk; usar "Restart App".

## Pendiente
- Prueba de envío real (SMTP): falta la contraseña de un buzón del dominio. Probar primero con un correo propio.
- Que el técnico del hotel abra en su equipo de red el puerto 21 y el rango pasivo 50000-50100 solo para el servidor web, y configure el firewall de Windows y el FTP de IIS.
- Programar el envío del XML por FTP (subir con nombre temporal y renombrar). Aún no existe.
- Entregar el XML de prueba a quien configura FrontHotel: importación, régimen (26), tarifa (14), precio, tildes, rango de numeración y formato del nombre de archivo.
- Confirmar en Plesk → Git que la ruta de despliegue es `/httpdocs` y no `/httpdocs/public`.
- Decidir si se agregan `web.config` e `iisnode.js` al repositorio.
- Decisión del cliente sobre la tarjeta.
- Aprobación del hotel: traducción al inglés de la política y textos de los correos.
- Falta el texto de "términos y condiciones" que menciona la casilla.
- `index-en.html` aún muestra 7% (el total se calcula con 10%).
