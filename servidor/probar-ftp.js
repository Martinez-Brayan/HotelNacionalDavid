'use strict';

// Prueba manual del acceso FTP del hotel: npm run probar-ftp
// No toca las reservas. Sube un .txt (no .xml, para que FrontHotel no lo tome) y lo borra.
const path = require('node:path');
const { Readable } = require('node:stream');
const { Client } = require('basic-ftp');

try {
    process.loadEnvFile(path.join(__dirname, '..', '.env'));
} catch (error) {
    if (error.code !== 'ENOENT') throw error;
}

const AYUDA = {
    conectar: 'No se pudo entrar. Si el error es 530, revisa usuario y contraseña. Si es de tiempo o conexión, el puerto 21 no está abierto para este servidor.',
    subir: 'Entró, pero no pudo subir. Revisar el rango pasivo 50000-50100 y el permiso de escritura del usuario.',
    renombrar: 'Subió, pero no pudo renombrar. Revisar los permisos del usuario en la carpeta.'
};

async function probar(env = process.env) {
    const faltan = ['FTP_HOST', 'FTP_USER', 'FTP_PASS'].filter(nombre => !env[nombre]);
    if (faltan.length) {
        console.log(`Faltan datos en el .env: ${faltan.join(', ')}`);
        return false;
    }

    const puerto = Number(env.FTP_PORT || 21);
    const seguro = env.FTP_SECURE === 'si';
    const base = `prueba-web-${Date.now()}`;
    const cliente = new Client(20000);
    let paso = 'conectar';

    try {
        console.log(`Conectando a ${env.FTP_HOST}:${puerto} (${seguro ? 'FTPS' : 'FTP sin cifrar'})...`);
        await cliente.access({ host: env.FTP_HOST, port: puerto, user: env.FTP_USER, password: env.FTP_PASS, secure: seguro });
        console.log('1. Conexión y usuario: BIEN');

        paso = 'subir';
        await cliente.uploadFrom(Readable.from(['Prueba de acceso desde la pagina web.\r\n']), `${base}.tmp`);
        console.log('2. Subir archivo: BIEN');

        paso = 'renombrar';
        await cliente.rename(`${base}.tmp`, `${base}.txt`);
        console.log('3. Renombrar archivo: BIEN');

        try {
            await cliente.remove(`${base}.txt`);
            console.log('4. Borrar archivo de prueba: BIEN');
        } catch (error) {
            console.log(`4. No se pudo borrar ${base}.txt (${error.message}). Se puede borrar a mano.`);
        }
        console.log('RESULTADO: el acceso FTP funciona.');
        return true;
    } catch (error) {
        console.log(`FALLO al ${paso}: ${error.message}`);
        console.log(AYUDA[paso]);
        return false;
    } finally {
        cliente.close();
    }
}

if (require.main === module) {
    probar().then(bien => { process.exitCode = bien ? 0 : 1; });
}

module.exports = { probar };
