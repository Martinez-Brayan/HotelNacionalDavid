'use strict';

// Punto de entrada (en Plesk: "Application Startup File").
const path = require('node:path');

try {
    process.loadEnvFile(path.join(__dirname, '.env'));
} catch (error) {
    if (error.code !== 'ENOENT') throw error;
}

const { crearServidor } = require('./servidor/web');

const servidor = crearServidor({ raiz: __dirname });

if (process.env.PORT) {
    // En el hosting, el puerto lo asigna el servidor.
    servidor.listen(process.env.PORT);
} else {
    // En tu equipo solo se puede entrar desde el mismo equipo.
    servidor.listen(3000, '127.0.0.1', () => console.log('Abre http://localhost:3000'));
}
