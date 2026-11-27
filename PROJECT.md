# Hotel Nacional David — notas del proyecto

## Changelog

### 2026-11-27
- La página se movió a `public/` (sin cambiar su contenido en el movimiento).
- Reservas: casilla obligatoria, política de cancelación, resumen con total (10%), mensaje de traslado y pregunta frecuente de cancelación corregida.
- Servidor Node.js (`app.js`, `servidor/`): validación, número de reserva, XML y correos al hotel y al huésped. Probado solo en modo prueba (sin envío real).
- Número de reserva (Localizer) consecutivo desde 30001 (`LOCALIZER_INICIAL`). Por confirmar con FrontHotel.
- `vercel.json`, `README.md`, `.gitignore`, `.env.example`, `package.json` (nodemailer).

## Pendiente
- Prueba de envío real (SMTP) y publicación en Plesk.
- Envío del XML por FTP.
- Decisión del cliente sobre la tarjeta.
- Aprobación del hotel: traducción al inglés de la política y textos de los correos.
- Falta el texto de "términos y condiciones" que menciona la casilla.
- `index-en.html` aún muestra 7% (el total se calcula con 10%).
