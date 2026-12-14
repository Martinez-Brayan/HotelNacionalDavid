# Hotel Nacional David — notas del proyecto

## Changelog

### 2026-12-14
- El acceso FTP al hotel quedó comprobado desde el servidor de la web (conectar, subir, renombrar, borrar).
- Envío automático del XML (`servidor/ftp.js`), apagado hasta poner `FTP_ACTIVO=si`: sube como `.tmp` y renombra a `{FTP_PREFIJO}_{reserva}_{fecha-hora}.xml`. `datos/reservas/{n}.pendiente` = falta enviar; `{n}.enviado` = entregado. Reintenta al arrancar, cada 10 minutos y con cada reserva. Las reservas anteriores no se envían.
- Formulario de contacto: ahora guarda el mensaje (`datos/contactos`) y lo envía al hotel por el mismo sistema de correo.
- `index-en.html`: impuesto 10% en lugar de 7%.
- Probado con FTP simulado; falta la primera reserva real hasta FrontHotel.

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
- Encender `FTP_ACTIVO=si` en el `.env` del servidor y hacer una reserva de prueba.
- Confirmar con quien configura FrontHotel: importación, régimen (26), tarifa (14), precio, tildes, numeración desde 30001 y nombre del archivo (el prefijo 1749 es supuesto).
- Correos reales: falta la contraseña de un buzón del dominio. En modo prueba los contactos y reservas no le llegan a nadie por correo.
- Limitar el acceso FTP del hotel a la IP del servidor web.
- Si el hotel renueva el certificado del FTP (o vence), actualizar `FTP_HUELLA`; mientras tanto las reservas quedan pendientes.
- Decisión del cliente sobre la tarjeta.
- Aprobación del hotel: traducción de la política y textos de los correos. Falta el texto de "términos y condiciones".
- `index-en.html` conserva un correo y una dirección antiguos (por confirmar).
- Decidir si se agregan `web.config` e `iisnode.js` al repositorio.
