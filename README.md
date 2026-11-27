# Hotel Nacional David

Landing page estática para el Hotel Nacional David.

## Preview en Vercel

1. Sube este proyecto a un repositorio de GitHub o selecciona la carpeta del proyecto desde Vercel.
2. Importa el proyecto en [Vercel](https://vercel.com/new).
3. Mantén estos valores:
   - **Framework Preset:** Other
   - **Build Command:** vacío
   - **Output Directory:** `.`
   - **Install Command:** vacío
4. Haz clic en **Deploy**.

La página está en `public/`. En Vercel solo se ve la página: **las reservas no se envían**, porque necesitan el servidor (`app.js`).

## Probar las reservas en tu equipo

1. `npm install` (solo la primera vez).
2. `npm start` y abre http://localhost:3000
3. Sin archivo `.env` funciona en modo prueba: no envía nada y guarda los correos en `datos/correos/`.
4. Para enviar de verdad, copia `.env.example` como `.env` y complétalo.
5. `npm test` ejecuta las pruebas.

## Archivos principales

- `public/`: lo que ve el visitante (páginas, estilos, scripts, imágenes y `precios.js` con las tarifas).
- `app.js` y `servidor/`: reciben la reserva, la guardan y envían los correos. No deben quedar en la carpeta pública.
- `integracion-pms/`: genera el XML para FrontHotel. El envío por FTP todavía no está hecho.
- `datos/`: reservas y correos de prueba. Contiene datos de huéspedes y no se sube a GitHub.

## Publicar en Plesk

- Application Root: la carpeta del proyecto. Document Root: su subcarpeta `public`. Startup File: `app.js`.
